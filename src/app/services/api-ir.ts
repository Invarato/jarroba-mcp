export interface ApiCampo {
    nombre: string;
    valor: string;
    activo: boolean;
    docs?: string;
}
export type TipoCuerpo = "ninguno" | "json" | "texto" | "xml" | "form-data" | "urlencoded" | "graphql" | "binario";
export interface ApiCuerpo {
    tipo: TipoCuerpo;
    texto?: string;
    variables?: string;
    operacion?: string;
    campos?: ApiCampo[];
}
export type TipoAuth = "ninguna" | "bearer" | "basic" | "apikey" | "oauth2";
export interface ApiAuth {
    tipo: TipoAuth;
    clave?: string;
    secreto?: string;
    donde?: "header" | "query";
}
export interface ApiPeticion {
    nombre: string;
    metodo: string;
    url: string;
    headers: ApiCampo[];
    query: ApiCampo[];
    cuerpo: ApiCuerpo;
    auth: ApiAuth;
    carpeta: string[];
    docs?: string;
}
export interface ApiColeccion {
    nombre: string;
    variables: ApiCampo[];
    peticiones: ApiPeticion[];
}
export type CodigoConv = "vacio-convertir" | "vacio-leer" | "json-invalido" | "json-o-yaml-ilegible" | "curl-ninguno" | "curl-sin-url" | "postman-no-objeto" | "postman-sin-item" | "insomnia-sin-resources" | "insomnia-sin-peticiones" | "har-sin-entries" | "har-solo-recursos" | "har-sin-peticiones" | "bruno-ninguna" | "openapi-no-objeto" | "openapi-sin-paths" | "curl-cabecera-sin-dos-puntos" | "curl-campo-sin-igual" | "curl-opcion-desconocida" | "curl-sobra" | "curl-sube-fichero" | "curl-sustitucion" | "curl-variables-entorno" | "curl-tuberia" | "postman-ficheros" | "postman-cuerpo-fichero" | "postman-secretas" | "postman-scripts" | "insomnia-plantillas" | "insomnia-ciclo" | "har-recursos" | "har-cache" | "har-sensible" | "bruno-no-reconocido" | "bruno-scripts-coleccion" | "bruno-scripts" | "openapi-ref-externa" | "auth-no-traducida" | "curl-fichero-datos";
export interface MsgConv {
    que: CodigoConv;
    datos?: Record<string, string | number>;
}
export const msg = (que: CodigoConv, datos?: MsgConv["datos"]): MsgConv => (datos ? { que, datos } : { que });
export type ResultadoImport = {
    ok: true;
    coleccion: ApiColeccion;
    avisos: MsgConv[];
} | {
    ok: false;
    error: MsgConv;
};
export interface TextosApi {
    coleccionDe: (formato: string) => string;
    importadoDe: (formato: string) => string;
    peticion: (n: number) => string;
    sinNombre: string;
    carpeta: string;
    apiSinTitulo: string;
    respondio: (estado: string) => string;
    obsoleta: string;
    notaMultipart: (campos: string) => string;
    notaBinario: (fichero: string) => string;
}
export const TEXTOS_ES: TextosApi = {
    coleccionDe: f => `Colección de ${f}`,
    importadoDe: f => `Importado de ${f}`,
    peticion: n => `Petición ${n}`,
    sinNombre: "(sin nombre)",
    carpeta: "(carpeta)",
    apiSinTitulo: "API sin t\u00EDtulo",
    respondio: e => `Respondió ${e}`,
    obsoleta: "OBSOLETA en la especificaci\u00F3n.",
    notaMultipart: c => `Cuerpo multipart con: ${c || "(sin campos)"} — los ficheros hay que adjuntarlos a mano.`,
    notaBinario: f => `Cuerpo binario (${f || "fichero"}): su contenido no está en la petición.`,
};
export function cuerpoVacio(): ApiCuerpo {
    return { tipo: "ninguno" };
}
export function authVacia(): ApiAuth {
    return { tipo: "ninguna" };
}
export function peticionVacia(parcial: Partial<ApiPeticion> = {}): ApiPeticion {
    return {
        nombre: "",
        metodo: "GET",
        url: "",
        headers: [],
        query: [],
        cuerpo: cuerpoVacio(),
        auth: authVacia(),
        carpeta: [],
        ...parcial,
    };
}
export function campo(nombre: string, valor: string, activo = true): ApiCampo {
    return { nombre, valor, activo };
}
const NOMBRES_SENSIBLES = [
    "authorization",
    "auth",
    "token",
    "access_token",
    "refresh_token",
    "id_token",
    "api-key",
    "apikey",
    "api_key",
    "x-api-key",
    "secret",
    "client_secret",
    "password",
    "passwd",
    "pwd",
    "cookie",
    "set-cookie",
    "x-auth-token",
    "private-key",
    "private_key",
    "session",
    "sessionid",
    "bearer",
];
export function esNombreSensible(nombre: string): boolean {
    const n = nombre.toLowerCase().replace(/[\s_-]/g, "");
    return NOMBRES_SENSIBLES.some(s => n === s.replace(/[_-]/g, ""));
}
export function enmascarar(valor: string): string {
    if (!valor)
        return "";
    if (valor.length <= 8)
        return "\u2022".repeat(valor.length);
    return `${valor.slice(0, 4)}…${valor.slice(-3)} (${valor.length})`;
}
export interface Hallazgo {
    peticion: string;
    donde: string;
    nombre: string;
    muestra: string;
}
export function buscarSecretos(c: ApiColeccion): Hallazgo[] {
    const out: Hallazgo[] = [];
    const mirar = (campos: ApiCampo[], peticion: string, donde: string) => {
        for (const f of campos) {
            if (f.valor && esNombreSensible(f.nombre)) {
                out.push({ peticion, donde, nombre: f.nombre, muestra: enmascarar(f.valor) });
            }
        }
    };
    mirar(c.variables, "(colecci\u00F3n)", "variable");
    for (const p of c.peticiones) {
        mirar(p.headers, p.nombre, "cabecera");
        mirar(p.query, p.nombre, "query");
        if (p.cuerpo.campos)
            mirar(p.cuerpo.campos, p.nombre, "cuerpo");
        if (p.auth.tipo !== "ninguna") {
            const v = p.auth.secreto || p.auth.clave || "";
            if (v)
                out.push({ peticion: p.nombre, donde: "auth", nombre: p.auth.tipo, muestra: enmascarar(v) });
        }
    }
    return out;
}
export function partirUrl(url: string): {
    base: string;
    query: ApiCampo[];
} {
    const i = url.indexOf("?");
    if (i < 0)
        return { base: url, query: [] };
    const base = url.slice(0, i);
    const query: ApiCampo[] = [];
    for (const par of url.slice(i + 1).split("&")) {
        if (!par)
            continue;
        const j = par.indexOf("=");
        const nombre = j < 0 ? par : par.slice(0, j);
        const valor = j < 0 ? "" : par.slice(j + 1);
        query.push(campo(decodeSeguro(nombre), decodeSeguro(valor)));
    }
    return { base, query };
}
export function decodeSeguro(s: string): string {
    try {
        return decodeURIComponent(s.replace(/\+/g, " "));
    }
    catch {
        return s;
    }
}
export function codificar(s: string): string {
    return s.split(/(\{\{[^{}]*\}\})/).map((t, i) => (i % 2 ? t : encodeURIComponent(t))).join("");
}
export function queryEfectiva(p: ApiPeticion): ApiCampo[] {
    const a = p.auth;
    return a.tipo === "apikey" && a.donde === "query" && a.clave ? [...p.query, campo(a.clave, a.secreto ?? "")] : p.query;
}
export function tokenPortador(a: ApiAuth): string {
    if (a.tipo === "bearer")
        return a.clave ?? "";
    if (a.tipo !== "oauth2")
        return "";
    return a.clave && !/^(?:https?:)?\/\//i.test(a.clave) ? a.clave : "{{token}}";
}
export function cuerpoGraphql(texto: string): ApiCuerpo {
    let v: unknown;
    try {
        v = JSON.parse(texto);
    }
    catch {
        return { tipo: /^\s*\{\s*"/.test(texto) ? "json" : "graphql", texto };
    }
    if (typeof v !== "object" || v === null || Array.isArray(v))
        return { tipo: "graphql", texto };
    const o = v as Record<string, unknown>;
    if (typeof o["query"] !== "string" || Object.keys(o).some(k => !["query", "variables", "operationName"].includes(k))) {
        return { tipo: "json", texto };
    }
    const vars = o["variables"];
    const conVars = typeof vars === "string" ? vars.trim() !== "" : typeof vars === "object" && vars !== null && Object.keys(vars).length > 0;
    return {
        tipo: "graphql",
        texto: o["query"],
        ...(conVars ? { variables: typeof vars === "string" ? vars : JSON.stringify(vars, null, 2) } : {}),
        ...(typeof o["operationName"] === "string" && o["operationName"] ? { operacion: o["operationName"] } : {}),
    };
}
export function sobreGraphql(c: ApiCuerpo): string {
    const partes = [`"query": ${JSON.stringify(c.texto ?? "")}`];
    const vars = c.variables?.trim();
    if (vars) {
        let v = vars;
        try {
            v = JSON.stringify(JSON.parse(vars));
        }
        catch { }
        partes.push(`"variables": ${v}`);
    }
    if (c.operacion)
        partes.push(`"operationName": ${JSON.stringify(c.operacion)}`);
    return `{${partes.join(", ")}}`;
}
export function comoSeEnvia(p: ApiPeticion): ApiPeticion {
    if (p.cuerpo.tipo !== "graphql" || !p.cuerpo.texto)
        return p;
    const suelta = p.headers.some(h => h.activo && h.nombre.toLowerCase() === "content-type" && /^\s*application\/graphql\s*(?:;|$)/i.test(h.valor));
    return { ...p, cuerpo: suelta ? { tipo: "texto", texto: p.cuerpo.texto } : { tipo: "json", texto: sobreGraphql(p.cuerpo) } };
}
export function tipoImplicito(p: ApiPeticion): string {
    if (!p.cuerpo.texto && p.cuerpo.tipo !== "urlencoded")
        return "";
    if (p.headers.some(h => h.activo && h.nombre.toLowerCase() === "content-type"))
        return "";
    return { json: "application/json", xml: "application/xml", urlencoded: "application/x-www-form-urlencoded", texto: "text/plain" }[p.cuerpo.tipo as string] ?? "";
}
export function unirUrl(base: string, query: ApiCampo[]): string {
    const activos = query.filter(q => q.activo);
    if (!activos.length)
        return base;
    const qs = activos
        .map(q => `${codificar(q.nombre)}=${codificar(q.valor)}`)
        .join("&");
    return `${base}${base.includes("?") ? "&" : "?"}${qs}`;
}
