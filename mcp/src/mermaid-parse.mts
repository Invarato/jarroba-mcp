import mermaid from "mermaid";
export interface ResultadoMermaid {
    valid: boolean;
    diagramType?: string;
    error?: string;
    line?: number;
    column?: number;
    expected?: string[];
}
export async function validarMermaid(texto: string): Promise<ResultadoMermaid> {
    try {
        const r = await mermaid.parse(texto);
        if (!r)
            return { valid: false, error: "Mermaid rejected the diagram without an error message." };
        return { valid: true, diagramType: r.diagramType };
    }
    catch (e) {
        const err = e as {
            message?: string;
            line?: number;
            column?: number;
            expected?: string[];
            hash?: {
                loc?: {
                    first_line?: number;
                    first_column?: number;
                };
                expected?: string[];
            };
        };
        const msg = String(err.message ?? e);
        const loc = err.hash?.loc;
        const txt = /line (\d+), column (\d+)/i.exec(msg);
        const expected = err.expected ?? err.hash?.expected;
        return {
            valid: false,
            error: msg.trim(),
            line: err.line ?? loc?.first_line ?? (txt ? Number(txt[1]) : undefined),
            column: err.column ?? (loc?.first_column !== undefined ? loc.first_column + 1 : txt ? Number(txt[2]) : undefined),
            expected: expected?.length ? expected.map((x) => x.replace(/^'|'$/g, "")).slice(0, 12) : undefined,
        };
    }
}
