import PizZip from "pizzip";
export type TipoOficina = "word" | "excel" | "powerpoint" | "opendocument";
export type CodigoParte = "cuerpo" | "cabecera" | "pie" | "notas" | "comentarios" | "diapositiva" | "notas-diapositiva" | "texto-oculto" | "cuadro" | "grafico" | "cache-dinamica" | "libro-externo" | "autor" | "propiedades" | "datos-personalizados" | "enlace";
export interface ParteOficina {
    codigo: CodigoParte;
    n?: number;
    nombre?: string;
    ruta?: string;
    texto: string;
}
export type MotivoSinLeer = "incrustado" | "macro" | "imagen" | "ilegible" | "desconocida";
export interface SinLeer {
    ruta: string;
    motivo: MotivoSinLeer;
}
export type ErrorOficina = "no-es-oficina" | "protegido" | "formato-antiguo" | "danado" | "demasiado-grande";
export interface LecturaOficina {
    tipo: TipoOficina | null;
    partes: ParteOficina[];
    sinLeer: SinLeer[];
    error: ErrorOficina | null;
}
export const MAX_XML_OFICINA = 200 * 1024 * 1024;
const ENTIDADES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'" };
export function desescaparXml(s: string): string {
    return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
        if (e[0] === "#") {
            const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
            return Number.isFinite(n) && n > 0 && n < 1114112 ? String.fromCodePoint(n) : m;
        }
        return ENTIDADES[e.toLowerCase()] ?? m;
    });
}
export function textoDeXml(xml: string): string {
    return desescaparXml(xml
        .replace(/<(w:tab|text:tab|a:tab)\b[^>]*\/>/g, "\t")
        .replace(/<(w:br|w:cr|text:line-break|a:br)\b[^>]*\/>/g, "\n")
        .replace(/<text:s\b[^>]*\/>/g, " ")
        .replace(/<\/(w:p|a:p|text:p|text:h)>/g, "\n")
        .replace(/<[^>]+>/g, ""))
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
function atributo(etiqueta: string, nombre: string): string | undefined {
    const m = etiqueta.match(new RegExp(`\\s${nombre}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`));
    const v = m?.[1] ?? m?.[2];
    return v === undefined ? undefined : desescaparXml(v);
}
function contenidos(xml: string, local: string): string[] {
    const re = new RegExp(`<((?:[\\w.-]+:)?${local})(?:\\s[^>]*)?(?<!/)>([\\s\\S]*?)</\\1>`, "g");
    return [...xml.matchAll(re)].map(m => m[2]);
}
const lineas = (xs: string[]) => [...new Set(xs.map(x => x.trim()).filter(Boolean))].join("\n");
const textosDe = (xml: string, local: string) => lineas(contenidos(xml, local).map(textoDeXml));
function resolver(dueno: string, destino: string): string {
    if (destino.startsWith("/"))
        return destino.slice(1);
    const out = dueno.split("/").slice(0, -1);
    for (const t of destino.split("/")) {
        if (t === "..")
            out.pop();
        else if (t && t !== ".")
            out.push(t);
    }
    return out.join("/");
}
interface Relacion {
    id: string;
    tipo: string;
    destino: string;
    externo: boolean;
}
function relaciones(xml: string, dueno: string): Relacion[] {
    return [...xml.matchAll(/<(?:[\w.-]+:)?Relationship\b[^>]*>/g)].map(([e]) => {
        const externo = atributo(e, "TargetMode") === "External";
        const destino = atributo(e, "Target") ?? "";
        return { id: atributo(e, "Id") ?? "", tipo: (atributo(e, "Type") ?? "").split("/").pop() ?? "", externo, destino: externo ? destino : resolver(dueno, destino) };
    });
}
function descodificar(url: string): string {
    try {
        return decodeURIComponent(url);
    }
    catch {
        return url;
    }
}
const esZip = (b: Uint8Array) => b.length >= 4 && b[0] === 80 && b[1] === 75 && (b[2] === 3 || b[2] === 5 || b[2] === 7);
const esCfb = (b: Uint8Array) => b.length >= 8 && b[0] === 208 && b[1] === 207 && b[2] === 17 && b[3] === 224;
function esCfbCifrado(b: Uint8Array): boolean {
    const marca = [..."EncryptedPackage"].flatMap(c => [c.charCodeAt(0), 0]);
    for (let i = b.indexOf(marca[0]); i !== -1; i = b.indexOf(marca[0], i + 1)) {
        if (marca.every((x, k) => b[i + k] === x))
            return true;
    }
    return false;
}
const SIN_DATOS = [
    /^\[Content_Types\]\.xml$/,
    /\.rels$/,
    /^mimetype$/,
    /^META-INF\//,
    /^_xmlsignatures\//,
    /\/theme\//,
    /\/fonts\//,
    /\/printerSettings\//,
    /\/ctrlProps\//,
    /\/activeX\/.*\.(?:xml|bin)$/,
    /(?:^|\/)(?:styles|stylesWithEffects|fontTable|webSettings|numbering|settings|tableStyles|presProps|viewProps|calcChain|metadata|volatileDependencies|customizations)\.xml$/,
    /^word\/comments(?:Extended|Ids|Extensible)\.xml$/,
    /^ppt\/(?:revisionInfo\.xml$|changesInfos\/|tags\/)/,
    /^docMetadata\//,
    /^ppt\/(?:presentation\.xml$|slideMasters\/|slideLayouts\/|notesMasters\/|handoutMasters\/)/,
    /\/charts\/(?:style|colors)\d*\.xml$/,
    /\/diagrams\/(?:layout|quickStyle|colors)\d*\.xml$/,
    /^customXml\/itemProps\d*\.xml$/,
    /^xl\/(?:workbook\.xml$|sharedStrings\.xml$|worksheets\/|chartsheets\/|dialogsheets\/|tables\/|pivotTables\/)/,
    /\.vml$/,
    /^(?:manifest\.rdf|layout-cache|Configurations2\/.*|current\.xml)$/,
];
function motivoDe(ruta: string): MotivoSinLeer {
    if (/vbaProject|vbaData|\/macrosheets\/|^Basic\/|^Scripts\//i.test(ruta))
        return "macro";
    if (/(?:^|\/)media\/|^Pictures\/|^Thumbnails\/|\.(?:png|jpe?g|gif|emf|wmf|svg|tiff?|bmp|webp)$/i.test(ruta))
        return "imagen";
    if (/\/embeddings\/|^Object(?:Replacements| \d+)|\/afchunk/i.test(ruta))
        return "incrustado";
    return "desconocida";
}
class DemasiadoGrande extends Error {
}
class Lector {
    readonly partes: ParteOficina[] = [];
    readonly autores: string[] = [];
    readonly ilegibles = new Set<string>();
    private readonly vistas = new Set<string>();
    private leido = 0;
    constructor(readonly zip: PizZip) { }
    get rutas(): string[] { return Object.keys(this.zip.files).filter(r => !this.zip.files[r].dir); }
    leer(ruta: string): string {
        const f = this.zip.file(ruta);
        if (!f)
            return "";
        const tamano = (f as unknown as {
            _data?: {
                uncompressedSize?: number;
            };
        })._data?.uncompressedSize ?? 0;
        if (!this.vistas.has(ruta) && (this.leido += tamano) > MAX_XML_OFICINA)
            throw new DemasiadoGrande();
        this.vistas.add(ruta);
        let xml = "";
        try {
            xml = f.asText();
        }
        catch { }
        if (!xml.includes("<") || xml.includes("\0")) {
            this.ilegibles.add(ruta);
            return "";
        }
        return xml;
    }
    poner(codigo: CodigoParte, texto: string, donde: Pick<ParteOficina, "n" | "nombre" | "ruta"> = {}): void {
        if (texto.trim())
            this.partes.push({ codigo, ...donde, texto });
    }
    cada(re: RegExp, f: (xml: string, ruta: string) => void): void {
        const num = (r: string) => Number(/(\d+)\.\w+$/.exec(r)?.[1] ?? 0);
        for (const r of this.rutas.filter(x => re.test(x)).sort((a, b) => num(a) - num(b) || a.localeCompare(b))) {
            const xml = this.leer(r);
            if (xml)
                f(xml, r);
        }
    }
    relacionesDe(ruta: string): Relacion[] {
        const i = ruta.lastIndexOf("/") + 1;
        return relaciones(this.leer(`${ruta.slice(0, i)}_rels/${ruta.slice(i)}.rels`), ruta);
    }
    sinLeer(): SinLeer[] {
        const out: SinLeer[] = [];
        for (const ruta of this.rutas) {
            if (this.ilegibles.has(ruta))
                out.push({ ruta, motivo: "ilegible" });
            else if (!this.vistas.has(ruta) && !SIN_DATOS.some(re => re.test(ruta)))
                out.push({ ruta, motivo: motivoDe(ruta) });
        }
        return out;
    }
}
const activo = (etiqueta: string | undefined) => !!etiqueta && !/\sw:val\s*=\s*["'](?:0|false|off)["']/.test(etiqueta);
function textoOculto(xml: string, estilosOcultos: Set<string>): string {
    const out: string[] = [];
    for (const trozo of xml.split(/(?=<w:r(?:\s[^>]*)?>)/).slice(1)) {
        const propiedades = /^<w:r(?:\s[^>]*)?>\s*<w:rPr>([\s\S]*?)<\/w:rPr>/.exec(trozo)?.[1]?.split("<w:rPrChange")[0] ?? "";
        const directo = propiedades.match(/<w:vanish\b[^>]*>/)?.[0];
        const estilo = atributo(propiedades.match(/<w:rStyle\b[^>]*>/)?.[0] ?? "", "w:val");
        if (directo ? !activo(directo) : !(estilo && estilosOcultos.has(estilo)))
            continue;
        const propio = trozo.split("</w:r>")[0];
        out.push([...propio.matchAll(/<w:(?:t|delText)(?:\s[^>]*)?>([^<]*)</g)].map(m => desescaparXml(m[1])).join(""));
    }
    return lineas(out);
}
function leerWord(l: Lector): void {
    const ocultos = new Set<string>();
    for (const [, atributos, cuerpo] of l.leer("word/styles.xml").matchAll(/<w:style\b([^>]*)>([\s\S]*?)<\/w:style>/g)) {
        const id = atributo(atributos, "w:styleId");
        if (id && activo(cuerpo.match(/<w:vanish\b[^>]*>/)?.[0]))
            ocultos.add(id);
    }
    const grupo = (re: RegExp, codigo: CodigoParte) => l.cada(re, (xml, ruta) => {
        l.poner(codigo, textoDeXml(xml), { ruta });
        l.poner("texto-oculto", textoOculto(xml, ocultos), { ruta });
        for (const [e] of xml.matchAll(/<w:\w+\b[^>]*\sw:author=[^>]*>/g))
            l.autores.push(atributo(e, "w:author") ?? "");
    });
    grupo(/^word\/(?:glossary\/)?document\d*\.xml$/, "cuerpo");
    grupo(/^word\/(?:glossary\/)?header\d*\.xml$/, "cabecera");
    grupo(/^word\/(?:glossary\/)?footer\d*\.xml$/, "pie");
    grupo(/^word\/(?:glossary\/)?(?:footnotes|endnotes)\d*\.xml$/, "notas");
    grupo(/^word\/comments\d*\.xml$/, "comentarios");
    l.cada(/^word\/people\d*\.xml$/, xml => {
        for (const [e] of xml.matchAll(/<w15:person\b[^>]*>/g))
            l.autores.push(atributo(e, "w15:author") ?? "");
    });
    const variables = [...l.leer("word/settings.xml").matchAll(/<w:docVar\b[^>]*>/g)].map(([e]) => atributo(e, "w:val") ?? "");
    l.poner("propiedades", lineas(variables), { ruta: "word/settings.xml" });
}
const valoresDeCache = (xml: string) => lineas([...xml.matchAll(/<(?:[\w.-]+:)?[snd]\b[^>]*>/g)].map(([e]) => atributo(e, "v") ?? ""));
function leerExcel(l: Lector): Map<string, string> {
    const hojaDe = new Map<string, string>();
    const rels = new Map(l.relacionesDe("xl/workbook.xml").map(r => [r.id, r.destino]));
    for (const [e] of l.leer("xl/workbook.xml").matchAll(/<(?:[\w.-]+:)?sheet\b[^>]*>/g)) {
        const ruta = rels.get(atributo(e, "[\\w.-]+:id") ?? "");
        const nombre = atributo(e, "name");
        if (!ruta || !nombre)
            continue;
        hojaDe.set(ruta, nombre);
        for (const r of l.relacionesDe(ruta))
            if (!r.externo)
                hojaDe.set(r.destino, nombre);
    }
    for (const [ruta, nombre] of [...hojaDe]) {
        if (/\/drawings\//.test(ruta))
            for (const r of l.relacionesDe(ruta))
                if (!r.externo)
                    hojaDe.set(r.destino, nombre);
    }
    const donde = (ruta: string) => ({ ruta, nombre: hojaDe.get(ruta) });
    l.cada(/^xl\/(?:comments\/)?comments?\d*\.xml$/, (xml, ruta) => {
        l.poner("comentarios", textosDe(xml, "comment"), donde(ruta));
        l.autores.push(...contenidos(xml, "author").map(desescaparXml));
    });
    l.cada(/^xl\/threadedComments\//, (xml, ruta) => l.poner("comentarios", textosDe(xml, "text"), donde(ruta)));
    l.cada(/^xl\/persons\//, xml => {
        for (const [e] of xml.matchAll(/<(?:[\w.-]+:)?person\b[^>]*>/g))
            l.autores.push(atributo(e, "displayName") ?? "");
    });
    l.cada(/^xl\/drawings\/[^/]+\.xml$/, (xml, ruta) => l.poner("cuadro", textosDe(xml, "txBody"), donde(ruta)));
    l.cada(/^xl\/pivotCache\/[^/]+\.xml$/, (xml, ruta) => {
        l.poner("cache-dinamica", valoresDeCache(xml), { ruta });
        l.autores.push(atributo(xml.match(/<(?:[\w.-]+:)?pivotCacheDefinition\b[^>]*>/)?.[0] ?? "", "refreshedBy") ?? "");
    });
    l.cada(/^xl\/externalLinks\/[^/]+\.xml$/, (xml, ruta) => l.poner("libro-externo", textosDe(xml, "v"), { ruta }));
    return hojaDe;
}
function numerar(l: Lector): Map<string, number> {
    const numeroDe = new Map<string, number>();
    const rels = new Map(l.relacionesDe("ppt/presentation.xml").map(r => [r.id, r.destino]));
    const orden = [...l.leer("ppt/presentation.xml").matchAll(/<p:sldId\b[^>]*>/g)].map(([e]) => rels.get(atributo(e, "r:id") ?? "") ?? "");
    const diapos = l.rutas.filter(r => /^ppt\/slides\/slide\d+\.xml$/.test(r));
    for (const r of diapos)
        numeroDe.set(r, orden.indexOf(r) + 1 || Number(/(\d+)\.xml$/.exec(r)?.[1]));
    for (const [ruta, n] of [...numeroDe])
        for (const r of l.relacionesDe(ruta))
            if (!r.externo)
                numeroDe.set(r.destino, n);
    return numeroDe;
}
export const numerarDiapositivas = (zip: PizZip): Map<string, number> => numerar(new Lector(zip));
function leerPowerPoint(l: Lector): Map<string, number> {
    const numeroDe = numerar(l);
    const grupo = (re: RegExp, codigo: CodigoParte, texto: (xml: string) => string) => {
        const antes = l.partes.length;
        l.cada(re, (xml, ruta) => l.poner(codigo, texto(xml), { ruta, n: numeroDe.get(ruta) }));
        l.partes.push(...l.partes.splice(antes).sort((a, b) => (a.n ?? Infinity) - (b.n ?? Infinity) || 0));
    };
    grupo(/^ppt\/slides\/slide\d+\.xml$/, "diapositiva", textoDeXml);
    grupo(/^ppt\/notesSlides\/[^/]+\.xml$/, "notas-diapositiva", textoDeXml);
    grupo(/^ppt\/comments\//, "comentarios", xml => lineas([textosDe(xml, "text"), textosDe(xml, "txBody")]));
    l.cada(/^ppt\/(?:commentAuthors|authors)\d*\.xml$/, xml => {
        for (const [e] of xml.matchAll(/<(?:[\w.-]+:)?(?:cmAuthor|author)\b[^>]*>/g))
            l.autores.push(atributo(e, "name") ?? "");
    });
    return numeroDe;
}
function leerComunOoxml(l: Lector, hojaDe: Map<string, string>, diapoDe: Map<string, number>): void {
    const donde = (ruta: string) => {
        const nombre = hojaDe.get(ruta), n = diapoDe.get(ruta);
        return { ruta, ...(nombre ? { nombre } : {}), ...(n ? { n } : {}) };
    };
    l.cada(/\/charts\/chart(?:Ex)?\d*\.xml$/, (xml, ruta) => l.poner("grafico", lineas([textosDe(xml, "v"), textosDe(xml, "t"), textosDe(xml, "pt")]), donde(ruta)));
    l.cada(/\/diagrams\/data\d*\.xml$/, (xml, ruta) => l.poner("cuadro", textosDe(xml, "t"), donde(ruta)));
    l.cada(/\/diagrams\/drawing\d*\.xml$/, () => { });
    l.cada(/^docProps\/core\d*\.xml$/, (xml, ruta) => {
        for (const c of ["creator", "lastModifiedBy"])
            l.autores.push(...contenidos(xml, c).map(desescaparXml));
        l.poner("propiedades", lineas(["title", "subject", "keywords", "description", "category", "contentStatus"].map(c => textosDe(xml, c))), { ruta });
    });
    l.cada(/^docProps\/app\.xml$/, xml => {
        for (const c of ["Company", "Manager"])
            l.autores.push(...contenidos(xml, c).map(desescaparXml));
    });
    l.cada(/^docProps\/custom\.xml$/, (xml, ruta) => l.poner("propiedades", textosDe(xml, "property"), { ruta }));
    l.cada(/^customXml\/item\d*\.xml$/, (xml, ruta) => {
        const atributos = [...xml.matchAll(/\s([\w.:-]+)\s*=\s*"([^"]*)"/g)].filter(m => !m[1].startsWith("xmlns")).map(m => desescaparXml(m[2]));
        l.poner("datos-personalizados", lineas([...xml.split(/<[^>]*>/).map(desescaparXml), ...atributos]), { ruta });
    });
    l.cada(/\.rels$/, (xml, rels) => {
        const dueno = rels.replace(/_rels\/([^/]*)\.rels$/, "$1");
        l.poner("enlace", lineas(relaciones(xml, dueno).filter(r => r.externo).map(r => descodificar(r.destino))), donde(dueno));
    });
}
function leerOpenDocument(l: Lector): void {
    const anotacion = /<office:annotation\b[\s\S]*?<\/office:annotation>/g;
    const sinFirma = (xml: string) => xml.replace(/<(dc:creator|dc:date|meta:creator-initials|meta:date-string)\b[^>]*>[\s\S]*?<\/\1>/g, "");
    const enlaces = (xml: string) => lineas([...xml.matchAll(/<[^>]*\sxlink:href=[^>]*>/g)].map(([e]) => atributo(e, "xlink:href") ?? "")
        .filter(h => /^[a-z][\w+.-]*:|^\/|^\.\.\//i.test(h)).map(descodificar));
    const cuerpo = l.leer("content.xml");
    l.autores.push(...contenidos(cuerpo, "creator").map(desescaparXml));
    if (!/<office:spreadsheet\b/.test(cuerpo))
        l.poner("cuerpo", textoDeXml(sinFirma(cuerpo.replace(anotacion, ""))), { ruta: "content.xml" });
    l.poner("comentarios", lineas([...cuerpo.matchAll(anotacion)].map(([a]) => textoDeXml(sinFirma(a)))), { ruta: "content.xml" });
    l.poner("enlace", enlaces(cuerpo), { ruta: "content.xml" });
    const estilos = l.leer("styles.xml");
    for (const [local, codigo] of [["header", "cabecera"], ["footer", "pie"]] as const) {
        l.poner(codigo, lineas([local, `${local}-left`, `${local}-first`].map(x => textosDe(estilos, x))), { ruta: "styles.xml" });
    }
    const meta = l.leer("meta.xml");
    for (const c of ["creator", "initial-creator", "printed-by"])
        l.autores.push(...contenidos(meta, c).map(desescaparXml));
    l.poner("propiedades", lineas(["title", "subject", "keyword", "description", "user-defined"].map(c => textosDe(meta, c))), { ruta: "meta.xml" });
}
export function leerOficina(bytes: Uint8Array): LecturaOficina {
    const fallo = (error: ErrorOficina): LecturaOficina => ({ tipo: null, partes: [], sinLeer: [], error });
    if (esCfb(bytes))
        return fallo(esCfbCifrado(bytes) ? "protegido" : "formato-antiguo");
    if (!esZip(bytes))
        return fallo("no-es-oficina");
    try {
        const l = new Lector(new PizZip(bytes));
        const hay = (re: RegExp) => l.rutas.some(r => re.test(r));
        const tipo: TipoOficina | null = hay(/^word\/document\d*\.xml$/) ? "word" : hay(/^xl\/workbook\.xml$/) ? "excel"
            : hay(/^ppt\/presentation\.xml$/) ? "powerpoint" : hay(/^content\.xml$/) ? "opendocument" : null;
        if (!tipo)
            return fallo("no-es-oficina");
        if (tipo === "opendocument")
            leerOpenDocument(l);
        else {
            if (tipo === "word")
                leerWord(l);
            const hojaDe = tipo === "excel" ? leerExcel(l) : new Map<string, string>();
            leerComunOoxml(l, hojaDe, tipo === "powerpoint" ? leerPowerPoint(l) : new Map<string, number>());
        }
        l.poner("autor", lineas(l.autores));
        return { tipo, partes: l.partes, sinLeer: l.sinLeer(), error: null };
    }
    catch (e) {
        if (e instanceof DemasiadoGrande)
            return fallo("demasiado-grande");
        return fallo(/encrypt/i.test(e instanceof Error ? e.message : "") ? "protegido" : "danado");
    }
}
