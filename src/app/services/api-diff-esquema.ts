import { Esquema, etiquetaTipo, masEstricto, Tope, CUALQUIERA } from "./api-esquema";
import type { Cambio, Gravedad, ReglaDiff } from "./api-diff";
export type Sentido = "peticion" | "respuesta";
export type Lugar = {
    es: "param";
    nombre: string;
    donde: string;
} | {
    es: "cuerpo";
} | {
    es: "respuesta";
    codigo: string;
};
interface Local {
    regla: ReglaDiff;
    gravedad: Gravedad;
    sufijo: string;
    datos: Cambio["datos"];
}
interface Pareja {
    cambios: Local[];
    hijos: [
        sufijo: string,
        a: Esquema,
        b: Esquema
    ][];
}
const FORMATOS_VALIDADOS = new Set(["date", "date-time", "time", "duration", "uuid", "email", "uri", "url", "ipv4", "ipv6", "hostname", "byte", "binary"]);
const FORMATO_MAS_ANCHO: Record<string, string> = { int32: "int64", float: "double" };
export class ComparadorEsquemas {
    private readonly memo = { peticion: new Map<Esquema, Map<Esquema, Pareja>>(), respuesta: new Map<Esquema, Map<Esquema, Pareja>>() };
    private readonly raices = new Map<Pareja, [
        ruta: string,
        c: Local
    ][]>();
    private readonly contados = new Map<Local, {
        cambio: Cambio;
        hondura: number;
    }>();
    cambios(): Cambio[] {
        return [...this.contados.values()].map(x => x.cambio);
    }
    comparar(a: Esquema, b: Esquema, sentido: Sentido, lugar: Lugar, operacion: string): void {
        for (const [ruta, c] of this.recorrer(a, b, sentido)) {
            const hondura = ruta ? ruta.split(/[.[]/).length : 0;
            const ya = this.contados.get(c);
            if (ya && ya.hondura <= hondura) {
                anotar(ya.cambio, operacion);
                continue;
            }
            const cambio: Cambio = { ...situar(c.regla, c.gravedad, ruta, c.datos, lugar), operacion };
            if (ya)
                for (const o of [ya.cambio.operacion, ...(ya.cambio.tambienEn ?? [])])
                    anotar(cambio, o);
            this.contados.set(c, { cambio, hondura });
        }
    }
    private recorrer(a: Esquema, b: Esquema, sentido: Sentido): [
        string,
        Local
    ][] {
        const raiz = this.pareja(a, b, sentido);
        const hecho = this.raices.get(raiz);
        if (hecho)
            return hecho;
        const out: [
            string,
            Local
        ][] = [];
        const vistos = new Set<Pareja>([raiz]);
        const cola: [
            string,
            Pareja
        ][] = [["", raiz]];
        for (let i = 0; i < cola.length; i++) {
            const [ruta, p] = cola[i];
            for (const c of p.cambios)
                out.push([unir(ruta, c.sufijo), c]);
            for (const [suf, ha, hb] of p.hijos) {
                const h = this.pareja(ha, hb, sentido);
                if (!vistos.has(h)) {
                    vistos.add(h);
                    cola.push([unir(ruta, suf), h]);
                }
            }
        }
        this.raices.set(raiz, out);
        return out;
    }
    private pareja(a: Esquema, b: Esquema, s: Sentido): Pareja {
        let porA = this.memo[s].get(a);
        if (!porA)
            this.memo[s].set(a, porA = new Map());
        let p = porA.get(b);
        if (!p)
            porA.set(b, p = compararNivel(a, b, s));
        return p;
    }
}
function anotar(c: Cambio, operacion: string): void {
    if (c.operacion === operacion || c.tambienEn?.includes(operacion))
        return;
    (c.tambienEn ??= []).push(operacion);
}
function unir(base: string, sufijo: string): string {
    if (!base || !sufijo || sufijo.startsWith("["))
        return base + sufijo;
    return `${base}.${sufijo}`;
}
const REGLA_PARAM: Partial<Record<ReglaDiff, ReglaDiff>> = {
    "campo-cambia-de-tipo": "param-cambia-de-tipo",
    "campo-requerido-nuevo": "param-requerido-nuevo",
    "campo-opcional-nuevo": "param-opcional-nuevo",
    "campo-pasa-a-requerido": "param-pasa-a-requerido",
    "campo-eliminado": "param-eliminado",
};
function situar(regla: ReglaDiff, gravedad: Gravedad, ruta: string, datos: Cambio["datos"], lugar: Lugar): Omit<Cambio, "operacion"> {
    if (lugar.es === "param") {
        return { regla: REGLA_PARAM[regla] ?? regla, gravedad, datos: { nombre: unir(lugar.nombre, ruta), donde: lugar.donde, ...datos } };
    }
    const nombre = ruta || "$";
    if (lugar.es === "respuesta") {
        return { regla: !ruta && regla === "resp-campo-cambia-de-tipo" ? "resp-cambia-de-tipo" : regla, gravedad, datos: { nombre, codigo: lugar.codigo, ...datos } };
    }
    return { regla: !ruta && regla === "campo-cambia-de-tipo" ? "cuerpo-cambia-de-tipo" : regla, gravedad, datos: { nombre, ...datos } };
}
function compararNivel(a: Esquema, b: Esquema, s: Sentido): Pareja {
    const p: Pareja = { cambios: [], hijos: [] };
    const pon = (regla: ReglaDiff, gravedad: Gravedad, datos: Cambio["datos"] = {}, sufijo = "") => p.cambios.push({ regla, gravedad, sufijo, datos });
    const peticion = s === "peticion";
    const [escribe, lee] = peticion ? [a, b] : [b, a];
    for (const k of new Set([...Object.keys(a.sinComparar), ...Object.keys(b.sinComparar)])) {
        if (a.sinComparar[k] !== b.sinComparar[k])
            pon("esquema-sin-comparar", "aviso", { palabra: k });
    }
    const de = etiquetaTipo(a);
    const aa = etiquetaTipo(b);
    if (!cabeTipo(escribe, lee)) {
        pon(peticion ? "campo-cambia-de-tipo" : "resp-campo-cambia-de-tipo", "rompe", { de, a: aa });
        return p;
    }
    const conTipo = a.tipos.length > 0 && b.tipos.length > 0;
    if (a.tipos.join() !== b.tipos.join()) {
        pon("tipo-compatible", "info", { de, a: aa });
    }
    if (conTipo && escribe.nulo && !lee.nulo)
        pon(peticion ? "nulo-no-admitido" : "resp-puede-ser-nulo", "rompe");
    if (a.formato !== b.formato && conTipo)
        compararFormato(a, b, peticion, pon, de, aa);
    if (a.variantes.length && b.variantes.length)
        emparejarVariantes(a, b, peticion, p, pon);
    else if (a.variantes.length || b.variantes.length)
        unaContraVarias(a, b, escribe, p, pon);
    compararValores(a, b, peticion, pon);
    compararTopes(a, b, peticion, pon);
    if (a.items && b.items)
        p.hijos.push(["[]", a.items(), b.items()]);
    else if (peticion && !a.items && b.items && a.tipos.includes("array"))
        p.hijos.push(["[]", CUALQUIERA, b.items()]);
    if (typeof a.extra === "function" && typeof b.extra === "function")
        p.hijos.push(["*", a.extra(), b.extra()]);
    else if (peticion && a.extra === true && typeof b.extra === "function")
        p.hijos.push(["*", CUALQUIERA, b.extra()]);
    else if (peticion && a.extra !== false && b.extra === false && a.tipos.length)
        pon("cuerpo-cerrado", "aviso");
    compararPropiedades(a, b, peticion, p, pon);
    return p;
}
type Pon = (regla: ReglaDiff, gravedad: Gravedad, datos?: Cambio["datos"], sufijo?: string) => void;
function cabeTipo(escribe: Esquema, lee: Esquema): boolean {
    if (!lee.tipos.length)
        return true;
    if (!escribe.tipos.length)
        return escribe.variantes.length > 0;
    return escribe.tipos.every(t => lee.tipos.includes(t) || (t === "integer" && lee.tipos.includes("number")));
}
function compararFormato(a: Esquema, b: Esquema, peticion: boolean, pon: Pon, de: string, aa: string): void {
    const [escribe, lee] = peticion ? [a.formato, b.formato] : [b.formato, a.formato];
    if (peticion && !lee)
        return;
    if (FORMATO_MAS_ANCHO[escribe] === lee)
        return;
    const validado = FORMATOS_VALIDADOS.has(lee) && (peticion || !!escribe);
    if (validado)
        pon(peticion ? "campo-cambia-de-tipo" : "resp-campo-cambia-de-tipo", "rompe", { de, a: aa });
    else if (peticion || a.formato)
        pon("formato-cambiado", "aviso", { de, a: aa });
}
function emparejarVariantes(a: Esquema, b: Esquema, peticion: boolean, p: Pareja, pon: Pon): void {
    const libresB = [...b.variantes];
    const saca = (casa: (v: Esquema) => boolean): Esquema | undefined => {
        const i = libresB.findIndex(casa);
        return i < 0 ? undefined : libresB.splice(i, 1)[0];
    };
    let libresA: Esquema[] = [];
    for (const v of a.variantes) {
        const w = (v.ref ? saca(x => x.ref === v.ref) : undefined) ?? saca(x => x.huella() === v.huella());
        if (w)
            p.hijos.push(["", v, w]);
        else
            libresA.push(v);
    }
    if (libresA.length === libresB.length) {
        libresA.forEach((v, i) => p.hijos.push(["", v, libresB[i]]));
        libresA = [];
        libresB.length = 0;
    }
    const lista = (vs: Esquema[]) => vs.map(nombreVariante).join(", ");
    if (peticion && libresA.length)
        pon("variante-eliminada", "rompe", { valores: lista(libresA) });
    if (libresB.length) {
        pon(peticion ? "variante-nueva" : "resp-variante-nueva", peticion ? "info" : "aviso", { valores: lista(libresB) });
    }
}
function unaContraVarias(a: Esquema, b: Esquema, escribe: Esquema, p: Pareja, pon: Pon): void {
    const varias = a.variantes.length ? a : b;
    const pareja = (v: Esquema): [
        string,
        Esquema,
        Esquema
    ] => (varias === a ? ["", v, b] : ["", a, v]);
    if (varias === escribe) {
        p.hijos.push(...varias.variantes.map(pareja));
        return;
    }
    const posibles = varias.variantes.filter(v => cabeTipo(escribe, v));
    const misma = posibles.find(v => (escribe.ref && v.ref === escribe.ref) || v.huella() === escribe.huella());
    if (misma)
        p.hijos.push(pareja(misma));
    else if (posibles.length === 1)
        p.hijos.push(pareja(posibles[0]));
    else
        pon("esquema-sin-comparar", "aviso", { palabra: "oneOf/anyOf" });
}
function nombreVariante(v: Esquema): string {
    return v.ref ? v.ref.split("/").pop()! : etiquetaTipo(v);
}
function compararValores(a: Esquema, b: Esquema, peticion: boolean, pon: Pon): void {
    if (a.enumerado && b.enumerado) {
        const A = new Set(a.enumerado), B = new Set(b.enumerado);
        const quitados = a.enumerado.filter(v => !B.has(v));
        const puestos = b.enumerado.filter(v => !A.has(v));
        if (peticion && quitados.length)
            pon("enum-valor-eliminado", "rompe", { valores: quitados.join(", ") });
        if (puestos.length) {
            pon(peticion ? "enum-valor-nuevo" : "resp-enum-valor-nuevo", peticion ? "info" : "aviso", { valores: puestos.join(", ") });
        }
    }
    else if (a.enumerado) {
        pon(peticion ? "enum-abierto" : "resp-enum-abierto", peticion ? "info" : "aviso");
    }
    else if (b.enumerado && peticion) {
        pon("enum-cerrado", "rompe", { valores: b.enumerado.join(", ") });
    }
}
function compararTopes(a: Esquema, b: Esquema, peticion: boolean, pon: Pon): void {
    const cambio = (limite: string, de: string, aa: string, estricto: boolean) => {
        if (estricto) {
            if (peticion)
                pon("limite-mas-estricto", "rompe", { limite, de, a: aa });
        }
        else
            pon(peticion ? "limite-relajado" : "resp-limite-relajado", peticion ? "info" : "aviso", { limite, de, a: aa });
    };
    for (const [campo, paso] of [["max", -1], ["min", 1]] as const) {
        for (const k of new Set([...Object.keys(a[campo]), ...Object.keys(b[campo])])) {
            const x: Tope | undefined = a[campo][k];
            const y: Tope | undefined = b[campo][k];
            if (x && y && x.v === y.v && x.ex === y.ex)
                continue;
            cambio(k, verTope(x, paso), verTope(y, paso), !!y && (!x || masEstricto(y, x, paso)));
        }
    }
    if (a.multiplo !== b.multiplo) {
        const relajado = b.multiplo === undefined || (a.multiplo !== undefined && Number.isInteger(a.multiplo / b.multiplo));
        cambio("multipleOf", String(a.multiplo ?? ""), String(b.multiplo ?? ""), !relajado);
    }
    if (a.unicos !== b.unicos)
        cambio("uniqueItems", String(a.unicos), String(b.unicos), b.unicos);
    if (a.patron !== b.patron) {
        if (a.patron !== undefined && b.patron !== undefined) {
            if (peticion)
                pon("patron-cambiado", "aviso", { de: a.patron, a: b.patron });
        }
        else
            cambio("pattern", a.patron ?? "", b.patron ?? "", b.patron !== undefined);
    }
}
function verTope(t: Tope | undefined, paso: 1 | -1): string {
    return t ? `${t.ex ? (paso === 1 ? "> " : "< ") : ""}${t.v}` : "";
}
function compararPropiedades(a: Esquema, b: Esquema, peticion: boolean, p: Pareja, pon: Pon): void {
    const cuenta = (e: Esquema) => !(peticion ? e.soloLectura : e.soloEscritura);
    for (const [n, pb] of b.props) {
        const eb = pb.leer();
        const pa = a.props.get(n);
        const ea = pa?.leer();
        if (!cuenta(eb))
            continue;
        if (!pa || !ea || !cuenta(ea)) {
            if (!peticion)
                pon("resp-campo-nuevo", "info", { tipo: etiquetaTipo(eb) }, n);
            else if (pb.requerida)
                pon("campo-requerido-nuevo", "rompe", { tipo: etiquetaTipo(eb) }, n);
            else
                pon("campo-opcional-nuevo", "info", { tipo: etiquetaTipo(eb) }, n);
            continue;
        }
        if (peticion && !pa.requerida && pb.requerida)
            pon("campo-pasa-a-requerido", "rompe", {}, n);
        if (!peticion && pa.requerida && !pb.requerida)
            pon("resp-campo-pasa-a-opcional", "rompe", {}, n);
        p.hijos.push([n, ea, eb]);
    }
    for (const [n, pa] of a.props) {
        const ea = pa.leer();
        const pb = b.props.get(n);
        if (!cuenta(ea) || (pb && cuenta(pb.leer())))
            continue;
        const eraObligatorio = pa.requerida ? 1 : 0;
        if (!peticion)
            pon("resp-campo-eliminado", pa.requerida ? "rompe" : "aviso", { eraObligatorio }, n);
        else if (b.extra === false && !pb)
            pon("campo-rechazado", "rompe", {}, n);
        else
            pon("campo-eliminado", "aviso", { eraObligatorio }, n);
    }
}
