import { esObj, esTxt, Resolver } from "./api-guardas";
export interface PropiedadEsquema {
    leer: () => Esquema;
    requerida: boolean;
}
export interface Tope {
    v: number;
    ex: boolean;
}
export interface Esquema {
    ref?: string;
    huella: () => string;
    tipos: string[];
    nulo: boolean;
    formato: string;
    enumerado?: string[];
    max: Record<string, Tope>;
    min: Record<string, Tope>;
    patron?: string;
    unicos: boolean;
    multiplo?: number;
    props: Map<string, PropiedadEsquema>;
    items?: () => Esquema;
    extra?: boolean | (() => Esquema);
    soloLectura: boolean;
    soloEscritura: boolean;
    variantes: Esquema[];
    sinComparar: Record<string, string>;
}
export type LectorEsquema = (crudo: unknown) => Esquema;
const SIN_COMPARAR = ["not", "if", "then", "else", "patternProperties", "dependentRequired", "dependentSchemas", "dependencies", "prefixItems", "contains", "propertyNames", "unevaluatedProperties", "unevaluatedItems"];
const ADORNOS = new Set(["$ref", "description", "summary", "title", "default", "example", "examples", "deprecated"]);
const TOPES_MAX = ["maxLength", "maxItems", "maxProperties"];
const TOPES_MIN = ["minLength", "minItems", "minProperties"];
function vacio(): Esquema {
    return {
        huella: () => "",
        tipos: [],
        nulo: false,
        formato: "",
        max: {},
        min: {},
        unicos: false,
        props: new Map(),
        soloLectura: false,
        soloEscritura: false,
        variantes: [],
        sinComparar: {},
    };
}
export const CUALQUIERA: Esquema = vacio();
export function hazLectorEsquema(resolver: Resolver, hermanosDeRef: boolean): LectorEsquema {
    const cache = new WeakMap<object, Esquema>();
    const enCurso = new Set<object>();
    const leer: LectorEsquema = crudo => {
        if (crudo === false)
            return { ...vacio(), huella: () => "false", tipos: ["never"] };
        if (!esObj(crudo))
            return CUALQUIERA;
        let origen = crudo;
        let ref: string | undefined;
        if (esTxt(crudo["$ref"])) {
            ref = crudo["$ref"];
            const resto = Object.fromEntries(Object.entries(crudo).filter(([k]) => !ADORNOS.has(k)));
            if (hermanosDeRef && Object.keys(resto).length) {
                const ya = cache.get(crudo);
                if (ya)
                    return ya;
                const e = leer({ allOf: [{ $ref: ref }, resto] });
                cache.set(crudo, e);
                return e;
            }
            const destino = resolver(crudo);
            if (!esObj(destino))
                return CUALQUIERA;
            if (esTxt(destino["$ref"])) {
                return { ...vacio(), ref, huella: () => ref!, sinComparar: { $ref: destino["$ref"] } };
            }
            origen = destino;
        }
        const ya = cache.get(origen);
        if (ya)
            return ya;
        if (enCurso.has(origen))
            return CUALQUIERA;
        enCurso.add(origen);
        try {
            const e = construir(origen, leer);
            e.ref = ref;
            cache.set(origen, e);
            return e;
        }
        finally {
            enCurso.delete(origen);
        }
    };
    return leer;
}
function construir(o: Record<string, unknown>, leer: LectorEsquema): Esquema {
    let e = unNivel(o, leer);
    if (Array.isArray(o["allOf"])) {
        for (const parte of o["allOf"])
            e = fusionar(e, leer(parte));
        if (admiteNulo(o))
            e.nulo = true;
    }
    for (const palabra of ["oneOf", "anyOf"] as const) {
        const lista = o[palabra];
        if (!Array.isArray(lista))
            continue;
        const todas = lista.map(leer);
        const conNulo = todas.some(v => v.nulo) || lista.some(soloNulo);
        const vs = todas.filter((_, i) => !soloNulo(lista[i]));
        if (vs.length === 1)
            e = fusionar(e, vs[0]);
        else if (vs.length && e.variantes.length)
            e.sinComparar[palabra] = JSON.stringify(lista);
        else {
            e.variantes = vs;
            if (!e.tipos.length && vs.every(v => v.tipos.length))
                e.tipos = [...new Set(vs.flatMap(v => v.tipos))].sort();
        }
        if (conNulo)
            e.nulo = true;
    }
    let texto: string | undefined;
    e.huella = () => (texto ??= JSON.stringify(o));
    return e;
}
function unNivel(o: Record<string, unknown>, leer: LectorEsquema): Esquema {
    const e = vacio();
    const t = o["type"];
    const declarados = esTxt(t) ? [t] : Array.isArray(t) ? t.filter(esTxt) : [];
    e.tipos = [...new Set(declarados.filter(x => x !== "null"))].sort();
    e.nulo = admiteNulo(o);
    e.formato = esTxt(o["format"]) ? o["format"] : "";
    if (e.tipos.length === 1 && e.tipos[0] === "file") {
        e.tipos = ["string"];
        e.formato = "binary";
    }
    const valores = Array.isArray(o["enum"]) ? o["enum"] : "const" in o ? [o["const"]] : null;
    if (valores) {
        const sinNulo = valores.filter(v => v !== null);
        e.enumerado = sinNulo.map(v => (typeof v === "object" ? JSON.stringify(v) : String(v))).sort();
        if (!e.tipos.length)
            e.tipos = [...new Set(sinNulo.map(tipoDeValor))].sort();
    }
    const props = esObj(o["properties"]) ? o["properties"] : {};
    const requeridos = new Set(Array.isArray(o["required"]) ? o["required"].filter(esTxt) : []);
    for (const [n, sub] of Object.entries(props))
        e.props.set(n, { leer: () => leer(sub), requerida: requeridos.has(n) });
    for (const n of requeridos)
        if (!e.props.has(n))
            e.props.set(n, { leer: () => CUALQUIERA, requerida: true });
    if (o["items"] !== undefined)
        e.items = () => leer(o["items"]);
    if (!e.tipos.length)
        e.tipos = esObj(o["properties"]) ? ["object"] : e.items ? ["array"] : [];
    const ap = o["additionalProperties"];
    if (typeof ap === "boolean")
        e.extra = ap;
    else if (esObj(ap))
        e.extra = () => leer(ap);
    for (const k of TOPES_MAX)
        if (typeof o[k] === "number")
            e.max[k] = { v: o[k] as number, ex: false };
    for (const k of TOPES_MIN)
        if (typeof o[k] === "number" && o[k] !== 0)
            e.min[k] = { v: o[k] as number, ex: false };
    const entero = e.tipos.length === 1 && e.tipos[0] === "integer";
    const tMax = tope(o["maximum"], o["exclusiveMaximum"], -1, entero);
    const tMin = tope(o["minimum"], o["exclusiveMinimum"], 1, entero);
    if (tMax)
        e.max["maximum"] = tMax;
    if (tMin)
        e.min["minimum"] = tMin;
    if (esTxt(o["pattern"]))
        e.patron = o["pattern"];
    if (typeof o["multipleOf"] === "number")
        e.multiplo = o["multipleOf"];
    e.unicos = o["uniqueItems"] === true;
    e.soloLectura = o["readOnly"] === true;
    e.soloEscritura = o["writeOnly"] === true;
    for (const k of SIN_COMPARAR)
        if (k in o)
            e.sinComparar[k] = JSON.stringify(o[k]);
    return e;
}
function tope(normal: unknown, exclusivo: unknown, paso: 1 | -1, entero: boolean): Tope | undefined {
    const candidatos: Tope[] = [];
    if (typeof normal === "number")
        candidatos.push({ v: normal, ex: exclusivo === true });
    if (typeof exclusivo === "number")
        candidatos.push({ v: exclusivo, ex: true });
    const t = candidatos.reduce<Tope | undefined>((a, b) => (a && !masEstricto(b, a, paso) ? a : b), undefined);
    return t && entero && t.ex ? { v: t.v + paso, ex: false } : t;
}
export function masEstricto(b: Tope, a: Tope, paso: 1 | -1): boolean {
    return b.v === a.v ? b.ex && !a.ex : paso === 1 ? b.v > a.v : b.v < a.v;
}
function admiteNulo(o: Record<string, unknown>): boolean {
    return o["nullable"] === true || o["x-nullable"] === true || (Array.isArray(o["type"]) && o["type"].includes("null"));
}
function soloNulo(x: unknown): boolean {
    if (!esObj(x))
        return false;
    return x["type"] === "null" || x["const"] === null
        || (Array.isArray(x["enum"]) && x["enum"].length > 0 && x["enum"].every(v => v === null));
}
function tipoDeValor(v: unknown): string {
    if (Array.isArray(v))
        return "array";
    if (typeof v === "number")
        return Number.isInteger(v) ? "integer" : "number";
    return typeof v;
}
function fusionar(a: Esquema, b: Esquema): Esquema {
    const e: Esquema = { ...a, props: new Map(a.props), max: { ...a.max }, min: { ...a.min }, sinComparar: { ...a.sinComparar, ...b.sinComparar } };
    e.tipos = !a.tipos.length ? b.tipos : !b.tipos.length ? a.tipos : interseccion(a.tipos, b.tipos);
    e.nulo = !a.tipos.length ? a.nulo || b.nulo : !b.tipos.length ? a.nulo : a.nulo && b.nulo;
    e.formato = a.formato || b.formato;
    e.enumerado = a.enumerado && b.enumerado ? a.enumerado.filter(v => b.enumerado!.includes(v)) : a.enumerado ?? b.enumerado;
    for (const [k, t] of Object.entries(b.max))
        if (!e.max[k] || masEstricto(t, e.max[k], -1))
            e.max[k] = t;
    for (const [k, t] of Object.entries(b.min))
        if (!e.min[k] || masEstricto(t, e.min[k], 1))
            e.min[k] = t;
    if (a.patron && b.patron && a.patron !== b.patron)
        e.sinComparar["pattern"] = `${a.patron} ${b.patron}`;
    e.patron = a.patron ?? b.patron;
    e.multiplo = a.multiplo ?? b.multiplo;
    e.unicos = a.unicos || b.unicos;
    e.soloLectura = a.soloLectura || b.soloLectura;
    e.soloEscritura = a.soloEscritura || b.soloEscritura;
    for (const [n, p] of b.props) {
        const previa = e.props.get(n);
        e.props.set(n, previa
            ? { leer: unaVez(() => fusionar(previa.leer(), p.leer())), requerida: previa.requerida || p.requerida }
            : p);
    }
    if (a.items && b.items) {
        const x = a.items, y = b.items;
        e.items = unaVez(() => fusionar(x(), y()));
    }
    else
        e.items = a.items ?? b.items;
    e.extra = a.extra === false || b.extra === false ? false : typeof b.extra === "function" ? b.extra : a.extra ?? b.extra;
    if (a.variantes.length && b.variantes.length) {
        e.sinComparar["oneOf"] = [...a.variantes, ...b.variantes].map(v => v.huella()).join();
    }
    else
        e.variantes = a.variantes.length ? a.variantes : b.variantes;
    const ha = a.huella, hb = b.huella;
    e.huella = () => `${ha()}&${hb()}`;
    return e;
}
function unaVez(f: () => Esquema): () => Esquema {
    let e: Esquema | undefined;
    return () => (e ??= f());
}
function interseccion(a: string[], b: string[]): string[] {
    const out = a.filter(t => b.includes(t) || (t === "integer" && b.includes("number")));
    if (b.includes("integer") && a.includes("number") && !out.includes("integer"))
        out.push("integer");
    return out.length ? out.sort() : ["never"];
}
export function etiquetaTipo(e: Esquema, hondo = 0): string {
    const uno = (t: string): string => {
        if (t === "array")
            return e.items && hondo < 4 ? `${etiquetaTipo(e.items(), hondo + 1)}[]` : "array";
        return e.formato ? `${t}/${e.formato}` : t;
    };
    const base = e.tipos.length ? e.tipos.map(uno).join("|") : "any";
    return e.nulo && e.tipos.length ? `${base}|null` : base;
}
