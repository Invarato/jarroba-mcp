import { aCanonico, claseNumero, columnaCanonica, type Decimal, type Lectura } from "./numeros";
export const MAX_DATASET = 300000;
export const MAX_FILAS_DATASET = 5000;
export interface Ambigua {
    columna: number;
    celda: string;
    valor: number;
}
export interface Dataset {
    columnas: string[];
    filas: string[][];
    numericas: number[];
    ambiguas?: Ambigua[];
    descartadas?: number;
    recortadas?: number;
}
const HUECO = /^(na|n\/a|nan|null|none|nil|\?|-|—)$/i;
export function normalizarCelda(v: string): string {
    const t = v.trim();
    if (HUECO.test(t))
        return "";
    if (/^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^[-+]?\d{1,3}(\.\d{3}){2,}$/.test(t))
        return t.replace(/\./g, "").replace(",", ".");
    if (/^[-+]?\d{1,3}(,\d{3})+\.\d+$/.test(t) || /^[-+]?\d{1,3}(,\d{3}){2,}$/.test(t))
        return t.replace(/,/g, "");
    return t;
}
function partirRegistros(texto: string, sep: string): string[] {
    const t = texto.replace(/\r\n?/g, "\n");
    const out: string[] = [];
    let cur = "", dentro = false, inicioCampo = true;
    for (let i = 0; i < t.length; i++) {
        const c = t[i];
        if (c === "\"") {
            if (dentro && t[i + 1] === "\"") {
                cur += "\"\"";
                i++;
            }
            else {
                if (dentro)
                    dentro = false;
                else if (inicioCampo)
                    dentro = true;
                cur += c;
            }
            inicioCampo = false;
            continue;
        }
        if (c === "\n" && !dentro) {
            out.push(cur);
            cur = "";
            inicioCampo = true;
            continue;
        }
        cur += c;
        inicioCampo = !dentro && (c === sep || (inicioCampo && c === " "));
    }
    out.push(cur);
    return out;
}
const num = (v: string) => { const t = v.trim().replace(",", "."); return t === "" ? NaN : Number(t); };
const esNumero = (v: string) => Number.isFinite(num(v));
function partirLinea(l: string, sep: string): string[] {
    const out: string[] = [];
    let cur = "", dentro = false, inicio = true;
    for (let i = 0; i < l.length; i++) {
        const c = l[i];
        if (c === "\"") {
            if (dentro) {
                if (l[i + 1] === "\"") {
                    cur += "\"";
                    i++;
                }
                else
                    dentro = false;
            }
            else if (inicio) {
                dentro = true;
                cur = "";
            }
            else
                cur += c;
            inicio = false;
        }
        else if (c === sep && !dentro) {
            out.push(cur.trim());
            cur = "";
            inicio = true;
        }
        else {
            cur += c;
            if (c !== " ")
                inicio = false;
        }
    }
    out.push(cur.trim());
    return out;
}
export function trocearCsv(texto: string): string[][] { return leerCeldas(texto).filas; }
export function leerCeldas(texto: string): {
    filas: string[][];
    ambiguas: Ambigua[];
} {
    texto = texto.replace(/^\uFEFF/, "");
    const sep = [";", "\t", ","].map(s => [s, partirLinea(partirRegistros(texto, s)[0] ?? "", s).length] as const).sort((a, b) => b[1] - a[1])[0][0];
    const lineas = partirRegistros(texto, sep).filter(l => l.trim());
    if (!lineas.length)
        return { filas: [], ambiguas: [] };
    return normalizarColumnas(lineas.map(l => partirLinea(l, sep)), sep);
}
function normalizarColumnas(crudas: string[][], sep: string): {
    filas: string[][];
    ambiguas: Ambigua[];
} {
    const filas = crudas.map(f => f.map(v => (HUECO.test(v.trim()) ? "" : v.trim())));
    const ancho = Math.max(...filas.map(f => f.length));
    const cols: {
        j: number;
        desde: number;
        valores: string[];
    }[] = [];
    for (let j = 0; j < ancho; j++) {
        const desde = claseNumero(filas[0][j] ?? "") === "texto" ? 1 : 0;
        const valores = filas.slice(desde).map(f => f[j] ?? ""), llenas = valores.filter(v => v !== "");
        if (llenas.length && llenas.every(v => claseNumero(v) !== "texto"))
            cols.push({ j, desde, valores });
    }
    const seguras = new Set(cols.map(c => columnaCanonica(c.valores, null, sep).lectura).filter((l): l is Lectura & {
        decimal: Decimal;
    } => l.seguridad === "cierta" && l.decimal !== null).map(l => l.decimal));
    const resto = seguras.size === 1 ? [...seguras][0] : null;
    const ambiguas: Ambigua[] = [], leidas = new Set(cols.map(c => c.j));
    const out = filas.map((f, i) => f.map((v, j) => (leidas.has(j) && (i > 0 || claseNumero(v) !== "texto") ? v : normalizarCelda(v))));
    for (const c of cols) {
        const { valores, lectura } = columnaCanonica(c.valores, resto, sep);
        valores.forEach((v, i) => { if (c.j < out[i + c.desde].length)
            out[i + c.desde][c.j] = v; });
        if (lectura.seguridad !== "dudosa")
            continue;
        const celda = c.valores.find(v => claseNumero(v).startsWith("duda"))!;
        ambiguas.push({ columna: c.j, celda, valor: Number(aCanonico(celda, lectura.decimal)) });
    }
    return { filas: out, ambiguas };
}
export function leerDataset(texto: string, maxFilas = MAX_FILAS_DATASET): Dataset | null {
    const { filas: todas, ambiguas } = leerCeldas(texto);
    if (todas.length < 2)
        return null;
    const ancho = todas[0].length;
    if (ancho < 2)
        return null;
    const primera = todas[0], segunda = todas[1] ?? [];
    const cabecera = primera.some((v, j) => !esNumero(v) && (esNumero(segunda[j] ?? "") || primera.every(x => !esNumero(x))));
    const columnas = cabecera ? primera.map((c, j) => c || `c${j + 1}`) : primera.map((_, j) => `c${j + 1}`);
    const datos = cabecera ? todas.slice(1) : todas;
    const completas = datos.filter(f => f.length === ancho), filas = completas.slice(0, maxFilas);
    if (filas.length < 2)
        return null;
    const numericas = columnas.map((_, j) => j).filter(j => { const llenas = filas.map(f => f[j]).filter(v => v.trim() !== ""); return llenas.length > 0 && llenas.every(esNumero); });
    const descartadas = datos.length - completas.length, recortadas = completas.length - filas.length;
    return { columnas, filas, numericas, ...(ambiguas.length ? { ambiguas } : {}), ...(descartadas ? { descartadas } : {}), ...(recortadas ? { recortadas } : {}) };
}
export function filasCompletas(ds: Dataset, numericas: readonly number[], noVacias: readonly number[] = []): string[][] {
    return ds.filas.filter(f => numericas.every(j => esNumero(f[j] ?? "")) && noVacias.every(j => (f[j] ?? "") !== ""));
}
export function puntosDe(ds: Dataset, cx: number, cy: number, max = MAX_FILAS_DATASET): [
    number,
    number
][] {
    const out: [
        number,
        number
    ][] = [];
    for (const f of ds.filas) {
        const x = num(f[cx] ?? ""), y = num(f[cy] ?? "");
        if (Number.isFinite(x) && Number.isFinite(y))
            out.push([x, y]);
        if (out.length >= max)
            break;
    }
    return out;
}
export function aCsv(columnas: readonly string[], filas: readonly (readonly (string | number)[])[]): string {
    const celda = (v: string | number) => { const t = String(v); return /[",\n]/.test(t) ? `"${t.replace(/"/g, "\"\"")}"` : t; };
    return [columnas, ...filas].map(f => f.map(celda).join(",")).join("\n");
}
export function columnasXY(ds: Dataset): [
    number,
    number
] | null {
    return ds.numericas.length >= 2 ? [ds.numericas[0], ds.numericas[ds.numericas.length - 1]] : null;
}
