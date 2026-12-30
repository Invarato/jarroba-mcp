import { EntityCategory, DETECTORS } from "../shared/redact/detectors";
import { anonymize, AnonymizeConfig } from "../shared/redact/anonymize";
import { DETECTORES_PROVEEDORES } from "../shared/redact/detectors-proveedores";
export type Origen = "har" | "texto";
export type ParteHar = "cabecera-peticion" | "cabecera-respuesta" | "cookie-peticion" | "cookie-respuesta" | "query" | "cuerpo-peticion" | "cuerpo-respuesta" | "url" | "redireccion" | "mensaje-ws";
export interface UbicacionHar {
    entrada: number;
    metodo: string;
    url: string;
    parte: ParteHar;
    nombre?: string;
}
export interface HallazgoPegado {
    entidad: string;
    categoria: EntityCategory;
    vistaPrevia: string;
    ubicacion?: UbicacionHar;
    linea?: number;
}
export interface AnalisisPegado {
    origen: Origen;
    hallazgos: HallazgoPegado[];
    porCategoria: Partial<Record<EntityCategory, number>>;
    limpio: string;
    entradasHar?: number;
    truncado: boolean;
}
const MAX_TEXTO = 5000000;
const MAX_ENTRADAS = 500;
const CLAVES_SENSIBLES_POR_DEFECTO = ["password", "passwd", "api-key", "apikey", "secret", "token", "auth", "credential", "private-key"];
const CFG: AnonymizeConfig = {
    defaultOperator: "redact",
    sensitiveKeys: CLAVES_SENSIBLES_POR_DEFECTO,
    detectors: [...DETECTORS.filter(d => !d.defaultOff), ...DETECTORES_PROVEEDORES],
};
function vistaPrevia(valor: string): string {
    if (valor.length <= 10)
        return "\u2022".repeat(valor.length);
    return valor.slice(0, 4) + "\u2026" + valor.slice(-2);
}
export function pareceHar(contenido: string): boolean {
    const t = contenido.trimStart();
    if (!t.startsWith("{"))
        return false;
    try {
        const o = JSON.parse(t) as unknown;
        return !!o && typeof o === "object" && "log" in o && !!(o as {
            log?: unknown;
        }).log
            && typeof (o as {
                log: {
                    entries?: unknown;
                };
            }).log === "object"
            && Array.isArray((o as {
                log: {
                    entries?: unknown;
                };
            }).log.entries);
    }
    catch {
        return false;
    }
}
interface NombreValor {
    name?: unknown;
    value?: unknown;
}
interface HarContent {
    text?: unknown;
    encoding?: unknown;
    mimeType?: unknown;
}
interface HarEntry {
    _webSocketMessages?: unknown;
    request?: {
        method?: unknown;
        url?: unknown;
        headers?: unknown;
        cookies?: unknown;
        queryString?: unknown;
        postData?: {
            text?: unknown;
            mimeType?: unknown;
            params?: unknown;
        };
    };
    response?: {
        headers?: unknown;
        cookies?: unknown;
        content?: HarContent;
        redirectURL?: unknown;
    };
}
const lista = (x: unknown): NombreValor[] => (Array.isArray(x) ? x.filter((v): v is NombreValor => !!v && typeof v === "object") : []);
const cadena = (x: unknown): string => (typeof x === "string" ? x : "");
function textoDeContenido(c: HarContent | undefined): string {
    const texto = cadena(c?.text);
    if (!texto)
        return "";
    if (cadena(c?.encoding) !== "base64")
        return texto;
    const mime = cadena(c?.mimeType);
    if (!mime) {
        try {
            const t = new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(atob(texto), x => x.charCodeAt(0)));
            return /[\u0000-\u0008\u000e-\u001f]/.test(t) ? "" : t;
        }
        catch {
            return "";
        }
    }
    if (!/^(text\/|application\/([\w.+-]*(json|xml|javascript|graphql)|x-www-form-urlencoded))/i.test(mime))
        return "";
    try {
        return new TextDecoder().decode(Uint8Array.from(atob(texto), c => c.charCodeAt(0)));
    }
    catch {
        return "";
    }
}
interface CampoHar {
    texto: string;
    valor: string;
    ubicacion: UbicacionHar;
    siempreSensible?: "cookie" | "cabecera-auth";
    url?: {
        parteParam: ParteHar;
        yaVistos: Set<string>;
    };
}
const CABECERA_SIEMPRE_SENSIBLE = /^(authorization|proxy-authorization|cookie|set-cookie)$/i;
const esUrl = (t: string): boolean => /^(https?|wss?):\/\//i.test(t);
const decodifica = (t: string): string => { try {
    return decodeURIComponent(t.replace(/\+/g, " "));
}
catch {
    return t;
} };
const PARAM_URL = /([?&#])([^=&#?]+)=([^&#]*)/g;
const CODIFICADO = /%[0-9a-f]{2}/i;
const NIVELES = 10;
type Anota = (entidad: string, valor: string, nombre?: string) => void;
function limpiarCodificado(texto: string, anota?: Anota): string {
    if (!CODIFICADO.test(texto))
        return texto;
    const TROZO = /[^\s"'<>&?#;]+/g;
    const marcados = new Set<string>();
    let vivos = [...new Set(texto.match(TROZO) ?? [])].filter(t => CODIFICADO.test(t)).map(t => ({ t, claro: t }));
    for (let i = 0; i < NIVELES && vivos.length; i++) {
        for (const v of vivos)
            v.claro = decodifica(v.claro).replace(/\s/g, " ");
        const { spans } = anonymize(vivos.map(v => v.claro).join("\n"), CFG);
        let k = 0, inicio = 0;
        for (const sp of [...spans].sort((x, y) => x.start - y.start)) {
            while (k < vivos.length && inicio + vivos[k].claro.length < sp.start)
                inicio += vivos[k++].claro.length + 1;
            for (let n = k, ini = inicio; n < vivos.length && ini < sp.end; ini += vivos[n++].claro.length + 1)
                marcados.add(vivos[n].t);
        }
        vivos = vivos.filter(v => CODIFICADO.test(v.claro) && !marcados.has(v.t));
    }
    if (!marcados.size)
        return texto;
    return texto.replace(TROZO, trozo => {
        if (!marcados.has(trozo))
            return trozo;
        const corte = trozo.indexOf("=") + 1;
        const param = corte ? decodifica(trozo.slice(0, corte - 1)) : undefined;
        let nombre = trozo.slice(0, corte), valor = trozo.slice(corte);
        for (let i = 0; i < NIVELES && CODIFICADO.test(nombre + valor); i++) {
            nombre = decodifica(nombre);
            valor = decodifica(valor);
            const claro = nombre + valor;
            const r = anonymize(claro, CFG);
            if (!r.spans.length)
                continue;
            for (const s of r.spans)
                anota?.(s.entity, claro.slice(s.start, s.end), param);
            if (!r.text.startsWith(nombre))
                return "[REDACTED]";
            const codifica = corte ? encodeURIComponent : encodeURI;
            return trozo.slice(0, corte) + codifica(r.text.slice(nombre.length)).replace(/%5B(\w+)%5D/g, "[$1]");
        }
        return trozo;
    });
}
const PARAM_RUTA = /(;)([^;=/?#]+)=([^;/?#]*)/g;
function limpiarUrl(url: string, anota?: Anota): string {
    const param = (todo: string, sep: string, n: string, v: string): string => {
        const nombre = decodifica(n);
        const texto = `${nombre}: ${decodifica(v)}`;
        const r = anonymize(texto, CFG);
        for (const s of r.spans)
            anota?.(s.entity, texto.slice(s.start, s.end), nombre);
        return r.spans.length ? `${sep}${n}=${r.text.slice(nombre.length + 2)}` : todo;
    };
    const corte = url.search(/[?#]/);
    const ruta = corte < 0 ? url : url.slice(0, corte);
    const sinParams = ruta.replace(PARAM_RUTA, param).replace(PARAM_URL, param) + url.slice(ruta.length).replace(PARAM_URL, param);
    const r = anonymize(sinParams, { ...CFG, sensitiveKeys: [] });
    for (const s of r.spans)
        anota?.(s.entity, sinParams.slice(s.start, s.end));
    return limpiarCodificado(r.text, anota);
}
function camposDeEntrada(e: HarEntry, entrada: number): CampoHar[] {
    const metodo = cadena(e.request?.method) || "?";
    const url = cadena(e.request?.url);
    const campos: CampoHar[] = [];
    const urlLimpia = limpiarUrl(url);
    const base = (parte: ParteHar, nombre?: string): UbicacionHar => ({ entrada, metodo, url: urlLimpia, parte, nombre });
    const add = (ubicacion: UbicacionHar, valor: string, siempreSensible?: CampoHar["siempreSensible"]) => {
        if (!valor)
            return;
        campos.push({ texto: ubicacion.nombre ? `${ubicacion.nombre}: ${valor}` : valor, valor, ubicacion, siempreSensible });
    };
    for (const h of lista(e.request?.headers))
        add(base("cabecera-peticion", cadena(h.name)), cadena(h.value), CABECERA_SIEMPRE_SENSIBLE.test(cadena(h.name)) ? "cabecera-auth" : undefined);
    for (const c of lista(e.request?.cookies))
        add(base("cookie-peticion", cadena(c.name)), cadena(c.value), "cookie");
    const enQuery = new Set(lista(e.request?.queryString).map(q => cadena(q.name)));
    const deUrl = (u: string, parte: ParteHar, parteParam: ParteHar) => {
        if (u)
            campos.push({ texto: u, valor: u, ubicacion: base(parte), url: { parteParam, yaVistos: enQuery } });
    };
    deUrl(url, "url", "query");
    for (const q of lista(e.request?.queryString))
        add(base("query", cadena(q.name)), cadena(q.value));
    for (const p of lista(e.request?.postData?.params))
        add(base("cuerpo-peticion", cadena(p.name)), cadena(p.value));
    add(base("cuerpo-peticion"), cadena(e.request?.postData?.text));
    for (const h of lista(e.response?.headers))
        add(base("cabecera-respuesta", cadena(h.name)), cadena(h.value), CABECERA_SIEMPRE_SENSIBLE.test(cadena(h.name)) ? "cabecera-auth" : undefined);
    for (const c of lista(e.response?.cookies))
        add(base("cookie-respuesta", cadena(c.name)), cadena(c.value), "cookie");
    add(base("cuerpo-respuesta"), textoDeContenido(e.response?.content));
    deUrl(cadena(e.response?.redirectURL), "redireccion", "redireccion");
    for (const m of mensajesWs(e))
        add(base("mensaje-ws"), cadena(m.data));
    return campos;
}
const mensajesWs = (e: HarEntry): {
    data?: unknown;
}[] => (Array.isArray(e._webSocketMessages) ? e._webSocketMessages.filter(m => !!m && typeof m === "object") : []);
function analizarHar(contenido: string): AnalisisPegado {
    const o = JSON.parse(contenido) as {
        log: {
            entries: HarEntry[];
        };
    };
    const entradas = o.log.entries;
    const truncado = entradas.length > MAX_ENTRADAS;
    const hallazgos: HallazgoPegado[] = [];
    const porCategoria: Partial<Record<EntityCategory, number>> = {};
    const anota = (entidad: string, valor: string, ubicacion: UbicacionHar) => {
        hallazgos.push({ entidad, categoria: categoriaDe(entidad), vistaPrevia: vistaPrevia(valor), ubicacion });
        porCategoria[categoriaDe(entidad)] = (porCategoria[categoriaDe(entidad)] ?? 0) + 1;
    };
    entradas.slice(0, MAX_ENTRADAS).forEach((e, i) => {
        for (const campo of camposDeEntrada(e, i + 1)) {
            if (campo.url) {
                const { parteParam, yaVistos } = campo.url;
                limpiarUrl(campo.valor, (entidad, valor, nombre) => {
                    if (nombre === undefined)
                        anota(entidad, valor, campo.ubicacion);
                    else if (!yaVistos.has(nombre))
                        anota(entidad, valor, { ...campo.ubicacion, parte: parteParam, nombre });
                });
                continue;
            }
            const r = anonymize(campo.texto, CFG);
            for (const s of r.spans)
                anota(s.entity, campo.texto.slice(s.start, s.end), campo.ubicacion);
            let ocultos = 0;
            limpiarCodificado(r.text, (entidad, valor) => { ocultos++; anota(entidad, valor, campo.ubicacion); });
            if (campo.siempreSensible && !r.spans.length && !ocultos) {
                anota(campo.siempreSensible === "cookie" ? "cookie-sesion" : "cabecera-autenticacion", campo.valor, campo.ubicacion);
            }
        }
    });
    return { origen: "har", hallazgos, porCategoria, limpio: limpiarHar(o, entradas.length > MAX_ENTRADAS ? MAX_ENTRADAS : undefined), entradasHar: entradas.length, truncado };
}
function limpiarHar(o: {
    log: {
        entries: HarEntry[];
    };
}, tope?: number): string {
    const copia = JSON.parse(JSON.stringify(o)) as {
        log: {
            entries: HarEntry[];
        };
    };
    if (tope)
        copia.log.entries = copia.log.entries.slice(0, tope);
    const entradas = copia.log.entries;
    const limpia = (v: unknown, nombre?: string, siempreSensible?: CampoHar["siempreSensible"]): unknown => {
        const t = cadena(v);
        if (!t)
            return v;
        const texto = nombre ? `${nombre}: ${t}` : t;
        const r = anonymize(texto, CFG);
        if (siempreSensible && !r.spans.length)
            return "[REDACTED]";
        return limpiarCodificado(nombre ? r.text.slice(nombre.length + 2) : r.text);
    };
    for (const e of entradas) {
        for (const h of lista(e.request?.headers))
            h.value = limpia(h.value, cadena(h.name), CABECERA_SIEMPRE_SENSIBLE.test(cadena(h.name)) ? "cabecera-auth" : undefined);
        for (const c of lista(e.request?.cookies))
            c.value = limpia(c.value, cadena(c.name), "cookie");
        for (const q of lista(e.request?.queryString))
            q.value = limpia(q.value, cadena(q.name));
        for (const p of lista(e.request?.postData?.params))
            p.value = limpia(p.value, cadena(p.name));
        if (e.request?.postData)
            e.request.postData.text = limpia(e.request.postData.text);
        for (const h of lista(e.response?.headers))
            h.value = limpia(h.value, cadena(h.name), CABECERA_SIEMPRE_SENSIBLE.test(cadena(h.name)) ? "cabecera-auth" : undefined);
        for (const c of lista(e.response?.cookies))
            c.value = limpia(c.value, cadena(c.name), "cookie");
        if (e.response?.content?.text) {
            const decodificado = textoDeContenido(e.response.content);
            const limpio = limpia(decodificado);
            if (decodificado && (cadena(e.response.content.mimeType) || limpio !== decodificado)) {
                e.response.content.text = limpio;
                delete e.response.content.encoding;
            }
        }
        for (const m of mensajesWs(e))
            m.data = limpia(m.data);
    }
    return JSON.stringify(copia, (k, v: unknown) => {
        if (typeof v !== "string")
            return v;
        if (k === "url" || k === "redirectURL" || esUrl(v))
            return limpiarUrl(v);
        return k === "title" || k === "comment" ? limpia(v) : v;
    }, 2);
}
function categoriaDe(entidad: string): EntityCategory {
    return CATEGORIA_POR_ENTIDAD[entidad] ?? "secret";
}
const CATEGORIA_POR_ENTIDAD: Record<string, EntityCategory> = Object.fromEntries(DETECTORS.map(d => [d.id, d.category]));
function analizarTextoPlano(contenido: string): AnalisisPegado {
    const truncado = contenido.length > MAX_TEXTO;
    const texto = truncado ? contenido.slice(0, MAX_TEXTO) : contenido;
    const r = anonymize(texto, CFG);
    const hallazgos: HallazgoPegado[] = r.spans.map(s => ({
        entidad: s.entity,
        categoria: categoriaDe(s.entity),
        vistaPrevia: vistaPrevia(s.value),
        linea: texto.slice(0, s.start).split("\n").length,
    }));
    const porCategoria: Partial<Record<EntityCategory, number>> = {};
    for (const h of hallazgos)
        porCategoria[h.categoria] = (porCategoria[h.categoria] ?? 0) + 1;
    return { origen: "texto", hallazgos, porCategoria, limpio: r.text, truncado };
}
export function analizarPegado(contenido: string): AnalisisPegado {
    if (pareceHar(contenido)) {
        try {
            return analizarHar(contenido);
        }
        catch { }
    }
    return analizarTextoPlano(contenido);
}
