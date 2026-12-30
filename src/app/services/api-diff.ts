import { EspecApi, OperacionApi, ParamApi, CuerpoApi, RequisitoSeg, RespuestaApi } from "./api-openapi";
import { ComparadorEsquemas, Lugar, Sentido } from "./api-diff-esquema";
import type { Esquema } from "./api-esquema";
export type Gravedad = "rompe" | "aviso" | "info";
export type ReglaDiff = "operacion-eliminada" | "operacion-nueva" | "operacion-obsoleta" | "servidor-cambiado" | "param-requerido-nuevo" | "param-opcional-nuevo" | "param-pasa-a-requerido" | "param-pasa-a-opcional" | "param-cambia-de-tipo" | "param-ruta-eliminado" | "param-eliminado" | "enum-abierto" | "enum-cerrado" | "enum-valor-eliminado" | "enum-valor-nuevo" | "cuerpo-requerido-nuevo" | "cuerpo-opcional-nuevo" | "cuerpo-eliminado" | "cuerpo-pasa-a-requerido" | "content-type-eliminado" | "campo-requerido-nuevo" | "campo-opcional-nuevo" | "campo-pasa-a-requerido" | "campo-cambia-de-tipo" | "campo-eliminado" | "respuesta-exito-eliminada" | "respuesta-eliminada" | "respuesta-nueva" | "seguridad-nueva" | "seguridad-esquema-nuevo" | "seguridad-esquema-eliminado" | "seguridad-eliminada" | "seguridad-alternativa-eliminada" | "seguridad-alternativa-nueva" | "seguridad-ambito-nuevo" | "param-ruta-renombrado" | "param-escritura-cambiada" | "cuerpo-cambia-de-tipo" | "cuerpo-cerrado" | "campo-rechazado" | "nulo-no-admitido" | "limite-mas-estricto" | "limite-relajado" | "patron-cambiado" | "formato-cambiado" | "tipo-compatible" | "variante-eliminada" | "variante-nueva" | "resp-cambia-de-tipo" | "resp-campo-cambia-de-tipo" | "resp-campo-eliminado" | "resp-campo-pasa-a-opcional" | "resp-campo-nuevo" | "resp-puede-ser-nulo" | "resp-enum-valor-nuevo" | "resp-enum-abierto" | "resp-limite-relajado" | "resp-variante-nueva" | "resp-content-type-eliminado" | "resp-cabecera-eliminada" | "esquema-sin-comparar" | "ref-sin-seguir" | "partes-sin-comparar";
export interface Cambio {
    regla: ReglaDiff;
    gravedad: Gravedad;
    operacion: string;
    datos: Record<string, string | number>;
    tambienEn?: string[];
}
export interface Informe {
    cambios: Cambio[];
    rompe: number;
    avisos: number;
    info: number;
    compatible: boolean;
    deA: {
        titulo: string;
        version: string;
    };
    aB: {
        titulo: string;
        version: string;
    };
}
export function comparar(antes: EspecApi, despues: EspecApi): Informe {
    const sueltos: Cambio[] = [];
    const esquemas = new ComparadorEsquemas();
    const libresB = new Map(despues.operaciones.map(o => [o.id, o]));
    const porForma = new Map<string, OperacionApi[]>();
    const exactas = new Set(antes.operaciones.map(o => o.id));
    for (const o of despues.operaciones) {
        if (!exactas.has(o.id))
            porForma.set(forma(o), [...(porForma.get(forma(o)) ?? []), o]);
    }
    for (const a of antes.operaciones) {
        const b = libresB.get(a.id) ?? porForma.get(forma(a))?.shift();
        if (!b) {
            sueltos.push({
                regla: "operacion-eliminada",
                gravedad: "rompe",
                operacion: a.id,
                datos: {},
            });
            continue;
        }
        libresB.delete(b.id);
        compararOperacion(a, b.id === a.id ? b : renombrarRuta(a, b, sueltos), sueltos, esquemas);
    }
    for (const [id, b] of libresB) {
        sueltos.push({
            regla: "operacion-nueva",
            gravedad: "info",
            operacion: id,
            datos: { resumen: b.resumen ?? "" },
        });
    }
    if (antes.servidor && despues.servidor && !despues.servidores.includes(antes.servidor)) {
        sueltos.push({
            regla: "servidor-cambiado",
            gravedad: "rompe",
            operacion: "(global)",
            datos: { antes: antes.servidor, despues: despues.servidor },
        });
    }
    for (const ref of new Set([...antes.externas(), ...despues.externas()])) {
        sueltos.push({ regla: "ref-sin-seguir", gravedad: "aviso", operacion: "(global)", datos: { ref } });
    }
    const sinMirar = [...new Set([...antes.sinMirar, ...despues.sinMirar])].sort();
    if (sinMirar.length) {
        sueltos.push({ regla: "partes-sin-comparar", gravedad: "aviso", operacion: "(global)", datos: { partes: sinMirar.join(", ") } });
    }
    const cambios = juntar([...sueltos, ...esquemas.cambios()]);
    const peso: Record<Gravedad, number> = { rompe: 0, aviso: 1, info: 2 };
    cambios.sort((x, y) => peso[x.gravedad] - peso[y.gravedad]
        || x.operacion.localeCompare(y.operacion)
        || x.regla.localeCompare(y.regla)
        || JSON.stringify(x.datos).localeCompare(JSON.stringify(y.datos)));
    const rompe = cambios.filter(c => c.gravedad === "rompe").length;
    return {
        cambios,
        rompe,
        avisos: cambios.filter(c => c.gravedad === "aviso").length,
        info: cambios.filter(c => c.gravedad === "info").length,
        compatible: rompe === 0,
        deA: { titulo: antes.titulo, version: antes.version },
        aB: { titulo: despues.titulo, version: despues.version },
    };
}
function forma(o: OperacionApi): string {
    return `${o.metodo} ${o.ruta.replace(/\{[^}]*\}/g, "{}")}`;
}
function renombrarRuta(a: OperacionApi, b: OperacionApi, out: Cambio[]): OperacionApi {
    const nombres = (r: string) => [...r.matchAll(/\{([^}]*)\}/g)].map(m => m[1]);
    const deA = nombres(a.ruta);
    const nuevo = new Map(nombres(b.ruta).map((n, i) => [n, deA[i]]));
    for (const [de, aa] of nuevo) {
        if (de !== aa)
            out.push({ regla: "param-ruta-renombrado", gravedad: "info", operacion: a.id, datos: { de: aa, a: de } });
    }
    return { ...b, params: b.params.map(p => (p.donde === "path" ? { ...p, nombre: nuevo.get(p.nombre) ?? p.nombre } : p)) };
}
function compararOperacion(a: OperacionApi, b: OperacionApi, out: Cambio[], esquemas: ComparadorEsquemas): void {
    const id = a.id;
    if (!a.obsoleta && b.obsoleta) {
        out.push({
            regla: "operacion-obsoleta",
            gravedad: "aviso",
            operacion: id,
            datos: {},
        });
    }
    compararParams(a.params, b.params, id, out, esquemas);
    compararCuerpo(a.cuerpo, b.cuerpo, id, out, esquemas);
    compararRespuestas(a.respuestas, b.respuestas, id, out);
    for (const [codigo, ra] of a.detalleRespuestas) {
        const rb = b.detalleRespuestas.get(codigo);
        if (rb)
            compararRespuesta(codigo, ra, rb, id, out, esquemas);
    }
    compararSeguridad(a.alternativas, b.alternativas, id, out);
}
function juntar(cambios: Cambio[]): Cambio[] {
    const vistos = new Map<string, Cambio>();
    for (const c of cambios) {
        const global = c.regla.startsWith("seguridad-");
        const k = JSON.stringify([c.regla, global ? "" : c.operacion, c.datos]);
        const ya = vistos.get(k);
        if (!ya)
            vistos.set(k, c);
        else {
            const otras = [c.operacion, ...(c.tambienEn ?? [])].filter(o => o !== ya.operacion && !ya.tambienEn?.includes(o));
            if (otras.length)
                ya.tambienEn = [...(ya.tambienEn ?? []), ...otras];
        }
    }
    return [...vistos.values()];
}
function compararContenido(a: Map<string, Esquema>, b: Map<string, Esquema>, s: Sentido, lugar: Lugar, id: string, esquemas: ComparadorEsquemas): void {
    const B = new Map([...b].map(([t, e]) => [tipoMime(t), e]));
    for (const [t, ea] of a) {
        const eb = B.get(tipoMime(t));
        if (eb)
            esquemas.comparar(ea, eb, s, lugar, id);
    }
}
const tipoMime = (t: string) => t.split(";")[0].trim().toLowerCase();
function mimesQuitados(a: Iterable<string>, b: Iterable<string>): string[] {
    const B = new Set([...b].map(tipoMime));
    return [...a].filter(t => !B.has(tipoMime(t)) && !B.has("*/*"));
}
function compararRespuesta(codigo: string, a: RespuestaApi, b: RespuestaApi, id: string, out: Cambio[], esquemas: ComparadorEsquemas): void {
    const quitados = mimesQuitados(a.contenido.keys(), b.contenido.keys());
    if (quitados.length) {
        out.push({ regla: "resp-content-type-eliminado", gravedad: "rompe", operacion: id, datos: { codigo, tipos: quitados.join(", ") } });
    }
    for (const [n, siempre] of a.cabeceras) {
        if (b.cabeceras.has(n))
            continue;
        out.push({ regla: "resp-cabecera-eliminada", gravedad: siempre ? "rompe" : "aviso", operacion: id, datos: { codigo, nombre: n } });
    }
    compararContenido(a.contenido, b.contenido, "respuesta", { es: "respuesta", codigo }, id, esquemas);
}
const clave = (p: ParamApi) => `${p.donde}:${p.donde === "header" ? p.nombre.toLowerCase() : p.nombre}`;
function compararParams(antes: ParamApi[], despues: ParamApi[], id: string, out: Cambio[], esquemas: ComparadorEsquemas): void {
    const A = new Map(antes.map(p => [clave(p), p]));
    const B = new Map(despues.map(p => [clave(p), p]));
    for (const [k, b] of B) {
        const a = A.get(k);
        if (!a) {
            out.push(b.requerido
                ? {
                    regla: "param-requerido-nuevo",
                    gravedad: "rompe",
                    operacion: id,
                    datos: { nombre: b.nombre, donde: b.donde },
                }
                : {
                    regla: "param-opcional-nuevo",
                    gravedad: "info",
                    operacion: id,
                    datos: { nombre: b.nombre, donde: b.donde },
                });
            continue;
        }
        if (!a.requerido && b.requerido) {
            out.push({
                regla: "param-pasa-a-requerido",
                gravedad: "rompe",
                operacion: id,
                datos: { nombre: a.nombre, donde: a.donde },
            });
        }
        if (a.requerido && !b.requerido) {
            out.push({
                regla: "param-pasa-a-opcional",
                gravedad: "info",
                operacion: id,
                datos: { nombre: a.nombre, donde: a.donde },
            });
        }
        if (a.escritura !== b.escritura && noEsSimple(a.esquema)) {
            out.push({
                regla: "param-escritura-cambiada",
                gravedad: "rompe",
                operacion: id,
                datos: { nombre: a.nombre, donde: a.donde, de: a.escritura, a: b.escritura },
            });
        }
        esquemas.comparar(a.esquema, b.esquema, "peticion", { es: "param", nombre: a.nombre, donde: a.donde }, id);
    }
    for (const [k, a] of A) {
        if (B.has(k))
            continue;
        out.push(a.donde === "path"
            ? {
                regla: "param-ruta-eliminado",
                gravedad: "rompe",
                operacion: id,
                datos: { nombre: a.nombre },
            }
            : {
                regla: "param-eliminado",
                gravedad: "aviso",
                operacion: id,
                datos: { nombre: a.nombre, donde: a.donde },
            });
    }
}
function noEsSimple(e: Esquema): boolean {
    return e.tipos.includes("array") || e.tipos.includes("object");
}
function compararCuerpo(a: CuerpoApi | undefined, b: CuerpoApi | undefined, id: string, out: Cambio[], esquemas: ComparadorEsquemas): void {
    if (!a && !b)
        return;
    if (!a && b) {
        out.push(b.requerido
            ? {
                regla: "cuerpo-requerido-nuevo",
                gravedad: "rompe",
                operacion: id,
                datos: {},
            }
            : {
                regla: "cuerpo-opcional-nuevo",
                gravedad: "info",
                operacion: id,
                datos: {},
            });
        return;
    }
    if (a && !b) {
        out.push({
            regla: "cuerpo-eliminado",
            gravedad: "aviso",
            operacion: id,
            datos: {},
        });
        return;
    }
    if (!a || !b)
        return;
    if (!a.requerido && b.requerido) {
        out.push({
            regla: "cuerpo-pasa-a-requerido",
            gravedad: "rompe",
            operacion: id,
            datos: {},
        });
    }
    const tiposQuitados = mimesQuitados(a.tipos, b.tipos);
    if (tiposQuitados.length) {
        out.push({
            regla: "content-type-eliminado",
            gravedad: "rompe",
            operacion: id,
            datos: { tipos: tiposQuitados.join(", ") },
        });
    }
    compararContenido(a.contenido, b.contenido, "peticion", { es: "cuerpo" }, id, esquemas);
}
function compararRespuestas(antes: string[], despues: string[], id: string, out: Cambio[]): void {
    const B = new Set(despues);
    const quitadas = antes.filter(c => !B.has(c));
    const A = new Set(antes);
    const nuevas = despues.filter(c => !A.has(c));
    if (quitadas.length) {
        const exito = quitadas.filter(c => /^2/.test(c));
        if (exito.length) {
            out.push({
                regla: "respuesta-exito-eliminada",
                gravedad: "rompe",
                operacion: id,
                datos: { codigos: exito.join(", ") },
            });
        }
        const otras = quitadas.filter(c => !/^2/.test(c));
        if (otras.length) {
            out.push({
                regla: "respuesta-eliminada",
                gravedad: "aviso",
                operacion: id,
                datos: { codigos: otras.join(", ") },
            });
        }
    }
    if (nuevas.length) {
        out.push({
            regla: "respuesta-nueva",
            gravedad: "info",
            operacion: id,
            datos: { codigos: nuevas.join(", ") },
        });
    }
}
function compararSeguridad(antes: RequisitoSeg[][], despues: RequisitoSeg[][], id: string, out: Cambio[]): void {
    const pon = (regla: ReglaDiff, gravedad: Gravedad, esquemas: string[]) => out.push({
        regla,
        gravedad,
        operacion: id,
        datos: esquemas.length ? { esquemas: [...new Set(esquemas)].sort().join(", ") } : {},
    });
    const nombres = (alts: RequisitoSeg[][]) => alts.flat().map(r => r.nombre);
    const anonimo = (alts: RequisitoSeg[][]) => !alts.length || alts.some(a => !a.length);
    const cubre = (tiene: RequisitoSeg[], pide: RequisitoSeg[], conAmbitos: boolean) => pide.every(p => tiene.some(t => t.firma === p.firma && (!conAmbitos || p.ambitos.every(x => t.ambitos.includes(x)))));
    if (anonimo(antes) && !anonimo(despues)) {
        pon("seguridad-nueva", "rompe", nombres(despues));
        return;
    }
    if (!anonimo(antes) && anonimo(despues)) {
        pon("seguridad-eliminada", "info", []);
        return;
    }
    const firmasA = new Set(antes.flat().map(r => r.firma));
    const firmasB = new Set(despues.flat().map(r => r.firma));
    const nuevos = despues.flat().filter(r => !firmasA.has(r.firma)).map(r => r.nombre);
    const rotas = antes.filter(a => a.length && !despues.some(d => cubre(a, d, true)));
    const soloAmbito = rotas.filter(a => despues.some(d => cubre(a, d, false)));
    const deVerdad = rotas.filter(a => !soloAmbito.includes(a));
    if (soloAmbito.length) {
        const ya = new Set(soloAmbito.flat().flatMap(r => r.ambitos));
        pon("seguridad-ambito-nuevo", "rompe", despues.flat().flatMap(r => r.ambitos).filter(x => !ya.has(x)));
    }
    if (deVerdad.length) {
        const cerradas = deVerdad.flat().filter(r => !firmasB.has(r.firma)).map(r => r.nombre);
        if (cerradas.length)
            pon("seguridad-alternativa-eliminada", "rompe", cerradas);
        else
            pon("seguridad-esquema-nuevo", "rompe", nuevos.length ? nuevos : nombres(despues));
        return;
    }
    if (nuevos.length)
        pon("seguridad-alternativa-nueva", "info", nuevos);
    const sobran = antes.flat().filter(r => !firmasB.has(r.firma)).map(r => r.nombre);
    if (sobran.length)
        pon("seguridad-esquema-eliminado", "info", sobran);
}
export interface TextosInforme {
    titulo(inf: Informe): string;
    veredicto(inf: Informe): string;
    bloque(g: Gravedad): string;
    cambio(c: Cambio): {
        detalle: string;
        porque?: string;
    };
    otras(n: number): string;
}
export function informeMarkdown(inf: Informe, t: TextosInforme): string {
    const l: string[] = [];
    l.push(`# ${t.titulo(inf)}`, "");
    l.push(t.veredicto(inf));
    l.push("");
    for (const g of ["rompe", "aviso", "info"] as const) {
        const cs = inf.cambios.filter(c => c.gravedad === g);
        if (!cs.length)
            continue;
        l.push(`## ${t.bloque(g)}`, "");
        for (const c of cs) {
            const { detalle, porque } = t.cambio(c);
            l.push(`- **${c.operacion}**${c.tambienEn ? ` (${t.otras(c.tambienEn.length)})` : ""} — ${detalle}${porque ? ` _${porque}_` : ""} \`${c.regla}\``);
        }
        l.push("");
    }
    return l.join("\n");
}
