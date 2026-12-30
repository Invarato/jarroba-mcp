interface Nodo {
    type?: string;
    op?: string;
    fn?: unknown;
    name?: string;
    args?: Nodo[];
    content?: Nodo;
    evaluate?(scope?: Record<string, unknown>): unknown;
    filter?(f: (n: Nodo) => boolean): Nodo[];
}
export interface MathParse {
    parse(expr: string): unknown;
}
interface Poli {
    c: number[];
    m: number[];
}
interface Frac {
    n: Poli;
    d: Poli;
}
export const GRADO_MAX = 60;
const cte = (x: number): Poli => ({ c: [x], m: [Math.abs(x)] });
const UNO: Poli = cte(1);
const esUno = (p: Poli) => p.c.length === 1 && p.c[0] === 1;
function suma(a: Poli, b: Poli, signo: 1 | -1): Poli {
    const n = Math.max(a.c.length, b.c.length), c: number[] = [], m: number[] = [];
    for (let i = 0; i < n; i++) {
        c.push((a.c[i] ?? 0) + signo * (b.c[i] ?? 0));
        m.push((a.m[i] ?? 0) + (b.m[i] ?? 0));
    }
    return { c, m };
}
function por(a: Poli, b: Poli): Poli {
    if (esUno(a))
        return b;
    if (esUno(b))
        return a;
    const n = a.c.length + b.c.length - 1;
    if (n - 1 > GRADO_MAX)
        throw new Error("grado");
    const c = new Array<number>(n).fill(0), m = new Array<number>(n).fill(0);
    for (let i = 0; i < a.c.length; i++)
        for (let j = 0; j < b.c.length; j++) {
            c[i + j] += a.c[i] * b.c[j];
            m[i + j] += a.m[i] * b.m[j];
        }
    return { c, m };
}
function leer(n: Nodo, v: string): Frac {
    if (n.type === "ParenthesisNode" && n.content)
        return leer(n.content, v);
    const tieneV = n.filter!(x => x.type === "SymbolNode" && x.name === v).length > 0;
    if (!tieneV) {
        const x = n.evaluate!();
        if (typeof x !== "number" || !Number.isFinite(x))
            throw new Error("constante");
        return { n: cte(x), d: UNO };
    }
    if (n.type === "SymbolNode")
        return { n: { c: [0, 1], m: [0, 1] }, d: UNO };
    if (n.type !== "OperatorNode" || !n.args)
        throw new Error("no polinomio");
    const a = leer(n.args[0], v);
    if (n.args.length === 1) {
        if (n.op === "+")
            return a;
        if (n.op === "-")
            return { n: por(cte(-1), a.n), d: a.d };
        throw new Error("operador");
    }
    if (n.op === "^") {
        const e = leer(n.args[1], v);
        const k = e.n.c.length === 1 && esUno(e.d) ? e.n.c[0] : NaN;
        if (!Number.isInteger(k) || Math.abs(k) > GRADO_MAX)
            throw new Error("exponente");
        let r: Frac = { n: UNO, d: UNO };
        for (let i = 0; i < Math.abs(k); i++)
            r = { n: por(r.n, a.n), d: por(r.d, a.d) };
        return k < 0 ? { n: r.d, d: r.n } : r;
    }
    return n.args.slice(1).reduce<Frac>((x, arg) => {
        const y = leer(arg, v);
        if (n.op === "*")
            return { n: por(x.n, y.n), d: por(x.d, y.d) };
        if (n.op === "/")
            return { n: por(x.n, y.d), d: por(x.d, y.n) };
        if (n.op === "+" || n.op === "-") {
            const s = n.op === "+" ? 1 : -1;
            const igual = x.d.c.length === y.d.c.length && x.d.c.every((k, i) => k === y.d.c[i]);
            return igual ? { n: suma(x.n, y.n, s), d: x.d } : { n: suma(por(x.n, y.d), por(y.n, x.d), s), d: por(x.d, y.d) };
        }
        throw new Error("operador");
    }, a);
}
function limpio(p: Poli): number[] {
    const c = p.c.map((x, i) => (Math.abs(x) <= 1e-14 * p.m[i] ? 0 : x));
    while (c.length && c[c.length - 1] === 0)
        c.pop();
    return c;
}
export interface Racional {
    num: number[];
    den: number[];
}
export function racional(math: MathParse, expr: string, v: string): Racional | null {
    try {
        const f = leer(math.parse(expr) as Nodo, v);
        const num = limpio(f.n), den = limpio(f.d);
        if (!den.length || ![...num, ...den].every(Number.isFinite))
            return null;
        return { num, den };
    }
    catch {
        return null;
    }
}
export function anula(c: readonly number[], x: number): boolean {
    let y = 0, m = 0;
    for (let i = c.length - 1; i >= 0; i--) {
        y = y * x + c[i];
        m = m * Math.abs(x) + Math.abs(c[i]);
    }
    return Math.abs(y) <= 1e-9 * m;
}
const mcdN = (a: bigint, b: bigint): bigint => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b)
    [a, b] = [b, a % b]; return a; };
function primitivo(p: bigint[]): bigint[] {
    const q = [...p];
    while (q.length && q[q.length - 1] === 0n)
        q.pop();
    const g = q.reduce((a, b) => mcdN(a, b), 0n);
    return g > 1n ? q.map(x => x / g) : q;
}
function pseudo(a: bigint[], b: bigint[]): {
    q: bigint[];
    r: bigint[];
} {
    let r = [...a], q: bigint[] = new Array<bigint>(Math.max(0, a.length - b.length + 1)).fill(0n);
    const lb = b[b.length - 1];
    while (r.length >= b.length) {
        const lr = r[r.length - 1], k = r.length - b.length;
        r = r.map(x => x * lb);
        q = q.map(x => x * lb);
        q[k] += lr;
        for (let i = 0; i < b.length; i++)
            r[i + k] -= lr * b[i];
        while (r.length && r[r.length - 1] === 0n)
            r.pop();
    }
    return { q: primitivo(q), r: primitivo(r) };
}
function aEnteros(c: readonly number[]): bigint[] | null {
    for (const f of [1, 10, 100, 1000, 10000, 100000, 1000000]) {
        const e = c.map(x => Math.round(x * f));
        if (e.every((x, i) => Number.isSafeInteger(x) && Math.abs(x - c[i] * f) <= 1e-9 * Math.abs(x)))
            return e.map(BigInt);
    }
    return null;
}
export function sinRepetidas(c: readonly number[]): number[] | null {
    const p = aEnteros(c);
    if (!p || p.length < 3)
        return null;
    let a = primitivo(p), b = primitivo(p.slice(1).map((x, i) => x * BigInt(i + 1)));
    while (b.length > 1) {
        const r = pseudo(a, b).r;
        a = b;
        b = r;
    }
    if (b.length === 1 || a.length < 2)
        return null;
    const q = pseudo(primitivo(p), a).q.map(Number);
    return q.every(Number.isSafeInteger) ? q : null;
}
