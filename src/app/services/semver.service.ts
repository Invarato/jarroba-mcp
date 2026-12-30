import { Injectable } from "@angular/core";
export interface ParsedVersion {
    major: number;
    minor: number;
    patch: number;
    prerelease: string[];
}
function parseVersion(v: string): ParsedVersion | null {
    const m = v.trim().match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([^\+]*))?/);
    if (!m)
        return null;
    return {
        major: +m[1],
        minor: +m[2],
        patch: +m[3],
        prerelease: m[4] ? m[4].split(".") : [],
    };
}
function leerVersion(v: string): ParsedVersion | null {
    const m = /^\s*[v=]?\s*(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(v);
    if (!m)
        return null;
    return { major: +m[1], minor: +(m[2] ?? 0), patch: +(m[3] ?? 0), prerelease: m[4] ? m[4].split(".") : [] };
}
function compareVersions(a: ParsedVersion, b: ParsedVersion): number {
    if (a.major !== b.major)
        return a.major - b.major;
    if (a.minor !== b.minor)
        return a.minor - b.minor;
    if (a.patch !== b.patch)
        return a.patch - b.patch;
    if (a.prerelease.length === 0 && b.prerelease.length > 0)
        return 1;
    if (a.prerelease.length > 0 && b.prerelease.length === 0)
        return -1;
    const len = Math.max(a.prerelease.length, b.prerelease.length);
    for (let i = 0; i < len; i++) {
        const ai = a.prerelease[i];
        const bi = b.prerelease[i];
        if (ai === undefined)
            return -1;
        if (bi === undefined)
            return 1;
        const na = +ai, nb = +bi;
        if (!isNaN(na) && !isNaN(nb)) {
            if (na !== nb)
                return na - nb;
        }
        else {
            if (ai < bi)
                return -1;
            if (ai > bi)
                return 1;
        }
    }
    return 0;
}
interface Comparador {
    op: ">=" | "<=" | ">" | "<" | "=";
    v: ParsedVersion;
    techo?: boolean;
}
const v3 = (major: number, minor = 0, patch = 0, prerelease: string[] = []): ParsedVersion => ({ major, minor, patch, prerelease });
const techo = (major: number, minor = 0, patch = 0): Comparador => ({ op: "<", v: v3(major, minor, patch, ["0"]), techo: true });
const NADA: Comparador = techo(0);
const PARCIAL = "[v=\\s]*(\\d+|[xX*])(?:\\.(\\d+|[xX*])(?:\\.(\\d+|[xX*])(?:-([0-9A-Za-z.-]+))?(?:\\+[0-9A-Za-z.-]+)?)?)?";
const RE_TROZO = new RegExp(`^(\\^|~>?|>=|<=|>|<|=)?${PARCIAL}$`);
const RE_GUION = new RegExp(`^${PARCIAL}\\s+-\\s+${PARCIAL}$`);
interface Parcial {
    a?: number;
    b?: number;
    c?: number;
    pre: string[];
}
function parcial(m: (string | undefined)[]): Parcial {
    const n = (x: string | undefined) => (x === undefined || /^[xX*]$/.test(x) ? undefined : +x);
    const a = n(m[0]), b = a === undefined ? undefined : n(m[1]), c = b === undefined ? undefined : n(m[2]);
    return { a, b, c, pre: c !== undefined && m[3] ? m[3].split(".") : [] };
}
function trozo(t: string): Comparador[] | null {
    if (t === "")
        return [];
    const m = RE_TROZO.exec(t);
    if (!m)
        return null;
    const op = m[1] ?? "", { a, b, c, pre } = parcial(m.slice(2));
    if (b === undefined && m[4] !== undefined && /^\d+$/.test(m[4]))
        return null;
    if (a === undefined)
        return op === ">" || op === "<" ? [NADA] : [];
    const suelo: Comparador = { op: ">=", v: v3(a, b, c, pre) };
    const sigue = b === undefined ? techo(a + 1) : techo(a, b + 1);
    if (op === "^") {
        if (a > 0 || b === undefined)
            return [suelo, techo(a + 1)];
        if (b > 0 || c === undefined)
            return [suelo, techo(0, b + 1)];
        return [suelo, techo(0, 0, c + 1)];
    }
    if (op.startsWith("~"))
        return [suelo, sigue];
    if (c !== undefined)
        return [{ op: (op || "=") as Comparador["op"], v: v3(a, b, c, pre) }];
    switch (op) {
        case ">": return [{ op: ">=", v: b === undefined ? v3(a + 1) : v3(a, b + 1) }];
        case "<=": return [sigue];
        case "<": return [techo(a, b)];
        case ">=": return [suelo];
        default: return [suelo, sigue];
    }
}
function tramo(texto: string): Comparador[] | null {
    const t = texto.trim();
    const g = RE_GUION.exec(t);
    if (g) {
        const lo = parcial(g.slice(1, 5)), hi = parcial(g.slice(5, 9));
        const out: Comparador[] = [];
        if (lo.a !== undefined)
            out.push({ op: ">=", v: v3(lo.a, lo.b, lo.c, lo.pre) });
        if (hi.a !== undefined)
            out.push(hi.c !== undefined ? { op: "<=", v: v3(hi.a, hi.b, hi.c, hi.pre) } : hi.b === undefined ? techo(hi.a + 1) : techo(hi.a, hi.b + 1));
        return out;
    }
    const out: Comparador[] = [];
    for (const p of t.replace(/(\^|~>?|>=|<=|>|<|=)\s+/g, "$1").split(/\s+/)) {
        const c = trozo(p);
        if (!c)
            return null;
        out.push(...c);
    }
    return out;
}
function cumple(ver: ParsedVersion, cs: readonly Comparador[]): boolean {
    for (const { op, v } of cs) {
        const c = compareVersions(ver, v);
        if (!(op === ">=" ? c >= 0 : op === "<=" ? c <= 0 : op === ">" ? c > 0 : op === "<" ? c < 0 : c === 0))
            return false;
    }
    if (!ver.prerelease.length)
        return true;
    return cs.some(({ v, techo: puesto }) => !puesto && v.prerelease.length > 0
        && v.major === ver.major && v.minor === ver.minor && v.patch === ver.patch);
}
function leerRango(range: string): Comparador[][] | null {
    const out: Comparador[][] = [];
    for (const t of range.split("||")) {
        const c = tramo(t);
        if (!c)
            return null;
        out.push(c);
    }
    return out;
}
@Injectable({ providedIn: "root" })
export class SemverService {
    rangoValido(range: string): boolean { return leerRango(range) !== null; }
    check(version: string, range: string): boolean | null {
        const v = leerVersion(version), r = leerRango(range);
        return v && r ? r.some(cs => cumple(v, cs)) : null;
    }
    satisfies(range: string, versions: string[]): string[] {
        return versions.filter(v => this.check(v, range) === true);
    }
    parseVersion(v: string): ParsedVersion | null {
        return parseVersion(v);
    }
}
