import * as jsYaml from "js-yaml";
const enteroGo = jsYaml.defineScalarTag("tag:yaml.org,2002:int", {
    implicit: true,
    implicitFirstChars: ["-", "+", ..."0123456789"],
    resolve: (s: string) => {
        const octal = /^([-+]?)0o?([0-7]+)$/.exec(s);
        if (octal)
            return (octal[1] === "-" ? -1 : 1) * parseInt(octal[2], 8);
        if (/^[-+]?(0|[1-9][0-9]*)$/.test(s))
            return Number(s);
        const hex = /^([-+]?)0x([0-9a-fA-F]+)$/.exec(s);
        return hex ? (hex[1] === "-" ? -1 : 1) * parseInt(hex[2], 16) : jsYaml.NOT_RESOLVED;
    },
    identify: () => false,
});
const ESQUEMA = jsYaml.CORE_SCHEMA.withTags(jsYaml.boolYaml11Tag, enteroGo);
export function leerYamlK8s(texto: string): unknown[] {
    const vistos = new Map<object, unknown>();
    return jsYaml.loadAll(texto, { schema: ESQUEMA }).map(d => heredar(d, vistos));
}
const esMapa = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
function heredar(v: unknown, vistos: Map<object, unknown>): unknown {
    if (!v || typeof v !== "object")
        return v;
    if (vistos.has(v))
        return vistos.get(v);
    if (Array.isArray(v)) {
        const out: unknown[] = [];
        vistos.set(v, out);
        for (const x of v)
            out.push(heredar(x, vistos));
        return out;
    }
    const out: Record<string, unknown> = {};
    vistos.set(v, out);
    const poner = (k: string, x: unknown) => Object.defineProperty(out, k, { value: x, enumerable: true, configurable: true, writable: true });
    for (const [k, x] of Object.entries(v)) {
        if (k !== "<<") {
            poner(k, heredar(x, vistos));
            continue;
        }
        const fuentes = Array.isArray(x) ? [...x].reverse() : [x];
        if (!fuentes.every(esMapa))
            throw new Error("map merge requires map or sequence of maps as the value");
        for (const f of fuentes)
            for (const [kk, xx] of Object.entries(heredar(f, vistos) as object))
                poner(kk, xx);
    }
    return out;
}
