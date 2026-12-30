import { Injectable } from "@angular/core";
export type MaterialId = "Si" | "Ge" | "GaAs";
export interface Material {
    id: MaterialId;
    eg300: number;
    eg0: number;
    varshniA: number;
    varshniB: number;
    nc300: number;
    nv300: number;
    epsR: number;
    valence: number;
    muN: number;
    muP: number;
    edMeV: number;
    eaMeV: number;
    mottN: number;
    mottP: number;
    niRef300: number;
}
export const MATERIALS: Record<MaterialId, Material> = {
    Si: { id: "Si", eg300: 1.124, eg0: 1.17, varshniA: 0.000473, varshniB: 636, nc300: 28600000000000000000, nv300: 31000000000000000000, epsR: 11.7, valence: 4, niRef300: 10000000000, muN: 1400, muP: 450, edMeV: 45, eaMeV: 45, mottN: 3700000000000000000, mottP: 4000000000000000000 },
    Ge: { id: "Ge", eg300: 0.661, eg0: 0.7437, varshniA: 0.0004774, varshniB: 235, nc300: 10400000000000000000, nv300: 6000000000000000000, epsR: 16, valence: 4, niRef300: 23000000000000, muN: 3900, muP: 1900, edMeV: 12, eaMeV: 10, mottN: 250000000000000000, mottP: 200000000000000000 },
    GaAs: { id: "GaAs", eg300: 1.424, eg0: 1.519, varshniA: 0.0005405, varshniB: 204, nc300: 470000000000000000, nv300: 9000000000000000000, epsR: 12.9, valence: 4, niRef300: 2200000, muN: 8500, muP: 400, edMeV: 5.8, eaMeV: 31, mottN: 16000000000000000, mottP: 10000000000000000000 },
};
export const K_EV = 0.00008617333;
export const Q = 1.602176634e-19;
export const EPS0_CM = 8.8541878e-14;
export type CarrierType = "n" | "p" | "intrinseco";
export type Conduction = "conductor" | "semiconductor" | "aislante";
export interface BandState {
    t: number;
    eg: number;
    nc: number;
    nv: number;
    ni: number;
    nd: number;
    na: number;
    ionizado: number;
    n: number;
    p: number;
    type: CarrierType;
    efMinusEi: number;
    efFromEv: number;
}
export interface PnJunction {
    vbi: number;
    bias: number;
    w: number;
    xn: number;
    xp: number;
    emax: number;
    collapsed: boolean;
}
@Injectable({ providedIn: "root" })
export class SemiconductorService {
    bandGap(mat: Material, t: number): number {
        const T = safeT(t);
        return Math.max(0, mat.eg0 - (mat.varshniA * T * T) / (T + mat.varshniB));
    }
    intrinsic(mat: Material, t: number): {
        ni: number;
        nc: number;
        nv: number;
        eg: number;
    } {
        const T = safeT(t);
        const escala = Math.pow(T / 300, 1.5);
        const nc = mat.nc300 * escala;
        const nv = mat.nv300 * escala;
        const eg = this.bandGap(mat, T);
        const ni = Math.sqrt(nc * nv) * Math.exp(-eg / (2 * K_EV * T));
        return { ni: finite(ni), nc: finite(nc), nv: finite(nv), eg };
    }
    private retenida(x: number, dopaje: number, nBanda: number, t: number, meV: number, g: number, mott: number): number {
        if (!(dopaje > 0) || !(x > 0))
            return 0;
        const e = (meV / 1000) / (1 + (dopaje / (0.6 * mott)) ** 2);
        const b = 1 / (1 + (dopaje / (1.6 * mott)) ** 2.3);
        const n1 = nBanda * Math.exp(-e / (K_EV * t));
        return b / (1 + n1 / (g * x));
    }
    bands(mat: Material, t: number, nd: number, na: number): BandState {
        const T = safeT(t);
        const { ni, nc, nv, eg } = this.intrinsic(mat, T);
        const Nd = nonNeg(nd);
        const Na = nonNeg(na);
        const ndRet = (n: number) => Nd * this.retenida(n, Nd, nc, T, mat.edMeV, 2, mat.mottN);
        const naRet = (p: number) => Na * this.retenida(p, Na, nv, T, mat.eaMeV, 4, mat.mottP);
        const tipoN = (Nd - Na) + (naRet(ni) - ndRet(ni)) >= 0;
        const carga = (x: number): number => {
            const y = x > 0 ? (ni * ni) / x : 0;
            return tipoN ? x - y + (Na - Nd) + (ndRet(x) - naRet(y)) : x - y + (Nd - Na) + (naRet(x) - ndRet(y));
        };
        let mayor = ni;
        if (Nd > 0 || Na > 0) {
            let lo = Math.log(Math.max(ni, 1e-300)), hi = Math.log(ni + Math.max(Nd, Na) + 1);
            for (let i = 0; i < 200 && hi - lo > 1e-15 * Math.max(1, Math.abs(hi)); i++) {
                const m = (lo + hi) / 2;
                if (m <= lo || m >= hi)
                    break;
                if (carga(Math.exp(m)) > 0)
                    hi = m;
                else
                    lo = m;
            }
            mayor = finite(Math.exp((lo + hi) / 2));
        }
        const menor = finite((ni * ni) / mayor);
        const n = tipoN ? mayor : menor, p = tipoN ? menor : mayor;
        const ndI = Nd - ndRet(n), naI = Na - naRet(p);
        const eiFromEv = (nc > 0 && nv > 0)
            ? eg / 2 + (K_EV * T / 2) * Math.log(nv / nc)
            : eg / 2;
        const signo = tipoN ? 1 : -1;
        const efMinusEi = ni > 0 ? finite(signo * K_EV * T * Math.log(mayor / ni))
            : mayor > 1e-299 ? finite(tipoN ? eg + K_EV * T * Math.log(mayor / nc) - eiFromEv : -K_EV * T * Math.log(mayor / nv) - eiFromEv)
                : 0;
        const umbral = Math.max(ni * 0.001, 1);
        const type: CarrierType = Math.abs(Nd - Na) < umbral ? "intrinseco" : (Nd > Na ? "n" : "p");
        return {
            t: T,
            eg,
            nc,
            nv,
            ni,
            nd: ndI,
            na: naI,
            n,
            p,
            type,
            ionizado: Nd + Na > 0 ? (ndI + naI) / (Nd + Na) : 1,
            efMinusEi,
            efFromEv: clamp(eiFromEv + efMinusEi, 0, eg),
        };
    }
    classify(eg: number): Conduction {
        if (Number.isNaN(eg))
            return "conductor";
        if (eg <= 0.1)
            return "conductor";
        if (eg <= 3)
            return "semiconductor";
        return "aislante";
    }
    pnJunction(mat: Material, t: number, na: number, nd: number, bias = 0): PnJunction {
        const T = safeT(t);
        const { ni } = this.intrinsic(mat, T);
        const Na = Math.max(1, nonNeg(na));
        const Nd = Math.max(1, nonNeg(nd));
        const vbi = (ni > 0) ? finite(K_EV * T * Math.log((Na * Nd) / (ni * ni))) : 0;
        const va = Number.isFinite(bias) ? bias : 0;
        const vNeta = vbi - va;
        const collapsed = vNeta <= 0;
        const vUtil = Math.max(0, vNeta);
        const eps = mat.epsR * EPS0_CM;
        const w = finite(Math.sqrt((2 * eps * vUtil / Q) * (1 / Na + 1 / Nd)));
        const xn = finite(w * Na / (Na + Nd));
        const xp = finite(w * Nd / (Na + Nd));
        const emax = finite(Q * Nd * xn / eps);
        return { vbi, bias: va, w, xn, xp, emax, collapsed };
    }
    dopantEffect(dopantValence: number, hostValence = 4): {
        kind: "donante" | "aceptor" | "neutro";
        freeElectrons: number;
        holes: number;
        fixedIonCharge: number;
    } {
        const v = Number.isFinite(dopantValence) ? Math.round(dopantValence) : hostValence;
        const d = v - hostValence;
        if (d > 0)
            return { kind: "donante", freeElectrons: d, holes: 0, fixedIonCharge: d };
        if (d < 0)
            return { kind: "aceptor", freeElectrons: 0, holes: -d, fixedIonCharge: d };
        return { kind: "neutro", freeElectrons: 0, holes: 0, fixedIonCharge: 0 };
    }
}
function safeT(t: number): number {
    return Number.isFinite(t) ? Math.min(1000, Math.max(1, t)) : 300;
}
function nonNeg(v: number): number {
    return Number.isFinite(v) && v > 0 ? v : 0;
}
function finite(v: number): number {
    return Number.isFinite(v) ? v : 0;
}
function clamp(v: number, lo: number, hi: number): number {
    if (!Number.isFinite(v))
        return lo;
    return Math.min(hi, Math.max(lo, v));
}
