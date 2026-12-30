export interface MotorPg {
    exec(sql: string): Promise<unknown>;
    query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{
        rows: T[];
    }>;
    close(): Promise<void>;
}
export interface ResultadoMigracion {
    tablas: number;
    filas: number;
    ms: number;
}
export const nombreIdb = (nombre: string) => `/pglite/${nombre}`;
export async function existeBaseIdb(nombre: string): Promise<boolean> {
    if (typeof indexedDB === "undefined")
        return false;
    const idb = nombreIdb(nombre);
    try {
        const lista = await (indexedDB as IDBFactory & {
            databases?: () => Promise<IDBDatabaseInfo[]>;
        }).databases?.();
        if (lista)
            return lista.some(d => d.name === idb);
    }
    catch { }
    return new Promise<boolean>(res => {
        let nueva = false;
        const r = indexedDB.open(idb);
        r.onupgradeneeded = () => { nueva = true; };
        r.onerror = () => res(false);
        r.onsuccess = () => {
            const db = r.result;
            const hay = db.objectStoreNames.length > 0;
            db.close();
            if (nueva || !hay)
                indexedDB.deleteDatabase(idb);
            res(hay && !nueva);
        };
    });
}
export function borrarBaseIdb(nombre: string, topeMs = 10000): Promise<boolean> {
    if (typeof indexedDB === "undefined")
        return Promise.resolve(false);
    return new Promise(res => {
        const tope = setTimeout(() => res(false), topeMs);
        const q = indexedDB.deleteDatabase(nombreIdb(nombre));
        q.onsuccess = () => { clearTimeout(tope); res(true); };
        q.onerror = () => { clearTimeout(tope); res(false); };
    });
}
const id = (n: string) => "\"" + n.replace(/"/g, "\"\"") + "\"";
export async function rolesSql(db: MotorPg): Promise<string> {
    const roles = (await db.query<{
        rolname: string;
        rolsuper: boolean;
        rolinherit: boolean;
        rolcreaterole: boolean;
        rolcreatedb: boolean;
        rolcanlogin: boolean;
        rolreplication: boolean;
        rolbypassrls: boolean;
        rolconnlimit: number;
    }>(`SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls, rolconnlimit
      FROM pg_roles WHERE rolname <> current_user AND rolname !~ '^pg_' ORDER BY rolname`)).rows;
    const miembros = (await db.query<{
        rol: string;
        miembro: string;
        admin_option: boolean;
    }>(`SELECT r.rolname AS rol, m.rolname AS miembro, am.admin_option FROM pg_auth_members am
       JOIN pg_roles r ON r.oid = am.roleid JOIN pg_roles m ON m.oid = am.member
      WHERE m.rolname <> current_user AND r.rolname !~ '^pg_' AND m.rolname !~ '^pg_' ORDER BY 1, 2`)).rows;
    let s = "";
    for (const r of roles) {
        const a = [r.rolsuper ? "SUPERUSER" : "NOSUPERUSER", r.rolinherit ? "INHERIT" : "NOINHERIT", r.rolcreaterole ? "CREATEROLE" : "NOCREATEROLE", r.rolcreatedb ? "CREATEDB" : "NOCREATEDB", r.rolcanlogin ? "LOGIN" : "NOLOGIN", r.rolreplication ? "REPLICATION" : "NOREPLICATION", r.rolbypassrls ? "BYPASSRLS" : "NOBYPASSRLS", `CONNECTION LIMIT ${Number(r.rolconnlimit)}`];
        s += `DO $jtrol$ BEGIN CREATE ROLE ${id(r.rolname)}; EXCEPTION WHEN duplicate_object THEN NULL; END $jtrol$;\n`;
        s += `ALTER ROLE ${id(r.rolname)} ${a.join(" ")};\n`;
    }
    for (const m of miembros)
        s += `GRANT ${id(m.rol)} TO ${id(m.miembro)}${m.admin_option ? " WITH ADMIN OPTION" : ""};\n`;
    return s;
}
export async function conteos(db: MotorPg): Promise<Map<string, number>> {
    const tablas = (await db.query<{
        esquema: string;
        tabla: string;
    }>(`SELECT n.nspname AS esquema, c.relname AS tabla FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE c.relkind IN ('r', 'p') AND n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname !~ '^pg_'
      ORDER BY 1, 2`)).rows;
    const out = new Map<string, number>();
    for (const t of tablas) {
        const r = await db.query<{
            n: number;
        }>(`SELECT count(*)::int AS n FROM ${id(t.esquema)}.${id(t.tabla)}`);
        out.set(`${t.esquema}.${t.tabla}`, Number(r.rows[0]?.n ?? 0));
    }
    return out;
}
export function diferencias(antes: Map<string, number>, despues: Map<string, number>): string[] {
    const out: string[] = [];
    for (const [t, n] of antes)
        if (despues.get(t) !== n)
            out.push(`${t}: ${n} → ${despues.get(t) ?? "no est\u00E1"}`);
    for (const t of despues.keys())
        if (!antes.has(t))
            out.push(`${t}: sobra`);
    return out;
}
const MARCA = "jt.migracion=hecha";
export async function marcar(db: MotorPg): Promise<void> {
    await db.exec(`DO $jt$ BEGIN EXECUTE format('ALTER DATABASE %I SET jt.migracion = %L', current_database(), 'hecha'); END $jt$;`);
}
export async function tieneMarca(db: MotorPg): Promise<boolean> {
    return (await db.query(`SELECT 1 FROM pg_db_role_setting s JOIN pg_database d ON d.oid = s.setdatabase
    WHERE d.datname = current_database() AND s.setrole = 0 AND '${MARCA}' = ANY(s.setconfig)`)).rows.length > 0;
}
export async function estaVacia(db: MotorPg): Promise<boolean> {
    const suyo = `n.nspname <> 'information_schema' AND n.nspname !~ '^pg_'`;
    const sinExt = (cat: string) => `NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid = '${cat}'::regclass AND d.objid = x.oid AND d.deptype = 'e')`;
    const r = await db.query<{
        n: number;
    }>(`SELECT (
      (SELECT count(*) FROM pg_class x JOIN pg_namespace n ON n.oid = x.relnamespace WHERE ${suyo} AND ${sinExt("pg_class")})
    + (SELECT count(*) FROM pg_proc x JOIN pg_namespace n ON n.oid = x.pronamespace WHERE ${suyo} AND ${sinExt("pg_proc")})
    + (SELECT count(*) FROM pg_type x JOIN pg_namespace n ON n.oid = x.typnamespace WHERE ${suyo} AND ${sinExt("pg_type")})
    + (SELECT count(*) FROM pg_namespace n WHERE ${suyo} AND n.nspname <> 'public'))::int AS n`);
    return Number(r.rows[0]?.n ?? 0) === 0;
}
export function contiene(nueva: Map<string, number>, vieja: Map<string, number>): boolean {
    return [...vieja].every(([t, n]) => (nueva.get(t) ?? -1) >= n);
}
export interface Copia {
    roles: string;
    volcado: string;
    conteos: Map<string, number>;
    esquemas: string[];
}
const ESQUEMAS = `SELECT nspname AS e FROM pg_namespace WHERE nspname <> 'information_schema' AND nspname !~ '^pg_' ORDER BY 1`;
export async function copiar(abrirVieja: () => Promise<MotorPg>, volcar: (vieja: MotorPg) => Promise<string>): Promise<Copia> {
    const vieja = await abrirVieja();
    try {
        const roles = await rolesSql(vieja);
        const filas = await conteos(vieja);
        const esquemas = (await vieja.query<{
            e: string;
        }>(ESQUEMAS)).rows.map(r => r.e);
        return { roles, conteos: filas, esquemas, volcado: await volcar(vieja) };
    }
    finally {
        await vieja.close().catch(() => undefined);
    }
}
async function apartarEsquemas(db: MotorPg, deLaCopia: string[]): Promise<void> {
    const hay = (await db.query<{
        e: string;
    }>(ESQUEMAS)).rows.map(r => r.e);
    const usados = new Set([...hay, ...deLaCopia]);
    for (const e of hay.filter(x => deLaCopia.includes(x))) {
        const exts = (await db.query<{
            x: string;
        }>(`SELECT extname AS x FROM pg_extension t JOIN pg_namespace n ON n.oid = t.extnamespace WHERE n.nspname = $1`, [e])).rows;
        let destino = `${e}_nuevo`;
        for (let i = 2; usados.has(destino); i++)
            destino = `${e}_nuevo${i}`;
        usados.add(destino);
        await db.exec(`ALTER SCHEMA ${id(e)} RENAME TO ${id(destino)}`);
        if (e !== "public")
            continue;
        await db.exec("CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO PUBLIC;");
        for (const { x } of exts)
            await db.exec(`ALTER EXTENSION ${id(x)} SET SCHEMA public`);
    }
}
export async function restaurar(nueva: MotorPg, copia: Copia, apartar = false): Promise<void> {
    await nueva.exec("BEGIN");
    try {
        if (apartar)
            await apartarEsquemas(nueva, copia.esquemas);
        await nueva.exec(`${copia.roles}\n${copia.volcado}\n;`);
        await nueva.exec("RESET search_path");
        let despues = await conteos(nueva);
        if (apartar)
            despues = new Map([...despues].filter(([t]) => copia.conteos.has(t)));
        const mal = diferencias(copia.conteos, despues);
        if (mal.length)
            throw new Error(`la copia no coincide: ${mal.slice(0, 5).join("; ")}`);
        await marcar(nueva);
        await nueva.exec("COMMIT");
    }
    catch (e) {
        await nueva.exec("ROLLBACK").catch(() => undefined);
        throw e;
    }
}
export interface OpcionesMigracion {
    abrirVieja: () => Promise<MotorPg>;
    abrirNueva: () => Promise<MotorPg>;
    volcar: (vieja: MotorPg) => Promise<string>;
}
export const resumen = (c: Copia, t0: number): ResultadoMigracion => ({ tablas: c.conteos.size, filas: [...c.conteos.values()].reduce((a, b) => a + b, 0), ms: Math.round(performance.now() - t0) });
export async function migrar(o: OpcionesMigracion): Promise<{
    motor: MotorPg;
    resultado: ResultadoMigracion;
}> {
    const t0 = performance.now();
    const copia = await copiar(o.abrirVieja, o.volcar);
    const nueva = await o.abrirNueva();
    try {
        await restaurar(nueva, copia);
        return { motor: nueva, resultado: resumen(copia, t0) };
    }
    catch (e) {
        await nueva.close().catch(() => undefined);
        throw e;
    }
}
