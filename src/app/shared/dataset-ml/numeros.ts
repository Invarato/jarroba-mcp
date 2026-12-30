export type Decimal = "coma" | "punto";
type Clase = "entero" | "coma" | "punto" | "duda-punto" | "duda-coma" | "texto";
export function claseNumero(v: string): Clase {
    const t = v.trim().replace(/^[-+]/, "");
    if (/^\d+$/.test(t))
        return "entero";
    if (/^\d+(\.\d+)?e[-+]?\d+$/i.test(t))
        return "punto";
    if (/^\d+,\d+e[-+]?\d+$/i.test(t))
        return "coma";
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t) || /^\d{1,3}(\.\d{3}){2,}$/.test(t))
        return "coma";
    if (/^\d{1,3}(,\d{3})+\.\d+$/.test(t) || /^\d{1,3}(,\d{3}){2,}$/.test(t))
        return "punto";
    if (/^[1-9]\d{0,2}\.\d{3}$/.test(t))
        return "duda-punto";
    if (/^[1-9]\d{0,2},\d{3}$/.test(t))
        return "duda-coma";
    if (/^(\d+\.\d*|\.\d+)$/.test(t))
        return "punto";
    if (/^(\d+,\d*|,\d+)$/.test(t))
        return "coma";
    return "texto";
}
export interface Lectura {
    decimal: Decimal | null;
    seguridad: "cierta" | "supuesta" | "dudosa";
}
export function decimalDe(valores: readonly string[], resto: Decimal | null = null, sep: string | null = null): Lectura {
    const clases = new Set(valores.map(claseNumero));
    if (clases.has("coma") || clases.has("punto")) {
        if (clases.has("coma") && clases.has("punto"))
            return { decimal: null, seguridad: clases.has("duda-punto") || clases.has("duda-coma") ? "dudosa" : "cierta" };
        return { decimal: clases.has("coma") ? "coma" : "punto", seguridad: "cierta" };
    }
    const punto = clases.has("duda-punto"), coma = clases.has("duda-coma");
    if (punto && coma)
        return { decimal: null, seguridad: "dudosa" };
    if (!punto && !coma)
        return { decimal: null, seguridad: "cierta" };
    if (resto)
        return { decimal: resto, seguridad: "cierta" };
    const siMiles: Decimal = punto ? "coma" : "punto", siDecimal: Decimal = punto ? "punto" : "coma";
    const enteros = valores.filter(v => claseNumero(v) === "entero").map(v => Math.abs(Number(v)));
    if (enteros.some(n => n >= 1000))
        return { decimal: siDecimal, seguridad: "cierta" };
    if (enteros.some(n => n >= 100))
        return { decimal: siMiles, seguridad: "supuesta" };
    if (coma && sep === ",")
        return { decimal: siMiles, seguridad: "supuesta" };
    const dudas = valores.filter(v => claseNumero(v).startsWith("duda"));
    if (dudas.length >= 3 && dudas.every(v => v.trim().endsWith("0")))
        return { decimal: siMiles, seguridad: "supuesta" };
    return { decimal: siDecimal, seguridad: punto && sep !== null && sep !== "," ? "dudosa" : "supuesta" };
}
export function aCanonico(v: string, decimal: Decimal | null): string {
    const t = v.trim(), c = claseNumero(t);
    if (c === "texto" || c === "entero")
        return t;
    const dec = decimal ?? (c === "coma" || c === "duda-coma" ? "coma" : "punto");
    return dec === "coma" ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");
}
export function columnaCanonica(valores: readonly string[], resto: Decimal | null = null, sep: string | null = null): {
    valores: string[];
    lectura: Lectura;
} {
    const lectura = decimalDe(valores.filter(v => v.trim() !== ""), resto, sep);
    return { valores: valores.map(v => aCanonico(v, lectura.decimal)), lectura };
}
export function leerLista(texto: string): {
    nums: number[];
    malos: string[];
} {
    let trozos = (texto ?? "").split(/\s*;\s*|,\s+|\s+/).map(t => t.replace(/,+$/, "")).filter(Boolean);
    const conComa = trozos.filter(t => t.includes(","));
    if (conComa.length && !(trozos.length > 1 && conComa.every(t => claseNumero(t) !== "texto")))
        trozos = trozos.flatMap(t => t.split(",")).filter(Boolean);
    const nums: number[] = [], malos: string[] = [];
    const lectura = decimalDe(trozos.filter(t => claseNumero(t) !== "texto"));
    for (const t of trozos) {
        const n = claseNumero(t) === "texto" ? NaN : Number(aCanonico(t, lectura.decimal));
        if (Number.isFinite(n))
            nums.push(n);
        else
            malos.push(t);
    }
    return { nums, malos };
}
