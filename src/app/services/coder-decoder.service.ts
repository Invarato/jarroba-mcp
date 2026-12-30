export interface CodecResult {
    url: string | null;
    base64: string | null;
    html: string;
}
const NOMBRADAS: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    trade: "\u2122",
    euro: "\u20AC",
    hellip: "\u2026",
    bull: "\u2022",
    ndash: "\u2013",
    mdash: "\u2014",
    lsquo: "\u2018",
    rsquo: "\u2019",
    sbquo: "\u201A",
    ldquo: "\u201C",
    rdquo: "\u201D",
    bdquo: "\u201E",
    lsaquo: "\u2039",
    rsaquo: "\u203A",
    dagger: "\u2020",
    Dagger: "\u2021",
    permil: "\u2030",
    OElig: "\u0152",
    oelig: "\u0153",
    Scaron: "\u0160",
    scaron: "\u0161",
    Yuml: "\u0178",
    ensp: "\u2002",
    emsp: "\u2003",
    thinsp: "\u2009",
    zwnj: "\u200C",
    zwj: "\u200D",
    larr: "\u2190",
    uarr: "\u2191",
    rarr: "\u2192",
    darr: "\u2193",
    harr: "\u2194",
    ne: "\u2260",
    le: "\u2264",
    ge: "\u2265",
    infin: "\u221E",
    minus: "\u2212",
};
("nbsp iexcl cent pound curren yen brvbar sect uml copy ordf laquo not shy reg macr deg plusmn sup2 sup3 acute micro para middot cedil sup1 "
    + "ordm raquo frac14 frac12 frac34 iquest Agrave Aacute Acirc Atilde Auml Aring AElig Ccedil Egrave Eacute Ecirc Euml Igrave Iacute Icirc "
    + "Iuml ETH Ntilde Ograve Oacute Ocirc Otilde Ouml times Oslash Ugrave Uacute Ucirc Uuml Yacute THORN szlig agrave aacute acirc atilde auml "
    + "aring aelig ccedil egrave eacute ecirc euml igrave iacute icirc iuml eth ntilde ograve oacute ocirc otilde ouml divide oslash ugrave "
    + "uacute ucirc uuml yacute thorn yuml").split(" ").forEach((n, i) => { NOMBRADAS[n] = String.fromCharCode(160 + i); });
export function decodeEntidades(s: string): string {
    return s.replace(/&(#[0-9]{1,7}|#[xX][0-9a-fA-F]{1,6}|[a-zA-Z]+[0-9]{0,2});/g, (m, cuerpo: string) => {
        if (cuerpo[0] === "#") {
            const cp = cuerpo[1] === "x" || cuerpo[1] === "X" ? parseInt(cuerpo.slice(2), 16) : parseInt(cuerpo.slice(1), 10);
            const valido = cp > 0 && cp <= 1114111 && !(cp >= 55296 && cp <= 57343);
            return valido ? String.fromCodePoint(cp) : m;
        }
        return Object.hasOwn(NOMBRADAS, cuerpo) ? NOMBRADAS[cuerpo] : m;
    });
}
export class CoderDecoderService {
    encode(input: string): CodecResult {
        return {
            url: encodeURIComponent(input),
            base64: this.encodeBase64(input),
            html: input.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c] ?? c)),
        };
    }
    decode(input: string): CodecResult {
        let url: string | null;
        try {
            url = decodeURIComponent(input);
        }
        catch {
            url = null;
        }
        return {
            url,
            base64: this.decodeBase64(input),
            html: decodeEntidades(input),
        };
    }
    private encodeBase64(str: string): string {
        try {
            const bytes = new TextEncoder().encode(str);
            return btoa(Array.from(bytes, b => String.fromCodePoint(b)).join(""));
        }
        catch {
            return null as unknown as string;
        }
    }
    private decodeBase64(str: string): string | null {
        try {
            const t = str.trim().replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/").replace(/=+$/, "");
            if (t.length % 4 === 1)
                return null;
            const binary = atob(t + "===".slice((t.length + 3) % 4));
            const bytes = Uint8Array.from(binary, m => m.codePointAt(0)!);
            return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        }
        catch {
            return null;
        }
    }
}
