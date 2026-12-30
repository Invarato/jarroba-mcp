import { Injectable, signal } from "@angular/core";
import { esIncrustado } from "../shared/incrustado";
import { ERROR_COPY, esCopyStdin, volcadoAPostgres } from "../shared/sql/volcado";
import { contiene, conteos, copiar, estaVacia, existeBaseIdb, marcar, migrar, MotorPg, restaurar, resumen, tieneMarca } from "./pg-migracion/pg-migracion";
export interface PgField {
    name: string;
    typeId: number;
}
export interface PgResult {
    rows: Record<string, unknown>[];
    fields: PgField[];
    affected: number;
    error?: string;
    errorInfo?: PgErrorDetail;
    ms: number;
}
export interface PgErrorDetail {
    position?: number;
    code?: string;
    detail?: string;
    hint?: string;
    table?: string;
    column?: string;
    constraint?: string;
}
interface Artefactos {
    pgliteWasmModule: WebAssembly.Module;
    initdbWasmModule: WebAssembly.Module;
    fsBundle: Blob;
    extensions: Record<string, unknown>;
}
let artefactos: Promise<Artefactos> | null = null;
let artefactosListos = false;
let artefactosViejos: Promise<Artefactos> | null = null;
const ASSETS_NUEVO = "assets/pglite/";
const ASSETS_VIEJO = "assets/pglite-pg18/";
export type EstadoMigracion = {
    estado: "migrando";
} | {
    estado: "hecha";
    tablas: number;
    filas: number;
    ms: number;
} | {
    estado: "fallida";
    error: string;
} | {
    estado: "dudosa";
    tablas: number;
    filas: number;
    error?: string;
};
export async function comoGzip(b: ArrayBuffer): Promise<ArrayBuffer> {
    const u = new Uint8Array(b, 0, Math.min(2, b.byteLength));
    if (u[0] === 31 && u[1] === 139)
        return b;
    return new Response(new Blob([b]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
}
export function olvidarCargaDelMotor(): void { artefactos = null; artefactosListos = false; artefactosViejos = null; }
async function descargarArtefactos(base: string): Promise<Artefactos> {
    const bytes = (f: string) => fetch(base + f).then(r => {
        if (!r.ok)
            throw new Error(`pglite: HTTP ${r.status} al descargar ${base}${f}`);
        return r.arrayBuffer();
    });
    const [pgWasm, initWasm, dataBuf] = await Promise.all([
        bytes("pglite.wasm"),
        bytes("initdb.wasm"),
        bytes("pglite.data"),
    ]);
    const [pgliteWasmModule, initdbWasmModule] = await Promise.all([
        WebAssembly.compile(pgWasm),
        WebAssembly.compile(initWasm),
    ]);
    const tar = (f: string) => bytes(f).then(comoGzip);
    const [trgm, unacc, vec] = await Promise.all([tar("pg_trgm.tar.gz"), tar("unaccent.tar.gz"), tar("vector.tar.gz")]);
    const blobUrl = (b: ArrayBuffer) => URL.createObjectURL(new Blob([b], { type: "application/gzip" }));
    const urls: Record<string, string> = { pg_trgm: blobUrl(trgm), unaccent: blobUrl(unacc), vector: blobUrl(vec) };
    const contrib = (name: string) => ({ name, setup: async () => ({ bundlePath: new URL(urls[name]) }) });
    const extensions = { unaccent: contrib("unaccent"), pg_trgm: contrib("pg_trgm"), vector: contrib("vector") };
    const fsBundle = { arrayBuffer: () => Promise.resolve(dataBuf) } as unknown as Blob;
    return { pgliteWasmModule, initdbWasmModule, fsBundle, extensions };
}
async function ejecutar(pg: {
    exec(q: string): Promise<RawResult[]>;
}, sql: string): Promise<RawResult[]> {
    const listo = volcadoAPostgres(sql);
    cortarCopy(listo);
    try {
        return await pg.exec(listo);
    }
    catch (e) {
        if (listo !== sql && e && typeof e === "object")
            delete (e as {
                position?: unknown;
            }).position;
        throw e;
    }
}
function cortarCopy(sql: string): void {
    if (esCopyStdin(sql))
        throw Object.assign(new Error(ERROR_COPY), { code: "0A000" });
}
@Injectable({ providedIn: "root" })
export class PgEngineService {
    readonly ready = signal(false);
    readonly booting = signal(false);
    private pg: unknown = null;
    private initPromise: Promise<void> | null = null;
    protected nombreBase = "jt-dbstudio-19";
    protected nombreBaseVieja = "jt-dbstudio";
    readonly migracion = signal<EstadoMigracion | null>(null);
    private cierre: Promise<void> | null = null;
    private enCurso = new Set<Promise<unknown>>();
    private async cargar(): Promise<Artefactos> {
        const enFrio = !artefactosListos;
        if (enFrio)
            this.booting.set(true);
        try {
            return await this.cargarUnaVez();
        }
        finally {
            if (enFrio && !this.initPromise)
                this.booting.set(false);
        }
    }
    private cargarUnaVez(): Promise<Artefactos> {
        artefactos ??= descargarArtefactos(ASSETS_NUEVO)
            .then(a => { artefactosListos = true; return a; })
            .catch(err => { artefactos = null; throw err; });
        return artefactos;
    }
    private ensure(): Promise<void> {
        if (this.initPromise)
            return this.initPromise;
        this.booting.set(true);
        this.initPromise = (async () => {
            if (this.cierre)
                await this.cierre;
            if (esIncrustado()) {
                this.pg = await this.abrirNueva("memory://");
            }
            else {
                this.pg = await this.conCerrojo(() => this.abrirPersistente());
            }
            this.ready.set(true);
            this.booting.set(false);
        })().catch(err => {
            this.booting.set(false);
            this.initPromise = null;
            throw err;
        });
        return this.initPromise;
    }
    private async conCerrojo<T>(fn: () => Promise<T>): Promise<T> {
        if (typeof navigator === "undefined" || !navigator.locks)
            return fn();
        return await navigator.locks.request(`jt-pg-migracion:${this.nombreBase}`, fn) as T;
    }
    private async abrirPersistente(): Promise<MotorPg> {
        const dir = `idb://${this.nombreBase}`;
        const [hayNueva, hayVieja] = [await existeBaseIdb(this.nombreBase), await existeBaseIdb(this.nombreBaseVieja)];
        if (!hayVieja)
            return this.abrirNueva(dir);
        if (!hayNueva)
            return this.migrarBaseVieja();
        const nueva = await this.abrirNueva(dir);
        if (await tieneMarca(nueva))
            return nueva;
        if (await estaVacia(nueva)) {
            await nueva.close();
            return this.migrarBaseVieja();
        }
        try {
            const vieja = await this.abrirVieja();
            let antes: Map<string, number>;
            try {
                antes = await conteos(vieja);
            }
            finally {
                await vieja.close().catch(() => undefined);
            }
            if (contiene(await conteos(nueva), antes))
                await marcar(nueva);
            else
                this.migracion.set({ estado: "dudosa", tablas: antes.size, filas: [...antes.values()].reduce((a, b) => a + b, 0) });
        }
        catch (e) {
            console.error("pglite: no se pudo mirar la base anterior de /dbstudio; se mirar\u00E1 en la pr\u00F3xima visita", e);
        }
        return nueva;
    }
    recuperarBaseVieja(): Promise<boolean> {
        return this.seguir((async () => {
            const m = this.migracion();
            if (m?.estado !== "dudosa" || !this.pg)
                return false;
            const t0 = performance.now();
            this.migracion.set({ estado: "migrando" });
            try {
                const copia = await copiar(() => this.abrirVieja(), v => this.volcarVieja(v));
                await restaurar(this.pg as MotorPg, copia, true);
                this.migracion.set({ estado: "hecha", ...resumen(copia, t0) });
                return true;
            }
            catch (e) {
                console.error("pglite: no se pudo recuperar la base anterior de /dbstudio", e);
                this.migracion.set({ ...m, error: e instanceof Error ? e.message : String(e) });
                return false;
            }
        })());
    }
    conservarBaseActual(): Promise<void> {
        return this.seguir((async () => {
            if (this.migracion()?.estado !== "dudosa" || !this.pg)
                return;
            await marcar(this.pg as MotorPg);
            this.migracion.set(null);
        })());
    }
    private async abrirNueva(dataDir: string): Promise<MotorPg> {
        const { PGlite } = await import("@electric-sql/pglite");
        const w = await this.cargar();
        return await PGlite.create(dataDir, {
            pgliteWasmModule: w.pgliteWasmModule,
            initdbWasmModule: w.initdbWasmModule,
            fsBundle: w.fsBundle,
            extensions: w.extensions as never,
        }) as unknown as MotorPg;
    }
    protected async abrirVieja(): Promise<MotorPg> {
        const { PGlite } = await import("pglite-pg18");
        artefactosViejos ??= descargarArtefactos(ASSETS_VIEJO).catch(err => { artefactosViejos = null; throw err; });
        const w = await artefactosViejos;
        return await PGlite.create(`idb://${this.nombreBaseVieja}`, {
            pgliteWasmModule: w.pgliteWasmModule,
            initdbWasmModule: w.initdbWasmModule,
            fsBundle: w.fsBundle,
            extensions: w.extensions as never,
        }) as unknown as MotorPg;
    }
    protected async volcarVieja(vieja: MotorPg): Promise<string> {
        const { pgDump } = await import("./pg-migracion/pg-dump-pg18");
        const wasmUrl = new URL(`${ASSETS_VIEJO}pg_dump.wasm`, document.baseURI).href;
        return (await pgDump({ pg: vieja, args: ["--no-owner"], wasmUrl })).text();
    }
    private async migrarBaseVieja(): Promise<MotorPg> {
        this.migracion.set({ estado: "migrando" });
        try {
            const { motor, resultado } = await migrar({
                abrirVieja: () => this.abrirVieja(),
                abrirNueva: () => this.abrirNueva(`idb://${this.nombreBase}`),
                volcar: (vieja) => this.volcarVieja(vieja),
            });
            this.migracion.set({ estado: "hecha", ...resultado });
            return motor;
        }
        catch (e) {
            console.error("pglite: no se pudo migrar la base de /dbstudio a la versi\u00F3n nueva; se abre con la anterior", e);
            this.migracion.set({ estado: "fallida", error: e instanceof Error ? e.message : String(e) });
            return await this.abrirVieja();
        }
    }
    async cerrar(): Promise<void> {
        const abriendo = this.initPromise;
        if (!abriendo)
            return this.cierre ?? undefined;
        this.initPromise = null;
        this.ready.set(false);
        this.cierre = (async () => {
            try {
                await abriendo;
            }
            catch {
                return;
            }
            await Promise.allSettled([...this.enCurso]);
            const pg = this.pg as {
                close?(): Promise<void>;
            } | null;
            this.pg = null;
            try {
                await pg?.close?.();
            }
            catch { }
        })();
        try {
            await this.cierre;
        }
        finally {
            this.cierre = null;
        }
    }
    private seguir<T>(p: Promise<T>): Promise<T> {
        this.enCurso.add(p);
        void p.finally(() => this.enCurso.delete(p)).catch(() => undefined);
        return p;
    }
    async warmup(): Promise<void> {
        await this.ensure();
    }
    exec(sql: string): Promise<PgResult[]> { return this.seguir(this.execAbierta(sql)); }
    private async execAbierta(sql: string): Promise<PgResult[]> {
        await this.ensure();
        const pg = this.pg as {
            exec(q: string): Promise<RawResult[]>;
        };
        const start = performance.now();
        try {
            const results = await ejecutar(pg, sql);
            const ms = performance.now() - start;
            return this.mapScript(results, ms);
        }
        catch (e) {
            return [this.fail(e, start)];
        }
    }
    query(sql: string, params: unknown[] = []): Promise<PgResult> { return this.seguir(this.queryAbierta(sql, params)); }
    private async queryAbierta(sql: string, params: unknown[]): Promise<PgResult> {
        await this.ensure();
        const pg = this.pg as {
            query(q: string, p?: unknown[]): Promise<RawResult>;
        };
        const start = performance.now();
        try {
            cortarCopy(sql);
            const r = await pg.query(sql, params);
            return this.map(r, performance.now() - start);
        }
        catch (e) {
            return this.fail(e, start);
        }
    }
    async withScratch<T>(fn: (run: (sql: string) => Promise<PgResult[]>) => Promise<T>): Promise<T> {
        const w = await this.cargar();
        const { PGlite } = await import("@electric-sql/pglite");
        const scratch = await PGlite.create(w as never) as {
            exec(q: string): Promise<RawResult[]>;
            close?(): Promise<void>;
        };
        const run = async (sql: string): Promise<PgResult[]> => {
            const start = performance.now();
            try {
                const rs = await ejecutar(scratch, sql);
                return this.mapScript(rs, performance.now() - start);
            }
            catch (e) {
                return [this.fail(e, start)];
            }
        };
        try {
            return await fn(run);
        }
        finally {
            try {
                await scratch.close?.();
            }
            catch { }
        }
    }
    async createScratch(): Promise<{
        exec(sql: string): Promise<PgResult[]>;
        query(sql: string, params?: unknown[]): Promise<PgResult>;
        close(): Promise<void>;
    }> {
        const w = await this.cargar();
        const { PGlite } = await import("@electric-sql/pglite");
        const s = await PGlite.create(w as never) as {
            exec(q: string): Promise<RawResult[]>;
            query(q: string, p?: unknown[]): Promise<RawResult>;
            close?(): Promise<void>;
        };
        return {
            exec: async (sql: string) => {
                const start = performance.now();
                try {
                    const rs = await ejecutar(s, sql);
                    return this.mapScript(rs, performance.now() - start);
                }
                catch (e) {
                    return [this.fail(e, start)];
                }
            },
            query: async (sql: string, params: unknown[] = []) => {
                const start = performance.now();
                try {
                    cortarCopy(sql);
                    return this.map(await s.query(sql, params), performance.now() - start);
                }
                catch (e) {
                    return this.fail(e, start);
                }
            },
            close: async () => { try {
                await s.close?.();
            }
            catch { } },
        };
    }
    dump(): Promise<Blob> { return this.seguir(this.dumpAbierta()); }
    private async dumpAbierta(): Promise<Blob> {
        await this.ensure();
        const pg = this.pg as {
            dumpDataDir(): Promise<Blob | File>;
        };
        return pg.dumpDataDir();
    }
    private mapScript(rs: RawResult[], ms: number): PgResult[] {
        let previo = 0;
        return rs.map(r => {
            const total = r.affectedRows ?? 0;
            const m = this.map(r, ms);
            m.affected = Math.max(0, total - previo);
            previo = Math.max(previo, total);
            return m;
        });
    }
    private map(r: RawResult, ms: number): PgResult {
        return {
            rows: (r.rows ?? []) as Record<string, unknown>[],
            fields: (r.fields ?? []).map(f => ({ name: f.name, typeId: f.dataTypeID })),
            affected: r.affectedRows ?? 0,
            ms,
        };
    }
    private fail(e: unknown, start: number): PgResult {
        return {
            rows: [],
            fields: [],
            affected: 0,
            error: this.msg(e),
            errorInfo: this.detail(e),
            ms: performance.now() - start,
        };
    }
    private detail(e: unknown): PgErrorDetail | undefined {
        if (!e || typeof e !== "object")
            return undefined;
        const x = e as Record<string, unknown>;
        const str = (k: string) => (typeof x[k] === "string" && x[k] ? String(x[k]) : undefined);
        const pos = Number(x["position"]);
        const out: PgErrorDetail = {
            position: Number.isFinite(pos) && pos > 0 ? pos : undefined,
            code: str("code"),
            detail: str("detail"),
            hint: str("hint"),
            table: str("table"),
            column: str("column"),
            constraint: str("constraint"),
        };
        return Object.values(out).some(v => v !== undefined) ? out : undefined;
    }
    private msg(e: unknown): string {
        if (e && typeof e === "object" && "message" in e)
            return String((e as {
                message: unknown;
            }).message);
        return String(e);
    }
}
interface RawResult {
    rows?: unknown[];
    affectedRows?: number;
    fields?: {
        name: string;
        dataTypeID: number;
    }[];
}
