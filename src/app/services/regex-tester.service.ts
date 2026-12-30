export interface RegexCapture {
    name: string;
    value: string | undefined;
    index: number | undefined;
    named: boolean;
}
export interface RegexMatch {
    index: number;
    value: string;
    captures: RegexCapture[];
}
export interface RegexResult {
    matches: RegexMatch[];
    isValid: boolean;
    errorMsg: string | null;
}
export interface ReplaceResult {
    output: string;
    isValid: boolean;
    errorMsg: string | null;
}
export interface ExplainToken {
    raw: string;
    kind: string;
    depth: number;
    data?: Record<string, unknown>;
}
const FLAG_CHARS = "gimsuvy";
export const sanitizeFlags = (flags: string, forceGlobal = true): string => {
    const f = [...new Set(((forceGlobal ? "g" : "") + (flags || "").replace(new RegExp(`[^${FLAG_CHARS}]`, "g"), "")).split(""))].join("");
    return f.includes("v") ? f.replace("u", "") : f;
};
export type SintaxisRegex = "js" | "re2";
export interface RegexLibraryEntry {
    id: string;
    pattern: string;
    flags: string;
    sample: string;
}
export const REGEX_LIBRARY: readonly RegexLibraryEntry[] = [
    { id: "email", pattern: "(?<![\\w.+-])[\\w.+-]+@[\\w-]+(?:\\.[\\w-]+)+", flags: "gi", sample: "contacto: ana.perez@empresa.com y soporte+info@sub.dominio.es (no vale @mal)" },
    { id: "url", pattern: "https?://(?:[^\\s<>\"'\u00AB\u00BB()]|\\([^\\s<>\"'\u00AB\u00BB()]*\\))+(?<![.,;:!?\\]])", flags: "gi", sample: "Mira https://jarroba.com/tools, y (http://ej.com/a?b=1), pero no ftp://x" },
    { id: "ipv4", pattern: "(?<![\\d.])(?:(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)\\.){3}(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)(?!\\.?\\d)", flags: "g", sample: "servidor 192.168.1.10, gateway 10.0.0.1, dns 8.8.8.8 (no vale 999.1.1.1)" },
    { id: "date", pattern: "(?<!\\d)\\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\\d|3[01])(?!\\d)", flags: "g", sample: "del 2026-07-17 al 2026-08-01 (formato malo: 17/07/2026; mes 13: 2026-13-01)" },
    { id: "time", pattern: "\\b([01]?\\d|2[0-3]):[0-5]\\d\\b", flags: "g", sample: "reuni\u00F3n a las 9:30, comida 14:00, cierre 23:59" },
    { id: "phone", pattern: "(?<!\\w)(?:(?:\\+|00)34[ .-]?)?[6-9]\\d{2}(?:(?:[ .-]?\\d{2}){3}|(?:[ .-]?\\d{3}){2})(?!\\d)", flags: "g", sample: "llama al 612 34 56 78 o al +34 911223344, fijo 987-654-321" },
    { id: "dni", pattern: "\\b(?:\\d{2}\\.?\\d{3}\\.?\\d{3}|[XYZ]-?\\d{7})-?[A-HJ-NP-TV-Z]\\b", flags: "gi", sample: "DNI 12345678Z o 12.345.678-Z, NIE X1234567L (mal: 1234A)" },
    { id: "hex", pattern: "(?<![&\\w])#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\\b", flags: "gi", sample: "fondo #fff, texto #1a2b3c, borde #ABCDEF, sombra #00000080" },
    { id: "uuid", pattern: "\\b[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\\b", flags: "gi", sample: "id 550e8400-e29b-41d4-a716-446655440000 fin" },
    { id: "number", pattern: "(?<![\\w.,])-?(?:\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:[.,]\\d+)?(?:e[+-]?\\d+)?)(?!\\d|[.,]\\d)", flags: "gi", sample: "precios: 12, 3.5, -0,99, 1.234.567,89 y 1000000" },
];
type SetItem = {
    from: string;
    to?: string;
} | {
    cls: string;
};
type Node = {
    t: "lit";
    ch: string;
    raw: string;
} | {
    t: "any";
    raw: string;
} | {
    t: "class";
    c: string;
    raw: string;
} | {
    t: "set";
    neg: boolean;
    items: SetItem[];
    raw: string;
    crudo?: string;
} | {
    t: "group";
    kind: string;
    name?: string;
    num?: number;
    alts: Node[][];
    raw: string;
} | {
    t: "anchor";
    a: string;
    raw: string;
} | {
    t: "backref";
    ref: string;
    raw: string;
} | {
    t: "esc";
    ch: string;
    raw: string;
    sinU?: boolean;
} | {
    t: "uprop";
    neg: boolean;
    prop: string;
    raw: string;
} | {
    t: "mod";
    flags: string;
    raw: string;
} | {
    t: "quant";
    min: number;
    max: number;
    lazy: boolean;
    child: Node;
    raw: string;
};
const NOMBRE_JS = /^\?<([\p{ID_Start}$_][\p{ID_Continue}$\u200c\u200d]*)>/u;
const NOMBRE_RE2 = /^\?P?<(\w+)>/;
const POSIX: Record<string, string> = {
    alnum: "A-Za-z0-9",
    alpha: "A-Za-z",
    ascii: "\\x00-\\x7f",
    blank: " \\t",
    cntrl: "\\x00-\\x1f\\x7f",
    digit: "0-9",
    graph: "!-~",
    lower: "a-z",
    print: " -~",
    punct: "!-\\/:-@\\[-`{-~",
    space: "\\t-\\r ",
    upper: "A-Z",
    word: "\\w",
    xdigit: "0-9A-Fa-f",
};
class Parser {
    private i = 0;
    private groupNum = 0;
    private readonly unicode: boolean;
    private readonly v: boolean;
    private readonly re2: boolean;
    private readonly grupos: number;
    private readonly conNombres: boolean;
    constructor(private readonly s: string, flags = "", sintaxis: SintaxisRegex = "js") {
        this.re2 = sintaxis === "re2";
        this.v = !this.re2 && flags.includes("v");
        this.unicode = this.re2 || this.v || flags.includes("u");
        const limpio = s.replace(/\\[^]/g, "").replace(/\[[^\]]*\]/g, "");
        this.grupos = (limpio.match(/\((?!\?)|\(\?P?<(?![=!])/g) ?? []).length;
        this.conNombres = /\(\?<(?![=!])/.test(limpio);
    }
    parse(): Node[][] { const alts = this.parseAlternation(); return alts; }
    private parseAlternation(): Node[][] {
        const alts: Node[][] = [this.parseSequence()];
        while (this.s[this.i] === "|") {
            this.i++;
            alts.push(this.parseSequence());
        }
        return alts;
    }
    private parseSequence(): Node[] {
        const out: Node[] = [];
        while (this.i < this.s.length && this.s[this.i] !== "|" && this.s[this.i] !== ")") {
            if (this.re2 && this.s.startsWith("\\Q", this.i)) {
                this.literalQE(out);
                continue;
            }
            const atom = this.parseAtom();
            if (!atom)
                break;
            out.push(this.maybeQuant(atom));
        }
        return out;
    }
    private literalQE(out: Node[]): void {
        const fin = this.s.indexOf("\\E", this.i + 2);
        const chars = [...this.s.slice(this.i + 2, fin < 0 ? undefined : fin)];
        this.i = fin < 0 ? this.s.length : fin + 2;
        chars.forEach((ch, k) => {
            const ultimo = k === chars.length - 1;
            const lit: Node = { t: "lit", ch, raw: (k ? "" : "\\Q") + ch + (ultimo && fin >= 0 ? "\\E" : "") };
            out.push(ultimo ? this.maybeQuant(lit) : lit);
        });
    }
    private maybeQuant(child: Node): Node {
        const start = this.i;
        const c = this.s[this.i];
        let min: number | null = null, max = Infinity;
        if (c === "*") {
            min = 0;
            this.i++;
        }
        else if (c === "+") {
            min = 1;
            this.i++;
        }
        else if (c === "?") {
            min = 0;
            max = 1;
            this.i++;
        }
        else if (c === "{") {
            const m = /^\{(\d+)(,(\d*)?)?\}/.exec(this.s.slice(this.i));
            if (m) {
                min = +m[1];
                max = m[2] === undefined ? +m[1] : (m[3] === "" || m[3] === undefined ? Infinity : +m[3]);
                this.i += m[0].length;
            }
        }
        if (min === null)
            return child;
        let lazy = false;
        if (this.s[this.i] === "?") {
            lazy = true;
            this.i++;
        }
        return { t: "quant", min, max, lazy, child, raw: this.s.slice(start, this.i) };
    }
    private caracter(): string {
        const ch = this.unicode ? String.fromCodePoint(this.s.codePointAt(this.i)!) : this.s[this.i];
        this.i += ch.length;
        return ch;
    }
    private parseAtom(): Node | null {
        const c = this.s[this.i];
        if (c === "(")
            return this.parseGroup();
        if (c === "[")
            return this.v ? this.parseSetV() : this.parseSet();
        if (c === "^" || c === "$") {
            this.i++;
            return { t: "anchor", a: c === "^" ? "start" : "end", raw: c };
        }
        if (c === ".") {
            this.i++;
            return { t: "any", raw: "." };
        }
        if (c === "\\")
            return this.parseEscape();
        const ch = this.caracter();
        return { t: "lit", ch, raw: ch };
    }
    private parseGroup(): Node {
        const st = this.i;
        this.i++;
        let kind = "cap", name: string | undefined, num: number | undefined;
        if (this.s[this.i] === "?") {
            const rest = this.s.slice(this.i);
            let m: RegExpExecArray | null;
            if ((m = (this.re2 ? NOMBRE_RE2 : NOMBRE_JS).exec(rest))) {
                kind = "named";
                name = m[1];
                this.i += m[0].length;
                num = ++this.groupNum;
            }
            else if (rest.startsWith("?:")) {
                kind = "ncap";
                this.i += 2;
            }
            else if (rest.startsWith("?=")) {
                kind = "la";
                this.i += 2;
            }
            else if (rest.startsWith("?!")) {
                kind = "nla";
                this.i += 2;
            }
            else if (rest.startsWith("?<=")) {
                kind = "lb";
                this.i += 3;
            }
            else if (rest.startsWith("?<!")) {
                kind = "nlb";
                this.i += 3;
            }
            else if ((m = /^\?([a-zA-Z]*(?:-[a-zA-Z]*)?):/.exec(rest))) {
                kind = "mod";
                name = m[1];
                this.i += m[0].length;
            }
            else if (this.re2 && (m = /^\?([a-zA-Z]*(?:-[a-zA-Z]*)?)\)/.exec(rest))) {
                this.i += m[0].length;
                return { t: "mod", flags: m[1], raw: this.s.slice(st, this.i) };
            }
            else {
                this.i++;
            }
        }
        else {
            num = ++this.groupNum;
        }
        const alts = this.parseAlternation();
        if (this.s[this.i] === ")")
            this.i++;
        return { t: "group", kind, name, num, alts, raw: this.s.slice(st, this.i) };
    }
    private parseSet(): Node {
        const st = this.i;
        this.i++;
        let neg = false;
        if (this.s[this.i] === "^") {
            neg = true;
            this.i++;
        }
        const items: SetItem[] = [];
        let primero = true;
        while (this.i < this.s.length && (this.s[this.i] !== "]" || (this.re2 && primero))) {
            primero = false;
            const clase = this.claseEnConjunto();
            if (clase) {
                items.push({ cls: clase });
                continue;
            }
            const ch = this.caracterDeConjunto();
            if (this.s[this.i] === "-" && this.s[this.i + 1] !== "]" && this.i + 1 < this.s.length) {
                this.i++;
                const fin = this.claseEnConjunto();
                if (fin)
                    items.push({ from: ch }, { from: "-" }, { cls: fin });
                else
                    items.push({ from: ch, to: this.caracterDeConjunto() });
            }
            else
                items.push({ from: ch });
        }
        if (this.s[this.i] === "]")
            this.i++;
        return { t: "set", neg, items, raw: this.s.slice(st, this.i) };
    }
    private claseEnConjunto(): string | null {
        const rest = this.s.slice(this.i);
        const m = /^\\[dDwWsS]/.exec(rest)
            ?? (this.unicode ? /^\\[pP]\{[^}]+\}/.exec(rest) : null)
            ?? (this.re2 ? /^\\[pP][A-Z]|^\[:\^?[a-z]+:\]/.exec(rest) : null);
        if (!m)
            return null;
        this.i += m[0].length;
        return m[0];
    }
    private caracterDeConjunto(): string {
        if (this.s[this.i] !== "\\")
            return this.caracter();
        this.i++;
        if (this.i >= this.s.length)
            return "\\";
        if (this.s[this.i] === "b" && !this.re2) {
            this.i++;
            return "\b";
        }
        return this.escapado();
    }
    private parseSetV(): Node {
        const st = this.i;
        let nivel = 0, j = st, compuesto = false;
        for (; j < this.s.length; j++) {
            if (this.s[j] === "\\") {
                if (this.s[j + 1] === "q")
                    compuesto = true;
                j++;
            }
            else if (this.s[j] === "[") {
                if (++nivel > 1)
                    compuesto = true;
            }
            else if (this.s[j] === "]") {
                if (--nivel === 0) {
                    j++;
                    break;
                }
            }
            else if (this.s.startsWith("--", j) || this.s.startsWith("&&", j))
                compuesto = true;
        }
        if (!compuesto)
            return this.parseSet();
        this.i = j;
        const raw = this.s.slice(st, j), neg = raw[1] === "^";
        return { t: "set", neg, items: [], raw, crudo: raw.slice(neg ? 2 : 1, -1) };
    }
    private parseEscape(): Node {
        const st = this.i;
        this.i++;
        const c = this.s[this.i], rest = this.s.slice(this.i);
        const raw = () => this.s.slice(st, this.i);
        if (c === undefined)
            return { t: "lit", ch: "\\", raw: "\\" };
        if ("dDwWsS".includes(c)) {
            this.i++;
            return { t: "class", c, raw: "\\" + c };
        }
        if (c === "b") {
            this.i++;
            return { t: "anchor", a: "wb", raw: "\\b" };
        }
        if (c === "B") {
            this.i++;
            return { t: "anchor", a: "nwb", raw: "\\B" };
        }
        if (this.re2 && c === "A") {
            this.i++;
            return { t: "anchor", a: "text-start", raw: "\\A" };
        }
        if (this.re2 && c === "z") {
            this.i++;
            return { t: "anchor", a: "text-end", raw: "\\z" };
        }
        let m: RegExpExecArray | null;
        if (!this.re2) {
            if ((m = /^[1-9]\d*/.exec(rest)) && (this.unicode || +m[0] <= this.grupos)) {
                this.i += m[0].length;
                return { t: "backref", ref: m[0], raw: raw() };
            }
            if ((this.unicode || this.conNombres) && (m = /^k<([^>]+)>/.exec(rest))) {
                this.i += m[0].length;
                return { t: "backref", ref: m[1], raw: raw() };
            }
        }
        if (c === "p" || c === "P") {
            if (this.unicode && (m = /^[pP](?:\{(\^?)([^}]+)\}|([A-Z]))/.exec(rest)) && (this.re2 || m[2])) {
                this.i += m[0].length;
                return { t: "uprop", neg: (c === "P") !== (m[1] === "^" && this.re2), prop: m[2] ?? m[3], raw: raw() };
            }
            if (!this.unicode && /^[pP]\{[^}\d][^}]*\}/.test(rest)) {
                this.i++;
                return { t: "esc", ch: c, raw: raw(), sinU: true };
            }
        }
        if (c === "u" && !this.unicode && /^u\{[0-9a-fA-F]+\}/.test(rest)) {
            this.i++;
            return { t: "esc", ch: c, raw: raw(), sinU: true };
        }
        const ch = this.escapado();
        return { t: "esc", ch, raw: raw() };
    }
    private escapado(): string {
        const rest = this.s.slice(this.i);
        let m: RegExpExecArray | null;
        const codigo = (n: number) => { this.i += m![0].length; return n <= 1114111 ? String.fromCodePoint(n) : "\uFFFD"; };
        if ((m = /^x([0-9a-fA-F]{2})/.exec(rest)))
            return codigo(parseInt(m[1], 16));
        if (this.re2 && (m = /^x\{([0-9a-fA-F]+)\}/.exec(rest)))
            return codigo(parseInt(m[1], 16));
        if (!this.re2) {
            if (this.unicode && (m = /^u\{([0-9a-fA-F]+)\}/.exec(rest)))
                return codigo(parseInt(m[1], 16));
            if (this.unicode && (m = /^u([dD][89abAB][0-9a-fA-F]{2})\\u([dD][c-fC-F][0-9a-fA-F]{2})/.exec(rest))) {
                this.i += m[0].length;
                return String.fromCharCode(parseInt(m[1], 16), parseInt(m[2], 16));
            }
            if ((m = /^u([0-9a-fA-F]{4})/.exec(rest))) {
                this.i += 5;
                return String.fromCharCode(parseInt(m[1], 16));
            }
            if ((m = /^c([a-zA-Z])/.exec(rest)))
                return codigo(m[1].charCodeAt(0) % 32);
        }
        if ((m = /^(?:[0-3][0-7]{0,2}|[4-7][0-7]?)/.exec(rest)))
            return codigo(parseInt(m[0], 8));
        const ch = this.caracter();
        const map: Record<string, string> = { n: "\n", r: "\r", t: "\t", f: "\f", v: "\v", ...(this.re2 ? { a: "\u0007" } : {}) };
        return map[ch] ?? ch;
    }
}
function safeParse(pattern: string, flags = "", sintaxis: SintaxisRegex = "js"): Node[][] | null {
    try {
        return new Parser(pattern, flags, sintaxis).parse();
    }
    catch {
        return null;
    }
}
export class RegexTesterService {
    groupNames(pattern: string, sintaxis: SintaxisRegex = "js"): (string | undefined)[] {
        const out: (string | undefined)[] = [];
        const ast = safeParse(pattern, "", sintaxis);
        if (!ast)
            return out;
        const walk = (nodes: Node[]) => { for (const n of nodes)
            walkNode(n); };
        const walkNode = (n: Node) => {
            if (n.t === "group") {
                if (n.num)
                    out[n.num] = n.name;
                for (const a of n.alts)
                    walk(a);
            }
            else if (n.t === "quant")
                walkNode(n.child);
        };
        for (const a of ast)
            walk(a);
        return out;
    }
    test(pattern: string, flags: string, text: string): RegexResult | null {
        if (!pattern)
            return null;
        const base = sanitizeFlags(flags);
        const names = this.groupNames(pattern);
        let regex: RegExp;
        try {
            regex = new RegExp(pattern, base + "d");
        }
        catch {
            try {
                regex = new RegExp(pattern, base);
            }
            catch (e) {
                return { matches: [], isValid: false, errorMsg: (e as Error).message };
            }
        }
        try {
            const matches: RegexMatch[] = [];
            for (const m of (text || "").matchAll(regex)) {
                const captures: RegexCapture[] = [];
                const ind = (m as RegExpMatchArray & {
                    indices?: (number[] | undefined)[];
                }).indices;
                for (let g = 1; g < m.length; g++) {
                    captures.push({ name: names[g] ?? String(g), value: m[g], index: ind?.[g]?.[0], named: !!names[g] });
                }
                matches.push({ index: m.index!, value: m[0], captures });
            }
            return { matches, isValid: true, errorMsg: null };
        }
        catch (e) {
            return { matches: [], isValid: false, errorMsg: (e as Error).message };
        }
    }
    replace(pattern: string, flags: string, text: string, replacement: string): ReplaceResult {
        if (!pattern)
            return { output: text, isValid: true, errorMsg: null };
        try {
            const regex = new RegExp(pattern, sanitizeFlags(flags));
            return { output: (text || "").replace(regex, replacement), isValid: true, errorMsg: null };
        }
        catch (e) {
            return { output: "", isValid: false, errorMsg: (e as Error).message };
        }
    }
    explain(pattern: string, flags = "", sintaxis: SintaxisRegex = "js"): ExplainToken[] {
        if (!pattern)
            return [];
        if (sintaxis === "js") {
            try {
                new RegExp(pattern, sanitizeFlags(flags, false));
            }
            catch {
                return [];
            }
        }
        const ast = safeParse(pattern, sanitizeFlags(flags, false), sintaxis);
        if (!ast)
            return [];
        const out: ExplainToken[] = [];
        let conSalto = flags.includes("s");
        const poner = (f: string) => { const [si, no = ""] = f.split("-"); if (no.includes("s"))
            conSalto = false;
        else if (si.includes("s"))
            conSalto = true; };
        const walkAlts = (alts: Node[][], depth: number) => {
            alts.forEach((seq, ai) => {
                if (ai > 0)
                    out.push({ raw: "|", kind: "alt", depth });
                for (const n of seq)
                    walk(n, depth);
            });
        };
        const walk = (n: Node, depth: number) => {
            switch (n.t) {
                case "lit": {
                    const last = out[out.length - 1];
                    if (last && last.kind === "lit" && last.depth === depth) {
                        last.raw += n.raw;
                        (last.data as {
                            text: string;
                        }).text += n.ch;
                    }
                    else
                        out.push({ raw: n.raw, kind: "lit", depth, data: { text: n.ch } });
                    break;
                }
                case "esc":
                    out.push({ raw: n.raw, kind: "esc", depth, data: { ch: n.ch, ...(n.sinU ? { sinU: true } : {}) } });
                    break;
                case "mod":
                    poner(n.flags);
                    out.push({ raw: n.raw, kind: "mod", depth, data: { flags: n.flags } });
                    break;
                case "any":
                    out.push({ raw: n.raw, kind: "any", depth, ...(conSalto ? { data: { salto: true } } : {}) });
                    break;
                case "class":
                    out.push({ raw: n.raw, kind: "class", depth, data: { c: n.c } });
                    break;
                case "anchor":
                    out.push({ raw: n.raw, kind: "anchor", depth, data: { a: n.a } });
                    break;
                case "backref":
                    out.push({ raw: n.raw, kind: "backref", depth, data: { ref: n.ref } });
                    break;
                case "uprop":
                    out.push({ raw: n.raw, kind: "uprop", depth, data: { neg: n.neg, prop: n.prop } });
                    break;
                case "set":
                    out.push({ raw: n.raw, kind: "set", depth, data: { neg: n.neg, desc: n.crudo ?? describeSet(n.items) } });
                    break;
                case "group": {
                    out.push({ raw: groupOpenRaw(n.kind, n.name, sintaxis === "re2" && n.raw.startsWith("(?P<")), kind: "group-open", depth, data: { gkind: n.kind, name: n.name, num: n.num } });
                    const antes = conSalto;
                    if (n.kind === "mod")
                        poner(n.name ?? "");
                    walkAlts(n.alts, depth + 1);
                    conSalto = antes;
                    out.push({ raw: ")", kind: "group-close", depth });
                    break;
                }
                case "quant": {
                    walk(n.child, depth);
                    out.push({ raw: n.raw, kind: "quant", depth, data: { min: n.min, max: n.max === Infinity ? null : n.max, lazy: n.lazy } });
                    break;
                }
            }
        };
        walkAlts(ast, 0);
        return out;
    }
    generateCandidates(pattern: string, n = 60, flags = "", sintaxis: SintaxisRegex = "js"): string[] {
        const ast = safeParse(pattern, flags, sintaxis);
        if (!ast)
            return [];
        const out: string[] = [];
        for (let attempt = 0; attempt < n; attempt++) {
            const s = genAlts(ast, {});
            if (s != null)
                out.push(s);
        }
        return out;
    }
    verifyFlags(flags: string): string { return sanitizeFlags(flags, false).replace(/[gy]/g, ""); }
    generateExample(pattern: string, flags: string): string | null {
        let verifier: RegExp;
        try {
            verifier = new RegExp(pattern, this.verifyFlags(flags));
        }
        catch {
            return null;
        }
        return this.generateCandidates(pattern, 60, flags).find(s => verifier.test(s)) ?? null;
    }
}
function groupOpenRaw(kind: string, name?: string, conP = false): string {
    switch (kind) {
        case "ncap": return "(?:";
        case "named": return `(?${conP ? "P" : ""}<${name}>`;
        case "mod": return `(?${name}:`;
        case "la": return "(?=";
        case "nla": return "(?!";
        case "lb": return "(?<=";
        case "nlb": return "(?<!";
        default: return "(";
    }
}
function describeSet(items: SetItem[]): string {
    return items.map(it => "cls" in it ? it.cls : (it.to ? `${visible(it.from)}-${visible(it.to)}` : visible(it.from))).join(", ");
}
const VISIBLES: Record<string, string> = { "\n": "\\n", "\r": "\\r", "\t": "\\t", " ": "\u2423" };
export function visible(c: string): string {
    return VISIBLES[c] ?? (/^[\p{C}\p{Z}\p{M}]$/u.test(c) ? "U+" + c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0") : c);
}
const RI = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
const DIGIT = "0123456789", LOWER = "abcdefghijklmnopqrstuvwxyz", UPPER = LOWER.toUpperCase(), WORD = LOWER + UPPER + DIGIT + "_";
const PRINT = LOWER + UPPER + DIGIT + " ";
const muestras = new Map<string, readonly string[]>();
function muestra(clase: string, flags: string): readonly string[] {
    const clave = flags + clase, ya = muestras.get(clave);
    if (ya)
        return ya;
    const out: string[] = [];
    try {
        const re = new RegExp(`^${clase}$`, flags);
        for (let n = 32; n < 131072 && out.length < 24; n++) {
            if (n === 127)
                n = 161;
            if (n >= 55296 && n < 57344)
                continue;
            const ch = String.fromCodePoint(n);
            if (re.test(ch))
                out.push(ch);
        }
    }
    catch { }
    if (muestras.size > 100)
        muestras.clear();
    muestras.set(clave, out);
    return out;
}
function muestraProp(prop: string, neg: boolean): readonly string[] {
    const p = neg ? "P" : "p", directa = muestra(`\\${p}{${prop}}`, "u");
    return directa.length ? directa : muestra(`\\${p}{Script=${prop}}`, "u");
}
function genAlts(alts: Node[][], caps: Record<string, string>): string | null {
    const seq = pick(alts);
    let out = "";
    for (const n of seq) {
        const g = genNode(n, caps);
        if (g == null)
            return null;
        out += g;
    }
    return out;
}
function genNode(n: Node, caps: Record<string, string>): string | null {
    switch (n.t) {
        case "lit": return n.ch;
        case "esc": return n.ch;
        case "any": return pick([...LOWER + UPPER + DIGIT]);
        case "anchor": return "";
        case "mod": return "";
        case "class": return genClass(n.c);
        case "set": return genSet(n);
        case "uprop": return pick(muestraProp(n.prop, n.neg)) ?? null;
        case "backref": return caps[n.ref] ?? "";
        case "group": {
            if (n.kind === "la" || n.kind === "nla" || n.kind === "lb" || n.kind === "nlb")
                return "";
            const s = genAlts(n.alts, caps);
            if (s == null)
                return null;
            if (n.num) {
                caps[String(n.num)] = s;
                if (n.name)
                    caps[n.name] = s;
            }
            return s;
        }
        case "quant": {
            const max = n.max === Infinity ? n.min + 3 : Math.min(n.max, n.min + 4);
            const count = RI(n.min, Math.max(n.min, max));
            let out = "";
            for (let k = 0; k < count; k++) {
                const g = genNode(n.child, caps);
                if (g == null)
                    return null;
                out += g;
            }
            return out;
        }
    }
}
function genClass(c: string): string {
    switch (c) {
        case "d": return pick([...DIGIT]);
        case "w": return pick([...WORD]);
        case "s": return " ";
        case "D": return pick([...LOWER + UPPER]);
        case "W": return pick([..." -."]);
        case "S": return pick([...LOWER + DIGIT]);
        default: return "x";
    }
}
function genCls(cls: string): string | null {
    const px = /^\[:(\^?)([a-z]+):\]$/.exec(cls);
    if (px)
        return pick(muestra(`[${px[1]}${POSIX[px[2]] ?? ""}]`, "u")) ?? null;
    const up = /^\\([pP])\{?([^}]+)\}?$/.exec(cls);
    return up ? pick(muestraProp(up[2], up[1] === "P")) ?? null : genClass(cls[1]);
}
function genSet(n: {
    neg: boolean;
    items: SetItem[];
    crudo?: string;
    raw: string;
}): string | null {
    if (n.crudo != null)
        return pick(muestra(n.raw, "v")) ?? null;
    if (n.neg) {
        for (let k = 0; k < 30; k++) {
            const ch = pick([...PRINT]);
            if (!inSet(ch, n.items))
                return ch;
        }
        return "x";
    }
    if (!n.items.length)
        return null;
    const it = pick(n.items);
    if ("cls" in it)
        return genCls(it.cls);
    if (it.to)
        return String.fromCodePoint(RI(it.from.codePointAt(0)!, it.to.codePointAt(0)!));
    return it.from;
}
function inSet(ch: string, items: SetItem[]): boolean {
    const code = ch.codePointAt(0)!;
    return items.some(it => {
        if ("cls" in it) {
            const px = /^\[:(\^?)([a-z]+):\]$/.exec(it.cls);
            try {
                return new RegExp(px ? `[${px[1]}${POSIX[px[2]] ?? ""}]` : it.cls, "u").test(ch);
            }
            catch {
                return false;
            }
        }
        if (it.to)
            return code >= it.from.codePointAt(0)! && code <= it.to.codePointAt(0)!;
        return ch === it.from;
    });
}
