import * as jsYaml from "js-yaml";
import { ApiAuth, ApiColeccion, ApiCuerpo, ApiPeticion, ResultadoImport, campo, cuerpoVacio, peticionVacia, msg, MsgConv, TEXTOS_ES, TextosApi, } from "./api-ir";
import { esObj, esTxt, Resolver, texto1 } from "./api-guardas";
import { Esquema, LectorEsquema, hazLectorEsquema } from "./api-esquema";
export interface ParamApi {
    nombre: string;
    donde: "query" | "header" | "path" | "cookie";
    requerido: boolean;
    tipo: string;
    enumerado?: string[];
    esquema: Esquema;
    escritura: string;
}
export interface CuerpoApi {
    requerido: boolean;
    tipos: string[];
    campos: {
        nombre: string;
        tipo: string;
        requerido: boolean;
    }[];
    contenido: Map<string, Esquema>;
}
export interface RespuestaApi {
    contenido: Map<string, Esquema>;
    cabeceras: Map<string, boolean>;
}
export interface RequisitoSeg {
    nombre: string;
    ambitos: string[];
    firma: string;
    definicion?: Record<string, unknown>;
}
export interface OperacionApi {
    id: string;
    metodo: string;
    ruta: string;
    resumen?: string;
    obsoleta: boolean;
    params: ParamApi[];
    cuerpo?: CuerpoApi;
    respuestas: string[];
    detalleRespuestas: Map<string, RespuestaApi>;
    seguridad: string[];
    alternativas: RequisitoSeg[][];
}
export interface EspecApi {
    titulo: string;
    version: string;
    servidor: string;
    servidores: string[];
    operaciones: OperacionApi[];
    externas: () => string[];
    sinMirar: string[];
}
export function esOpenApi(x: unknown): boolean {
    if (!esObj(x))
        return false;
    return typeof x["openapi"] === "string" || x["swagger"] === "2.0"
        || (esObj(x["paths"]) && (esObj(x["info"]) || "swagger" in x));
}
const YAML_CON_HERENCIA = jsYaml.CORE_SCHEMA.withTags(jsYaml.mergeTag);
export function leerEspec(texto: string, textos: TextosApi = TEXTOS_ES): {
    ok: true;
    espec: EspecApi;
    avisos: MsgConv[];
} | {
    ok: false;
    error: MsgConv;
} {
    let raiz: unknown;
    const t = texto.trim();
    if (!t)
        return { ok: false, error: msg("vacio-leer") };
    try {
        raiz = t.startsWith("{") || t.startsWith("[") ? JSON.parse(t) : jsYaml.load(t, { schema: YAML_CON_HERENCIA });
    }
    catch (e) {
        return { ok: false, error: msg("json-o-yaml-ilegible", { detalle: (e as Error).message }) };
    }
    if (!esObj(raiz))
        return { ok: false, error: msg("openapi-no-objeto") };
    if (!esObj(raiz["paths"])) {
        return { ok: false, error: msg("openapi-sin-paths") };
    }
    const avisos: MsgConv[] = [];
    const v2 = raiz["swagger"] === "2.0";
    const resolver = hazResolver(raiz, avisos);
    const cx: Contexto = {
        raiz,
        resolver,
        v2,
        esquema: hazLectorEsquema(resolver, /^3\.[1-9]/.test(String(raiz["openapi"] ?? ""))),
        definiciones: defsSeguridad(raiz, resolver),
        sinMirar: new Set(esObj(raiz["webhooks"]) ? ["webhooks"] : []),
    };
    const info = esObj(raiz["info"]) ? raiz["info"] : {};
    const espec: EspecApi = {
        titulo: texto1(info["title"]) || textos.apiSinTitulo,
        version: texto1(info["version"]) || "",
        servidor: servidorDe(raiz, v2),
        servidores: servidoresDe(raiz, v2),
        operaciones: [],
        externas: () => avisos.filter(a => a.que === "openapi-ref-externa").map(a => String(a.datos?.["ref"] ?? "")),
        sinMirar: [],
    };
    const METODOS = ["get", "put", "post", "delete", "options", "head", "patch", "trace", "query"];
    for (const [ruta, item] of Object.entries(raiz["paths"] as Record<string, unknown>)) {
        const itemR = resolver(item);
        if (!esObj(itemR))
            continue;
        const otras = esObj(itemR["additionalOperations"]) ? itemR["additionalOperations"] : {};
        const ops: [
            string,
            unknown
        ][] = [...METODOS.map((m): [
                string,
                unknown
            ] => [m, itemR[m]]), ...Object.entries(otras)];
        for (const [metodo, cruda] of ops) {
            const op = resolver(cruda);
            if (!esObj(op))
                continue;
            const suyos = Array.isArray(op["parameters"]) ? op["parameters"] : [];
            const deRuta = Array.isArray(itemR["parameters"]) ? itemR["parameters"] : [];
            espec.operaciones.push(unaOperacion(metodo, ruta, op, deRuta, suyos, cx));
        }
    }
    espec.operaciones.sort((a, b) => a.id.localeCompare(b.id));
    espec.sinMirar = [...cx.sinMirar].sort();
    return { ok: true, espec, avisos };
}
interface Contexto {
    raiz: Record<string, unknown>;
    resolver: Resolver;
    v2: boolean;
    esquema: LectorEsquema;
    definiciones: Map<string, Record<string, unknown>>;
    sinMirar: Set<string>;
}
function unaOperacion(metodo: string, ruta: string, op: Record<string, unknown>, deRuta: unknown[], suyos: unknown[], cx: Contexto): OperacionApi {
    const clave = (p: ParamApi) => `${p.donde}\u0000${p.nombre}`;
    const mapa = new Map(leerParams(deRuta, cx).map(p => [clave(p), p]));
    for (const p of leerParams(suyos, cx))
        mapa.set(clave(p), p);
    if (esObj(op["callbacks"]))
        cx.sinMirar.add("callbacks");
    const alternativas = leerAlternativas(Array.isArray(op["security"]) ? op["security"] : cx.raiz["security"], cx);
    const detalleRespuestas = leerRespuestas(op, cx);
    const M = metodo.toUpperCase();
    return {
        id: `${M} ${ruta}`,
        metodo: M,
        ruta,
        resumen: texto1(op["summary"]) || texto1(op["operationId"]) || undefined,
        obsoleta: op["deprecated"] === true,
        params: [...mapa.values()].sort((a, b) => clave(a).localeCompare(clave(b))),
        cuerpo: leerCuerpoApi(op, [...deRuta, ...suyos], cx),
        respuestas: [...detalleRespuestas.keys()].sort(),
        detalleRespuestas,
        seguridad: [...new Set(alternativas.flat().map(r => r.nombre))].sort(),
        alternativas,
    };
}
function leerParams(xs: unknown[], cx: Contexto): ParamApi[] {
    const out: ParamApi[] = [];
    for (const crudo of xs) {
        const p = cx.resolver(crudo);
        if (!esObj(p))
            continue;
        const nombre = texto1(p["name"]);
        const donde = texto1(p["in"]);
        if (!nombre)
            continue;
        if (!["query", "header", "path", "cookie"].includes(donde))
            continue;
        const content = esObj(p["content"]) ? Object.values(p["content"])[0] : undefined;
        const esquema = cx.esquema(p["schema"] ?? (esObj(content) ? content["schema"] : cx.v2 ? p : undefined));
        out.push({
            nombre,
            donde: donde as ParamApi["donde"],
            requerido: p["required"] === true || donde === "path",
            tipo: tipoDe(esquema),
            enumerado: esquema.enumerado,
            esquema,
            escritura: escrituraDe(p, donde, esObj(p["content"])),
        });
    }
    return out;
}
function escrituraDe(p: Record<string, unknown>, donde: string, enContent: boolean): string {
    if (enContent)
        return `content ${Object.keys(p["content"] as object)[0] ?? ""}`;
    if (esTxt(p["collectionFormat"]))
        return p["collectionFormat"] === "multi" ? "form" : p["collectionFormat"];
    const style = texto1(p["style"]) || (donde === "query" || donde === "cookie" ? "form" : "simple");
    const explode = typeof p["explode"] === "boolean" ? p["explode"] : style === "form";
    return `${style}${explode === (style === "form") ? "" : ` explode=${explode}`}`;
}
function leerCuerpoApi(op: Record<string, unknown>, params: unknown[], cx: Contexto): CuerpoApi | undefined {
    if (cx.v2)
        return leerCuerpoV2(op, params, cx);
    const rb = cx.resolver(op["requestBody"]);
    if (!esObj(rb))
        return undefined;
    const contenido = leerContenido(rb["content"], cx);
    const tipos = [...contenido.keys()].sort();
    const principal = contenido.get("application/json") ?? contenido.get(tipos[0] ?? "");
    return { requerido: rb["required"] === true, tipos, campos: camposDe(principal), contenido };
}
function leerCuerpoV2(op: Record<string, unknown>, params: unknown[], cx: Contexto): CuerpoApi | undefined {
    const ps = params.map(cx.resolver).filter(esObj);
    const declarados = op["consumes"] ?? cx.raiz["consumes"];
    const consume = Array.isArray(declarados) ? declarados.filter(esTxt) : [];
    const body = [...ps].reverse().find(p => p["in"] === "body");
    const form = ps.filter(p => p["in"] === "formData" && esTxt(p["name"]));
    if (!body && !form.length)
        return undefined;
    const esquema = body
        ? cx.esquema(body["schema"])
        : cx.esquema({
            type: "object",
            properties: Object.fromEntries(form.map(p => [p["name"], p])),
            required: form.filter(p => p["required"] === true).map(p => p["name"]),
        });
    const porDefecto = body ? "application/json"
        : form.some(p => p["type"] === "file") ? "multipart/form-data" : "application/x-www-form-urlencoded";
    const tipos = (consume.length ? [...consume] : [porDefecto]).sort();
    return {
        requerido: body ? body["required"] === true : form.some(p => p["required"] === true),
        tipos,
        campos: camposDe(esquema),
        contenido: new Map(tipos.map(t => [t, esquema])),
    };
}
function leerContenido(x: unknown, cx: Contexto): Map<string, Esquema> {
    if (!esObj(x))
        return new Map();
    return new Map(Object.entries(x).map(([tipo, m]) => [tipo, cx.esquema(esObj(m) ? m["schema"] : undefined)]));
}
function leerRespuestas(op: Record<string, unknown>, cx: Contexto): Map<string, RespuestaApi> {
    const out = new Map<string, RespuestaApi>();
    if (!esObj(op["responses"]))
        return out;
    const produce = op["produces"] ?? cx.raiz["produces"];
    for (const [codigo, cruda] of Object.entries(op["responses"])) {
        const r = cx.resolver(cruda);
        const o = esObj(r) ? r : {};
        const contenido = !cx.v2 ? leerContenido(o["content"], cx)
            : esObj(o["schema"])
                ? new Map((Array.isArray(produce) && produce.length ? produce.filter(esTxt) : ["application/json"])
                    .map((t): [
                    string,
                    Esquema
                ] => [t, cx.esquema(o["schema"])]))
                : new Map<string, Esquema>();
        const cabeceras = new Map<string, boolean>();
        for (const [n, h] of Object.entries(esObj(o["headers"]) ? o["headers"] : {})) {
            const hr = cx.resolver(h);
            cabeceras.set(n.toLowerCase(), esObj(hr) && hr["required"] === true);
        }
        out.set(codigo, { contenido, cabeceras });
    }
    return out;
}
function camposDe(e: Esquema | undefined): CuerpoApi["campos"] {
    if (!e)
        return [];
    return [...e.props]
        .map(([nombre, p]) => ({ nombre, tipo: tipoDe(p.leer()), requerido: p.requerida }))
        .sort((a, b) => a.nombre.localeCompare(b.nombre));
}
function tipoDe(e: Esquema, hondo = 0): string {
    if (e.variantes.length)
        return "union";
    if (!e.tipos.length)
        return "any";
    return e.tipos.map(t => t === "array" ? `${e.items && hondo < 4 ? tipoDe(e.items(), hondo + 1) : "any"}[]`
        : t === "object" ? "objeto"
            : e.formato ? `${t}/${e.formato}` : t).join("|");
}
function defsSeguridad(raiz: Record<string, unknown>, resolver: Resolver): Map<string, Record<string, unknown>> {
    const comp = esObj(raiz["components"]) ? raiz["components"]["securitySchemes"] : undefined;
    const defs = comp ?? raiz["securityDefinitions"];
    const out = new Map<string, Record<string, unknown>>();
    for (const [n, d] of Object.entries(esObj(defs) ? defs : {})) {
        const r = resolver(d);
        if (esObj(r))
            out.set(n, r);
    }
    return out;
}
function leerAlternativas(x: unknown, cx: Contexto): RequisitoSeg[][] {
    if (!Array.isArray(x))
        return [];
    return x.filter(esObj).map(req => Object.entries(req).map(([nombre, ambitos]) => {
        const definicion = cx.definiciones.get(nombre);
        return {
            nombre,
            definicion,
            ambitos: Array.isArray(ambitos) ? ambitos.filter(esTxt).sort() : [],
            firma: definicion ? firmaDe(definicion) : `nombre:${nombre}`,
        };
    }));
}
function firmaDe(d: Record<string, unknown>): string {
    const tipo = texto1(d["type"]);
    if (tipo === "apiKey") {
        const sitio = texto1(d["in"]);
        const n = texto1(d["name"]);
        return `apiKey ${sitio} ${sitio === "header" ? n.toLowerCase() : n}`;
    }
    if (tipo === "basic")
        return "http basic";
    if (tipo === "http")
        return `http ${texto1(d["scheme"]).toLowerCase()}`;
    return tipo;
}
function servidorDe(raiz: Record<string, unknown>, v2: boolean): string {
    return servidoresDe(raiz, v2)[0] ?? "";
}
function servidoresDe(raiz: Record<string, unknown>, v2: boolean): string[] {
    if (v2) {
        const esquemas = Array.isArray(raiz["schemes"]) ? raiz["schemes"].filter(esTxt) : [];
        const proto = esquemas.includes("https") ? "https" : esquemas[0] ?? "https";
        const host = texto1(raiz["host"]);
        const base = texto1(raiz["basePath"]);
        return [host ? `${proto}://${host}${base}` : base].filter(Boolean);
    }
    if (!Array.isArray(raiz["servers"]))
        return [];
    return raiz["servers"].filter(esObj).map(srv => {
        const u = texto1(srv["url"]);
        const vars = esObj(srv["variables"]) ? srv["variables"] : {};
        return u.replace(/\{(\w+)\}/g, (todo, k) => {
            const v = (vars as Record<string, unknown>)[k];
            return esObj(v) && esTxt(v["default"]) ? v["default"] : todo;
        });
    }).filter(Boolean);
}
function hazResolver(raiz: Record<string, unknown>, avisos: MsgConv[]): Resolver {
    const externos = new Set<string>();
    const MAX_SALTOS = 100;
    const resolver: Resolver = (x: unknown) => {
        const vistos = new Set<string>();
        let actual = x;
        for (let i = 0; i < MAX_SALTOS; i++) {
            if (!esObj(actual) || !esTxt(actual["$ref"]))
                break;
            const ref = actual["$ref"];
            if (!ref.startsWith("#/")) {
                if (!externos.has(ref)) {
                    externos.add(ref);
                    avisos.push(msg("openapi-ref-externa", { ref }));
                }
                break;
            }
            if (vistos.has(ref))
                break;
            vistos.add(ref);
            const destino = porPuntero(raiz, ref);
            if (destino === undefined)
                break;
            actual = destino;
        }
        return actual;
    };
    return resolver;
}
function porPuntero(raiz: unknown, ref: string): unknown {
    const tramos = ref.slice(2).split("/").map(t => t.replace(/~1/g, "/").replace(/~0/g, "~"));
    let actual: unknown = raiz;
    for (const t of tramos) {
        if (!t)
            continue;
        if (Array.isArray(actual)) {
            const i = Number(t);
            actual = Number.isInteger(i) && i >= 0 ? actual[i] : undefined;
            if (actual === undefined)
                return undefined;
        }
        else if (esObj(actual)) {
            if (!(t in actual))
                return undefined;
            actual = actual[t];
        }
        else
            return undefined;
    }
    return actual;
}
export function leerOpenApi(texto: string, textos: TextosApi = TEXTOS_ES): ResultadoImport {
    const r = leerEspec(texto, textos);
    if (!r.ok)
        return { ok: false, error: r.error };
    const coleccion = aColeccion(r.espec, r.avisos, textos);
    return { ok: true, avisos: r.avisos, coleccion };
}
export function aColeccion(e: EspecApi, avisos: MsgConv[] = [], textos: TextosApi = TEXTOS_ES): ApiColeccion {
    const sinTraducir = new Map<string, number>();
    const peticiones: ApiPeticion[] = e.operaciones.map(op => {
        const p = peticionVacia({
            nombre: op.resumen || op.id,
            metodo: op.metodo,
            url: `{{base_url}}${op.ruta}`,
            carpeta: carpetaDe(op.ruta),
            docs: op.obsoleta ? textos.obsoleta : undefined,
        });
        for (const par of op.params) {
            if (par.donde === "query") {
                p.query.push(campo(par.nombre, marcador(par), par.requerido));
            }
            else if (par.donde === "header") {
                p.headers.push(campo(par.nombre, marcador(par), par.requerido));
            }
        }
        if (op.cuerpo)
            p.cuerpo = cuerpoEjemplo(op.cuerpo);
        ponerSeguridad(op, p, sinTraducir);
        return p;
    });
    for (const [esquema, n] of sinTraducir)
        avisos.push(msg("auth-no-traducida", { esquema, n }));
    return {
        nombre: e.titulo,
        variables: [campo("base_url", e.servidor)],
        peticiones,
    };
}
function ponerSeguridad(op: OperacionApi, p: ApiPeticion, sinTraducir: Map<string, number>): void {
    const alts = op.alternativas.filter(a => a.length);
    if (!alts.length)
        return;
    const traducible = (r: RequisitoSeg) => authDe(r) !== null || cookieDe(r) !== "";
    const alt = alts.find(a => a.every(traducible)) ?? alts[0];
    const orden = [...alt].sort((x, y) => Number(authDe(x)?.tipo === "apikey") - Number(authDe(y)?.tipo === "apikey"));
    for (const r of orden) {
        const a = authDe(r);
        const cookie = cookieDe(r);
        if (cookie)
            p.headers.push(campo("Cookie", `${cookie}={{apiKey}}`));
        else if (a && p.auth.tipo === "ninguna")
            p.auth = a;
        else if (a?.tipo === "apikey") {
            (a.donde === "query" ? p.query : p.headers).push(campo(a.clave ?? "", `{{${a.clave}}}`));
        }
        else
            sinTraducir.set(r.nombre, (sinTraducir.get(r.nombre) ?? 0) + 1);
    }
}
function cookieDe(r: RequisitoSeg): string {
    const d = r.definicion;
    return d && d["type"] === "apiKey" && d["in"] === "cookie" ? texto1(d["name"]) : "";
}
function authDe(r: RequisitoSeg): ApiAuth | null {
    const bearer: ApiAuth = { tipo: "bearer", clave: "{{token}}" };
    const d = r.definicion;
    if (!d)
        return bearer;
    const tipo = texto1(d["type"]);
    if (tipo === "apiKey" && (d["in"] === "header" || d["in"] === "query")) {
        return { tipo: "apikey", clave: texto1(d["name"]), secreto: "{{apiKey}}", donde: d["in"] };
    }
    const esquema = tipo === "basic" ? "basic" : tipo === "http" ? texto1(d["scheme"]).toLowerCase() : "";
    if (esquema === "basic")
        return { tipo: "basic", clave: "{{username}}", secreto: "{{password}}" };
    if (esquema === "bearer" || tipo === "oauth2" || tipo === "openIdConnect")
        return bearer;
    return null;
}
function marcador(p: ParamApi): string {
    if (p.enumerado?.length)
        return p.enumerado[0];
    return `{{${p.nombre}}}`;
}
function cuerpoEjemplo(c: CuerpoApi): ApiCuerpo {
    if (!c.tipos.some(t => t.includes("json"))) {
        if (c.tipos.some(t => t.includes("urlencoded"))) {
            return { tipo: "urlencoded", campos: c.campos.map(f => campo(f.nombre, `{{${f.nombre}}}`, f.requerido)) };
        }
        if (c.tipos.some(t => t.includes("form-data"))) {
            return { tipo: "form-data", campos: c.campos.map(f => campo(f.nombre, `{{${f.nombre}}}`, f.requerido)) };
        }
        if (!c.campos.length)
            return cuerpoVacio();
    }
    const obj: Record<string, unknown> = {};
    for (const f of c.campos)
        obj[f.nombre] = ejemploDeTipo(f.tipo, f.nombre);
    return { tipo: "json", texto: JSON.stringify(obj, null, 2) };
}
function ejemploDeTipo(tipo: string, nombre: string): unknown {
    if (tipo.endsWith("[]"))
        return [ejemploDeTipo(tipo.slice(0, -2), nombre)];
    if (tipo.startsWith("integer") || tipo.startsWith("number"))
        return 0;
    if (tipo.startsWith("boolean"))
        return false;
    if (tipo === "objeto")
        return {};
    return `{{${nombre}}}`;
}
function carpetaDe(ruta: string): string[] {
    const tramos = ruta.split("/").filter(Boolean).filter(t => !t.startsWith("{"));
    const util = tramos.find(t => !/^v\d+$/i.test(t)) ?? tramos[0];
    return util ? [util] : [];
}
