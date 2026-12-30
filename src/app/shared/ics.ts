export interface HoraLocal {
    fecha: string;
    hora: string;
}
export interface EventoIcs {
    titulo: string;
    descripcion?: string;
    lugar?: string;
    uid?: string;
    dia?: string;
    diaFin?: string;
    inicio?: HoraLocal;
    fin?: HoraLocal;
    zona?: string;
}
const CRLF = "\r\n";
export function escaparTexto(t: string): string {
    return t.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}
export function plegar(linea: string): string {
    const enc = new TextEncoder();
    if (enc.encode(linea).length <= 75)
        return linea;
    const partes: string[] = [];
    let actual = "", bytes = 0, limite = 75;
    for (const ch of linea) {
        const b = enc.encode(ch).length;
        if (bytes + b > limite) {
            partes.push(actual);
            actual = "";
            bytes = 0;
            limite = 74;
        }
        actual += ch;
        bytes += b;
    }
    partes.push(actual);
    return partes.join(CRLF + " ");
}
const dosDig = (n: number) => String(n).padStart(2, "0");
const fechaIcs = (iso: string) => iso.replace(/-/g, "");
const utcIcs = (d: Date) => `${d.getUTCFullYear()}${dosDig(d.getUTCMonth() + 1)}${dosDig(d.getUTCDate())}T${dosDig(d.getUTCHours())}${dosDig(d.getUTCMinutes())}${dosDig(d.getUTCSeconds())}Z`;
function diaSiguiente(iso: string): string {
    const [y, m, d] = iso.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + 1));
    return `${t.getUTCFullYear()}-${dosDig(t.getUTCMonth() + 1)}-${dosDig(t.getUTCDate())}`;
}
function desfase(t: number, zona: string): number {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
        timeZone: zona,
        hourCycle: "h23",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
    }).formatToParts(new Date(t)).filter(x => x.type !== "literal").map(x => [x.type, Number(x.value)]));
    const comoUtc = Date.UTC(p["year"], p["month"] - 1, p["day"], p["hour"] % 24, p["minute"], p["second"]);
    return Math.round((comoUtc - t) / 60000);
}
export function localAUtc(fecha: string, hora: string, zona: string): Date {
    const [y, m, d] = fecha.split("-").map(Number);
    const [hh, mm] = hora.split(":").map(Number);
    const pared = Date.UTC(y, m - 1, d, hh, mm);
    const antes = desfase(pared - 86400000, zona), despues = desfase(pared + 86400000, zona);
    const validos = [...new Set([antes, despues])].map(o => pared - o * 60000).filter(t => pared - desfase(t, zona) * 60000 === t);
    const t = validos.length ? Math.min(...validos) : pared - antes * 60000;
    return new Date(t);
}
function huella(s: string): string {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(16).padStart(8, "0");
}
export function generarIcs(eventos: readonly EventoIcs[], opts: {
    nombre?: string;
    ahora?: Date;
} = {}): string {
    const zonaNav = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
    const sello = utcIcs(opts.ahora ?? new Date());
    const l: string[] = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Jarroba Tools//jarroba.com/tools//ES", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
    if (opts.nombre)
        l.push(`X-WR-CALNAME:${escaparTexto(opts.nombre)}`);
    for (const e of eventos) {
        const fechas: string[] = [];
        if (e.dia) {
            fechas.push(`DTSTART;VALUE=DATE:${fechaIcs(e.dia)}`, `DTEND;VALUE=DATE:${fechaIcs(diaSiguiente(e.diaFin ?? e.dia))}`);
        }
        else if (e.inicio && e.fin) {
            const z = e.zona ?? zonaNav;
            fechas.push(`DTSTART:${utcIcs(localAUtc(e.inicio.fecha, e.inicio.hora, z))}`, `DTEND:${utcIcs(localAUtc(e.fin.fecha, e.fin.hora, z))}`);
        }
        else {
            throw new Error(`«${e.titulo}»: falta el día (día entero) o el inicio y el fin (con hora)`);
        }
        const uid = e.uid ?? `${huella(JSON.stringify([e.titulo, e.dia, e.diaFin, e.inicio, e.fin, e.zona]))}@jarroba.com`;
        l.push("BEGIN:VEVENT", `UID:${uid}`, `DTSTAMP:${sello}`, ...fechas, `SUMMARY:${escaparTexto(e.titulo)}`);
        if (e.descripcion)
            l.push(`DESCRIPTION:${escaparTexto(e.descripcion)}`);
        if (e.lugar)
            l.push(`LOCATION:${escaparTexto(e.lugar)}`);
        l.push("TRANSP:TRANSPARENT", "END:VEVENT");
    }
    l.push("END:VCALENDAR");
    return l.map(plegar).join(CRLF) + CRLF;
}
