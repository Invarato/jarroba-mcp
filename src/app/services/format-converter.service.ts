import * as jsYaml from "js-yaml";
export type FormatType = "json" | "yaml" | "properties" | "env" | "csv" | "markdown";
export interface FormatOption {
    value: FormatType;
    label: string;
}
function firstContentLine(text: string): string {
    for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#") && !trimmed.startsWith("!")) {
            return trimmed;
        }
    }
    return "";
}
const M = "\uE000";
const intacto = (literal: string): string => M + literal + M;
const RE_INTACTO = /"?\uE000([^\uE000]*)\uE000"?/g;
function cabe(literal: string): boolean {
    const n = Number(literal);
    if (!Number.isFinite(n))
        return false;
    const norma = (t: string): string => {
        const [mant, exp] = t.toLowerCase().replace(/^[-+]/, "").split("e");
        const [ent, dec = ""] = mant.split(".");
        const cifras = (ent + dec).replace(/^0+/, ""), sinCola = cifras.replace(/0+$/, "");
        return sinCola ? `${sinCola}e${Number(exp ?? 0) - dec.length + cifras.length - sinCola.length}` : "0";
    };
    return norma(literal) === norma(String(n));
}
export function numeroDeCelda(v: string): number | string {
    const t = v.trim();
    return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(t) && cabe(t) ? Number(t) : v;
}
function parseJson(text: string): unknown {
    JSON.parse(text);
    return JSON.parse(text.replace(/"(?:[^"\\]|\\.)*"|-?\d[\d.eE+-]*/g, t => (t[0] === "\"" || cabe(t) ? t : `"${intacto(t)}"`)));
}
const conservando = (tag: jsYaml.ScalarTagDefinition<number>): jsYaml.ScalarTagDefinition<number | string> => ({
    ...tag,
    resolve: (src: string, explicito: boolean, nombre: string) => {
        const n = tag.resolve(src, explicito, nombre);
        return typeof n === "number" && /^[-+]?\d[\d.eE+-]*$/.test(src) && !cabe(src) ? intacto(src.replace(/^\+/, "")) : n;
    },
});
const YAML_LEER = jsYaml.CORE_SCHEMA.withTags(jsYaml.mergeTag, conservando(jsYaml.intCoreTag), conservando(jsYaml.floatCoreTag));
function parseYaml(text: string): unknown {
    return jsYaml.load(text, { schema: YAML_LEER });
}
function parseProperties(text: string): Record<string, unknown> {
    const plano = new Map<string, string>();
    const lineas = text.split(/\r\n|\r|\n/);
    const sinEscapes = (t: string): string => t.replace(/\\(?:u([0-9a-fA-F]{4})|([^]))/g, (_, hex, c) => hex ? String.fromCharCode(parseInt(hex, 16)) : ({ n: "\n", t: "\t", r: "\r", f: "\f" } as Record<string, string>)[c] ?? c);
    for (let i = 0; i < lineas.length; i++) {
        let linea = lineas[i].trimStart();
        if (!linea || linea[0] === "#" || linea[0] === "!")
            continue;
        while (/(?:^|[^\\])(?:\\\\)*\\$/.test(linea) && i + 1 < lineas.length)
            linea = linea.slice(0, -1) + lineas[++i].trimStart();
        const m = /^((?:\\.|[^\\=:\s])*)(?:\s*[=:]\s*|\s+|$)([^]*)$/.exec(linea);
        if (m)
            plano.set(sinEscapes(m[1]), sinEscapes(m[2]));
    }
    const result: Record<string, unknown> = {};
    for (const [clave, valor] of plano) {
        const partes = clave.split("."), tramos: string[] = [];
        let tramo = "";
        partes.forEach((p, i) => {
            tramo = tramo ? `${tramo}.${p}` : p;
            if (i === partes.length - 1 || !plano.has(partes.slice(0, i + 1).join("."))) {
                tramos.push(tramo);
                tramo = "";
            }
        });
        setNestedKey(result, tramos, valor);
    }
    return result;
}
function setNestedKey(obj: Record<string, unknown>, parts: string[], value: string): void {
    let current = obj;
    for (const part of parts.slice(0, -1)) {
        if (!Object.hasOwn(current, part))
            current[part] = {};
        current = current[part] as Record<string, unknown>;
    }
    current[parts[parts.length - 1]] = value;
}
function parseEnv(text: string): Record<string, string> {
    const result: Record<string, string> = {};
    const re = /^[ \t]*(?:export[ \t]+)?([^\s=#]+)[ \t]*=(?:[ \t]*(?:"((?:\\[^]|[^"\\])*)"|'([^']*)'|`([^`]*)`)[ \t]*(?:#.*)?$|(.*)$)/gm;
    const esc: Record<string, string> = { n: "\n", r: "\r", t: "\t", "\"": "\"", "\\": "\\", $: "$" };
    for (const m of text.replace(/\r\n?/g, "\n").matchAll(re)) {
        result[m[1]] = m[2] !== undefined ? m[2].replace(/\\([^])/g, (t, c) => esc[c] ?? t)
            : m[3] ?? m[4] ?? m[5].replace(/\s#.*$/, "").trim();
    }
    return result;
}
function filasCsv(text: string, delim: string): string[][] {
    const filas: string[][] = [];
    let fila: string[] = [], campo = "", comillas = false;
    const cerrar = () => { fila.push(campo); if (fila.length > 1 || fila[0].trim() !== "")
        filas.push(fila); fila = []; campo = ""; };
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (comillas) {
            if (ch !== "\"")
                campo += ch;
            else if (text[i + 1] === "\"") {
                campo += "\"";
                i++;
            }
            else
                comillas = false;
        }
        else if (ch === "\"" && campo.trim() === "") {
            comillas = true;
            campo = "";
        }
        else if (ch === delim) {
            fila.push(campo);
            campo = "";
        }
        else if (ch === "\n" || ch === "\r") {
            if (ch === "\r" && text[i + 1] === "\n")
                i++;
            cerrar();
        }
        else
            campo += ch;
    }
    cerrar();
    return filas;
}
function aObjetos(filas: string[][]): Record<string, string>[] {
    if (filas.length < 2)
        return [];
    const cabeceras: string[] = [];
    const ancho = Math.max(...filas.map(f => f.length));
    for (let i = 0; i < ancho; i++) {
        const base = filas[0][i]?.trim() ?? `_${i + 1}`;
        let h = base;
        for (let n = 2; cabeceras.includes(h); n++)
            h = `${base}_${n}`;
        cabeceras.push(h);
    }
    return filas.slice(1).map(f => Object.fromEntries(cabeceras.map((h, i) => [h, f[i] ?? ""])));
}
function parseMarkdownTable(text: string): Record<string, string>[] {
    const lines = text.split("\n").map(l => l.trim()).filter(l => l !== "");
    if (lines.length < 2)
        return [];
    const parseRow = (line: string): string[] => {
        const celdas = line.replace(/^\|/, "").split(/(?<!\\)\|/);
        if (celdas.length > 1 && celdas[celdas.length - 1].trim() === "")
            celdas.pop();
        return celdas.map(c => c.trim().replace(/\\\|/g, "|").replace(/<br\s*\/?>/gi, "\n"));
    };
    const guiones = /^\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?$/.test(lines[1]);
    return aObjetos([parseRow(lines[0]), ...lines.slice(guiones ? 2 : 1).map(parseRow)]);
}
function separador(text: string): string {
    const primera = text.split("\n").find(l => l.trim() !== "") ?? "";
    const sin = primera.replace(/"[^"]*"/g, "");
    const n = (d: string) => sin.split(d).length;
    return n("\t") > n(",") && n("\t") >= n(";") ? "\t" : n(";") > n(",") ? ";" : ",";
}
function parseCsv(text: string): Record<string, string>[] {
    if (text.trimStart().startsWith("|"))
        return parseMarkdownTable(text);
    return aObjetos(filasCsv(text, separador(text)));
}
const recortar = (filas: Record<string, string>[]): Record<string, string>[] => filas.map(f => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v.trim()])));
function serializeJson(obj: unknown): string {
    return JSON.stringify(obj, null, 2).replace(RE_INTACTO, "$1");
}
function serializeYaml(obj: unknown): string {
    return jsYaml.dump(obj, { lineWidth: -1 }).replace(RE_INTACTO, "$1");
}
function isScalar(v: unknown): boolean {
    return v === null || v === undefined || typeof v === "string" || typeof v === "number" || typeof v === "boolean";
}
function flattenToProperties(obj: unknown, prefix: string = ""): string[] {
    if (Array.isArray(obj))
        throw new Error("Arrays are not representable in Properties");
    const lines: string[] = [];
    if (obj !== null && typeof obj === "object") {
        for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
            const fullKey = prefix ? `${prefix}.${k}` : k;
            lines.push(...flattenToProperties(v, fullKey));
        }
    }
    else {
        const esc = (t: string) => t.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/\r/g, "\\r").replace(/\t/g, "\\t");
        lines.push(`${esc(prefix).replace(/[ =:]|^[#!]/g, "\\$&")}=${esc(cell(obj)).replace(/^ /, "\\ ")}`);
    }
    return lines;
}
function serializeProperties(obj: unknown): string {
    return flattenToProperties(obj).join("\n");
}
function serializeEnv(obj: unknown): string {
    if (typeof obj !== "object" || obj === null || Array.isArray(obj)) {
        throw new Error("ENV serialization requires a flat object");
    }
    const entries = Object.entries(obj as Record<string, unknown>);
    if (!entries.every(([, v]) => isScalar(v))) {
        throw new Error("ENV serialization requires flat scalar values (no nested objects or arrays)");
    }
    const valor = (v: string): string => !/[\s#$"'`\\]/.test(v) ? v : !/['\n\r]/.test(v) ? `'${v}'`
        : `"${v.replace(/[\\"$]/g, "\\$&").replace(/\n/g, "\\n").replace(/\r/g, "\\r")}"`;
    return entries.map(([k, v]) => `${k.toUpperCase()}=${valor(cell(v))}`).join("\n");
}
function csvField(value: string): string {
    const str = String(value ?? "");
    return /[,"\n\r]/.test(str)
        ? `"${str.replace(/"/g, "\"\"")}"`
        : str;
}
const cell = (v: unknown): string => (isScalar(v) ? String(v ?? "") : JSON.stringify(v)).replace(RE_INTACTO, "$1");
function isRowArray(a: unknown): a is Record<string, unknown>[] {
    return Array.isArray(a) && a.length > 0 && a.every(r => r !== null && typeof r === "object" && !Array.isArray(r));
}
export function toTabular(obj: unknown): Record<string, unknown>[] | null {
    if (isRowArray(obj))
        return obj;
    if (obj !== null && typeof obj === "object" && !Array.isArray(obj)) {
        const entries = Object.entries(obj as Record<string, unknown>);
        const arrays = entries.filter(([, v]) => isRowArray(v));
        if (arrays.length === 1)
            return arrays[0][1] as Record<string, unknown>[];
        if (arrays.length === 0 && entries.length > 0 && entries.every(([, v]) => isScalar(v)))
            return [obj as Record<string, unknown>];
    }
    return null;
}
function tableHeaders(rows: Record<string, unknown>[]): string[] {
    const seen = new Set<string>();
    const headers: string[] = [];
    for (const r of rows)
        for (const k of Object.keys(r))
            if (!seen.has(k)) {
                seen.add(k);
                headers.push(k);
            }
    return headers;
}
function serializeCsv(obj: unknown): string {
    const rows = toTabular(obj);
    if (!rows)
        throw new Error("CSV requires an array of objects (or an object containing one)");
    const headers = tableHeaders(rows);
    const lines: string[] = [headers.map(csvField).join(",")];
    for (const row of rows)
        lines.push(headers.map(h => csvField(cell(row[h]))).join(","));
    return lines.join("\n");
}
function serializeMarkdownTable(obj: unknown): string {
    const rows = toTabular(obj);
    if (!rows)
        throw new Error("Markdown table requires an array of objects (or an object containing one)");
    const headers = tableHeaders(rows);
    const md = (t: string) => t.replace(/\|/g, "\\|").replace(/\r?\n/g, "<br>");
    const headerRow = "| " + headers.map(md).join(" | ") + " |";
    const separator = "| " + headers.map(() => "---").join(" | ") + " |";
    const dataRows = rows.map(row => "| " + headers.map(h => md(cell(row[h]))).join(" | ") + " |");
    return [headerRow, separator, ...dataRows].join("\n");
}
export class FormatConverterService {
    detect(text: string): FormatType {
        const trimmed = text.trim();
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            return "json";
        }
        const nonEmptyLines = trimmed.split("\n").filter(l => l.trim() !== "");
        if (nonEmptyLines.length === 0)
            return "yaml";
        const firstLine = firstContentLine(trimmed) || nonEmptyLines[0].trim();
        if (firstLine.startsWith("|") && firstLine.endsWith("|")) {
            return "markdown";
        }
        if (/^(export\s+\w+|[A-Z][A-Z0-9_]*)=/.test(firstLine)) {
            return "env";
        }
        if (/^\w[\w.]*\w\s*=/.test(firstLine)) {
            return "properties";
        }
        if (nonEmptyLines.length >= 2) {
            const tabCount = (firstLine.match(/\t/g) ?? []).length;
            if (tabCount > 0 && nonEmptyLines[1].includes("\t")) {
                return "csv";
            }
            const filas = filasCsv(trimmed, separador(trimmed));
            if (filas.length > 1 && filas[0].length > 1 && filas.every(f => f.length === filas[0].length))
                return "csv";
        }
        return "yaml";
    }
    parsePublic(input: string, from: FormatType): unknown | null {
        const text = input.replace(/^\uFEFF/, "");
        try {
            switch (from) {
                case "json": return parseJson(text);
                case "yaml": return parseYaml(text);
                case "properties": return parseProperties(text);
                case "env": return parseEnv(text);
                case "csv": return parseCsv(text);
                case "markdown": return parseMarkdownTable(text);
                default: return null;
            }
        }
        catch {
            return null;
        }
    }
    isTabular(obj: unknown): boolean { return toTabular(obj) !== null; }
    serializePublic(obj: unknown, to: FormatType): string | null {
        try {
            switch (to) {
                case "json": return serializeJson(obj);
                case "yaml": return serializeYaml(obj);
                case "properties": return serializeProperties(obj);
                case "env": return serializeEnv(obj);
                case "csv": return serializeCsv(obj);
                case "markdown": return serializeMarkdownTable(obj);
                default: return null;
            }
        }
        catch {
            return null;
        }
    }
    convert(input: string, from: FormatType, to: FormatType): string | null {
        if (!input.trim())
            return null;
        const parsed = this.parsePublic(input, from);
        if (parsed === null)
            return null;
        return this.serializePublic(from === "csv" ? recortar(parsed as Record<string, string>[]) : parsed, to);
    }
}
