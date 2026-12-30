export interface MedidaFactorClaude {
    modelo: string;
    claudeCode: string;
    fecha: string;
    factor: number;
    rango: [
        number,
        number
    ];
    sobre: string;
    como: string;
}
export const MEDIDAS_FACTOR_CLAUDE: readonly MedidaFactorClaude[] = [
    {
        modelo: "Claude Opus 5.5",
        claudeCode: "2.1.281",
        fecha: "2026-09-30",
        factor: 1.74,
        rango: [1.38, 2],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.1.7 (41 996) vs o200k on name+description+input_schema (24 120); no fixed cost per tool",
    },
    {
        modelo: "Claude Mythos 5.2",
        claudeCode: "2.1.330",
        fecha: "2026-12-20",
        factor: 1.39,
        rango: [1.09, 1.59],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (55 133) vs o200k on name+description+input_schema (39 985); no fixed cost per tool: a different tokenizer, 19 % fewer tokens than the other models",
    },
    {
        modelo: "Claude Haiku 5.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-20",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool: same per-tool counts as Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 (one tokenizer)",
    },
    {
        modelo: "Claude Sonnet 5.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-20",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool: same per-tool counts as Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 (one tokenizer)",
    },
    {
        modelo: "Claude Opus 5.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-20",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool: same per-tool counts as Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 (one tokenizer)",
    },
    {
        modelo: "Claude Opus 4",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.04,
        rango: [0.81, 1.19],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (41 369) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Sonnet 4",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.04,
        rango: [0.81, 1.19],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (41 369) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Sonnet 4.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.04,
        rango: [0.81, 1.19],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (41 369) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Haiku 3.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.04,
        rango: [0.81, 1.19],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (41 369) vs o200k on name+description+input_schema (39 985); no fixed cost per tool; API id claude-3-5-haiku-20241022 (same per-tool counts as Opus 4 and Claude 3 Haiku)",
    },
    {
        modelo: "Claude Haiku 4.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.3,
        rango: [1.01, 1.49],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (51 571) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Opus 4.5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.3,
        rango: [1.01, 1.49],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (51 571) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Opus 4.6",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.3,
        rango: [1.01, 1.49],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (51 574) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Sonnet 4.6",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.28,
        rango: [1, 1.47],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (51 049) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Opus 4.7",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.73,
        rango: [1.35, 1.99],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 741) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Opus 4.8",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 374) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Fable 5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 374) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Opus 5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Sonnet 5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.72,
        rango: [1.35, 1.98],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 430) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Fable 5.1",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Mythos 5",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.39,
        rango: [1.09, 1.59],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (55 133) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Mythos 5.1",
        claudeCode: "2.1.330",
        fecha: "2026-12-21",
        factor: 1.39,
        rango: [1.09, 1.59],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (55 133) vs o200k on name+description+input_schema (39 985); no fixed cost per tool",
    },
    {
        modelo: "Claude Fable 5.2",
        claudeCode: "2.1.330",
        fecha: "2026-12-20",
        factor: 1.72,
        rango: [1.35, 1.97],
        sobre: "MCP tool definitions (English + JSON)",
        como: "`/context all` without Tool Search on @jarroba/mcp 0.3.2, 163 tools (68 372) vs o200k on name+description+input_schema (39 985); no fixed cost per tool: same per-tool counts as Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5 (one tokenizer)",
    },
];
const CLAVE = (x: string) => x.toLowerCase()
    .replace(/-(\d{8}|latest)$/, "")
    .replace(/^claude-(\d)-(\d)-([a-z]+)/, "claude-$3-$1-$2")
    .replace(/^claude/, "").replace(/[^a-z0-9]/g, "");
export const MISMO_TOKENIZADOR_CLAUDE: Readonly<Record<string, string>> = {
    "Claude Opus 4.1": "Claude Opus 4",
};
export function modeloClaudeMedido(nombreOId: string): string | undefined {
    const k = CLAVE(nombreOId);
    const medido = MEDIDAS_FACTOR_CLAUDE.find(x => CLAVE(x.modelo) === k)?.modelo;
    if (medido)
        return medido;
    const alias = Object.keys(MISMO_TOKENIZADOR_CLAUDE).find(a => CLAVE(a) === k);
    return alias ? MISMO_TOKENIZADOR_CLAUDE[alias] : undefined;
}
export function medidaClaude(modelo?: string): MedidaFactorClaude {
    if (modelo)
        modelo = MISMO_TOKENIZADOR_CLAUDE[modelo] ?? modelo;
    const m = modelo ? MEDIDAS_FACTOR_CLAUDE.filter(x => x.modelo === modelo) : [];
    return (m.length ? m : MEDIDAS_FACTOR_CLAUDE)[(m.length ? m : MEDIDAS_FACTOR_CLAUDE).length - 1];
}
export function estimarTokensClaude(tokensO200k: number, medida: MedidaFactorClaude = medidaClaude()): number {
    return Math.round(Math.max(0, tokensO200k) * medida.factor);
}
const ULTIMA = medidaClaude();
export const FACTOR_CLAUDE_CODE = ULTIMA.factor;
export const FACTOR_CLAUDE_FUENTE = `measured ${ULTIMA.fecha} with Claude Code ${ULTIMA.claudeCode} (${ULTIMA.modelo.replace(/^Claude /, "")}) on ${ULTIMA.sobre}: ` +
    `${ULTIMA.rango[0].toFixed(2)}–${ULTIMA.rango[1].toFixed(2)}× per tool, median ${ULTIMA.factor}`;
