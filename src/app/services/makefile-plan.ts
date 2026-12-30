import { DiagMk, TablaVars, DefVar, expandir, palabras, casarPatron, aplicarPatron } from "./makefile-expand";
import { MakefileLeido, ReglaMk } from "./makefile-parse";
export interface FicheroVirtual {
    ruta: string;
    mtime: number;
}
export type Veredicto = "phony" | "no-existe" | "requisito-rehecho" | "requisito-nuevo" | "forzado" | "al-dia" | "fuente" | "sin-regla";
export interface NodoPlan {
    objetivo: string;
    origenRegla: "explicita" | "estatica" | "patron" | "fabrica" | "ninguna";
    reglaLinea: number | null;
    stem: string | null;
    veredicto: Veredicto;
    culpables: string[];
    requisitos: string[];
    soloOrden: string[];
    receta: string[];
    mtimeAntes: number | null;
    mtimeDespues: number | null;
    seReconstruye: boolean;
    hijos: string[];
    sinReceta: boolean;
}
export interface AvisoCarrera {
    a: string;
    b: string;
    ficheroImplicado: string;
}
export interface Plan {
    objetivosPedidos: string[];
    nodos: Map<string, NodoPlan>;
    orden: string[];
    ondas: string[][];
    ciclos: string[][];
    carreras: AvisoCarrera[];
    diags: DiagMk[];
    noFiable: boolean;
}
export interface OpcionesPlan {
    objetivos?: string[];
    forzarTodo?: boolean;
    suponerNuevos?: string[];
    stubsShell?: Record<string, string>;
}
const MAX_NODOS = 5000;
const MAX_PROFUNDIDAD = 400;
interface Estado {
    mk: MakefileLeido;
    fechas: Map<string, number>;
    nodos: Map<string, NodoPlan>;
    enCurso: string[];
    ciclos: string[][];
    orden: string[];
    diags: DiagMk[];
    reloj: number;
    opts: OpcionesPlan;
    noFiable: {
        valor: boolean;
    };
    deFabrica: boolean;
    hechasDeUna: Set<string>;
    visitados: number;
}
function reglaExplicita(mk: MakefileLeido, objetivo: string): ReglaMk | null {
    let sinReceta: ReglaMk | null = null;
    for (const r of mk.reglas) {
        if (r.patron || !r.objetivos.includes(objetivo))
            continue;
        if (r.receta.length > 0)
            return r;
        sinReceta = sinReceta ?? r;
    }
    return sinReceta;
}
function requisitosExtra(mk: MakefileLeido, objetivo: string, principal: ReglaMk | null): string[] {
    const out: string[] = [];
    for (const r of mk.reglas) {
        if (r.patron || r === principal || !r.objetivos.includes(objetivo))
            continue;
        out.push(...r.requisitos);
    }
    return out;
}
const DE_FABRICA: ReglaMk[] = ([
    ["%.o", "%.c", "$(CC) $(CFLAGS) $(CPPFLAGS) $(TARGET_ARCH) -c -o $@ $<"],
    ...["%.cc", "%.cpp", "%.C"].map(f => ["%.o", f, "$(CXX) $(CXXFLAGS) $(CPPFLAGS) $(TARGET_ARCH) -c -o $@ $<"]),
    ["%.o", "%.s", "$(AS) $(ASFLAGS) $(TARGET_MACH) -o $@ $<"],
    ["%", "%.o", "$(CC) $(LDFLAGS) $(TARGET_ARCH) $^ $(LOADLIBES) $(LDLIBS) -o $@"],
    ["%", "%.c", "$(CC) $(CFLAGS) $(CPPFLAGS) $(LDFLAGS) $(TARGET_ARCH) $^ $(LOADLIBES) $(LDLIBS) -o $@"],
    ...["%.cc", "%.cpp", "%.C"].map(f => ["%", f, "$(CXX) $(CXXFLAGS) $(CPPFLAGS) $(LDFLAGS) $(TARGET_ARCH) $^ $(LOADLIBES) $(LDLIBS) -o $@"]),
] as [
    string,
    string,
    string
][]).map(([objetivo, requisito, texto]) => ({
    objetivos: [objetivo],
    requisitos: [requisito],
    soloOrden: [],
    linea: 0,
    patron: true,
    dobleDosPuntos: false,
    deFabrica: true,
    receta: [{ texto, linea: 0, silenciosa: false, ignoraError: false, siempre: false }],
}));
function deFabricaActivas(mk: MakefileLeido): boolean {
    const flags = mk.vars.get("MAKEFLAGS")?.valor ?? "";
    if (/--no-builtin-rules|(^|\s)-?[a-zA-Z]*r[a-zA-Z]*(\s|$)/.test(flags.replace(/--(?!no-builtin-rules)[\w-]+(=\S*)?/g, "")))
        return false;
    const suf = mk.especiales.get(".SUFFIXES");
    return !(suf && suf.length === 0);
}
function ubicar(e: Estado, p: string): string {
    if (e.fechas.has(p) || p.startsWith("/") || reglaExplicita(e.mk, p))
        return p;
    for (const b of e.mk.busqueda) {
        if (casarPatron(b.patron, p) === null)
            continue;
        for (const c of b.carpetas) {
            const ruta = c === "." ? p : `${c.replace(/\/+$/, "")}/${p}`;
            if (e.fechas.has(ruta))
                return ruta;
        }
    }
    return p;
}
const MAX_CADENA = 6;
function reglaPatron(e: Estado, objetivo: string, usadas: readonly ReglaMk[] = []): {
    regla: ReglaMk;
    stem: string;
} | null {
    if (usadas.length > MAX_CADENA)
        return null;
    const candidatas: {
        regla: ReglaMk;
        stem: string;
    }[] = [];
    const mete = (r: ReglaMk) => {
        if (usadas.includes(r))
            return;
        for (const pat of r.objetivos) {
            const stem = casarPatron(pat, objetivo);
            if (stem) {
                candidatas.push({ regla: r, stem });
                break;
            }
        }
    };
    for (const r of e.mk.reglas)
        if (r.patron)
            mete(r);
    if (e.deFabrica) {
        const anulada = (f: ReglaMk) => e.mk.reglas.some(r => r.patron && r.objetivos.includes(f.objetivos[0]) && r.requisitos[0] === f.requisitos[0]);
        for (const r of DE_FABRICA)
            if (!anulada(r))
                mete(r);
    }
    candidatas.sort((a, b) => a.stem.length - b.stem.length);
    const conReceta = candidatas.filter(c => c.regla.receta.length > 0);
    const requisitosDe = (c: {
        regla: ReglaMk;
        stem: string;
    }) => [...c.regla.requisitos, ...c.regla.soloOrden].map(p => ubicar(e, aplicarPatron(p, c.stem)));
    const hay = (p: string) => e.fechas.has(p) || reglaExplicita(e.mk, p) !== null || e.mk.phony.has(p);
    for (const c of conReceta)
        if (requisitosDe(c).every(hay))
            return c;
    for (const c of conReceta) {
        if (c.regla.deFabrica && c.regla.objetivos[0] === "%")
            continue;
        if (requisitosDe(c).every(p => hay(p) || reglaPatron(e, p, [...usadas, c.regla]) !== null))
            return c;
    }
    return null;
}
function automaticas(objetivo: string, reqs: string[], soloOrden: string[], stem: string | null, nuevos: string[]): Record<string, string> {
    const unicos = [...new Set(reqs)];
    return {
        "@": objetivo,
        "<": reqs[0] ?? "",
        "^": unicos.join(" "),
        "+": reqs.join(" "),
        "?": nuevos.join(" "),
        "*": stem ?? "",
        "|": soloOrden.join(" "),
    };
}
function conVarsObjetivo(base: TablaVars, extra: DefVar[]): TablaVars {
    if (extra.length === 0)
        return base;
    const t: TablaVars = new Map(base);
    for (const d of extra) {
        const previa = d.suma ? t.get(d.nombre) : undefined;
        if (!previa) {
            t.set(d.nombre, d);
            continue;
        }
        const base_ = previa.sabor === "simple" ? previa.valor.replace(/\$/g, "$$$$") : previa.valor;
        t.set(d.nombre, { ...previa, sabor: "recursiva", valor: base_ === "" ? d.valor : `${base_} ${d.valor}`, linea: d.linea });
    }
    return t;
}
function actualizar(e: Estado, objetivo: string, varsHeredadas: DefVar[]): NodoPlan | null {
    const ya = e.nodos.get(objetivo);
    if (ya)
        return ya;
    const ciclo = e.enCurso.indexOf(objetivo);
    if (ciclo >= 0) {
        const cadena = [...e.enCurso.slice(ciclo), objetivo];
        e.ciclos.push(cadena);
        e.diags.push({
            gravedad: "error",
            regla: "dependencia-circular",
            linea: 0,
            datos: { cadena: cadena.join(" \u2192 ") },
        });
        return null;
    }
    if (++e.visitados > MAX_NODOS) {
        e.diags.push({ gravedad: "error", regla: "grafo-demasiado-grande", linea: 0, datos: { max: MAX_NODOS } });
        return null;
    }
    if (e.enCurso.length >= MAX_PROFUNDIDAD) {
        e.diags.push({
            gravedad: "error",
            regla: "cadena-demasiado-profunda",
            linea: 0,
            datos: { max: MAX_PROFUNDIDAD, objetivo },
        });
        return null;
    }
    e.enCurso.push(objetivo);
    const explicita = reglaExplicita(e.mk, objetivo);
    const esPhony = e.mk.phony.has(objetivo);
    const patron = explicita?.receta.length || esPhony ? null : reglaPatron(e, objetivo);
    const regla = patron?.regla ?? explicita ?? null;
    const stem = patron?.stem ?? null;
    const origenRegla: NodoPlan["origenRegla"] = patron ? (patron.regla.deFabrica ? "fabrica" : "patron") : explicita ? (explicita.patronObjetivo ? "estatica" : "explicita") : "ninguna";
    const stemEfectivo = stem ?? (explicita?.patronObjetivo ? casarPatron(explicita.patronObjetivo, objetivo) : null);
    const sustituir = (p: string) => (stemEfectivo !== null && p.includes("%")) ? aplicarPatron(p, stemEfectivo) : p;
    const requisitos = [
        ...(regla?.requisitos ?? []).map(sustituir),
        ...requisitosExtra(e.mk, objetivo, patron ? null : explicita).map(sustituir),
    ].map(p => ubicar(e, p));
    const soloOrden = [
        ...(regla?.soloOrden ?? []),
        ...(patron ? e.mk.reglas.filter(r => !r.patron && r.objetivos.includes(objetivo)).flatMap(r => r.soloOrden) : []),
    ].map(sustituir).map(p => ubicar(e, p));
    const varsAqui = [...varsHeredadas, ...(e.mk.varsObjetivo.get(objetivo) ?? [])];
    const hijos: string[] = [];
    for (const p of requisitos) {
        actualizar(e, p, varsAqui);
        hijos.push(p);
    }
    for (const p of soloOrden) {
        actualizar(e, p, varsAqui);
        hijos.push(p);
    }
    e.enCurso.pop();
    const mtimeAntes = e.fechas.get(objetivo) ?? null;
    const forzado = !!e.opts.forzarTodo;
    const supuesto = e.opts.suponerNuevos?.includes(objetivo) ?? false;
    let veredicto: Veredicto;
    const culpables: string[] = [];
    const nodosReq = requisitos.map(p => e.nodos.get(p)).filter((n): n is NodoPlan => !!n);
    const rehechos = nodosReq.filter(n => n.seReconstruye).map(n => n.objetivo);
    const masNuevos = mtimeAntes === null ? [] : requisitos.filter(p => {
        if (e.opts.suponerNuevos?.includes(p))
            return true;
        const t = e.fechas.get(p);
        return t !== undefined && t > mtimeAntes;
    });
    if (!regla && mtimeAntes === null && !esPhony) {
        veredicto = "sin-regla";
        e.diags.push({
            gravedad: "error",
            regla: "sin-regla-ni-fichero",
            linea: 0,
            datos: { objetivo },
        });
    }
    else if (!regla && !esPhony) {
        veredicto = "fuente";
    }
    else if (forzado) {
        veredicto = "forzado";
    }
    else if (esPhony) {
        veredicto = "phony";
    }
    else if (mtimeAntes === null) {
        veredicto = "no-existe";
    }
    else if (rehechos.length > 0) {
        veredicto = "requisito-rehecho";
        culpables.push(...rehechos);
    }
    else if (supuesto) {
        veredicto = "forzado";
    }
    else if (masNuevos.length > 0) {
        veredicto = "requisito-nuevo";
        culpables.push(...masNuevos);
    }
    else {
        veredicto = "al-dia";
    }
    const seReconstruye = veredicto === "phony" || veredicto === "no-existe"
        || veredicto === "requisito-rehecho" || veredicto === "requisito-nuevo" || veredicto === "forzado";
    const nuevosParaSigno = mtimeAntes === null ? requisitos : [...new Set([...masNuevos, ...rehechos])];
    const receta: string[] = [];
    if (regla && seReconstruye) {
        const vars = conVarsObjetivo(e.mk.vars, varsAqui);
        const autoRegla = automaticas(objetivo, requisitos, soloOrden, stemEfectivo, nuevosParaSigno);
        const aCorrer = regla.dobleDosPuntos
            ? e.mk.reglas.filter(r => r.dobleDosPuntos && !r.patron && r.objetivos.includes(objetivo)
                && (mtimeAntes === null || esPhony || forzado || !r.requisitos.length || r.requisitos.some(p => nuevosParaSigno.includes(p))))
            : [regla];
        const varios = (regla.agrupada || regla.patron) && regla.objetivos.length > 1;
        const clave = varios ? `${e.mk.reglas.indexOf(regla)}|${stemEfectivo ?? ""}` : "";
        const yaCorrio = varios && e.hechasDeUna.has(clave);
        if (varios)
            e.hechasDeUna.add(clave);
        for (const r of yaCorrio ? [] : aCorrer)
            for (const l of r.receta) {
                const auto = r === regla ? autoRegla : automaticas(objetivo, r.requisitos.map(sustituir), r.soloOrden, null, nuevosParaSigno);
                receta.push(expandir(l.texto, {
                    vars,
                    auto,
                    ficheros: [...e.fechas.keys()],
                    stubsShell: e.opts.stubsShell,
                    linea: l.linea,
                    diags: e.diags,
                    marcaNoFiable: e.noFiable,
                }));
            }
    }
    const sinReceta = !regla || (seReconstruye ? receta.length === 0 : regla.receta.length === 0);
    let mtimeDespues = mtimeAntes;
    if (seReconstruye && !sinReceta) {
        mtimeDespues = e.reloj++;
        e.fechas.set(objetivo, mtimeDespues);
        e.orden.push(objetivo);
    }
    const nodo: NodoPlan = {
        objetivo,
        origenRegla,
        reglaLinea: regla?.linea || null,
        stem: stemEfectivo,
        veredicto,
        culpables,
        requisitos,
        soloOrden,
        receta,
        mtimeAntes,
        mtimeDespues,
        seReconstruye,
        hijos,
        sinReceta,
    };
    e.nodos.set(objetivo, nodo);
    return nodo;
}
function calcularOndas(nodos: Map<string, NodoPlan>, orden: string[]): string[][] {
    const nivel = new Map<string, number>();
    const ondas: string[][] = [];
    for (const t of orden) {
        const n = nodos.get(t)!;
        let max = -1;
        for (const h of [...n.requisitos, ...n.soloOrden]) {
            const l = nivel.get(h);
            if (l !== undefined)
                max = Math.max(max, l);
        }
        const mio = max + 1;
        nivel.set(t, mio);
        (ondas[mio] ??= []).push(t);
    }
    return ondas.filter(o => o && o.length > 0);
}
function detectarCarreras(nodos: Map<string, NodoPlan>, ondas: string[][]): AvisoCarrera[] {
    const out: AvisoCarrera[] = [];
    for (const onda of ondas) {
        if (onda.length < 2)
            continue;
        for (const a of onda) {
            const na = nodos.get(a)!;
            const declarados = new Set([...na.requisitos, ...na.soloOrden]);
            for (const b of onda) {
                if (a === b || declarados.has(b))
                    continue;
                const nb = nodos.get(b)!;
                if (!nb.seReconstruye || nb.sinReceta)
                    continue;
                const menciona = na.receta.some(l => palabras(l).some(w => w === b || w.endsWith("/" + b)));
                if (!menciona)
                    continue;
                out.push({
                    a,
                    b,
                    ficheroImplicado: b,
                });
            }
        }
    }
    return out;
}
export function planificar(mk: MakefileLeido, ficheros: readonly FicheroVirtual[], opts: OpcionesPlan = {}): Plan {
    const fechas = new Map<string, number>();
    for (const f of ficheros)
        fechas.set(f.ruta, f.mtime);
    for (const r of opts.suponerNuevos ?? [])
        if (fechas.has(r))
            fechas.set(r, Number.MAX_SAFE_INTEGER - 1);
    const pedidos = (opts.objetivos && opts.objetivos.length > 0)
        ? opts.objetivos
        : (mk.objetivoPorDefecto ? [mk.objetivoPorDefecto] : []);
    const e: Estado = {
        mk,
        fechas,
        nodos: new Map(),
        enCurso: [],
        ciclos: [],
        orden: [],
        diags: [],
        reloj: Math.max(0, ...fechas.values()) + 1,
        opts,
        noFiable: { valor: mk.noFiable },
        visitados: 0,
        deFabrica: deFabricaActivas(mk),
        hechasDeUna: new Set(),
    };
    if (pedidos.length === 0) {
        e.diags.push({ gravedad: "error", regla: "sin-objetivo", linea: 0, datos: {} });
    }
    for (const t of pedidos)
        actualizar(e, t, []);
    const ondas = calcularOndas(e.nodos, e.orden);
    return {
        objetivosPedidos: pedidos,
        nodos: e.nodos,
        orden: e.orden,
        ondas,
        ciclos: e.ciclos,
        carreras: detectarCarreras(e.nodos, ondas),
        diags: e.diags,
        noFiable: e.noFiable.valor,
    };
}
