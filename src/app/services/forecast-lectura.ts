import { claseNumero, columnaCanonica } from "../shared/dataset-ml/numeros";
import { diaDe } from "../shared/dias";
export type AvisoSerie = {
    tipo: "columna";
    nombre: string;
} | {
    tipo: "fechas";
    celda: string;
} | {
    tipo: "dia-mes";
} | {
    tipo: "horas";
} | {
    tipo: "numeros";
    celda: string;
    valor: number;
};
export interface SerieLeida {
    y: number[];
    fechas: string[] | null;
    avisos: AvisoSerie[];
    error?: undefined;
}
export interface ErrorLectura {
    error: "vacio" | "pocos" | "numero" | "fechas-desordenadas";
    linea?: number;
}
export const esError = (r: SerieLeida | ErrorLectura): r is ErrorLectura => r.error !== undefined;
const HORA = "(?:[T ]+(\\d{1,2}:\\d{2}(?::\\d{2})?)\\S*)?";
const ISO = new RegExp(`^(\\d{4})[-/.](\\d{1,2})(?:[-/.](\\d{1,2})${HORA})?$`);
const CORTA = new RegExp(`^(\\d{1,2})([-/.])(\\d{1,2})\\2(\\d{4}|\\d{2})${HORA}$`);
const MES = /^(\d{1,2})[-/](\d{4})$/;
const pareceFecha = (t: string) => ISO.test(t) || CORTA.test(t) || MES.test(t);
type Orden = "dia-mes" | "mes-dia";
export function leerFecha(t: string, orden: Orden): {
    fecha: string;
    hora: string;
} | null {
    let a: string, m: string, d: string, hora: string | undefined;
    let r = ISO.exec(t);
    if (r)
        [, a, m, d, hora] = [r[0], r[1], r[2], r[3] ?? "1", r[4]];
    else if ((r = CORTA.exec(t))) {
        a = r[4].length === 2 ? "20" + r[4] : r[4];
        [d, m] = orden === "dia-mes" ? [r[1], r[3]] : [r[3], r[1]];
        hora = r[5];
    }
    else if ((r = MES.exec(t)))
        [a, m, d] = [r[2], r[1], "1"];
    else
        return null;
    const fecha = `${a}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    return diaDe(fecha) === null ? null : { fecha, hora: (hora ?? "").padStart(5, "0") };
}
function partir(l: string, sep: string): string[] {
    const out: string[] = [];
    let cur = "", dentro = false;
    for (const c of l) {
        if (c === "\"")
            dentro = !dentro;
        else if (c === sep && !dentro) {
            out.push(cur.trim());
            cur = "";
        }
        else
            cur += c;
    }
    out.push(cur.trim());
    return out;
}
const esNumero = (t: string | undefined) => t !== undefined && claseNumero(t) !== "texto";
export function leerSerie(texto: string): SerieLeida | ErrorLectura {
    const lineas = texto.replace(/^\uFEFF/, "").split(/\r?\n/).map((t, i) => ({ t: t.trim(), n: i + 1 })).filter(l => l.t && !l.t.startsWith("#"));
    if (!lineas.length)
        return { error: "vacio" };
    const sep = lineas.some(l => l.t.includes(";")) ? ";" : lineas.some(l => l.t.includes("\t")) ? "\t" : ",";
    const dosColumnas = sep === "," && lineas[0].t.split(",").length > 1 && partir(lineas[0].t, ",").every(c => c !== "" && !esNumero(c) && !pareceFecha(c));
    const filas = lineas.map(l => ({ n: l.n, c: !dosColumnas && esNumero(l.t) ? [l.t] : partir(l.t, sep) }));
    const cabecera = !filas[0].c.some((c, j) => esNumero(c) && (j > 0 || filas[0].c.length === 1)) ? filas[0].c : null;
    const datos = cabecera ? filas.slice(1) : filas;
    if (!datos.length)
        return { error: "pocos" };
    const primera = datos[0].c, cf = primera.findIndex(pareceFecha);
    const tras = Math.max(cf, primera.length > 1 ? 0 : -1);
    let cv = primera.findIndex((c, j) => j > tras && esNumero(c));
    if (cv < 0)
        cv = primera.findIndex((c, j) => j !== cf && esNumero(c));
    if (cv < 0)
        return { error: "numero", linea: datos[0].n };
    for (const f of datos) {
        if (!esNumero(f.c[cv]) || f.c.length !== primera.length && f.c.length <= Math.max(cv, cf) || (cf >= 0) !== f.c.some(pareceFecha))
            return { error: "numero", linea: f.n };
    }
    if (datos.length < 8)
        return { error: "pocos" };
    const avisos: AvisoSerie[] = [];
    const candidatas = primera.filter((c, j) => j > tras && esNumero(c)).length;
    if (candidatas > 1)
        avisos.push({ tipo: "columna", nombre: cabecera?.[cv] || String(cv + 1) });
    const crudos = datos.map(f => f.c[cv]);
    const { valores, lectura } = columnaCanonica(crudos, null, primera.length > 1 ? sep : null);
    if (lectura.seguridad === "dudosa") {
        const i = crudos.findIndex(v => claseNumero(v).startsWith("duda"));
        avisos.push({ tipo: "numeros", celda: crudos[i], valor: Number(valores[i]) });
    }
    const y = valores.map(Number);
    if (cf < 0) {
        if (primera.length > 1 && cv > 0 && !esNumero(primera[0]))
            avisos.push({ tipo: "fechas", celda: primera[0] });
        return { y, fechas: null, avisos };
    }
    const f = leerFechas(datos.map(d => d.c[cf]));
    if ("desorden" in f)
        return { error: "fechas-desordenadas", linea: datos[f.desorden].n };
    return { y, fechas: f.fechas, avisos: f.aviso ? [...avisos, f.aviso] : avisos };
}
function leerFechas(celdas: string[]): {
    fechas: string[] | null;
    aviso?: AvisoSerie;
} | {
    desorden: number;
} {
    const lecturas = (["dia-mes", "mes-dia"] as const).map(o => {
        const v = celdas.map(c => leerFecha(c, o)), mala = v.indexOf(null);
        const clave = v.map(x => (x ? `${x.fecha} ${x.hora}` : ""));
        return { orden: o, fechas: v.map(x => x?.fecha ?? ""), mala, desorden: mala >= 0 ? -1 : clave.findIndex((x, i) => i > 0 && x <= clave[i - 1]) };
    });
    const [dm, md] = lecturas, valen = lecturas.filter(l => l.mala < 0 && l.desorden < 0);
    if (!valen.length) {
        const l = dm.mala < 0 ? dm : md;
        return l.mala < 0 ? { desorden: l.desorden } : { fechas: null, aviso: { tipo: "fechas", celda: celdas[dm.mala] } };
    }
    let elegida = valen[0], aviso: AvisoSerie | undefined;
    if (valen.length === 2 && dm.fechas.some((f, i) => f !== md.fechas[i])) {
        const pd = inferirPaso(dm.fechas), pm = inferirPaso(md.fechas);
        if (!pd && pm)
            elegida = md;
        else if (pd && pm)
            aviso = { tipo: "dia-mes" };
    }
    if (elegida.fechas.some((f, i) => i > 0 && f === elegida.fechas[i - 1]))
        return { fechas: null, aviso: { tipo: "horas" } };
    return { fechas: elegida.fechas, ...(aviso ? { aviso } : {}) };
}
export function inferirPaso(fechas: readonly string[]): "dia" | "mes" | null {
    if (fechas.length < 3)
        return null;
    const dias = fechas.map(f => diaDe(f));
    if (dias.some(d => d === null))
        return null;
    const difs = dias.slice(1).map((d, i) => (d as number) - (dias[i] as number));
    if (difs.every(d => d === 1))
        return "dia";
    if (difs.every(d => d >= 28 && d <= 31))
        return "mes";
    return null;
}
