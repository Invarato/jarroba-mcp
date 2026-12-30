import catalogo from "../../public/datos/llm-models/2026-12-29.json";
interface Modelo {
    id: string;
    name: string;
    provider: string;
    contextK?: number;
}
const MODELOS = catalogo.models as Modelo[];
export const FECHA_VENTANAS: string = catalogo.lastUpdated;
const clave = (s: string) => s.toLowerCase().replace(/[-@_]?(20\d{6}|20\d\d-\d\d-\d\d|latest)$/, "").replace(/^.*\//, "")
    .replace(/claude/g, "").replace(/[^a-z0-9]/g, "");
export function buscarModelo(nombre: string): Modelo | undefined {
    const k = clave(nombre);
    return k ? MODELOS.find((m) => clave(m.id) === k || clave(m.name) === k) : undefined;
}
