export type ReglaDiagDf = "linea-no-entendida" | "instruccion-desconocida" | "antes-del-from" | "sin-from";
export type DatosDf = Record<string, string | number>;
export interface DiagDf {
    gravedad: "error" | "aviso" | "info";
    regla: ReglaDiagDf;
    linea: number;
    datos: DatosDf;
}
export interface Instruccion {
    linea: number;
    clave: string;
    argumentos: string;
    banderas: Record<string, string>;
    crudo: string;
    etapa: number;
}
export interface Etapa {
    indice: number;
    nombre: string | null;
    base: string;
    desdeEtapa: number | null;
    instrucciones: Instruccion[];
}
export interface DockerfileLeido {
    instrucciones: Instruccion[];
    etapas: Etapa[];
    diags: DiagDf[];
}
const CLAVES = new Set([
    "FROM",
    "RUN",
    "CMD",
    "LABEL",
    "MAINTAINER",
    "EXPOSE",
    "ENV",
    "ADD",
    "COPY",
    "ENTRYPOINT",
    "VOLUME",
    "USER",
    "WORKDIR",
    "ARG",
    "ONBUILD",
    "STOPSIGNAL",
    "HEALTHCHECK",
    "SHELL",
]);
function extraerBanderas(args: string): {
    banderas: Record<string, string>;
    resto: string;
} {
    const banderas: Record<string, string> = {};
    let resto = args.trimStart();
    for (;;) {
        const m = /^--([A-Za-z][\w-]*)(?:=(\S+))?\s*/.exec(resto);
        if (!m)
            break;
        banderas[m[1]] = m[2] ?? "";
        resto = resto.slice(m[0].length);
    }
    return { banderas, resto: resto.trim() };
}
function marcasHeredoc(texto: string): {
    marca: string;
    tabs: boolean;
}[] {
    return [...texto.matchAll(/(?<!<)<<(-?)(["']?)([A-Za-z_]\w*)\2/g)].map(m => ({ marca: m[3], tabs: m[1] === "-" }));
}
export function leerDockerfile(texto: string): DockerfileLeido {
    const lineas = texto.split("\n");
    const instrucciones: Instruccion[] = [];
    const etapas: Etapa[] = [];
    const diags: DiagDf[] = [];
    let etapaActual = -1;
    const barra = /^\s*#\s*escape\s*=\s*`/i.test(texto) ? "`" : "\\";
    for (let i = 0; i < lineas.length; i++) {
        let cruda = lineas[i].replace(/\r$/, "");
        const numLinea = i + 1;
        if (cruda.trim() === "" || cruda.trimStart().startsWith("#"))
            continue;
        const partes: string[] = [];
        let actual = cruda;
        for (;;) {
            const t = actual.trimEnd();
            if (!t.endsWith(barra) || i + 1 >= lineas.length) {
                partes.push(t);
                break;
            }
            partes.push(t.slice(0, -1));
            i++;
            let sig = lineas[i].replace(/\r$/, "");
            while (sig.trimStart().startsWith("#") && i + 1 < lineas.length) {
                i++;
                sig = lineas[i].replace(/\r$/, "");
            }
            actual = sig.trimStart().startsWith("#") ? "" : sig;
        }
        cruda = partes.join(" ").replace(/\s+/g, " ").trim();
        const m = /^([A-Za-z]+)\s*([\s\S]*)$/.exec(cruda);
        if (!m) {
            diags.push({ gravedad: "error", regla: "linea-no-entendida", linea: numLinea, datos: {} });
            continue;
        }
        const clave = m[1].toUpperCase();
        if (!CLAVES.has(clave)) {
            diags.push({ gravedad: "error", regla: "instruccion-desconocida", linea: numLinea, datos: { instruccion: m[1] } });
            continue;
        }
        const { banderas, resto: resto0 } = extraerBanderas(m[2]);
        let resto = resto0;
        if (clave === "RUN" || clave === "COPY" || clave === "ADD") {
            for (const h of marcasHeredoc(resto0)) {
                const fin = lineas.findIndex((l, k) => k > i && (h.tabs ? l.replace(/^\t+/, "") : l).replace(/\r$/, "") === h.marca);
                if (fin < 0)
                    break;
                if (clave === "RUN")
                    resto += "\n" + lineas.slice(i + 1, fin).join("\n");
                i = fin;
            }
        }
        if (clave === "FROM") {
            const f = /^(\S+)(?:\s+[Aa][Ss]\s+(\S+))?$/.exec(resto);
            const base = f?.[1] ?? resto;
            const nombre = f?.[2] ?? null;
            const desdeEtapa = etapas.findIndex(e => e.nombre?.toLowerCase() === base.toLowerCase());
            etapaActual = etapas.length;
            etapas.push({ indice: etapaActual, nombre, base, desdeEtapa: desdeEtapa >= 0 ? desdeEtapa : null, instrucciones: [] });
        }
        else if (etapaActual < 0 && clave !== "ARG") {
            diags.push({ gravedad: "error", regla: "antes-del-from", linea: numLinea, datos: { instruccion: clave } });
            continue;
        }
        const ins: Instruccion = { linea: numLinea, clave, argumentos: resto, banderas, crudo: cruda, etapa: Math.max(etapaActual, 0) };
        instrucciones.push(ins);
        if (etapaActual >= 0)
            etapas[etapaActual].instrucciones.push(ins);
    }
    if (etapas.length === 0 && instrucciones.length > 0) {
        diags.push({ gravedad: "error", regla: "sin-from", linea: 1, datos: {} });
    }
    return { instrucciones, etapas, diags };
}
export function origenesYDestino(args: string): {
    origenes: string[];
    destino: string;
} {
    const t = args.trim();
    if (t.startsWith("[")) {
        try {
            const arr = JSON.parse(t) as unknown;
            if (Array.isArray(arr) && arr.every(x => typeof x === "string") && arr.length >= 2) {
                return { origenes: arr.slice(0, -1) as string[], destino: arr[arr.length - 1] as string };
            }
        }
        catch { }
    }
    const trozos = t.split(/\s+/).filter(Boolean);
    if (trozos.length < 2)
        return { origenes: trozos, destino: "" };
    return { origenes: trozos.slice(0, -1), destino: trozos[trozos.length - 1] };
}
function origenARegex(origen: string): RegExp {
    let p = origen.replace(/^(?:\.?\/)+/, "");
    if (p === "." || p === "./" || p === "")
        return /^.*$/;
    p = p.replace(/\/+$/, "");
    let re = "";
    for (let i = 0; i < p.length; i++) {
        const c = p[i];
        if (c === "*") {
            if (p[i + 1] === "*") {
                re += ".*";
                i++;
            }
            else
                re += "[^/]*";
        }
        else if (c === "?")
            re += "[^/]";
        else if (c === "[" && p.indexOf("]", i + 2) > 0) {
            const fin = p.indexOf("]", i + 2);
            re += "[" + p.slice(i + 1, fin).replace(/[\\[]/g, "\\$&") + "]";
            i = fin;
        }
        else
            re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
    }
    return new RegExp("^" + re + "(?:/.*)?$");
}
function ajenoAlContexto(o: string): boolean {
    return /^(?:[a-z][a-z0-9+.-]*:\/\/|git@)/i.test(o) || o.startsWith("<<") || /\$/.test(o);
}
function variablesEn(df: DockerfileLeido, ins: Instruccion): Record<string, string> {
    const globales: Record<string, string> = {};
    for (const x of df.instrucciones) {
        if (x.clave === "FROM")
            break;
        if (x.clave === "ARG")
            Object.assign(globales, parejas(x.argumentos));
    }
    if (ins.clave === "FROM")
        return globales;
    const deEtapa = (n: number, soloEnv: boolean, vistas: Set<number>): Record<string, string> => {
        const e = df.etapas[n];
        if (!e || vistas.has(n))
            return {};
        vistas.add(n);
        const env = e.desdeEtapa !== null ? deEtapa(e.desdeEtapa, true, vistas) : {};
        const arg: Record<string, string> = {};
        for (const x of e.instrucciones) {
            if (x === ins)
                break;
            if (x.clave === "ENV")
                for (const [k, v] of Object.entries(parejas(x.argumentos)))
                    env[k] = expandir(v, { ...arg, ...env });
            if (x.clave === "ARG") {
                for (const n0 of x.argumentos.split(/\s+/))
                    if (!n0.includes("=") && globales[n0] !== undefined)
                        arg[n0] = globales[n0];
                for (const [k, v] of Object.entries(parejas(x.argumentos)))
                    arg[k] = expandir(v, { ...globales, ...arg, ...env });
            }
        }
        return soloEnv ? env : { ...arg, ...env };
    };
    return deEtapa(ins.etapa, false, new Set());
}
function parejas(args: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const m of args.matchAll(/([A-Za-z_]\w*)=("(?:[^"\\]|\\.)*"|'[^']*'|\S*)/g))
        out[m[1]] = m[2].replace(/^(["'])([\s\S]*)\1$/, "$2");
    const vieja = /^([A-Za-z_]\w*)\s+([^=]+)$/.exec(args);
    if (vieja && !Object.keys(out).length)
        out[vieja[1]] = vieja[2].trim();
    return out;
}
function expandir(texto: string, vars: Record<string, string>): string {
    return texto.replace(/\$\{(\w+)(?::-([^}]*))?\}|\$(\w+)/g, (t, a?: string, def?: string, b?: string) => vars[(a ?? b) as string] || def || t);
}
export function ficherosDeCopia(args: string, contexto: readonly string[]): string[] {
    const { origenes } = origenesYDestino(args);
    const out = new Set<string>();
    for (const o of origenes) {
        if (ajenoAlContexto(o))
            continue;
        const re = origenARegex(o);
        for (const f of contexto)
            if (re.test(f))
                out.add(f);
    }
    return [...out].sort();
}
export type MotivoCapa = "cacheada" | "fichero-cambiado" | "capa-anterior" | "etapa-anterior";
export interface Capa {
    instruccion: Instruccion;
    aporta: string[];
    culpables: string[];
    rehecha: boolean;
    motivo: MotivoCapa;
}
export interface FicheroContexto {
    ruta: string;
    mtime: number;
}
export interface Simulacion {
    capas: Capa[];
    rehechas: number;
    total: number;
    primeraRehecha: Instruccion | null;
    runsRehechos: Instruccion[];
}
export function simularCache(df: DockerfileLeido, contexto: readonly FicheroContexto[], tUltimaConstruccion: number): Simulacion {
    const rutas = contexto.map(f => f.ruta);
    const cambiado = (r: string) => (contexto.find(f => f.ruta === r)?.mtime ?? 0) > tUltimaConstruccion;
    const capas: Capa[] = [];
    const rotaEtapa = new Map<number, boolean>();
    for (const ins of df.instrucciones) {
        const etapa = ins.etapa;
        let aporta: string[] = [];
        let culpables: string[] = [];
        let rehecha = false;
        let motivo: MotivoCapa = "cacheada";
        const padre = df.etapas[etapa]?.desdeEtapa ?? null;
        if (ins.clave === "FROM" && padre !== null && rotaEtapa.get(padre)) {
            rehecha = true;
            motivo = "etapa-anterior";
        }
        if (rotaEtapa.get(etapa)) {
            rehecha = true;
            motivo = "capa-anterior";
        }
        if (!rehecha && (ins.clave === "COPY" || ins.clave === "ADD")) {
            const desde = ins.banderas["from"];
            if (desde !== undefined) {
                const idx = df.etapas.findIndex(e => e.nombre?.toLowerCase() === desde.toLowerCase() || String(e.indice) === desde);
                if (idx >= 0 && rotaEtapa.get(idx)) {
                    rehecha = true;
                    motivo = "etapa-anterior";
                }
            }
            else {
                aporta = ficherosDeCopia(expandir(ins.argumentos, variablesEn(df, ins)), rutas);
                culpables = aporta.filter(cambiado);
                if (culpables.length > 0) {
                    rehecha = true;
                    motivo = "fichero-cambiado";
                }
            }
        }
        if (rehecha)
            rotaEtapa.set(etapa, true);
        capas.push({ instruccion: ins, aporta, culpables, rehecha, motivo });
    }
    const rehechas = capas.filter(c => c.rehecha);
    return {
        capas,
        rehechas: rehechas.length,
        total: capas.length,
        primeraRehecha: rehechas[0]?.instruccion ?? null,
        runsRehechos: rehechas.filter(c => c.instruccion.clave === "RUN").map(c => c.instruccion),
    };
}
export type ReglaAvisoDf = ReglaDiagDf | "copia-amplia-antes-de-instalar" | "copia-sin-origen" | "copia-comodin-vacio" | "apt-update-separado" | "base-sin-fijar";
export interface AvisoDf {
    regla: ReglaAvisoDf;
    gravedad: "error" | "aviso" | "info";
    linea: number;
    datos: DatosDf;
}
const INSTALADORES: {
    re: RegExp;
    manifiesto: string;
}[] = [
    { re: /\bnpm\s+(ci|install|i)\b/, manifiesto: "package.json package-lock.json" },
    { re: /\byarn(?:\s+--?[\w-]+(?:=\S+)?)*\s*(?:\binstall\b|$|[\n;&|])/, manifiesto: "package.json yarn.lock" },
    { re: /\bpnpm\s+(i|install)\b/, manifiesto: "package.json pnpm-lock.yaml" },
    { re: /\bpip3?\s+install\b/, manifiesto: "requirements.txt" },
    { re: /\bpoetry\s+install\b/, manifiesto: "pyproject.toml poetry.lock" },
    { re: /\bbundle\s+install\b/, manifiesto: "Gemfile Gemfile.lock" },
    { re: /\bgo\s+mod\s+download\b/, manifiesto: "go.mod go.sum" },
    { re: /\bcargo\s+(build|fetch)\b/, manifiesto: "Cargo.toml Cargo.lock" },
    { re: /\bmvn\b[^|]*\bdependency:go-offline\b/, manifiesto: "pom.xml" },
    { re: /\bcomposer\s+install\b/, manifiesto: "composer.json composer.lock" },
];
function instalaElProyecto(cmd: string, inst: {
    re: RegExp;
    manifiesto: string;
}): boolean {
    if (!inst.re.test(cmd))
        return false;
    if (inst.manifiesto === "requirements.txt")
        return /\bpip3?\s+install\b[^\n;&|]*\s(?:-r|--requirement|-e|\.)/.test(cmd);
    return !/\b(?:npm|pnpm)\s+[^\n;&|]*(?:\s-g\b|--global\b)/.test(cmd);
}
function esCopiaAmplia(origenes: string[]): boolean {
    return origenes.some(o => {
        const p = o.replace(/^(?:\.?\/)+/, "").replace(/\/+$/, "");
        return p === "" || p === "." || p === "*" || p === "**";
    });
}
export function revisarDockerfile(df: DockerfileLeido, contexto: readonly string[] = []): AvisoDf[] {
    const out: AvisoDf[] = [];
    for (const d of df.diags) {
        if (d.gravedad === "error") {
            out.push({ regla: d.regla, gravedad: "error", linea: d.linea, datos: d.datos });
        }
    }
    for (const etapa of df.etapas) {
        const ins = etapa.instrucciones;
        for (let i = 0; i < ins.length; i++) {
            const a = ins[i];
            if (a.clave !== "COPY" && a.clave !== "ADD")
                continue;
            if (a.banderas["from"] !== undefined)
                continue;
            const { origenes } = origenesYDestino(a.argumentos);
            if (esCopiaAmplia(origenes)) {
                for (let j = i + 1; j < ins.length; j++) {
                    if (ins[j].clave !== "RUN")
                        continue;
                    const inst = INSTALADORES.find(x => x.re.test(ins[j].argumentos));
                    if (!inst)
                        continue;
                    if (ins.slice(0, i).some(x => x.clave === "RUN" && instalaElProyecto(x.argumentos, inst)))
                        continue;
                    out.push({
                        regla: "copia-amplia-antes-de-instalar",
                        gravedad: "aviso",
                        linea: a.linea,
                        datos: { lineaInstala: ins[j].linea, manifiesto: inst.manifiesto },
                    });
                    break;
                }
            }
            if (contexto.length > 0) {
                const reales = origenesYDestino(expandir(a.argumentos, variablesEn(df, a))).origenes.filter(o => !ajenoAlContexto(o));
                const vacios = reales.filter(o => { const re = origenARegex(o); return !contexto.some(f => re.test(f)); });
                const faltan = vacios.filter(o => !/[*?[]/.test(o));
                if (faltan.length) {
                    out.push({ regla: "copia-sin-origen", gravedad: "error", linea: a.linea, datos: { instruccion: a.crudo, falta: faltan.join(", ") } });
                }
                else if (reales.length && vacios.length === origenes.length) {
                    out.push({ regla: "copia-comodin-vacio", gravedad: "aviso", linea: a.linea, datos: { instruccion: a.crudo } });
                }
            }
        }
        for (let i = 0; i < ins.length; i++) {
            if (ins[i].clave !== "RUN")
                continue;
            if (!/\bapt-get\s+update\b/.test(ins[i].argumentos))
                continue;
            if (/\bapt-get\s+(-[^\s]+\s+)*install\b/.test(ins[i].argumentos))
                continue;
            const luego = ins.slice(i + 1).find(x => x.clave === "RUN" && /\bapt-get\s+(-[^\s]+\s+)*install\b/.test(x.argumentos));
            if (!luego)
                continue;
            out.push({
                regla: "apt-update-separado",
                gravedad: "aviso",
                linea: ins[i].linea,
                datos: { lineaInstall: luego.linea },
            });
            break;
        }
        const from = ins.find(x => x.clave === "FROM");
        if (from && etapa.desdeEtapa === null) {
            const base = expandir(etapa.base, variablesEn(df, from));
            const final = base.slice(base.lastIndexOf("/") + 1);
            if (base !== "scratch" && !base.includes("$") && !base.includes("@") && (!final.includes(":") || /:latest$/.test(final))) {
                out.push({ regla: "base-sin-fijar", gravedad: "info", linea: from.linea, datos: { base } });
            }
        }
    }
    return out.sort((a, b) => a.linea - b.linea || a.regla.localeCompare(b.regla));
}
