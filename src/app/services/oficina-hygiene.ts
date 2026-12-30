import type PizZip from "pizzip";
import { leerOficina, MotivoSinLeer } from "../shared/oficina";
export type CodigoOficina = "texto-oculto" | "incrustado" | "libro-externo" | "macro" | "sin-mirar";
export interface HallazgoOficina {
    codigo: CodigoOficina;
    gravedad: "alto" | "aviso";
    muestra?: string;
    detalle?: Record<string, string>;
}
const MAX_MUESTRA = 80;
export const recortar = (s: string) => (s.length > MAX_MUESTRA ? s.slice(0, MAX_MUESTRA - 1) + "\u2026" : s);
export function auditarOficina(bytes: Uint8Array): HallazgoOficina[] {
    const r = leerOficina(bytes);
    if (r.error)
        return [{ codigo: "sin-mirar", gravedad: "alto", muestra: r.error, detalle: { n: "1" } }];
    const out: HallazgoOficina[] = [];
    const ocultos = r.partes.filter(p => p.codigo === "texto-oculto").flatMap(p => p.texto.split("\n"));
    if (ocultos.length)
        out.push({ codigo: "texto-oculto", gravedad: "alto", muestra: recortar(ocultos[0]), detalle: { n: String(ocultos.length) } });
    const externos = r.partes.filter(p => p.codigo === "libro-externo").flatMap(p => p.texto.split("\n"));
    if (externos.length)
        out.push({ codigo: "libro-externo", gravedad: "alto", muestra: recortar(externos[0]), detalle: { n: String(externos.length) } });
    const sinLeer = (codigo: CodigoOficina, gravedad: "alto" | "aviso", motivo: MotivoSinLeer) => {
        const rutas = r.sinLeer.filter(s => s.motivo === motivo).map(s => s.ruta);
        if (rutas.length)
            out.push({ codigo, gravedad, muestra: recortar(rutas.map(x => x.split("/").pop()).join(", ")), detalle: { n: String(rutas.length) } });
    };
    sinLeer("incrustado", "alto", "incrustado");
    sinLeer("macro", "aviso", "macro");
    sinLeer("sin-mirar", "alto", "ilegible");
    sinLeer("sin-mirar", "aviso", "desconocida");
    return out;
}
function tieneExifJpeg(bytes: Uint8Array): boolean {
    if (bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216)
        return false;
    let i = 2;
    while (i + 4 <= bytes.length) {
        if (bytes[i] !== 255)
            break;
        const marcador = bytes[i + 1];
        if (marcador === 216 || marcador === 217 || marcador === 218)
            break;
        const largo = (bytes[i + 2] << 8) | bytes[i + 3];
        if (largo < 2)
            break;
        if (marcador === 225 && largo >= 8) {
            const firma = String.fromCharCode(...bytes.slice(i + 4, i + 8));
            if (firma === "Exif")
                return true;
        }
        i += 2 + largo;
    }
    return false;
}
function campoXml(xml: string, etiqueta: string): string | undefined {
    return xml.match(new RegExp(`<${etiqueta}[^>]*>([^<]*)</${etiqueta}>`))?.[1]?.trim() || undefined;
}
export function contarExif(zip: PizZip, carpeta: "word" | "ppt"): number {
    return Object.keys(zip.files).filter(n => n.startsWith(`${carpeta}/media/`) && /\.jpe?g$/i.test(n))
        .filter(ruta => tieneExifJpeg(zip.file(ruta)!.asUint8Array())).length;
}
export function metadatosDe(zip: PizZip): Record<string, string> | null {
    const core = zip.file("docProps/core.xml")?.asText() ?? "";
    const app = zip.file("docProps/app.xml")?.asText() ?? "";
    const autor = campoXml(core, "dc:creator");
    const ultimo = campoXml(core, "cp:lastModifiedBy");
    const titulo = campoXml(core, "dc:title");
    const empresa = campoXml(app, "Company");
    const out: Record<string, string> = {};
    if (autor)
        out["autor"] = autor;
    if (ultimo && ultimo !== autor)
        out["ultimo"] = ultimo;
    if (titulo)
        out["titulo"] = titulo;
    if (empresa)
        out["empresa"] = empresa;
    return Object.keys(out).length ? out : null;
}
