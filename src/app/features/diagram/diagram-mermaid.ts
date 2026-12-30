import { ShapeKind, SHAPE_SIZES } from "./diagram-shapes";
import { SHAPE_PARAM_KEYS } from "./diagram-shapes";
import type { DiagramTimeline } from "./diagram-timeline";
import { ChartSpec } from "./diagram-charts";
import { desenvuelveMermaid } from "./diagram-mermaid-texto";
export interface ImportNode {
    id: string;
    kind: ShapeKind;
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    fill?: string;
    stroke?: string;
    icon?: string;
    noPorts?: boolean;
    chart?: ChartSpec;
    extra?: Record<string, unknown>;
}
export interface ImportEdge {
    id: string;
    docId?: string;
    fromId: string;
    fromPort: string;
    toId: string;
    toPort: string;
    label?: string;
    style: "straight" | "orthogonal" | "rounded";
    arrows?: "none" | "start" | "end" | "both";
    extra?: Record<string, unknown>;
}
export const IMPORT_NODE_EXTRA = ["bold", "italic", "textColor", "fontSize", "font", "align", "valign", "textRotation", "borderStyle", "borderWidth", "borderPattern", "corners", "opacity", "rotation", "skin", "group", "runs", "titleSide", "titleH", "pen", "annot", "link", ...SHAPE_PARAM_KEYS] as const;
export const IMPORT_EDGE_EXTRA = ["color", "dash", "dashPattern", "width", "head"] as const;
export interface ImportResult {
    nodes: ImportNode[];
    edges: ImportEdge[];
    meta?: {
        theme?: string;
        skin?: string;
        background?: string;
        poster?: {
            x: number;
            y: number;
            w: number;
            h: number;
        };
        timeline?: DiagramTimeline;
    };
}
export type MermaidError = "empty" | "unsupported" | "unparsable";
const EXPORT_WRAP: Record<ShapeKind, [
    string,
    string
]> = {
    rect: ["[", "]"],
    round: ["(", ")"],
    ellipse: ["((", "))"],
    diamond: ["{", "}"],
    hexagon: ["{{", "}}"],
    parallelogram: ["[/", "/]"],
    cylinder: ["[(", ")]"],
    note: [">", "]"],
    text: ["[", "]"],
    container: ["[", "]"],
    triangle: ["[", "]"],
    star: ["[", "]"],
    cloud: ["(", ")"],
    document: ["[", "]"],
    card: ["[", "]"],
    callout: ["[", "]"],
    actor: ["[", "]"],
    cross: ["[", "]"],
    process: ["[[", "]]"],
    icon: ["[", "]"],
    image: ["[", "]"],
    chart: ["[", "]"],
    line: ["[", "]"],
    ink: ["[", "]"],
};
function mermaidExportable(n: {
    kind: ShapeKind;
    text: string;
}, unida: boolean): boolean {
    if (n.kind === "chart" || n.kind === "image" || n.kind === "line" || n.kind === "ink")
        return false;
    return !!(n.text ?? "").trim() || (unida && n.kind !== "text");
}
const unidas = (edges: MermaidExportEdge[]): Set<string> => new Set(edges.flatMap(e => [e.fromId, e.toId]));
export interface MermaidExportNode {
    id: string;
    kind: ShapeKind;
    text: string;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
}
export interface MermaidExportEdge {
    fromId: string;
    toId: string;
    label?: string;
    arrows?: "none" | "start" | "end" | "both";
    head?: string;
    dash?: string;
    dashPattern?: string;
    width?: number;
}
export function mermaidOmitted(nodes: MermaidExportNode[], edges: MermaidExportEdge[]): number { const u = unidas(edges); return nodes.filter(n => n.kind !== "container" && !mermaidExportable(n, u.has(n.id))).length; }
const RESERVADAS = new Set(["end", "graph", "flowchart", "subgraph", "style", "linkstyle", "classdef", "class", "click", "default", "direction", "href", "call", "interpolate", "accTitle", "accDescr"].map(x => x.toLowerCase()));
function mermaidQuoted(t: string): string {
    const e = t.trim().replace(/[#&"<>`]/g, c => ({ "#": "#35;", "&": "#amp;", "\"": "#quot;", "<": "#lt;", ">": "#gt;", "`": "#96;" })[c]!);
    return `"${e.replace(/\r?\n/g, "<br/>") || " "}"`;
}
export function exportMermaid(nodes: MermaidExportNode[], edges: MermaidExportEdge[]): string {
    const conSitio = (n: MermaidExportNode): n is Required<MermaidExportNode> => n.x != null && n.y != null && n.w != null && n.h != null;
    const conts = nodes.filter(conSitio).filter(n => n.kind === "container").sort((a, b) => a.w * a.h - b.w * b.h);
    const padre = new Map<string, string>();
    for (const n of nodes) {
        if (!conSitio(n))
            continue;
        const c = conts.find(q => q.id !== n.id && Math.abs(n.x - q.x) <= q.w / 2 && Math.abs(n.y - q.y) <= q.h / 2 && (n.kind !== "container" || q.w * q.h > n.w * n.h));
        if (c)
            padre.set(n.id, c.id);
    }
    const conectadas = unidas(edges), vale = (n: MermaidExportNode): boolean => mermaidExportable(n, conectadas.has(n.id));
    const hijos = new Map<string | undefined, MermaidExportNode[]>();
    for (const n of nodes)
        if (vale(n) || n.kind === "container") {
            const p = padre.get(n.id);
            (hijos.get(p) ?? hijos.set(p, []).get(p)!).push(n);
        }
    const idMap = new Map<string, string>();
    const used = new Set<string>();
    const safeId = (raw: string): string => {
        if (idMap.has(raw))
            return idMap.get(raw)!;
        let base = raw.replace(/[^A-Za-z0-9_]/g, "_").replace(/^(\d)/, "n$1") || "n";
        if (RESERVADAS.has(base.toLowerCase()))
            base = `n_${base}`;
        let id = base, k = 1;
        while (used.has(id))
            id = `${base}_${k++}`;
        used.add(id);
        idMap.set(raw, id);
        return id;
    };
    const puestos = new Set<string>(), lines = [`flowchart ${sentido(nodes, edges)}`];
    const escribe = (p: string | undefined, sangria: string): void => {
        for (const n of hijos.get(p) ?? []) {
            if (n.kind === "container" && hijos.get(n.id)?.length) {
                lines.push(`${sangria}subgraph ${safeId(n.id)}[${mermaidQuoted(n.text ?? "")}]`);
                puestos.add(n.id);
                escribe(n.id, sangria + "  ");
                lines.push(`${sangria}end`);
            }
            else if (vale(n)) {
                const [o, c] = EXPORT_WRAP[n.kind] ?? ["[", "]"];
                lines.push(`${sangria}${safeId(n.id)}${o}${mermaidQuoted(n.text)}${c}`);
                puestos.add(n.id);
            }
        }
    };
    escribe(undefined, "  ");
    for (const e of edges) {
        if (!puestos.has(e.fromId) || !puestos.has(e.toId))
            continue;
        const al = e.arrows === "start" ? [e.toId, e.fromId] : [e.fromId, e.toId];
        const lbl = e.label?.trim() ? `|${mermaidQuoted(e.label)}|` : "";
        lines.push(`  ${safeId(al[0])} ${flecha(e)}${lbl} ${safeId(al[1])}`);
    }
    return lines.join("\n");
}
function flecha(e: MermaidExportEdge): string {
    const dashed = !!e.dashPattern || (!!e.dash && e.dash !== "solid"), thick = !dashed && (e.width ?? 2) >= 4;
    const [ini, fin] = e.head === "circle" ? ["o", "o"] : ["<", ">"], cuerpo = dashed ? "-.-" : thick ? "==" : "--";
    if (e.arrows === "none")
        return dashed ? "-.-" : thick ? "===" : "---";
    return `${e.arrows === "both" ? ini : ""}${cuerpo}${fin}`;
}
function sentido(nodes: MermaidExportNode[], edges: MermaidExportEdge[]): "TD" | "BT" | "LR" | "RL" {
    const por = new Map(nodes.map(n => [n.id, n]));
    let h = 0, v = 0, dx = 0, dy = 0;
    for (const e of edges) {
        const a = por.get(e.fromId), b = por.get(e.toId);
        if (a?.x == null || a.y == null || b?.x == null || b.y == null)
            continue;
        const s = e.arrows === "start" ? -1 : 1, x = (b.x - a.x) * s, y = (b.y - a.y) * s;
        if (Math.abs(x) > Math.abs(y)) {
            h++;
            dx += Math.sign(x);
        }
        else {
            v++;
            dy += Math.sign(y);
        }
    }
    return h > v ? (dx < 0 ? "RL" : "LR") : dy < 0 ? "BT" : "TD";
}
const LAYER_GAP = 130, NODE_GAP = 60;
export function importMermaidChart(text: string): {
    result?: ImportResult;
    error?: MermaidError;
} {
    const code = desenvuelveMermaid(text).codigo, front = /^\s*---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/.exec(code);
    const clean = stripComments(front ? code.slice(front[0].length) : code).trim();
    if (!clean)
        return { error: "empty" };
    const first = clean.split(/\s+/)[0].toLowerCase();
    const r = first === "quadrantchart" ? parseQuadrant(clean) : first === "pie" ? parsePie(clean) : first === "xychart-beta" || first === "xychart" ? parseXychart(clean) : { error: "unsupported" as const };
    const chart = r.result?.nodes[0].chart, title = front && /^title:\s*(.+)$/m.exec(front[1])?.[1];
    if (chart && title && !chart.title)
        chart.title = unq(title);
    return r;
}
const unq = (s: string) => s.trim().replace(/^["']|["']$/g, "").trim();
function parseQuadrant(clean: string): {
    result?: ImportResult;
    error?: MermaidError;
} {
    const spec: ChartSpec = { type: "quadrant", series: [], points: [], quadrants: ["", "", "", ""] };
    for (const raw of clean.split("\n")) {
        const line = raw.trim();
        if (!line || /^quadrantchart/i.test(line))
            continue;
        let m: RegExpExecArray | null;
        if ((m = /^title\s+(.+)/i.exec(line)))
            spec.title = unq(m[1]);
        else if ((m = /^x-axis\s+(.+)/i.exec(line))) {
            const p = m[1].split("-->");
            spec.xAxis = [unq(p[0]), unq(p[1] ?? "")];
        }
        else if ((m = /^y-axis\s+(.+)/i.exec(line))) {
            const p = m[1].split("-->");
            spec.yAxis = [unq(p[0]), unq(p[1] ?? "")];
        }
        else if ((m = /^quadrant-([1-4])\s+(.+)/i.exec(line)))
            spec.quadrants![+m[1] - 1] = unq(m[2]);
        else if ((m = /^(.+?):\s*\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]/.exec(line)))
            spec.points!.push({ label: unq(m[1]), x: +m[2], y: +m[3] });
    }
    const s = SHAPE_SIZES.chart;
    return { result: { nodes: [{ id: "chart1", kind: "chart", x: 0, y: 0, w: Math.round(s.w * 1.5), h: Math.round(s.h * 1.6), text: "", chart: spec }], edges: [] } };
}
function parsePie(clean: string): {
    result?: ImportResult;
    error?: MermaidError;
} {
    const spec: ChartSpec = { type: "pie", categories: [], series: [{ values: [] }], showValues: true };
    for (const raw of clean.split("\n")) {
        const line = raw.trim();
        if (!line)
            continue;
        let m: RegExpExecArray | null;
        if ((m = /^pie(?:\s+showData)?(?:\s+title\s+(.+))?/i.exec(line)) && /^pie/i.test(line)) {
            if (m[1])
                spec.title = unq(m[1]);
            continue;
        }
        if ((m = /^"([^"]+)"\s*:\s*([\d.]+)/.exec(line)) || (m = /^([^:]+):\s*([\d.]+)/.exec(line))) {
            spec.categories!.push(unq(m[1]));
            spec.series[0].values.push(+m[2]);
        }
    }
    if (!spec.series[0].values.length)
        return { error: "unparsable" };
    const s = SHAPE_SIZES.chart;
    return { result: { nodes: [{ id: "chart1", kind: "chart", x: 0, y: 0, w: s.w, h: s.h, text: "", chart: spec }], edges: [] } };
}
function parseXychart(clean: string): {
    result?: ImportResult;
    error?: MermaidError;
} {
    const spec: ChartSpec = { type: "bar", categories: [], series: [], grid: true };
    let horizontal = false;
    const kinds: ("bar" | "line")[] = [];
    for (const raw of clean.split("\n")) {
        const line = raw.trim();
        if (!line)
            continue;
        let m: RegExpExecArray | null;
        if (/^xychart(-beta)?\b/i.test(line)) {
            if (/\bhorizontal\b/i.test(line))
                horizontal = true;
            continue;
        }
        if ((m = /^title\s+(.+)/i.exec(line))) {
            spec.title = unq(m[1]);
            continue;
        }
        if ((m = /^x-axis\s+(.+)/i.exec(line))) {
            const rest = m[1].trim(), arr = /^\[(.*)\]$/.exec(rest);
            if (arr)
                spec.categories = splitList(arr[1]).map(unq);
            else {
                const lm = /^("[^"]*"|'[^']*'|[^\s]+?)\s*[\d.]+\s*-->/.exec(rest);
                spec.xTitle = unq(lm ? lm[1] : rest.replace(/\s*[\d.]+\s*-->.*$/, ""));
            }
            continue;
        }
        if ((m = /^y-axis\s+(.+)/i.exec(line))) {
            const rest = m[1].trim(), lm = /^("[^"]*"|'[^']*')/.exec(rest);
            if (lm)
                spec.yTitle = unq(lm[1]);
            else {
                const t = rest.replace(/\s*-?[\d.]+\s*-->.*$/, "").trim();
                if (t)
                    spec.yTitle = unq(t);
            }
            const rng = /(-?[\d.]+)\s*-->\s*(-?[\d.]+)/.exec(rest);
            if (rng) {
                spec.yMin = +rng[1];
                spec.yMax = +rng[2];
            }
            continue;
        }
        if ((m = /^bar\s+\[(.*)\]/i.exec(line))) {
            spec.series.push({ values: splitList(m[1]).map(Number), kind: "bar" });
            kinds.push("bar");
            continue;
        }
        if ((m = /^line\s+\[(.*)\]/i.exec(line))) {
            spec.series.push({ values: splitList(m[1]).map(Number), kind: "line" });
            kinds.push("line");
            continue;
        }
    }
    if (!spec.series.length)
        return { error: "unparsable" };
    const allBar = kinds.every(k => k === "bar");
    spec.type = horizontal && allBar ? "barh" : (kinds.includes("line") ? "line" : "bar");
    if (!spec.categories?.length) {
        const n = Math.max(...spec.series.map(s => s.values.length));
        spec.categories = Array.from({ length: n }, (_, i) => String(i + 1));
    }
    if (spec.series.length > 1)
        spec.legend = true;
    const s = SHAPE_SIZES.chart;
    return { result: { nodes: [{ id: "chart1", kind: "chart", x: 0, y: 0, w: Math.round(s.w * 1.4), h: Math.round(s.h * 1.3), text: "", chart: spec }], edges: [] } };
}
function splitList(s: string): string[] {
    const out: string[] = [];
    let cur = "", q = false;
    for (const ch of s) {
        if (ch === "\"" || ch === "'") {
            q = !q;
            cur += ch;
            continue;
        }
        if (ch === "," && !q) {
            out.push(cur.trim());
            cur = "";
            continue;
        }
        cur += ch;
    }
    if (cur.trim())
        out.push(cur.trim());
    return out;
}
function stripComments(text: string): string {
    return text.split("\n").map(l => l.replace(/%%.*$/, "")).join("\n");
}
export function layeredLayout(nodes: ImportNode[], edges: Array<{
    fromId: string;
    toId: string;
}>, dir: string): void {
    const id2 = new Map(nodes.map(n => [n.id, n]));
    const rawSucc = new Map<string, string[]>();
    for (const n of nodes)
        rawSucc.set(n.id, []);
    for (const e of edges) {
        if (!id2.has(e.fromId) || !id2.has(e.toId) || e.fromId === e.toId)
            continue;
        rawSucc.get(e.fromId)!.push(e.toId);
    }
    const color = new Map<string, number>();
    const back = new Set<string>();
    const dfs = (u: string) => {
        color.set(u, 1);
        for (const v of rawSucc.get(u) ?? []) {
            const c = color.get(v);
            if (c === 1)
                back.add(`${u}\u0000${v}`);
            else if (c === undefined)
                dfs(v);
        }
        color.set(u, 2);
    };
    for (const n of nodes)
        if (!color.has(n.id))
            dfs(n.id);
    const succ = new Map<string, string[]>(), indeg = new Map<string, number>();
    for (const n of nodes) {
        succ.set(n.id, []);
        indeg.set(n.id, 0);
    }
    for (const [u, vs] of rawSucc)
        for (const v of vs) {
            if (back.has(`${u}\u0000${v}`))
                continue;
            succ.get(u)!.push(v);
            indeg.set(v, (indeg.get(v) ?? 0) + 1);
        }
    const layer = new Map<string, number>();
    const deg = new Map(indeg);
    const queue = nodes.filter(n => (indeg.get(n.id) ?? 0) === 0).map(n => { layer.set(n.id, 0); return n.id; });
    while (queue.length) {
        const u = queue.shift()!;
        for (const v of succ.get(u) ?? []) {
            layer.set(v, Math.max(layer.get(v) ?? 0, (layer.get(u) ?? 0) + 1));
            deg.set(v, (deg.get(v) ?? 1) - 1);
            if ((deg.get(v) ?? 0) === 0)
                queue.push(v);
        }
    }
    for (const n of nodes)
        if (!layer.has(n.id))
            layer.set(n.id, 0);
    const byLayer = new Map<number, ImportNode[]>();
    for (const n of nodes) {
        const l = layer.get(n.id)!;
        (byLayer.get(l) ?? byLayer.set(l, []).get(l)!).push(n);
    }
    const horiz = dir === "LR" || dir === "RL";
    const layers = [...byLayer.keys()].sort((a, b) => a - b);
    for (const l of layers) {
        const row = byLayer.get(l)!;
        const cross = l * LAYER_GAP;
        let along = 0;
        const totalW = row.reduce((s, n) => s + (horiz ? n.h : n.w) + NODE_GAP, -NODE_GAP);
        along = -totalW / 2;
        for (const n of row) {
            const span = horiz ? n.h : n.w;
            const center = along + span / 2;
            if (horiz) {
                n.x = 200 + (dir === "RL" ? -cross : cross);
                n.y = 200 + center;
            }
            else {
                n.x = 300 + center;
                n.y = 160 + (dir === "BT" ? -cross : cross);
            }
            along += span + NODE_GAP;
        }
    }
}
