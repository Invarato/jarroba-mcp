export interface ShaclViolation {
    focus: string;
    path: string;
    constraint: string;
    message: string;
    own?: boolean;
    value?: string;
}
export interface ShaclUnchecked {
    shape: string;
    what: string;
    reason: "no-soportada" | "no-alcanzada" | "depende" | "error";
    detail?: string;
}
export interface ShaclReport {
    violations: ShaclViolation[];
    unchecked: ShaclUnchecked[];
    checked: number;
}
export interface RowTerm {
    value: string;
    termType?: string;
    datatype?: string;
    language?: string;
}
export type Row = Record<string, RowTerm | undefined>;
export type QueryExec = (sparql: string) => Promise<Row[]>;
export const SH = "http://www.w3.org/ns/shacl#";
const RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#", RDFS = "http://www.w3.org/2000/01/rdf-schema#";
const OWL = "http://www.w3.org/2002/07/owl#", XSD = "http://www.w3.org/2001/XMLSchema#";
export const TRIPLES_QUERY = "SELECT ?s ?p ?o WHERE { ?s ?p ?o }";
export const HAY_FORMAS_QUERY = `PREFIX sh: <${SH}>
ASK { { ?s sh:property ?o } UNION { ?s sh:targetClass|sh:targetNode|sh:targetSubjectsOf|sh:targetObjectsOf ?o } UNION { ?s a sh:NodeShape } UNION { ?s a sh:PropertyShape } }`;
const RESTRICCIONES = [
    "class",
    "datatype",
    "nodeKind",
    "minCount",
    "maxCount",
    "minExclusive",
    "minInclusive",
    "maxExclusive",
    "maxInclusive",
    "minLength",
    "maxLength",
    "pattern",
    "languageIn",
    "uniqueLang",
    "equals",
    "disjoint",
    "lessThan",
    "lessThanOrEquals",
    "not",
    "and",
    "or",
    "xone",
    "node",
    "qualifiedValueShape",
    "closed",
    "hasValue",
    "in",
] as const;
type Tipo = (typeof RESTRICCIONES)[number];
const DESTINOS = ["targetNode", "targetClass", "targetSubjectsOf", "targetObjectsOf"] as const;
const NEUTRAS = new Set<string>([
    ...DESTINOS,
    "property",
    "path",
    "flags",
    "deactivated",
    "ignoredProperties",
    "qualifiedMinCount",
    "qualifiedMaxCount",
    "qualifiedValueShapesDisjoint",
    "inversePath",
    "alternativePath",
    "zeroOrMorePath",
    "oneOrMorePath",
    "zeroOrOnePath",
    "message",
    "severity",
    "name",
    "description",
    "order",
    "group",
    "defaultValue",
    "declare",
    "prefix",
    "namespace",
    "prefixes",
    "select",
    "ask",
    "shapesGraph",
    "shapesGraphWellFormed",
    "suggestedShapesGraph",
    "entailment",
    "conforms",
    "result",
    "focusNode",
    "resultPath",
    "resultSeverity",
    "resultMessage",
    "sourceShape",
    "sourceConstraint",
    "sourceConstraintComponent",
    "value",
    "detail",
]);
const clave = (t: RowTerm) => t.termType === "NamedNode" || t.termType === "BlankNode"
    ? `${t.termType === "NamedNode" ? "I" : "B"}${t.value}` : `L${t.value}|${t.language ? "@" + t.language.toLowerCase() : tipoDe(t)}`;
const esLiteral = (t: RowTerm) => t.termType !== "NamedNode" && t.termType !== "BlankNode";
const tipoDe = (t: RowTerm) => (t.language ? `${RDF}langString` : t.datatype ?? `${XSD}string`);
const ENTEROS: Record<string, [
    bigint | null,
    bigint | null
]> = {
    integer: [null, null],
    long: [-(2n ** 63n), 2n ** 63n - 1n],
    int: [-(2n ** 31n), 2n ** 31n - 1n],
    short: [-32768n, 32767n],
    byte: [-128n, 127n],
    nonNegativeInteger: [0n, null],
    positiveInteger: [1n, null],
    nonPositiveInteger: [null, 0n],
    negativeInteger: [null, -1n],
    unsignedLong: [0n, 2n ** 64n - 1n],
    unsignedInt: [0n, 2n ** 32n - 1n],
    unsignedShort: [0n, 65535n],
    unsignedByte: [0n, 255n],
};
const ZONA = "(Z|[+-]\\d{2}:\\d{2})?";
const FORMAS: Record<string, RegExp> = {
    decimal: /^[+-]?(\d+(\.\d*)?|\.\d+)$/,
    boolean: /^(true|false|0|1)$/,
    double: /^([+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|[+-]?INF|NaN)$/,
    float: /^([+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?|[+-]?INF|NaN)$/,
    date: new RegExp(`^-?\\d{4,}-\\d{2}-\\d{2}${ZONA}$`),
    dateTime: new RegExp(`^-?\\d{4,}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?${ZONA}$`),
    time: new RegExp(`^\\d{2}:\\d{2}:\\d{2}(\\.\\d+)?${ZONA}$`),
    gYear: new RegExp(`^-?\\d{4,}${ZONA}$`),
    gYearMonth: new RegExp(`^-?\\d{4,}-\\d{2}${ZONA}$`),
};
function bienEscrito(t: RowTerm): boolean {
    const local = tipoDe(t).startsWith(XSD) ? tipoDe(t).slice(XSD.length) : "";
    const v = t.value.trim();
    if (Object.hasOwn(ENTEROS, local)) {
        if (!/^[+-]?\d+$/.test(v))
            return false;
        const n = BigInt(v.replace(/^\+/, "")), [min, max] = ENTEROS[local];
        return (min === null || n >= min) && (max === null || n <= max);
    }
    if (!Object.hasOwn(FORMAS, local))
        return true;
    if (!FORMAS[local].test(v))
        return false;
    return local === "date" || local === "dateTime" ? instante(v) !== null : true;
}
function instante(v: string): {
    ms: number;
    zona: boolean;
} | null {
    const m = /^(-?\d{4,})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.exec(v.trim());
    if (!m)
        return null;
    const [a, me, d, h, mi, s] = [m[1], m[2], m[3], m[4] ?? "0", m[5] ?? "0", m[6] ?? "0"].map(Number);
    const f = new Date(0);
    f.setUTCFullYear(a, me - 1, d);
    if (f.getUTCMonth() !== me - 1 || f.getUTCDate() !== d || h > 24 || mi > 59 || s > 59)
        return null;
    const z = m[8] && m[8] !== "Z" ? (m[8][0] === "-" ? -1 : 1) * (Number(m[8].slice(1, 3)) * 60 + Number(m[8].slice(4))) : 0;
    return { ms: f.getTime() + ((h * 60 + mi - z) * 60 + s) * 1000 + (m[7] ? Number(m[7]) * 1000 : 0), zona: m[8] !== undefined };
}
function comparar(a: RowTerm, b: RowTerm): number | null {
    if (!esLiteral(a) || !esLiteral(b) || !bienEscrito(a) || !bienEscrito(b))
        return null;
    const ta = tipoDe(a), tb = tipoDe(b), l = (t: string) => t.slice(XSD.length);
    const num = (t: string) => t.startsWith(XSD) && (Object.hasOwn(ENTEROS, l(t)) || ["decimal", "double", "float"].includes(l(t)));
    if (num(ta) && num(tb)) {
        const n = (v: string) => Number(v.trim().replace("INF", "Infinity")), d = n(a.value) - n(b.value);
        return n(a.value) === n(b.value) ? 0 : Number.isNaN(d) ? null : d;
    }
    if (ta !== tb || a.language || b.language)
        return null;
    if (l(ta) === "date" || l(ta) === "dateTime") {
        const x = instante(a.value)!, y = instante(b.value)!;
        return x.zona !== y.zona ? null : x.ms - y.ms;
    }
    if (l(ta) === "boolean")
        return Number(/^(true|1)$/.test(a.value)) - Number(/^(true|1)$/.test(b.value));
    return ta === `${XSD}string` ? (a.value < b.value ? -1 : a.value > b.value ? 1 : 0) : null;
}
class Grafo {
    private readonly spo = new Map<string, Map<string, RowTerm[]>>();
    private readonly ops = new Map<string, Map<string, RowTerm[]>>();
    readonly sujetos = new Map<string, RowTerm>();
    readonly porPredicado = new Map<string, {
        s: RowTerm;
        o: RowTerm;
    }[]>();
    constructor(filas: Row[]) {
        const meter = (m: Map<string, Map<string, RowTerm[]>>, a: string, p: string, t: RowTerm) => {
            let i = m.get(a);
            if (!i)
                m.set(a, (i = new Map()));
            const l = i.get(p);
            if (l)
                l.push(t);
            else
                i.set(p, [t]);
        };
        for (const { s, p, o } of filas) {
            if (!s || !p || !o)
                continue;
            meter(this.spo, clave(s), p.value, o);
            meter(this.ops, clave(o), p.value, s);
            this.sujetos.set(clave(s), s);
            const l = this.porPredicado.get(p.value);
            if (l)
                l.push({ s, o });
            else
                this.porPredicado.set(p.value, [{ s, o }]);
        }
    }
    objetos(s: RowTerm, p: string): RowTerm[] { return this.spo.get(clave(s))?.get(p) ?? []; }
    sujetosDe(p: string, o: RowTerm): RowTerm[] { return this.ops.get(clave(o))?.get(p) ?? []; }
    uno(s: RowTerm, p: string): RowTerm | undefined { return this.objetos(s, p)[0]; }
    predicados(s: RowTerm): string[] { return [...(this.spo.get(clave(s))?.keys() ?? [])]; }
    lista(cabeza: RowTerm): RowTerm[] {
        const out: RowTerm[] = [], vistos = new Set<string>();
        for (let n: RowTerm | undefined = cabeza; n && n.value !== `${RDF}nil` && !vistos.has(clave(n)); n = this.uno(n, `${RDF}rest`)) {
            vistos.add(clave(n));
            const v = this.uno(n, `${RDF}first`);
            if (v)
                out.push(v);
        }
        return out;
    }
    cierre(x: readonly RowTerm[], paso: (t: RowTerm) => readonly RowTerm[]): RowTerm[] {
        const out = new Map<string, RowTerm>(), cola = [...x];
        while (cola.length) {
            const t = cola.pop()!;
            if (!out.has(clave(t))) {
                out.set(clave(t), t);
                cola.push(...paso(t));
            }
        }
        return [...out.values()];
    }
    esDe(t: RowTerm, clase: RowTerm): boolean {
        const c = clave(clase);
        return this.cierre(this.objetos(t, `${RDF}type`), (x) => this.objetos(x, `${RDFS}subClassOf`)).some((x) => clave(x) === c);
    }
    instancias(clase: RowTerm): RowTerm[] {
        return unicos(this.cierre([clase], (x) => this.sujetosDe(`${RDFS}subClassOf`, x)).flatMap((c) => this.sujetosDe(`${RDF}type`, c)));
    }
}
const unicos = (l: readonly RowTerm[]) => [...new Map(l.map((t) => [clave(t), t])).values()];
type Ruta = {
    t: "p";
    iri: string;
} | {
    t: "inv" | "*" | "+" | "?";
    r: Ruta;
} | {
    t: "/" | "|";
    rs: Ruta[];
};
function leerRuta(g: Grafo, n: RowTerm, hondo = 0): Ruta | null {
    if (hondo > 20)
        return null;
    if (n.termType === "NamedNode")
        return n.value === `${RDF}nil` ? null : { t: "p", iri: n.value };
    if (n.termType !== "BlankNode")
        return null;
    const varias = (cab: RowTerm, t: "/" | "|"): Ruta | null => {
        const rs = g.lista(cab).map((x) => leerRuta(g, x, hondo + 1));
        return rs.length >= 2 && rs.every((r) => r !== null) ? { t, rs: rs as Ruta[] } : null;
    };
    if (g.uno(n, `${RDF}first`))
        return varias(n, "/");
    const alt = g.uno(n, `${SH}alternativePath`);
    if (alt)
        return varias(alt, "|");
    for (const [p, t] of [["inversePath", "inv"], ["zeroOrMorePath", "*"], ["oneOrMorePath", "+"], ["zeroOrOnePath", "?"]] as const) {
        const x = g.uno(n, SH + p);
        if (x) {
            const r = leerRuta(g, x, hondo + 1);
            return r && { t, r };
        }
    }
    return null;
}
function seguir(g: Grafo, desde: RowTerm, r: Ruta): RowTerm[] {
    switch (r.t) {
        case "p": return unicos(g.objetos(desde, r.iri));
        case "inv": return unicos(alReves(g, desde, r.r));
        case "/": return r.rs.reduce<RowTerm[]>((l, x) => unicos(l.flatMap((t) => seguir(g, t, x))), [desde]);
        case "|": return unicos(r.rs.flatMap((x) => seguir(g, desde, x)));
        case "*": return g.cierre([desde], (t) => seguir(g, t, r.r));
        case "+": return g.cierre(seguir(g, desde, r.r), (t) => seguir(g, t, r.r));
        case "?": return unicos([desde, ...seguir(g, desde, r.r)]);
    }
}
function alReves(g: Grafo, desde: RowTerm, r: Ruta): RowTerm[] {
    switch (r.t) {
        case "p": return g.sujetosDe(r.iri, desde);
        case "inv": return seguir(g, desde, r.r);
        case "/": return [...r.rs].reverse().reduce<RowTerm[]>((l, x) => unicos(l.flatMap((t) => alReves(g, t, x))), [desde]);
        case "|": return r.rs.flatMap((x) => alReves(g, desde, x));
        case "*": return g.cierre([desde], (t) => alReves(g, t, r.r));
        case "+": return g.cierre(alReves(g, desde, r.r), (t) => alReves(g, t, r.r));
        case "?": return [desde, ...alReves(g, desde, r.r)];
    }
}
function textoRuta(r: Ruta, dentro = false): string {
    switch (r.t) {
        case "p": return dentro ? `<${r.iri}>` : r.iri;
        case "inv": return `^${textoRuta(r.r, true)}`;
        case "/":
        case "|": {
            const s = r.rs.map((x) => textoRuta(x, true)).join(r.t);
            return dentro ? `(${s})` : s;
        }
        default: return `${textoRuta(r.r, true)}${r.t}`;
    }
}
interface Restriccion {
    tipo: Tipo;
    args: RowTerm[];
    regex?: RegExp;
    min?: number;
    max?: number;
    hermanas?: RowTerm[];
    permitidas?: Set<string>;
}
interface Forma {
    nodo: RowTerm;
    nombre: string;
    ruta: Ruta | null;
    restricciones: Restriccion[];
    propiedades: RowTerm[];
    mensaje?: string;
    apagada: boolean;
}
const LISTAS = new Set<Tipo>(["in", "and", "or", "xone", "languageIn"]);
const CON_FORMAS = new Set<Tipo>(["not", "and", "or", "xone", "node", "qualifiedValueShape"]);
const SOLO_PROPIEDAD = new Set<Tipo>(["minCount", "maxCount", "uniqueLang", "lessThan", "lessThanOrEquals", "qualifiedValueShape"]);
const DELICADAS = new Set<Tipo>(["not", "xone", "qualifiedValueShape"]);
class Validador {
    readonly violations: ShaclViolation[] = [];
    readonly unchecked: ShaclUnchecked[] = [];
    private readonly formas = new Map<string, Forma>();
    private readonly incompletas = new Set<string>();
    private readonly enCurso = new Set<string>();
    private readonly vistos = new Set<string>();
    constructor(private readonly g: Grafo) { }
    private falta(shape: string, what: string, reason: ShaclUnchecked["reason"], detail?: string): void {
        const k = `${shape}|${what}|${reason}`;
        if (this.vistos.has(k))
            return;
        this.vistos.add(k);
        this.unchecked.push({ shape, what, reason, ...(detail ? { detail } : {}) });
    }
    validar(): ShaclReport {
        const { g } = this;
        const raices = new Map<string, {
            forma: RowTerm;
            focos: () => RowTerm[];
        }[]>();
        const raiz = (forma: RowTerm, focos: () => RowTerm[]) => { const k = clave(forma), l = raices.get(k); if (l)
            l.push({ forma, focos });
        else
            raices.set(k, [{ forma, focos }]); };
        const de = (p: string) => g.porPredicado.get(p) ?? [];
        for (const { s, o } of de(`${SH}targetNode`))
            raiz(s, () => [o]);
        for (const { s, o } of de(`${SH}targetClass`))
            raiz(s, () => g.instancias(o));
        for (const { s, o } of de(`${SH}targetSubjectsOf`))
            raiz(s, () => de(o.value).map((t) => t.s));
        for (const { s, o } of de(`${SH}targetObjectsOf`))
            raiz(s, () => de(o.value).map((t) => t.o));
        const esForma = (n: RowTerm) => g.objetos(n, `${RDF}type`).some((t) => t.value === `${SH}NodeShape` || t.value === `${SH}PropertyShape`)
            || g.predicados(n).some((p) => p.startsWith(SH) && (p === `${SH}property` || (RESTRICCIONES as readonly string[]).includes(p.slice(SH.length))));
        for (const s of g.sujetos.values())
            if (g.objetos(s, `${RDF}type`).some((t) => t.value === `${RDFS}Class` || t.value === `${OWL}Class`) && esForma(s))
                raiz(s, () => g.instancias(s));
        const alcanzadas = new Set<string>(), cola = [...raices.values()].map((l) => l[0].forma);
        let checked = 0;
        while (cola.length) {
            const n = cola.pop()!;
            if (alcanzadas.has(clave(n)))
                continue;
            alcanzadas.add(clave(n));
            const f = this.forma(n);
            if (!f.apagada)
                checked += f.restricciones.length;
            cola.push(...this.hijas(f));
        }
        const apagadas = g.cierre([...alcanzadas].map((k) => this.formas.get(k)!).filter((f) => f.apagada).map((f) => f.nodo), (n) => this.usadas(n));
        const calladas = new Set(apagadas.map(clave));
        for (const [p, ts] of g.porPredicado) {
            if (!p.startsWith(SH))
                continue;
            const local = p.slice(SH.length);
            if (NEUTRAS.has(local))
                continue;
            const conocida = (RESTRICCIONES as readonly string[]).includes(local);
            for (const { s } of ts) {
                if (calladas.has(clave(s)))
                    continue;
                if (!conocida) {
                    this.falta(this.nombreDe(s), `sh:${local}`, "no-soportada");
                    this.incompletas.add(clave(s));
                }
                else if (!alcanzadas.has(clave(s)))
                    this.falta(this.nombreDe(s), `sh:${local}`, "no-alcanzada");
            }
        }
        for (const k of alcanzadas) {
            const f = this.formas.get(k)!, dudosas = f.apagada ? [] : f.restricciones.filter((c) => DELICADAS.has(c.tipo) && c.args.some((a) => this.incierta(a)));
            for (const c of dudosas) {
                this.falta(f.nombre, `sh:${c.tipo}`, "depende");
                checked--;
            }
            if (dudosas.length) {
                f.restricciones = f.restricciones.filter((c) => !dudosas.includes(c));
                this.incompletas.add(k);
            }
        }
        for (const l of raices.values()) {
            const f = this.forma(l[0].forma);
            for (const foco of unicos(l.flatMap((r) => r.focos())))
                this.evaluar(f, foco, (v) => this.violations.push(v));
        }
        return { violations: this.violations, unchecked: this.unchecked, checked };
    }
    private nombreDe(n: RowTerm): string {
        if (n.termType !== "BlankNode")
            return n.value;
        const p = this.g.uno(n, `${SH}path`), r = p && leerRuta(this.g, p);
        return r ? textoRuta(r) : "";
    }
    private usadas(n: RowTerm): RowTerm[] {
        return ["property", ...CON_FORMAS].flatMap((p) => this.g.objetos(n, SH + p).flatMap((o) => (LISTAS.has(p as Tipo) ? this.g.lista(o) : [o])));
    }
    private hijas(f: Forma): RowTerm[] { return [...f.propiedades, ...f.restricciones.filter((c) => CON_FORMAS.has(c.tipo)).flatMap((c) => c.args)]; }
    private incierta(n: RowTerm, camino: string[] = []): boolean {
        const k = clave(n);
        if (camino.includes(k))
            return true;
        return this.incompletas.has(k) || this.hijas(this.forma(n)).some((h) => this.incierta(h, [...camino, k]));
    }
    private forma(n: RowTerm): Forma {
        const k = clave(n), ya = this.formas.get(k);
        if (ya)
            return ya;
        const { g } = this, nombre = this.nombreDe(n);
        const mal = (what: string, detail?: string) => { this.falta(nombre, what, "error", detail); this.incompletas.add(k); };
        const apagada = g.objetos(n, `${SH}deactivated`).some((t) => t.value === "true" || t.value === "1");
        const cruda = g.uno(n, `${SH}path`), ruta = cruda ? leerRuta(g, cruda) : null;
        const mensajes = g.objetos(n, `${SH}message`);
        const f: Forma = { nodo: n, nombre, ruta, restricciones: [], propiedades: g.objetos(n, `${SH}property`), apagada, ...(mensajes.length ? { mensaje: mensajes[0].value } : {}) };
        this.formas.set(k, f);
        if (apagada) {
            f.propiedades = [];
            return f;
        }
        if (cruda && !ruta) {
            mal("sh:path");
            f.propiedades = [];
            return f;
        }
        for (const tipo of RESTRICCIONES) {
            const valores = g.objetos(n, SH + tipo);
            if (!valores.length)
                continue;
            if (SOLO_PROPIEDAD.has(tipo) && !ruta) {
                mal(`sh:${tipo}`, "sh:path");
                continue;
            }
            for (const v of valores) {
                const c: Restriccion = { tipo, args: LISTAS.has(tipo) ? g.lista(v) : [v] };
                if ((tipo === "closed" || tipo === "uniqueLang") && v.value !== "true")
                    continue;
                if (/^(min|max)(Count|Length)$/.test(tipo) && !/^\+?\d+$/.test(v.value)) {
                    mal(`sh:${tipo}`, v.value);
                    continue;
                }
                if (tipo === "nodeKind" && !(v.value.slice(SH.length) in CLASES_NODO)) {
                    mal("sh:nodeKind", v.value);
                    continue;
                }
                if (tipo === "pattern") {
                    try {
                        c.regex = regexDe(v.value, g.uno(n, `${SH}flags`)?.value ?? "");
                    }
                    catch {
                        mal("sh:pattern", v.value);
                        continue;
                    }
                }
                if (tipo === "closed") {
                    const suyas = f.propiedades.map((p) => g.uno(p, `${SH}path`)).filter((p): p is RowTerm => p?.termType === "NamedNode");
                    const aparte = g.uno(n, `${SH}ignoredProperties`);
                    c.permitidas = new Set([...suyas, ...(aparte ? g.lista(aparte) : [])].map((p) => p.value));
                }
                if (tipo === "qualifiedValueShape") {
                    const num = (p: string) => { const t = g.uno(n, SH + p); return t ? Number(t.value) : undefined; };
                    c.min = num("qualifiedMinCount");
                    c.max = num("qualifiedMaxCount");
                    if (/^(true|1)$/.test(g.uno(n, `${SH}qualifiedValueShapesDisjoint`)?.value ?? "")) {
                        c.hermanas = unicos(g.sujetosDe(`${SH}property`, n).flatMap((m) => g.objetos(m, `${SH}property`)).flatMap((p) => g.objetos(p, `${SH}qualifiedValueShape`))).filter((h) => clave(h) !== clave(v));
                    }
                }
                f.restricciones.push(c);
            }
        }
        return f;
    }
    private conforme(n: RowTerm, foco: RowTerm): boolean {
        let bien = true;
        this.evaluar(this.forma(n), foco, () => { bien = false; });
        return bien;
    }
    private evaluar(f: Forma, foco: RowTerm, da: (v: ShaclViolation) => void): void {
        if (f.apagada)
            return;
        const k = `${clave(f.nodo)} ${clave(foco)}`;
        if (this.enCurso.has(k))
            return;
        this.enCurso.add(k);
        try {
            const valores = f.ruta ? seguir(this.g, foco, f.ruta) : [foco], path = f.ruta ? textoRuta(f.ruta) : "";
            for (const c of f.restricciones) {
                const valor = c.args.length === 1 && c.args[0].termType !== "BlankNode" ? c.args[0].value : undefined;
                for (const extra of this.incumple(c, foco, valores)) {
                    const v: ShaclViolation = { focus: foco.value, path: extra.path ?? path, constraint: CON_VALOR.has(c.tipo) ? `${c.tipo} ${valor}` : c.tipo, message: "" };
                    const value = c.tipo === "qualifiedValueShape" ? `${c.min ?? 0}–${c.max ?? "\u221E"}` : valor;
                    if (value !== undefined)
                        v.value = value;
                    if (f.mensaje) {
                        v.message = f.mensaje;
                        v.own = true;
                    }
                    else
                        v.message = mensajeShacl(v, "es");
                    da(v);
                }
            }
            for (const p of f.propiedades) {
                const fp = this.forma(p);
                for (const x of valores)
                    this.evaluar(fp, x, da);
            }
        }
        finally {
            this.enCurso.delete(k);
        }
    }
    private incumple(c: Restriccion, foco: RowTerm, vs: RowTerm[]): {
        path?: string;
    }[] {
        const { g } = this, a = c.args[0], mal = (l: readonly unknown[]) => l.map(() => ({}));
        const si = (malo: boolean) => (malo ? [{}] : []);
        const orden = (vale: (d: number) => boolean) => mal(vs.filter((v) => { const d = comparar(v, a); return d === null || !vale(d); }));
        const otros = () => g.objetos(foco, a.value);
        const largo = (v: RowTerm) => [...v.value].length;
        switch (c.tipo) {
            case "minCount": return si(vs.length < Number(a.value));
            case "maxCount": return si(vs.length > Number(a.value));
            case "class": return mal(vs.filter((v) => esLiteral(v) || !g.esDe(v, a)));
            case "datatype": return mal(vs.filter((v) => !esLiteral(v) || tipoDe(v) !== a.value || !bienEscrito(v)));
            case "nodeKind": return mal(vs.filter((v) => !CLASES_NODO[a.value.slice(SH.length)].includes(esLiteral(v) ? "L" : v.termType === "NamedNode" ? "I" : "B")));
            case "minInclusive": return orden((d) => d >= 0);
            case "maxInclusive": return orden((d) => d <= 0);
            case "minExclusive": return orden((d) => d > 0);
            case "maxExclusive": return orden((d) => d < 0);
            case "minLength": return mal(vs.filter((v) => v.termType === "BlankNode" || largo(v) < Number(a.value)));
            case "maxLength": return mal(vs.filter((v) => v.termType === "BlankNode" || largo(v) > Number(a.value)));
            case "pattern": return mal(vs.filter((v) => v.termType === "BlankNode" || !c.regex!.test(v.value)));
            case "languageIn": return mal(vs.filter((v) => !v.language || !c.args.some((l) => { const x = l.value.toLowerCase(), y = v.language!.toLowerCase(); return y === x || y.startsWith(x + "-"); })));
            case "uniqueLang": {
                const n = new Map<string, number>();
                for (const v of vs)
                    if (v.language)
                        n.set(v.language.toLowerCase(), (n.get(v.language.toLowerCase()) ?? 0) + 1);
                return mal([...n.values()].filter((x) => x > 1));
            }
            case "equals": {
                const o = unicos(otros()), kv = new Set(vs.map(clave)), ko = new Set(o.map(clave));
                return mal([...vs.filter((v) => !ko.has(clave(v))), ...o.filter((v) => !kv.has(clave(v)))]);
            }
            case "disjoint": {
                const ko = new Set(otros().map(clave));
                return mal(vs.filter((v) => ko.has(clave(v))));
            }
            case "lessThan":
            case "lessThanOrEquals":
                return mal(vs.flatMap((v) => otros().filter((o) => { const d = comparar(v, o); return d === null || (c.tipo === "lessThan" ? d >= 0 : d > 0); })));
            case "hasValue": return si(!vs.some((v) => clave(v) === clave(a)));
            case "in": {
                const ok = new Set(c.args.map(clave));
                return mal(vs.filter((v) => !ok.has(clave(v))));
            }
            case "closed": return vs.flatMap((v) => (esLiteral(v) ? [] : g.predicados(v).filter((p) => !c.permitidas!.has(p)).flatMap((p) => g.objetos(v, p).map(() => ({ path: p })))));
            case "node": return mal(vs.filter((v) => !this.conforme(a, v)));
            case "not": return mal(vs.filter((v) => this.conforme(a, v)));
            case "and": return mal(vs.filter((v) => !c.args.every((x) => this.conforme(x, v))));
            case "or": return mal(vs.filter((v) => !c.args.some((x) => this.conforme(x, v))));
            case "xone": return mal(vs.filter((v) => c.args.filter((x) => this.conforme(x, v)).length !== 1));
            case "qualifiedValueShape": {
                const n = vs.filter((v) => this.conforme(a, v) && !(c.hermanas ?? []).some((h) => this.conforme(h, v))).length;
                return [...si(c.min !== undefined && n < c.min), ...si(c.max !== undefined && n > c.max)];
            }
        }
    }
}
const CLASES_NODO: Record<string, string> = { IRI: "I", Literal: "L", BlankNode: "B", IRIOrLiteral: "IL", BlankNodeOrIRI: "BI", BlankNodeOrLiteral: "BL" };
const CON_VALOR = new Set<Tipo>(["minCount", "maxCount", "minInclusive", "maxInclusive", "minExclusive", "maxExclusive", "minLength", "maxLength"]);
function regexDe(patron: string, flags: string): RegExp {
    if (/[^imsxq]/.test(flags))
        throw new Error("flags");
    let p = flags.includes("q") ? patron.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") : patron;
    if (flags.includes("x") && !flags.includes("q"))
        p = p.replace(/\s+/g, "");
    const f = flags.replace(/[xq]/g, "");
    try {
        return new RegExp(p, [...new Set(f + "u")].join(""));
    }
    catch (e) {
        if (/\\[pP]\{/.test(p))
            throw e;
        return new RegExp(p, [...new Set(f)].join(""));
    }
}
export function mensajeShacl(v: Pick<ShaclViolation, "constraint" | "value" | "own" | "message">, idioma: "es" | "en"): string {
    if (v.own)
        return v.message;
    const x = v.value ?? "", tipo = v.constraint.split(" ")[0] as Tipo;
    const textos: Record<Tipo, [
        es: string,
        en: string
    ]> = {
        minCount: [`Faltan valores (mínimo ${x}).`, `Missing values (minimum ${x}).`],
        maxCount: [`Demasiados valores (máximo ${x}).`, `Too many values (maximum ${x}).`],
        datatype: [`Tipo de dato incorrecto (se esperaba ${x}).`, `Wrong datatype (expected ${x}).`],
        class: [`El valor no es de la clase ${x}.`, `The value is not an instance of ${x}.`],
        nodeKind: [`Tipo de nodo incorrecto (${x}).`, `Wrong node kind (expected ${x}).`],
        pattern: [`El valor no cumple el patrón «${x}».`, `The value does not match the pattern "${x}".`],
        minInclusive: [`Valor por debajo del mínimo (${x}), o no comparable con él.`, `Value below the minimum (${x}), or not comparable with it.`],
        maxInclusive: [`Valor por encima del máximo (${x}), o no comparable con él.`, `Value above the maximum (${x}), or not comparable with it.`],
        minExclusive: [`El valor tiene que ser mayor que ${x}.`, `The value must be greater than ${x}.`],
        maxExclusive: [`El valor tiene que ser menor que ${x}.`, `The value must be less than ${x}.`],
        minLength: [`Texto demasiado corto (mínimo ${x}).`, `Text too short (minimum ${x}).`],
        maxLength: [`Texto demasiado largo (máximo ${x}).`, `Text too long (maximum ${x}).`],
        languageIn: ["El valor no est\u00E1 en uno de los idiomas permitidos (sh:languageIn).", "The value is not in one of the allowed languages (sh:languageIn)."],
        uniqueLang: ["Hay m\u00E1s de un valor en el mismo idioma.", "There is more than one value in the same language."],
        equals: [`Los valores no coinciden con los de ${x}.`, `The values do not match those of ${x}.`],
        disjoint: [`El valor también está en ${x}, y no debería.`, `The value is also in ${x}, and it should not be.`],
        lessThan: [`El valor no es menor que el de ${x}.`, `The value is not less than that of ${x}.`],
        lessThanOrEquals: [`El valor es mayor que el de ${x}, o no se puede comparar.`, `The value is greater than that of ${x}, or not comparable with it.`],
        not: ["Cumple una forma que no deber\u00EDa cumplir (sh:not).", "It conforms to a shape it must not conform to (sh:not)."],
        and: ["No cumple todas las formas exigidas (sh:and).", "It does not conform to all the required shapes (sh:and)."],
        or: ["No cumple ninguna de las formas posibles (sh:or).", "It does not conform to any of the possible shapes (sh:or)."],
        xone: ["Tiene que cumplir exactamente una de las formas posibles (sh:xone).", "It must conform to exactly one of the possible shapes (sh:xone)."],
        node: [`No cumple la forma ${x || "indicada"} (sh:node).`, `It does not conform to the shape ${x || "given"} (sh:node).`],
        qualifiedValueShape: [`La cantidad de valores que cumplen la forma no está entre los límites (${x}).`, `The number of values conforming to the shape is out of range (${x}).`],
        closed: ["La forma est\u00E1 cerrada y no admite esta propiedad.", "The shape is closed and does not allow this property."],
        hasValue: [`Falta el valor obligatorio ${x}.`, `The required value ${x} is missing.`],
        in: ["El valor no est\u00E1 en la lista permitida (sh:in).", "The value is not in the allowed list (sh:in)."],
    };
    return textos[tipo]?.[idioma === "es" ? 0 : 1] ?? v.constraint;
}
export async function validateShacl(exec: QueryExec): Promise<ShaclReport> {
    return new Validador(new Grafo(await exec(TRIPLES_QUERY))).validar();
}
