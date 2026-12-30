export interface Sentencia {
    sql: string;
    start: number;
    convertida?: true;
}
const FILAS_POR_INSERT = 500;
export const ERROR_COPY = "COPY \u2026 FROM STDIN is not supported here unless it is the plain text format written by pg_dump, ending with a \"\\.\" line. Use INSERT, or dump with pg_dump --inserts.";
export function finLiteral(t: string, i: number, mysql = false): number {
    const c = t[i], d = t[i + 1];
    if (c === "'" || c === "\"") {
        const escapa = c === "'" && (mysql || (/[eE]/.test(t[i - 1] ?? "") && !/[\w$]/.test(t[i - 2] ?? "")));
        let j = i + 1;
        while (j < t.length) {
            if (escapa && t[j] === "\\") {
                j += 2;
                continue;
            }
            if (t[j] === c) {
                if (t[j + 1] !== c)
                    return j + 1;
                j += 2;
                continue;
            }
            j++;
        }
        return t.length;
    }
    if ((c === "-" && d === "-") || (mysql && c === "#")) {
        const j = t.indexOf("\n", i);
        return j < 0 ? t.length : j;
    }
    if (c === "/" && d === "*") {
        if (mysql) {
            const j = t.indexOf("*/", i + 2);
            return j < 0 ? t.length : j + 2;
        }
        const re = /\/\*|\*\//g;
        re.lastIndex = i;
        for (let prof = 0, m; (m = re.exec(t));) {
            prof += m[0] === "/*" ? 1 : -1;
            if (!prof)
                return re.lastIndex;
        }
        return t.length;
    }
    if (c === "$" && !/[\w$]/.test(t[i - 1] ?? "")) {
        const re = /\$(?:[A-Za-z_]\w*)?\$/y;
        re.lastIndex = i;
        const tag = re.exec(t)?.[0];
        if (tag) {
            const j = t.indexOf(tag, i + tag.length);
            return j < 0 ? t.length : j + tag.length;
        }
    }
    return -1;
}
const esComentario = (t: string, i: number) => t[i] === "-" || t[i] === "#" || t[i] === "/";
export function trocear(t: string, mysql = false): Sentencia[] { return analizar(t, mysql).sentencias; }
function analizar(t: string, mysql: boolean): {
    sentencias: Sentencia[];
    psql: boolean;
} {
    let psql = false;
    const out: Sentencia[] = [];
    let desde = 0, codigo = false;
    let i = 0;
    const cerrar = (hasta: number) => {
        if (codigo) {
            const raw = t.slice(desde, hasta);
            out.push({ sql: raw.trim(), start: desde + raw.length - raw.trimStart().length });
        }
        codigo = false;
    };
    while (i < t.length) {
        const fin = finLiteral(t, i, mysql);
        if (fin >= 0) {
            if (!esComentario(t, i))
                codigo = true;
            i = fin;
            continue;
        }
        const c = t[i];
        if (c === "\\" && !codigo && !mysql) {
            const nl = t.indexOf("\n", i);
            i = desde = nl < 0 ? t.length : nl + 1;
            psql = true;
            continue;
        }
        if (c !== ";") {
            if (!codigo && !/\s/.test(c))
                codigo = true;
            i++;
            continue;
        }
        const antes = out.length;
        cerrar(i);
        i = desde = i + 1;
        if (mysql || out.length === antes)
            continue;
        const ultima = out[out.length - 1];
        const copy = leerCopy(ultima.sql);
        if (!copy)
            continue;
        const datos = datosCopy(t, i);
        if (!datos || !copy.texto)
            continue;
        out.pop();
        psql = true;
        const sql = aInserts(copy, datos.lineas);
        if (sql)
            out.push({ sql, start: ultima.start, convertida: true });
        i = desde = datos.fin;
    }
    cerrar(t.length);
    return { sentencias: out, psql };
}
interface Copy {
    tabla: string;
    columnas: string | null;
    texto: boolean;
}
function leerCopy(sql: string): Copy | null {
    if (!/\bcopy\b/i.test(sql) || !/\bstdin\b/i.test(sql))
        return null;
    let i = 0;
    while (i < sql.length && (/\s/.test(sql[i]) || (esComentario(sql, i) && finLiteral(sql, i) >= 0))) {
        i = /\s/.test(sql[i]) ? i + 1 : finLiteral(sql, i);
    }
    const m = /^COPY\s+(?:BINARY\s+)?((?:"(?:[^"]|"")*"|[^\s("])+)\s*(?:\(((?:"(?:[^"]|"")*"|[^)"])*)\))?\s*FROM\s+STDIN\b([\s\S]*)$/i.exec(sql.slice(i));
    if (!m)
        return null;
    const opciones = m[3].trim();
    return {
        tabla: m[1],
        columnas: m[2] ?? null,
        texto: !/^COPY\s+BINARY\s/i.test(sql.slice(i)) && /^(WITH)?\s*(\(\s*FORMAT\s+'?text'?\s*\))?$/i.test(opciones),
    };
}
function datosCopy(t: string, i: number): {
    lineas: string[];
    fin: number;
} | null {
    const nl = t.indexOf("\n", i);
    if (nl < 0 || t.slice(i, nl).trim())
        return null;
    const re = /^\\\.[ \t]*\r?$/gm;
    re.lastIndex = nl + 1;
    const m = re.exec(t);
    if (!m)
        return null;
    const bruto = t.slice(nl + 1, m.index);
    const lineas = bruto ? bruto.replace(/\r?\n$/, "").split(/\r?\n/) : [];
    return { lineas, fin: m.index + m[0].length };
}
const ESCAPES: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t", v: "\v" };
function campo(v: string): string {
    if (v === "\\N")
        return "NULL";
    const s = v.includes("\\")
        ? v.replace(/\\(?:x([0-9a-fA-F]{1,2})|([0-7]{1,3})|([\s\S]))/g, (_, hex?: string, oct?: string, c?: string) => hex ? String.fromCharCode(parseInt(hex, 16)) : oct ? String.fromCharCode(parseInt(oct, 8) & 255) : ESCAPES[c!] ?? c!)
        : v;
    return `'${s.replace(/'/g, "''")}'`;
}
function aInserts(c: Copy, lineas: string[]): string {
    if (!lineas.length)
        return "";
    if (c.columnas !== null && !c.columnas.trim())
        return lineas.map(() => `INSERT INTO ${c.tabla} DEFAULT VALUES`).join(";\n");
    const cab = `INSERT INTO ${c.tabla}${c.columnas === null ? "" : ` (${c.columnas.trim()})`} OVERRIDING SYSTEM VALUE VALUES\n`;
    const partes: string[] = [];
    for (let i = 0; i < lineas.length; i += FILAS_POR_INSERT) {
        partes.push(cab + lineas.slice(i, i + FILAS_POR_INSERT).map(l => `(${l.split("\t").map(campo).join(", ")})`).join(",\n"));
    }
    return partes.join(";\n");
}
export function esCopyStdin(sql: string): boolean {
    if (!/copy/i.test(sql) || !/std(in|out)/i.test(sql))
        return false;
    return trocear(sql).some(s => {
        if (s.convertida)
            return false;
        const c = soloCodigo(s.sql);
        return /^\s*COPY\b/i.test(c) && /\bFROM\s+STD(IN|OUT)\b/i.test(c);
    });
}
function soloCodigo(sql: string): string {
    let out = "", prof = 0;
    for (let i = 0; i < sql.length;) {
        const fin = finLiteral(sql, i);
        if (fin >= 0) {
            if (!prof)
                out += esComentario(sql, i) ? " " : " ? ";
            i = fin;
            continue;
        }
        if (sql[i] === "(") {
            prof++;
            out += " ";
        }
        else if (sql[i] === ")")
            prof = Math.max(0, prof - 1);
        else if (!prof)
            out += sql[i];
        i++;
    }
    return out;
}
export function esPgDump(t: string): boolean {
    return /^SELECT pg_catalog\.set_config\('search_path', '', false\);/m.test(t);
}
export const TRAS_PGDUMP = "RESET ALL";
export function esCambioDeDueno(sql: string): boolean {
    return /^(?:\s|--[^\n]*(?:\n|$))*ALTER\s[^;]*\sOWNER\s+TO\s+(?:"(?:[^"]|"")*"|[\w$]+)\s*$/i.test(sql);
}
export function sentenciasPostgres(t: string): Sentencia[] {
    const todas = trocear(t);
    return esPgDump(t) ? todas.filter(s => !esCambioDeDueno(s.sql)) : todas;
}
export function volcadoAPostgres(t: string): string {
    const dump = esPgDump(t);
    if (!dump && !/^\s*\\/m.test(t) && !(/\bcopy\b/i.test(t) && /\bstdin\b/i.test(t)))
        return t;
    if (!dump && !analizar(t, false).psql)
        return t;
    return sentenciasPostgres(t).map(x => x.sql + ";").join("\n") + (dump ? `\n${TRAS_PGDUMP};` : "");
}
const ESC_MYSQL: Record<string, string> = { "0": "", b: "\b", n: "\n", r: "\r", t: "\t", Z: "\u001A", "%": "\\%", _: "\\_" };
export function literalMysql(lit: string): string {
    if (lit[0] !== "'" || !lit.includes("\\"))
        return lit;
    const cerrada = lit.length > 1 && lit.endsWith("'");
    const dentro = lit.slice(1, cerrada ? -1 : undefined);
    return "'" + dentro.replace(/\\([\s\S])/g, (_, c: string) => c === "'" ? "''" : ESC_MYSQL[c] ?? c) + (cerrada ? "'" : "");
}
