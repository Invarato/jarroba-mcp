import { localAUtc } from "../shared/ics";
export type Dialecto = "unix" | "github" | "quartz" | "spring" | "aws";
export const DIALECTOS: readonly Dialecto[] = ["unix", "quartz", "spring", "aws", "github"];
interface Campo {
    todos: boolean;
    valores: Set<number>;
    ultimo?: number;
    ultimoLaborable?: boolean;
    laborableCercano?: number;
    ultimoDow?: number[];
    enesimoDow?: [
        number,
        number
    ][];
    asterisco?: boolean;
    interrogacion?: boolean;
}
export interface Cron {
    dialecto: Dialecto;
    texto: string;
    seg: Campo;
    min: Campo;
    hora: Campo;
    dom: Campo;
    mes: Campo;
    dow: Campo;
    anio: Campo;
    conSegundos: boolean;
    avisos: string[];
}
export type Analisis = {
    ok: true;
    cron: Cron;
} | {
    ok: false;
    error: string;
};
const MESES = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DIAS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
const ALIAS: Record<string, string> = {
    "@yearly": "0 0 1 1 *",
    "@annually": "0 0 1 1 *",
    "@monthly": "0 0 1 * *",
    "@weekly": "0 0 * * 0",
    "@daily": "0 0 * * *",
    "@midnight": "0 0 * * *",
    "@hourly": "0 * * * *",
};
export const AVISO = {
    githubUtc: "github-utc",
    github5: "github-5min",
    domYdowUnix: "dom-o-dow",
    domYdowSpring: "dom-y-dow",
    domYdowAsterisco: "dom-y-dow-asterisco",
    pasoSinRango: "paso-sin-rango",
} as const;
function err(msg: string): Analisis { return { ok: false, error: msg }; }
export function detectarDialecto(expr: string): Dialecto {
    const t = expr.trim();
    if (/^cron\(/i.test(t))
        return "aws";
    if (t.startsWith("@"))
        return "unix";
    const n = t.split(/\s+/).length;
    if (n === 7)
        return "quartz";
    if (n === 6)
        return /[?#]|\bL\b|\dL|\dW|LW/i.test(t) || /(^|\s)[1-7](-[1-7])?$/.test(t) && /\?/.test(t) ? "quartz" : "spring";
    return "unix";
}
export function analizar(entrada: string, dialecto: Dialecto): Analisis {
    let t = entrada.trim();
    if (!t)
        return err("vacia");
    if (dialecto === "aws") {
        const m = /^cron\((.*)\)$/i.exec(t);
        if (m)
            t = m[1].trim();
    }
    if ((dialecto === "unix" || dialecto === "github") && ALIAS[t.toLowerCase()])
        t = ALIAS[t.toLowerCase()];
    if (dialecto === "spring" && ALIAS[t.toLowerCase()])
        t = `0 ${ALIAS[t.toLowerCase()]}`;
    const p = t.split(/\s+/);
    const esperado = { unix: [5], github: [5], quartz: [6, 7], spring: [6], aws: [6] }[dialecto];
    if (!esperado.includes(p.length))
        return err(`campos:${p.length}:${esperado.join("/")}`);
    let seg = "0", min: string, hora: string, dom: string, mes: string, dow: string, anio = "*";
    if (dialecto === "unix" || dialecto === "github")
        [min, hora, dom, mes, dow] = p;
    else if (dialecto === "aws")
        [min, hora, dom, mes, dow, anio] = p;
    else {
        [seg, min, hora, dom, mes, dow] = p;
        if (p.length === 7)
            anio = p[6];
    }
    const dowDesde1 = dialecto === "quartz" || dialecto === "aws";
    const especiales = dialecto !== "unix" && dialecto !== "github";
    const vuelta = dialecto === "quartz";
    if (dialecto === "spring" && dow.toUpperCase() === "L")
        return err(`dow:${dow}`);
    try {
        const cron: Cron = {
            dialecto,
            texto: t,
            seg: campo(seg, 0, 59, "seg", undefined, 0, vuelta),
            min: campo(min, 0, 59, "min", undefined, 0, vuelta),
            hora: campo(hora, 0, 23, "hora", undefined, 0, vuelta),
            dom: campoDom(dom, especiales, vuelta),
            mes: campo(mes, 1, 12, "mes", MESES, 1, vuelta),
            dow: campoDow(dow, dowDesde1, especiales, vuelta),
            anio: campo(anio, 1970, 2199, "anio"),
            conSegundos: dialecto === "quartz" || dialecto === "spring",
            avisos: [],
        };
        if ((dialecto === "quartz" || dialecto === "aws")) {
            const qd = cron.dom.interrogacion, qw = cron.dow.interrogacion;
            if (qd && qw)
                return err("dos-interrogaciones");
            if (!qd && !qw)
                return err("falta-interrogacion");
        }
        if (dialecto === "github") {
            cron.avisos.push(AVISO.githubUtc);
            if (intervaloMinimoMin(cron) < 5)
                cron.avisos.push(AVISO.github5);
        }
        if (dialecto === "unix" && !cron.dom.todos && !cron.dow.todos)
            cron.avisos.push(cron.dom.asterisco || cron.dow.asterisco ? AVISO.domYdowAsterisco : AVISO.domYdowUnix);
        if (dialecto === "unix" && p.some(f => /(^|,)\d+\//.test(f)))
            cron.avisos.push(AVISO.pasoSinRango);
        if (dialecto === "spring" && !cron.dom.todos && !cron.dow.todos && !cron.dom.interrogacion && !cron.dow.interrogacion)
            cron.avisos.push(AVISO.domYdowSpring);
        return { ok: true, cron };
    }
    catch (e) {
        return err(e instanceof Error ? e.message : String(e));
    }
}
function numero(s: string, nombres?: string[], base = 0): number {
    const u = s.toUpperCase();
    if (nombres) {
        const i = nombres.indexOf(u);
        if (i >= 0)
            return i + base;
    }
    if (!/^\d+$/.test(s))
        throw new Error(`valor:${s}`);
    return Number(s);
}
function campo(f: string, lo: number, hi: number, nombre: string, nombres?: string[], base = 0, vuelta = false): Campo {
    if (f === "*" || f === "?")
        return { todos: true, valores: new Set(), interrogacion: f === "?", asterisco: true };
    const valores = new Set<number>();
    for (const parte of f.split(",")) {
        const [rango, pasoTxt] = parte.split("/");
        const paso = pasoTxt === undefined ? 1 : Number(pasoTxt);
        if (!Number.isInteger(paso) || paso < 1)
            throw new Error(`paso:${parte}`);
        let a: number, b: number;
        if (rango === "*") {
            a = lo;
            b = hi;
        }
        else if (rango.includes("-")) {
            const [x, y] = rango.split("-");
            a = numero(x, nombres, base);
            b = numero(y, nombres, base);
        }
        else {
            a = numero(rango, nombres, base);
            b = pasoTxt === undefined ? a : hi;
        }
        if (a < lo || a > hi || b < lo || b > hi || (a > b && !vuelta))
            throw new Error(`rango:${nombre}:${parte}`);
        const n = hi - lo + 1;
        for (let v = a; v <= (a > b ? b + n : b); v += paso)
            valores.add(lo + ((v - lo) % n));
    }
    return { todos: valores.size === hi - lo + 1, valores, asterisco: f.startsWith("*") };
}
function campoDom(f: string, especiales: boolean, vuelta: boolean): Campo {
    if (!especiales || !/[LW]/i.test(f))
        return campo(f, 1, 31, "dom", undefined, 0, vuelta);
    const u = f.toUpperCase();
    if (u === "L")
        return { todos: false, valores: new Set(), ultimo: 0 };
    if (u === "LW")
        return { todos: false, valores: new Set(), ultimoLaborable: true };
    let m = /^L-(\d{1,2})$/.exec(u);
    if (m)
        return { todos: false, valores: new Set(), ultimo: Number(m[1]) };
    m = /^(\d{1,2})W$/.exec(u);
    if (m && Number(m[1]) >= 1 && Number(m[1]) <= 31)
        return { todos: false, valores: new Set(), laborableCercano: Number(m[1]) };
    throw new Error(`dom:${f}`);
}
function campoDow(f: string, desde1: boolean, especiales: boolean, vuelta: boolean): Campo {
    const norm = (n: number) => (desde1 ? n - 1 : n % 7);
    const lo = desde1 ? 1 : 0, hi = 7;
    if (especiales && /[L#]/i.test(f) && f !== "L") {
        const out: Campo = { todos: false, valores: new Set(), ultimoDow: [], enesimoDow: [] };
        for (const parte of f.toUpperCase().split(",")) {
            let m = /^(\w+)L$/.exec(parte);
            if (m) {
                out.ultimoDow!.push(norm(numero(m[1], DIAS, lo)));
                continue;
            }
            m = /^(\w+)#([1-5])$/.exec(parte);
            if (m) {
                out.enesimoDow!.push([norm(numero(m[1], DIAS, lo)), Number(m[2])]);
                continue;
            }
            for (const v of campo(parte, lo, hi, "dow", DIAS, lo).valores)
                out.valores.add(norm(v));
        }
        return out;
    }
    if (especiales && f.toUpperCase() === "L")
        return { todos: false, valores: new Set([norm(desde1 ? 7 : 6)]) };
    const c = campo(f, lo, hi, "dow", DIAS, lo, vuelta);
    if (c.interrogacion || c.todos)
        return { ...c, todos: true, valores: new Set() };
    const valores = new Set([...c.valores].map(norm));
    return { todos: valores.size === 7, valores, asterisco: c.asterisco };
}
const diasMes = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const dowDe = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d)).getUTCDay();
function diaEncaja(c: Cron, y: number, m: number, d: number): boolean {
    if (!c.anio.todos && !c.anio.valores.has(y))
        return false;
    if (!c.mes.todos && !c.mes.valores.has(m))
        return false;
    const fin = diasMes(y, m), w = dowDe(y, m, d);
    const okDom = (() => {
        const f = c.dom;
        if (f.todos)
            return true;
        if (f.ultimo !== undefined)
            return d === fin - f.ultimo;
        if (f.ultimoLaborable) {
            let u = fin;
            while (dowDe(y, m, u) === 0 || dowDe(y, m, u) === 6)
                u--;
            return d === u;
        }
        if (f.laborableCercano !== undefined) {
            let n = Math.min(f.laborableCercano, fin);
            const wn = dowDe(y, m, n);
            if (wn === 6)
                n = n === 1 ? 3 : n - 1;
            else if (wn === 0)
                n = n === fin ? n - 2 : n + 1;
            return d === n;
        }
        return f.valores.has(d);
    })();
    const okDow = (() => {
        const f = c.dow;
        if (f.todos)
            return true;
        if (f.valores.has(w))
            return true;
        if (f.ultimoDow?.includes(w) && d + 7 > fin)
            return true;
        if (f.enesimoDow?.some(([dw, k]) => dw === w && Math.ceil(d / 7) === k))
            return true;
        return false;
    })();
    if ((c.dialecto === "unix" || c.dialecto === "github") && !c.dom.asterisco && !c.dow.asterisco)
        return okDom || okDow;
    return okDom && okDow;
}
const lista = (f: Campo, lo: number, hi: number) => (f.todos ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) : [...f.valores].sort((a, b) => a - b));
function intervaloMinimoMin(c: Cron): number {
    const minutos: number[] = [];
    for (const h of lista(c.hora, 0, 23))
        for (const m of lista(c.min, 0, 59))
            minutos.push(h * 60 + m);
    if (minutos.length < 2)
        return Infinity;
    let mejor = Infinity;
    for (let i = 1; i < minutos.length; i++)
        mejor = Math.min(mejor, minutos[i] - minutos[i - 1]);
    return Math.min(mejor, 1440 - minutos[minutos.length - 1] + minutos[0]);
}
export interface Ejecucion {
    t: number;
    pared: string;
}
export interface Proximas {
    ejecuciones: Ejecucion[];
    saltadas: string[];
    repetidas: string[];
}
function pared(t: number, tz: string): string {
    return new Intl.DateTimeFormat("sv-SE", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).format(new Date(t));
}
export function proximas(c: Cron, desde: number, n: number, tz = "UTC"): Proximas {
    const zona = c.dialecto === "github" ? "UTC" : tz;
    const out: Proximas = { ejecuciones: [], saltadas: [], repetidas: [] };
    const hoy = pared(desde, zona).slice(0, 10);
    let [y, m, d] = hoy.split("-").map(Number);
    const horas = lista(c.hora, 0, 23), mins = lista(c.min, 0, 59), segs = c.conSegundos ? lista(c.seg, 0, 59) : [0];
    for (let dia = 0; dia < 366 * 5 && out.ejecuciones.length < n; dia++) {
        if (diaEncaja(c, y, m, d)) {
            const fecha = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            for (const h of horas) {
                for (const mi of mins) {
                    const hhmm = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
                    const base = localAUtc(fecha, hhmm, zona).getTime();
                    const existe = pared(base, zona).slice(11, 16) === hhmm && pared(base, zona).slice(0, 10) === fecha;
                    if (!existe) {
                        if (base > desde && out.saltadas.length < 20)
                            out.saltadas.push(`${fecha} ${hhmm}`);
                        continue;
                    }
                    if (pared(base + 3600000, zona).slice(0, 16) === `${fecha} ${hhmm}` && base > desde && out.repetidas.length < 20)
                        out.repetidas.push(`${fecha} ${hhmm}`);
                    for (const s of segs) {
                        const t = base + s * 1000;
                        if (t <= desde)
                            continue;
                        out.ejecuciones.push({ t, pared: `${fecha} ${hhmm}${c.conSegundos ? ":" + String(s).padStart(2, "0") : ""}` });
                        if (out.ejecuciones.length >= n)
                            return out;
                    }
                }
            }
        }
        const sig = new Date(Date.UTC(y, m - 1, d + 1));
        y = sig.getUTCFullYear();
        m = sig.getUTCMonth() + 1;
        d = sig.getUTCDate();
    }
    return out;
}
export function convertir(c: Cron, a: Dialecto): string | null {
    const t = convertida(c, a);
    return t !== null && analizar(t, a).ok ? t : null;
}
function convertida(c: Cron, a: Dialecto): string | null {
    if (c.dialecto === a)
        return c.texto;
    const p = c.texto.split(/\s+/);
    let seg = "0", min: string, hora: string, dom: string, mes: string, dow: string, anio = "*";
    if (c.dialecto === "unix" || c.dialecto === "github")
        [min, hora, dom, mes, dow] = p;
    else if (c.dialecto === "aws")
        [min, hora, dom, mes, dow, anio] = p;
    else {
        [seg, min, hora, dom, mes, dow] = p;
        if (p.length === 7)
            anio = p[6];
    }
    const especial = (f: string) => /[LW#]/i.test(f);
    const dowDesde1 = c.dialecto === "quartz" || c.dialecto === "aws";
    const destino1 = a === "quartz" || a === "aws";
    const sinVuelta = (f: string, cam: Campo, lo: number, hi: number): string => {
        if (!f.includes("-") || especial(f))
            return f;
        try {
            campo(f, lo, hi, "", lo === 1 && hi === 12 ? MESES : undefined, 1);
            return f;
        }
        catch {
            return [...cam.valores].sort((x, y) => x - y).join(",");
        }
    };
    seg = sinVuelta(seg, c.seg, 0, 59);
    min = sinVuelta(min, c.min, 0, 59);
    hora = sinVuelta(hora, c.hora, 0, 23);
    mes = sinVuelta(mes, c.mes, 1, 12);
    dom = sinVuelta(dom, c.dom, 1, 31);
    const renum = (f: string): string => {
        if (f === "*" || f === "?")
            return f;
        const dia = (n: string) => String(dowDesde1 === destino1 ? Number(n) : destino1 ? (Number(n) % 7) + 1 : Number(n) - 1);
        if (especial(f))
            return f.toUpperCase() === "L" ? (destino1 ? "L" : "6") : f.split(",").map(p => p.replace(/^\d+/, dia)).join(",");
        if (/^(\d|[A-Za-z]{3})(,(\d|[A-Za-z]{3}))*$/.test(f))
            return f.replace(/\d/g, dia);
        const m = /^(\d)-(\d)$/.exec(f);
        if (m && Number(dia(m[1])) <= Number(dia(m[2])))
            return `${dia(m[1])}-${dia(m[2])}`;
        if (/^[A-Za-z]{3}-[A-Za-z]{3}$/.test(f) && DIAS.indexOf(f.slice(0, 3).toUpperCase()) <= DIAS.indexOf(f.slice(4).toUpperCase()))
            return f;
        const v = c.dow.todos ? [0, 1, 2, 3, 4, 5, 6] : [...c.dow.valores].sort((x, y) => x - y);
        return v.map(x => x + (destino1 ? 1 : 0)).join(",");
    };
    const unixDestino = a === "unix" || a === "github";
    if (unixDestino) {
        if (seg !== "0" || anio !== "*" || especial(dom) || especial(dow))
            return null;
        const d = dom === "?" ? "*" : dom, w = dow === "?" ? "*" : renum(dow);
        if (d !== "*" && w !== "*")
            return null;
        return `${min} ${hora} ${d} ${mes} ${w}`;
    }
    let d = dom, w = renum(dow);
    if (a === "quartz" || a === "aws") {
        const dLibre = d === "*" || d === "?", wLibre = w === "*" || w === "?";
        if (!dLibre && !wLibre)
            return null;
        if (wLibre)
            w = "?";
        else if (dLibre)
            d = "?";
        if (d === "?" && w === "?")
            d = "*";
    }
    else if (d === "?" || w === "?") {
        d = d === "?" ? "*" : d;
        w = w === "?" ? "*" : w;
    }
    if (!dowDesde1 && !destino1 && (c.dialecto === "unix" || c.dialecto === "github") && d !== "*" && w !== "*" && !c.dom.asterisco && !c.dow.asterisco)
        return null;
    if (a === "aws") {
        if (seg !== "0")
            return null;
        return `cron(${min} ${hora} ${d} ${mes} ${w} ${anio})`;
    }
    if (a === "spring") {
        if (anio !== "*")
            return null;
        return `${seg} ${min} ${hora} ${d} ${mes} ${w}`;
    }
    return `${seg} ${min} ${hora} ${d} ${mes} ${w}${anio !== "*" ? " " + anio : ""}`;
}
function desfaseZona(t: number, tz: string): number {
    const p = pared(t, tz);
    const [f, h] = p.split(" ");
    const [y, m, d] = f.split("-").map(Number), [hh, mm, ss] = h.split(":").map(Number);
    return Math.round((Date.UTC(y, m - 1, d, hh, mm, ss) - t) / 60000);
}
export function cambiosDeHora(c: Cron, desde: number, tz: string, dias = 400): {
    saltadas: string[];
    repetidas: string[];
} {
    const zona = c.dialecto === "github" ? "UTC" : tz;
    const out = { saltadas: [] as string[], repetidas: [] as string[] };
    const horas = lista(c.hora, 0, 23), mins = lista(c.min, 0, 59);
    let prev = desfaseZona(desde, zona);
    for (let i = 1; i <= dias; i++) {
        const t = desde + i * 86400000;
        const o = desfaseZona(t, zona);
        if (o === prev)
            continue;
        prev = o;
        for (const fecha of fechasEntre(pared(t - 86400000, zona).slice(0, 10), pared(t, zona).slice(0, 10))) {
            const [y, m, d] = fecha.split("-").map(Number);
            if (!diaEncaja(c, y, m, d))
                continue;
            for (const h of horas)
                for (const mi of mins) {
                    const hhmm = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
                    const base = localAUtc(fecha, hhmm, zona).getTime();
                    if (base <= desde)
                        continue;
                    const marca = `${fecha} ${hhmm}`;
                    if (pared(base, zona).slice(0, 16) !== marca) {
                        if (!out.saltadas.includes(marca) && out.saltadas.length < 120)
                            out.saltadas.push(marca);
                    }
                    else if (pared(base + 3600000, zona).slice(0, 16) === marca && !out.repetidas.includes(marca) && out.repetidas.length < 120)
                        out.repetidas.push(marca);
                }
        }
    }
    return out;
}
function fechasEntre(desde: string, hasta: string): string[] {
    const out: string[] = [];
    const [y, m, d] = desde.split("-").map(Number);
    for (let t = Date.UTC(y, m - 1, d), i = 0; i < 4; i++, t += 86400000) {
        const f = new Date(t).toISOString().slice(0, 10);
        out.push(f);
        if (f >= hasta)
            break;
    }
    return out;
}
export function contarEn(c: Cron, desde: number, dias: number, tz: string, tope = 100000): {
    n: number;
    masDe: boolean;
} {
    const fin = desde + dias * 86400000;
    const p = proximas(c, desde, tope, tz).ejecuciones;
    const n = p.filter(e => e.t <= fin).length;
    return { n, masDe: p.length >= tope && p[p.length - 1].t <= fin };
}
