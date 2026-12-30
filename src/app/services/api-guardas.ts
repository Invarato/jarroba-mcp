export type Resolver = (x: unknown) => unknown;
export function esObj(x: unknown): x is Record<string, unknown> {
    return typeof x === "object" && x !== null && !Array.isArray(x);
}
export function esTxt(x: unknown): x is string {
    return typeof x === "string";
}
export function texto1(x: unknown): string {
    return typeof x === "string" ? x : "";
}
