export async function pgDump(_opciones: unknown): Promise<File> {
    throw new Error("pg_dump is not bundled: this package never migrates a saved PostgreSQL 18 database.");
}
