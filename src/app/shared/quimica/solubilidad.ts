import { KW_25C, balanceCarga, fracciones, phExacto, type Disolucion, type SistemaAcido } from "./ph";
export type AnionSal = {
    tipo: "ion";
    ion: string;
    carga: number;
} | {
    tipo: "sistema";
    id: string;
    pKa: number[];
    carga0: number;
} | {
    tipo: "oh";
};
export interface Sal {
    pKs: number;
    cation: string;
    zc: number;
    m: number;
    n: number;
    anion: AnionSal;
    complejos?: ComplejoSal[];
}
export interface ComplejoSal {
    id: string;
    ligando: {
        tipo: "anion";
    } | {
        tipo: "sistema";
        id: string;
        pKa: number[];
        carga0: number;
    };
    pasos: {
        n: number;
        logBeta: number;
        formula: string;
    }[];
}
export interface ResultadoSolubilidad {
    pH: number;
    s: number;
    M: number;
    A: number;
    complejos?: {
        id: string;
        formula: string;
        c: number;
    }[];
}
const cargaAnion = (a: AnionSal) => a.tipo === "ion" ? a.carga : a.tipo === "oh" ? -1 : a.carga0 - a.pKa.length;
export function ionesDelVaso(d: Disolucion, sal: Sal): {
    M0: number;
    A0: number;
} {
    const M0 = d.iones?.[sal.cation] ?? 0;
    const a = sal.anion;
    const A0 = a.tipo === "ion" ? d.iones?.[a.ion] ?? 0
        : a.tipo === "sistema" ? d.sistemas.filter(x => x.nombre === a.id).reduce((s, x) => s + x.C, 0)
            : 0;
    return { M0, A0 };
}
function alfaLibre(a: AnionSal, pH: number): number {
    return a.tipo === "sistema" ? fracciones(a.pKa, pH)[a.pKa.length] : 1;
}
function anionLibre(a: AnionSal, pH: number, total: number, Kw: number): number {
    return a.tipo === "oh" ? Kw / 10 ** -pH : alfaLibre(a, pH) * total;
}
interface Reparto {
    Mt: number;
    A: number;
    At: number;
    complejos: {
        id: string;
        formula: string;
        c: number;
    }[];
    unido: Map<string, number>;
}
const LN_MIN = -200, LN_MAX = 7;
function raizLn(f: (x: number) => number): number {
    let lo = LN_MIN, hi = LN_MAX;
    for (let k = 0; k < 70 && hi - lo > 1e-14; k++) {
        const mid = (lo + hi) / 2;
        if (f(Math.exp(mid)) < 0)
            lo = mid;
        else
            hi = mid;
    }
    return Math.exp((lo + hi) / 2);
}
const totalSistema = (d: Disolucion, id: string) => d.sistemas.filter(x => x.nombre === id).reduce((t, x) => t + x.C, 0);
function reparto(d: Disolucion, sal: Sal, pH: number, M: number, A0: number, Kw: number, A?: number): Reparto {
    const r: Reparto = { Mt: M, A: 0, At: 0, complejos: [], unido: new Map() };
    const deAnion = (sal.complejos ?? []).filter(c => c.ligando.tipo === "anion").flatMap(c => c.pasos);
    const alfa = alfaLibre(sal.anion, pH);
    const unidos = (pasos: ComplejoSal["pasos"], L: number) => M * pasos.reduce((t, p) => t + p.n * 10 ** p.logBeta * L ** p.n, 0);
    r.A = A ?? (sal.anion.tipo === "oh" ? Kw / 10 ** -pH : !(A0 > 0) ? 0
        : deAnion.length ? raizLn(x => x / alfa + unidos(deAnion, x) - A0) : alfa * A0);
    r.At = r.A / alfa + unidos(deAnion, r.A);
    for (const c of sal.complejos ?? []) {
        let L = r.A;
        if (c.ligando.tipo === "sistema") {
            const C = totalSistema(d, c.ligando.id);
            if (!(C > 0))
                continue;
            const al = fracciones(c.ligando.pKa, pH)[c.ligando.pKa.length];
            L = raizLn(x => x / al + unidos(c.pasos, x) - C);
            r.unido.set(c.ligando.id, unidos(c.pasos, L));
        }
        for (const p of c.pasos) {
            const cc = M * 10 ** p.logBeta * L ** p.n;
            r.Mt += cc;
            r.complejos.push({ id: c.id, formula: p.formula, c: cc });
        }
    }
    return r;
}
function conComplejosAPH(d: Disolucion, sal: Sal, pH: number, M0: number, A0: number, Kw: number): {
    s: number;
    M: number;
    r: Reparto;
} {
    const Ks = 10 ** -sal.pKs, { m, n } = sal, oh = sal.anion.tipo === "oh";
    const Ade = (M: number) => oh ? Kw / 10 ** -pH : (Ks / M ** m) ** (1 / n);
    const M = oh ? (Ks / Ade(1) ** n) ** (1 / m) : raizLn(x => {
        const r = reparto(d, sal, pH, x, A0, Kw, Ade(x));
        return n * (r.Mt - M0) - m * (r.At - A0);
    });
    const r = reparto(d, sal, pH, M, A0, Kw, Ade(M));
    return { s: oh || M0 <= A0 ? (r.Mt - M0) / m : (r.At - A0) / n, M, r };
}
function sinLoUnido(d: Disolucion, sal: Sal, unido: Map<string, number>): Disolucion {
    let { sistemas, espectadores } = d;
    for (const c of sal.complejos ?? []) {
        const l = c.ligando, u = l.tipo === "sistema" ? unido.get(l.id) ?? 0 : 0;
        if (l.tipo !== "sistema" || !u)
            continue;
        const f = 1 - u / totalSistema(d, l.id);
        sistemas = sistemas.map(x => x.nombre === l.id ? { ...x, C: x.C * f } : x);
        espectadores += (l.carga0 - l.pKa.length) * u;
    }
    return { ...d, sistemas, espectadores };
}
function vasoConComplejos(d: Disolucion, sal: Sal, Kw: number): {
    pH: number;
    M: number;
    r: Reparto;
} {
    const { M0, A0 } = ionesDelVaso(d, sal);
    const enPH = (pH: number) => {
        const M = raizLn(x => reparto(d, sal, pH, x, A0, Kw).Mt - M0);
        return { pH, M, r: reparto(d, sal, pH, M, A0, Kw) };
    };
    let lo = -3, hi = 17;
    for (let k = 0; k < 50; k++) {
        const mid = (lo + hi) / 2;
        if (balanceCarga(sinLoUnido(d, sal, enPH(mid).r.unido), mid, Kw) > 0)
            lo = mid;
        else
            hi = mid;
    }
    return enPH((lo + hi) / 2);
}
export function logQ(d: Disolucion, sal: Sal, Kw = KW_25C): number {
    return estadoDelVaso(d, sal, Kw).logQ;
}
function estadoDelVaso(d: Disolucion, sal: Sal, Kw: number): {
    logQ: number;
    pH: number;
    M: number;
    complejos?: ResultadoSolubilidad["complejos"];
} {
    const { M0, A0 } = ionesDelVaso(d, sal);
    const Q = (M: number, A: number) => M > 0 && A > 0 ? sal.m * Math.log10(M) + sal.n * Math.log10(A) : -Infinity;
    if (sal.complejos?.length && M0 > 0) {
        const { pH, M, r } = vasoConComplejos(d, sal, Kw);
        return { logQ: Q(M, r.A), pH, M, complejos: r.complejos };
    }
    const { pH } = phExacto(d, Kw);
    return { logQ: Q(M0, anionLibre(sal.anion, pH, A0, Kw)), pH, M: M0 };
}
export function otrasQuePrecipitan<S extends Sal>(d: Disolucion, pH: number, M: number, otras: Iterable<S>, Kw = KW_25C): S[] {
    return [...otras].filter(o => {
        const A = anionLibre(o.anion, pH, ionesDelVaso(d, o).A0, Kw);
        return M > 0 && A > 0 && o.m * Math.log10(M) + o.n * Math.log10(A) > -o.pKs + 0.000001;
    });
}
export function solubilidadAPH(sal: Sal, pH: number, M0 = 0, A0 = 0, Kw = KW_25C, vaso: Disolucion = { sistemas: [], espectadores: 0 }): number {
    if (sal.complejos?.length)
        return Math.min(100, conComplejosAPH(vaso, sal, pH, M0, A0, Kw).s);
    const lnKs = -sal.pKs * Math.LN10;
    const g = (s: number) => {
        const M = M0 + sal.m * s;
        const A = anionLibre(sal.anion, pH, A0 + sal.n * s, Kw);
        return M > 0 && A > 0 ? sal.m * Math.log(M) + sal.n * Math.log(A) - lnKs : -Infinity;
    };
    let lo = -Math.min(M0 / sal.m, sal.anion.tipo === "oh" ? Infinity : A0 / sal.n);
    let hi = 100;
    if (g(hi) < 0)
        return hi;
    for (let k = 0; k < 300 && hi - lo > Math.max(1e-300, Math.abs(hi) * 1e-15); k++) {
        const mid = (lo + hi) / 2;
        if (g(mid) < 0)
            lo = mid;
        else
            hi = mid;
    }
    return (lo + hi) / 2;
}
function conSal(d: Disolucion, sal: Sal, s: number): Disolucion {
    const a = sal.anion;
    const iones = { ...(d.iones ?? {}) };
    iones[sal.cation] = (iones[sal.cation] ?? 0) + sal.m * s;
    let espectadores = d.espectadores + sal.zc * sal.m * s;
    let sistemas = d.sistemas;
    if (a.tipo === "ion") {
        iones[a.ion] = (iones[a.ion] ?? 0) + sal.n * s;
        espectadores += a.carga * sal.n * s;
    }
    else if (a.tipo === "sistema") {
        const ya = d.sistemas.find(x => x.nombre === a.id);
        sistemas = ya
            ? d.sistemas.map(x => x === ya ? { ...x, C: x.C + sal.n * s } : x)
            : [...d.sistemas, { C: sal.n * s, pKa: a.pKa, carga0: a.carga0, nombre: a.id } as SistemaAcido];
    }
    return { sistemas, espectadores, iones };
}
export function equilibrioConSolido(d: Disolucion, sal: Sal, Kw = KW_25C): ResultadoSolubilidad {
    const { M0, A0 } = ionesDelVaso(d, sal);
    const f = (pH: number) => {
        const x = sal.complejos?.length ? conComplejosAPH(d, sal, pH, M0, A0, Kw) : null;
        const s = x ? x.s : solubilidadAPH(sal, pH, M0, A0, Kw);
        const vaso = conSal(d, sal, s);
        return { s, x, b: balanceCarga(x ? sinLoUnido(vaso, sal, x.r.unido) : vaso, pH, Kw) };
    };
    let a = -1, fa = f(a).b, b = a;
    for (let pH = -0.95; pH <= 15.0001; pH += 0.05) {
        const fb = f(pH).b;
        if (Math.sign(fb) !== Math.sign(fa)) {
            b = pH;
            break;
        }
        a = pH;
        fa = fb;
    }
    for (let k = 0; k < 100 && b - a > 1e-12; k++) {
        const m = (a + b) / 2, fm = f(m).b;
        if (Math.sign(fm) === Math.sign(fa)) {
            a = m;
            fa = fm;
        }
        else
            b = m;
    }
    const pH = (a + b) / 2, { s, x } = f(pH);
    if (x)
        return { pH, s, M: x.M, A: x.r.A, complejos: x.r.complejos };
    return { pH, s, M: M0 + sal.m * s, A: anionLibre(sal.anion, pH, A0 + sal.n * s, Kw) };
}
export function precipitacion(d: Disolucion, sal: Sal, conSolido: boolean, Kw = KW_25C): {
    logQ: number;
    precipita: boolean;
    equilibrio: ResultadoSolubilidad | null;
    vaso: {
        pH: number;
        M: number;
        complejos?: ResultadoSolubilidad["complejos"];
    };
} {
    const { logQ: lq, ...vaso } = estadoDelVaso(d, sal, Kw);
    const precipita = lq > -sal.pKs;
    return { logQ: lq, precipita, vaso, equilibrio: precipita || conSolido ? equilibrioConSolido(d, sal, Kw) : null };
}
export function solubilidadLibro(sal: Sal, M0 = 0, A0 = 0): {
    metodo: "agua" | "ion-comun-cation" | "ion-comun-anion" | "sin-formula";
    s: number;
} {
    const Ks = 10 ** -sal.pKs, { m, n } = sal;
    if (M0 > 0 && A0 > 0)
        return { metodo: "sin-formula", s: NaN };
    if (M0 > 0)
        return { metodo: "ion-comun-cation", s: (Ks / M0 ** m) ** (1 / n) / n };
    if (A0 > 0)
        return { metodo: "ion-comun-anion", s: (Ks / A0 ** n) ** (1 / m) / m };
    return { metodo: "agua", s: (Ks / (m ** m * n ** n)) ** (1 / (m + n)) };
}
export { cargaAnion };
