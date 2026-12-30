import { inferirPaso, leerFecha } from "./forecast-lectura";
import { Datos, Modelo, Tabla, TipoModelo, entrenar, generador, leerCsv, preparar } from "./explicar-modelos";
export type Tarea = "clasificacion" | "regresion";
export type TipoColumna = "numerica" | "categorica" | "fecha" | "texto" | "id";
export type CodigoAviso = "desbalance" | "constante" | "huecos" | "fuga" | "id" | "muestreado" | "alta-cardinalidad" | "pocas-filas" | "grupos" | "orden-temporal" | "pocas-clases";
export type CodigoError = "vacio" | "pocas-filas" | "objetivo-no-existe" | "objetivo-no-valido" | "sin-variables";
export type ClaveModelo = "base" | TipoModelo;
export type Metrica = "accuracy" | "f1-macro" | "r2" | "mae";
export interface ColumnaTriaje {
    nombre: string;
    tipo: TipoColumna;
    huecos: number;
    distintos: number;
    usada: boolean;
}
export interface AvisoTriaje {
    codigo: CodigoAviso;
    columna?: string;
    valor?: number;
}
export interface ModeloTriaje {
    clave: ClaveModelo;
    metrica: Metrica;
    media: number;
    desv: number;
    pliegues: number;
    secundaria?: {
        metrica: Metrica;
        media: number;
    };
}
export interface Triaje {
    tarea: Tarea;
    objetivo: string;
    objetivoElegidoPor: "pedido" | "ultima-columna";
    filas: number;
    filasUsadas: number;
    columnas: ColumnaTriaje[];
    avisos: AvisoTriaje[];
    modelos: ModeloTriaje[];
    validacion: {
        tipo: "azar" | "grupos" | "temporal";
        columna?: string;
    };
    recomendado: {
        clave: ClaveModelo;
        bateALaBase: boolean;
        margen: number;
        empataCon?: TipoModelo;
    };
}
export interface ErrorTriaje {
    error: CodigoError;
    linea?: number;
}
export interface OpcionesTriaje {
    csv: string;
    objetivo?: string;
    semilla?: number;
    pliegues?: number;
}
export const MAX_FILAS_TRIAJE = 1500;
export const MIN_FILAS_TRIAJE = 20;
const MODELOS: readonly TipoModelo[] = ["lineal", "arbol", "bosque", "boosting"];
const vacia = (v: string) => v.trim() === "";
const numero = (v: string) => { const t = v.trim().replace(",", "."); return t === "" ? NaN : Number(t); };
const FECHA = /^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$|^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}$/;
const NOMBRE_ID = /\b(id|identificador|código|codigo|dni|nif|uuid)\b/i;
function esSecuencia(nums: number[]): boolean {
    if (nums.length < 2)
        return false;
    if (nums.every((v, i) => i === 0 || Math.abs(v - nums[i - 1]) === 1))
        return true;
    return nums.every((v, i) => i === 0 || v > nums[i - 1]) || nums.every((v, i) => i === 0 || v < nums[i - 1]);
}
function tipoDe(nombre: string, vals: string[], nFilas: number): TipoColumna {
    const llenas = vals.filter(v => !vacia(v)), distintos = new Set(llenas).size;
    if (!llenas.length)
        return "categorica";
    if (llenas.every(v => FECHA.test(v.trim())))
        return "fecha";
    const numericas = llenas.every(v => Number.isFinite(numero(v)));
    if (distintos === llenas.length && nFilas >= 20) {
        if (!numericas || NOMBRE_ID.test(nombre.replace(/[_-]+/g, " ")))
            return "id";
        if (llenas.every(v => Number.isInteger(numero(v))) && esSecuencia(llenas.map(numero)))
            return "id";
    }
    if (numericas)
        return "numerica";
    return distintos <= Math.max(20, nFilas * 0.05) ? "categorica" : "texto";
}
const palabras = (nombre: string) => nombre.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
const NOMBRE_GRUPO = /(^| )(id|identificador|c[oó]digo|dni|nif|uuid|client[ea]?|customer|usuario|user|paciente|patient|sujeto|subject|empleado|employee|alumno|student|hogar|household|cuenta|account|expediente|matr[ií]cula)( |$)/i;
const NOMBRE_TIEMPO = /(^| )(fecha|d[ií]a|semana|mes|trimestre|a[ñn]o|hora|date|day|week|month|quarter|year|hour|time|timestamp|periodo?|period)( |$)/i;
const ordenados = (v: readonly (string | number)[]) => v.every((x, i) => i === 0 || x >= v[i - 1]) || v.every((x, i) => i === 0 || x <= v[i - 1]);
function ordenTemporal(t: Tabla, filas: string[][], iObj: number, K: number): {
    j: number;
    clave: (string | number)[];
} | null {
    for (let j = 0; j < t.columnas.length; j++) {
        if (j === iObj)
            continue;
        const v = filas.map(f => (f[j] ?? "").trim());
        if (v.some(x => x === ""))
            continue;
        const claves: (string | number)[][] = [];
        if (v.every(x => FECHA.test(x))) {
            for (const o of ["dia-mes", "mes-dia"] as const) {
                const f = v.map(x => leerFecha(x, o));
                if (f.every(x => x !== null))
                    claves.push(f.map(x => `${x!.fecha} ${x!.hora}`));
            }
        }
        else if (NOMBRE_TIEMPO.test(palabras(t.columnas[j])) && v.every(x => Number.isFinite(numero(x))))
            claves.push(v.map(numero));
        for (const c of claves) {
            const unicas = [...new Set(c)];
            if (unicas.length < 2 * (K + 1))
                continue;
            const serie = typeof c[0] === "string" && unicas.length === c.length && inferirPaso((unicas as string[]).map(x => x.slice(0, 10)).sort()) !== null;
            if (ordenados(c) || serie)
                return { j, clave: c };
        }
    }
    return null;
}
function spearman(a: number[], b: number[]): number {
    const rangos = (v: number[]) => { const o = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]), r = new Array<number>(v.length); for (let i = 0; i < o.length;) {
        let k = i;
        while (k + 1 < o.length && o[k + 1][0] === o[i][0])
            k++;
        for (let h = i; h <= k; h++)
            r[o[h][1]] = (i + k) / 2;
        i = k + 1;
    } return r; };
    const x = rangos(a), y = rangos(b), m = (a.length - 1) / 2;
    let xy = 0, xx = 0, yy = 0;
    x.forEach((v, i) => { xy += (v - m) * (y[i] - m); xx += (v - m) ** 2; yy += (y[i] - m) ** 2; });
    return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}
function gruposDe(t: Tabla, filas: string[][], iObj: number, K: number): {
    columna: string;
    j: number | null;
    clave: string[];
    n: number;
} | null {
    const n = filas.length, cols = t.columnas.map((nombre, j) => { const v = filas.map(f => (f[j] ?? "").trim()); return { nombre, j, v, d: new Set(v.filter(x => x !== "")).size }; }).filter(c => c.j !== iObj);
    for (const c of cols) {
        const nombre = palabras(c.nombre);
        if (NOMBRE_GRUPO.test(nombre) && !/postal|zip|tipo|type/i.test(nombre) && c.d >= Math.max(10, K) && c.d <= 0.95 * n && c.v.every(x => !Number.isFinite(numero(x)) || Number.isInteger(numero(x)))) {
            return { columna: c.nombre, j: c.j, clave: c.v.map((x, i) => x || `sin-${i}`), n: c.d };
        }
    }
    const medias = cols.filter(c => c.d > 20 && c.d <= 0.5 * n && c.v.every(x => Number.isFinite(numero(x))));
    for (let a = 0; a < medias.length; a++)
        for (let b = a + 1; b < medias.length; b++) {
            const A = medias[a], B = medias[b], pares = new Map<string, [
                number,
                number
            ]>();
            A.v.forEach((x, i) => pares.set(`${x}|${B.v[i]}`, [numero(x), numero(B.v[i])]));
            if (pares.size > 1.1 * Math.max(A.d, B.d) || pares.size > 0.5 * n)
                continue;
            const p = [...pares.values()];
            if (Math.abs(spearman(p.map(x => x[0]), p.map(x => x[1]))) > 0.95)
                continue;
            return { columna: `${A.nombre} + ${B.nombre}`, j: null, clave: A.v.map((x, i) => `${x}|${B.v[i]}`), n: pares.size };
        }
    return null;
}
function barajar<T>(xs: T[], r: () => number): T[] {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(r() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}
function metricas(m: Modelo | null, X: number[][], y: number[], tarea: Tarea, base: number): {
    acc: number;
    f1: number;
    r2: number;
    mae: number;
} {
    const p = X.map(x => (m ? m.predecir(x) : base));
    if (tarea === "clasificacion") {
        const pred = p.map(v => (v >= 0.5 ? 1 : 0)), acc = pred.filter((v, i) => v === y[i]).length / (y.length || 1);
        const f1c = (c: 0 | 1) => { const tp = pred.filter((v, i) => v === c && y[i] === c).length, fp = pred.filter((v, i) => v === c && y[i] !== c).length, fn = pred.filter((v, i) => v !== c && y[i] === c).length; return tp ? (2 * tp) / (2 * tp + fp + fn) : 0; };
        return { acc, f1: (f1c(0) + f1c(1)) / 2, r2: 0, mae: 0 };
    }
    const media = y.reduce((s, v) => s + v, 0) / (y.length || 1), sst = y.reduce((s, v) => s + (v - media) ** 2, 0), sse = y.reduce((s, v, i) => s + (v - p[i]) ** 2, 0);
    return { acc: 0, f1: 0, r2: sst ? 1 - sse / sst : 0, mae: y.reduce((s, v, i) => s + Math.abs(v - p[i]), 0) / (y.length || 1) };
}
export function triar(o: OpcionesTriaje): Triaje | ErrorTriaje {
    const semilla = o.semilla ?? 1, K = Math.max(2, Math.min(10, Math.round(o.pliegues ?? 5)));
    if (!o.csv || !o.csv.trim())
        return { error: "vacio" };
    let tabla: Tabla | null;
    try {
        tabla = leerCsv(o.csv);
    }
    catch {
        tabla = null;
    }
    if (!tabla || tabla.filas.length < MIN_FILAS_TRIAJE)
        return { error: "pocas-filas", linea: tabla ? tabla.filas.length + 1 : undefined };
    const iObj = o.objetivo !== undefined ? tabla.columnas.indexOf(o.objetivo) : tabla.columnas.length - 1;
    if (iObj < 0)
        return { error: "objetivo-no-existe" };
    const r = generador(semilla), avisos: AvisoTriaje[] = [];
    const filasTotales = tabla.filas.length;
    let filas = tabla.filas.filter(f => !vacia(f[iObj] ?? ""));
    const tiempo = ordenTemporal(tabla, filas, iObj, K), claveT = new Map(tiempo ? filas.map((f, i) => [f, tiempo.clave[i]]) : []);
    if (filas.length > MAX_FILAS_TRIAJE) {
        filas = barajar(filas, r).slice(0, MAX_FILAS_TRIAJE);
        avisos.push({ codigo: "muestreado", valor: MAX_FILAS_TRIAJE });
    }
    const yTxt = filas.map(f => f[iObj]), distintosY = [...new Set(yTxt)].sort();
    let tarea: Tarea;
    if (distintosY.length === 2)
        tarea = "clasificacion";
    else if (yTxt.every(v => Number.isFinite(numero(v))))
        tarea = "regresion";
    else
        return { error: "objetivo-no-valido" };
    if (tarea === "regresion" && distintosY.length >= 3 && distintosY.length <= 10 && yTxt.length >= 10 * distintosY.length && distintosY.every(v => Number.isInteger(numero(v)))) {
        avisos.push({ codigo: "pocas-clases", columna: tabla.columnas[iObj], valor: distintosY.length });
    }
    const grupos = tiempo ? null : gruposDe(tabla, filas, iObj, K);
    if (tiempo)
        avisos.push({ codigo: "orden-temporal", columna: tabla.columnas[tiempo.j] });
    if (grupos)
        avisos.push({ codigo: "grupos", columna: grupos.columna, valor: grupos.n });
    const columnas: ColumnaTriaje[] = tabla.columnas.map((nombre, j) => {
        const vals = filas.map(f => f[j] ?? ""), llenas = vals.filter(v => !vacia(v));
        return { nombre, tipo: j === iObj ? (tarea === "regresion" ? "numerica" : "categorica") : tipoDe(nombre, vals, filas.length), huecos: 1 - llenas.length / (vals.length || 1), distintos: new Set(llenas).size, usada: false };
    });
    if (grupos && grupos.j !== null)
        columnas[grupos.j].tipo = "id";
    columnas.forEach((c, j) => {
        if (j === iObj)
            return;
        if (c.distintos <= 1)
            avisos.push({ codigo: "constante", columna: c.nombre });
        if (c.tipo === "id" && j !== grupos?.j)
            avisos.push({ codigo: "id", columna: c.nombre });
        if (c.huecos > 0)
            avisos.push({ codigo: "huecos", columna: c.nombre, valor: Number(c.huecos.toFixed(3)) });
        if (c.tipo === "categorica" && c.distintos > 12)
            avisos.push({ codigo: "alta-cardinalidad", columna: c.nombre, valor: c.distintos });
        c.usada = c.distintos > 1 && (c.tipo === "numerica" || c.tipo === "categorica");
    });
    const usadas = columnas.map((c, j) => (c.usada ? j : -1)).filter(j => j >= 0);
    if (!usadas.length)
        return { error: "sin-variables" };
    if (tarea === "clasificacion") {
        const mayor = Math.max(...distintosY.map(v => yTxt.filter(x => x === v).length)) / yTxt.length;
        if (mayor >= 0.8)
            avisos.push({ codigo: "desbalance", columna: tabla.columnas[iObj], valor: Number(mayor.toFixed(3)) });
    }
    if (filas.length < 10 * usadas.length)
        avisos.push({ codigo: "pocas-filas", valor: filas.length });
    const t: Tabla = { columnas: [...usadas.map(j => tabla!.columnas[j]), tabla.columnas[iObj]], filas: filas.map(f => [...usadas.map(j => f[j] ?? ""), f[iObj]]) };
    const objT = usadas.length, indices = filas.map((_, i) => i), orden = barajar(indices, generador(semilla + 1)), pliegue = new Array<number>(filas.length);
    let enEntreno = (i: number, f: number) => pliegue[i] !== f;
    if (tiempo) {
        const clave = filas.map(f => claveT.get(f)!), porTiempo = indices.slice().sort((a, b) => (clave[a] < clave[b] ? -1 : clave[a] > clave[b] ? 1 : a - b));
        porTiempo.forEach((i, k) => {
            const antes = porTiempo[k - 1], tramo = Math.floor((k * (K + 1)) / porTiempo.length) - 1;
            pliegue[i] = k > 0 && clave[antes] === clave[i] ? pliegue[antes] : tramo;
        });
        enEntreno = (i, f) => pliegue[i] < f;
    }
    else if (grupos) {
        const porGrupo = new Map<string, number[]>(), tam = new Array<number>(K).fill(0);
        for (const i of orden) {
            const l = porGrupo.get(grupos.clave[i]);
            if (l)
                l.push(i);
            else
                porGrupo.set(grupos.clave[i], [i]);
        }
        for (const l of [...porGrupo.values()].sort((a, b) => b.length - a.length)) {
            const f = tam.indexOf(Math.min(...tam));
            l.forEach(i => (pliegue[i] = f));
            tam[f] += l.length;
        }
    }
    else
        orden.forEach((i, k) => (pliegue[i] = k % K));
    const claves: ClaveModelo[] = ["base", ...MODELOS];
    const res = new Map<ClaveModelo, {
        acc: number;
        f1: number;
        r2: number;
        mae: number;
    }[]>(claves.map(c => [c, []]));
    const fugas = new Map<number, number[]>();
    for (let f = 0; f < K; f++) {
        const entreno = new Set(indices.filter(i => enEntreno(i, f)));
        if (!entreno.size || !pliegue.includes(f))
            continue;
        const d = preparar(t, objT, MAX_FILAS_TRIAJE, "media", entreno, "onehot");
        if (!d)
            return { error: "objetivo-no-valido" };
        const tr = d.origen.map((o2, i) => (entreno.has(o2) ? i : -1)).filter(i => i >= 0), te = d.origen.map((o2, i) => (pliegue[o2] === f ? i : -1)).filter(i => i >= 0);
        const sub = (ids: number[]): Datos => ({ ...d, X: ids.map(i => d.X[i]), y: ids.map(i => d.y[i]) });
        const dTr = sub(tr), dTe = sub(te);
        const base = tarea === "clasificacion" ? (dTr.y.filter(v => v === 1).length >= dTr.y.length / 2 ? 1 : 0) : dTr.y.reduce((s, v) => s + v, 0) / (dTr.y.length || 1);
        res.get("base")!.push(metricas(null, dTe.X, dTe.y, tarea, base));
        for (const m of MODELOS)
            res.get(m)!.push(metricas(entrenar(m, dTr, { profundidad: 4, arboles: 40, tasa: 0.1, semilla: semilla + f }), dTe.X, dTe.y, tarea, base));
        usadas.forEach((j, k) => {
            const nombre = tabla!.columnas[j], cols = d.columnas.map((c, i) => (c === nombre || c.startsWith(nombre + "=") ? i : -1)).filter(i => i >= 0);
            if (!cols.length)
                return;
            const solo = (D: Datos): Datos => ({ ...D, columnas: cols.map(i => D.columnas[i]), X: D.X.map(x => cols.map(i => x[i])) });
            const mm = metricas(entrenar("arbol", solo(dTr), { profundidad: 3, arboles: 1, tasa: 0.1, semilla }), solo(dTe).X, dTe.y, tarea, base);
            fugas.set(k, [...(fugas.get(k) ?? []), tarea === "clasificacion" ? mm.acc : mm.r2]);
        });
    }
    fugas.forEach((v, k) => {
        const media = v.reduce((s, x) => s + x, 0) / v.length;
        if (media >= (tarea === "clasificacion" ? 0.97 : 0.95))
            avisos.push({ codigo: "fuga", columna: tabla!.columnas[usadas[k]], valor: Number(media.toFixed(3)) });
    });
    const desbalance = avisos.some(a => a.codigo === "desbalance");
    const principal: Metrica = tarea === "regresion" ? "r2" : desbalance ? "f1-macro" : "accuracy";
    const secundaria: Metrica = tarea === "regresion" ? "mae" : desbalance ? "accuracy" : "f1-macro";
    const valor = (x: {
        acc: number;
        f1: number;
        r2: number;
        mae: number;
    }, m: Metrica) => (m === "accuracy" ? x.acc : m === "f1-macro" ? x.f1 : m === "r2" ? x.r2 : x.mae);
    const r4 = (v: number) => Number(v.toFixed(4));
    const modelos: ModeloTriaje[] = claves.map(clave => {
        const v = res.get(clave)!.map(x => valor(x, principal)), media = v.reduce((s, x) => s + x, 0) / v.length;
        const desv = Math.sqrt(v.reduce((s, x) => s + (x - media) ** 2, 0) / v.length);
        const v2 = res.get(clave)!.map(x => valor(x, secundaria));
        return { clave, metrica: principal, media: r4(media), desv: r4(desv), pliegues: v.length, secundaria: { metrica: secundaria, media: r4(v2.reduce((s, x) => s + x, 0) / v2.length) } };
    });
    const base = modelos[0];
    const minimo = Math.max(0.01, grupos ? 1 / Math.sqrt(grupos.n) : 0);
    const siempreLoMismo = grupos && principal === "accuracy" ? Math.max(...distintosY.map(v => yTxt.filter(x => x === v).length)) / yTxt.length : -Infinity;
    const deLaBase = Math.max(base.media, siempreLoMismo);
    const bateBase = (m: ModeloTriaje) => !(tiempo && principal === "r2" && m.media <= 0) && m.media - deLaBase > Math.max(minimo, m.desv);
    const mejor = modelos.slice(1).reduce((a, b) => (b.media > a.media ? b : a));
    const elegido = bateBase(mejor) ? modelos.slice(1).find(m => bateBase(m) && m.media + m.desv >= mejor.media - mejor.desv) ?? mejor : null;
    const ref = elegido ?? mejor;
    return {
        tarea,
        objetivo: tabla.columnas[iObj],
        objetivoElegidoPor: o.objetivo !== undefined ? "pedido" : "ultima-columna",
        filas: filasTotales,
        filasUsadas: filas.length,
        columnas,
        avisos,
        modelos,
        validacion: tiempo ? { tipo: "temporal", columna: tabla.columnas[tiempo.j] } : grupos ? { tipo: "grupos", columna: grupos.columna } : { tipo: "azar" },
        recomendado: {
            clave: elegido ? elegido.clave : "base",
            bateALaBase: !!elegido,
            margen: r4(ref.media - base.media),
            ...(elegido && elegido.clave !== mejor.clave ? { empataCon: mejor.clave as TipoModelo } : {}),
        },
    };
}
export const esError = (t: Triaje | ErrorTriaje): t is ErrorTriaje => "error" in t;
