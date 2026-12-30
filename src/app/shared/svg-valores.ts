const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const FUNCION = /^(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([a-z\d %.,/+\t-]*\)$/i;
const NOMBRE = /^[a-z]{1,40}$/i;
export function esColor(v: unknown): v is string {
    if (typeof v !== "string" || v.length > 120)
        return false;
    const s = v.trim();
    return HEX.test(s) || FUNCION.test(s) || NOMBRE.test(s);
}
export function color<D>(v: unknown, defecto: D): string | D { return esColor(v) ? v : defecto; }
export function num<D>(v: unknown, defecto: D): number | D {
    if (typeof v === "number")
        return Number.isFinite(v) ? v : defecto;
    if (typeof v === "string" && /^\s*[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?\s*$/i.test(v)) {
        const n = Number(v);
        return Number.isFinite(n) ? n : defecto;
    }
    return defecto;
}
export const CLAVES_COLOR: ReadonlySet<string> = new Set(["fill", "stroke", "textColor", "color", "c", "bg", "background", "frameColor", "grid", "nodeFill", "nodeStroke", "nodeText", "edgeColor", "accents"]);
export const CLAVES_NUMERO: ReadonlySet<string> = new Set(["x", "y", "w", "h", "rotation", "textRotation", "opacity", "fontSize", "borderWidth", "width", "titleH", "animSpeed", "reveal", "fx", "fy", "slant", "depth", "radii", "apex", "points", "inner", "tailX", "tailH", "fold", "wave", "cut", "bar", "arm", "shaft", "r", "bulge", "curve", "pts", "pr", "values", "size", "boxW", "boxH", "lx", "ly", "max", "yMin", "yMax", "quadCols", "quadRows", "value", "frameWidth", "frameDash", "titleDx", "titleDy"]);
const EN_LISTA: ReadonlySet<string> = new Set(["radii", "points", "pts", "pr", "values", "frameDash", "accents"]);
const SOLO_EN_LISTA: ReadonlySet<string> = new Set(["dash"]);
const DICCIONARIOS: ReadonlySet<string> = new Set(["groupNames", "blockKind", "collapsed"]);
const COORDS: Readonly<Record<string, number>> = { x: 0, y: 0, w: 100, h: 60 };
export interface OpcionesLimpieza {
    coords?: boolean;
    alDescartar?: (ruta: string, valor: unknown) => void;
}
export function limpiaValores<T>(doc: T, op: OpcionesLimpieza = {}): T { return paso(doc, "", "", op, 0) as T; }
const QUITAR = Symbol("quitar");
function paso(v: unknown, clave: string, ruta: string, op: OpcionesLimpieza, prof: number): unknown {
    if (v === null || v === undefined || v === "" || typeof v === "boolean")
        return v;
    if (prof > 200) {
        op.alDescartar?.(ruta, "\u2026");
        return QUITAR;
    }
    const escalar = CLAVES_COLOR.has(clave) || CLAVES_NUMERO.has(clave);
    if (escalar && typeof v === "object" && !(Array.isArray(v) && EN_LISTA.has(clave))) {
        op.alDescartar?.(ruta, v);
        return QUITAR;
    }
    if (Array.isArray(v)) {
        let sal: unknown[] | null = null;
        for (let i = 0; i < v.length; i++) {
            const a = v[i];
            if (typeof a === "number" && Number.isFinite(a))
                continue;
            const enLista = SOLO_EN_LISTA.has(clave) && typeof a !== "object";
            let b = enLista ? num(a, QUITAR) : paso(a, a && typeof a === "object" && !Array.isArray(a) ? "" : clave, `${ruta}[${i}]`, op, prof + 1);
            if (b === QUITAR) {
                if (enLista)
                    op.alDescartar?.(`${ruta}[${i}]`, a);
                b = CLAVES_COLOR.has(clave) ? "none" : typeof a === "object" ? null : 0;
            }
            if (b !== a)
                (sal ??= v.slice())[i] = b;
        }
        return sal ?? v;
    }
    if (typeof v === "object") {
        if (DICCIONARIOS.has(clave))
            return v;
        const o = v as Record<string, unknown>;
        let sal: Record<string, unknown> | null = null;
        for (const k of Object.keys(o)) {
            const a = o[k];
            let b = paso(a, clave === "scenes" ? "" : k, ruta ? `${ruta}.${k}` : k, op, prof + 1);
            if (b === a)
                continue;
            if (b === QUITAR && op.coords && Object.hasOwn(COORDS, k))
                b = COORDS[k];
            sal ??= { ...o };
            if (b === QUITAR)
                delete sal[k];
            else
                sal[k] = b;
        }
        return sal ?? v;
    }
    const r = CLAVES_COLOR.has(clave) ? color<unknown>(v, QUITAR) : CLAVES_NUMERO.has(clave) ? num<unknown>(v, QUITAR) : v;
    if (r === QUITAR)
        op.alDescartar?.(ruta, v);
    return r;
}
const NO_XML = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udfff]/gu;
const ENTIDAD: Record<string, string> = { "<": "&lt;", ">": "&gt;", "&": "&amp;", "\"": "&quot;" };
export function aTexto(v: unknown): string { return v !== null && typeof v === "object" ? "" : String(v); }
export function escSvg(v: unknown): string { return aTexto(v).replace(NO_XML, "").replace(/[<>&"]/g, c => ENTIDAD[c]); }
export class TrozoSvg {
    constructor(private readonly s: string) { }
    toString(): string { return this.s; }
}
export function svg(partes: TemplateStringsArray, ...valores: unknown[]): TrozoSvg {
    let s = partes[0];
    for (let i = 0; i < valores.length; i++)
        s += mete(valores[i]) + partes[i + 1];
    return new TrozoSvg(s);
}
function mete(v: unknown): string { return v instanceof TrozoSvg ? v.toString() : Array.isArray(v) ? v.map(mete).join("") : escSvg(v); }
export function uneSvg(trozos: readonly TrozoSvg[], sep = ""): TrozoSvg { return new TrozoSvg(trozos.map(mete).join(escSvg(sep))); }
