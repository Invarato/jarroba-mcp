import { arrowHead, PenData, polyPath, lineHeads, inkOutline } from "./diagram-pen";
import { dashArrayFor, ShapeKind, PathPt, buildPathData, buildCompoundPathData, SHAPE_SIZES, cylinderPaths, cylinderRy, shapeRadii, roundRectPath, CornerPreset, ShapeParams, trianglePts, starPts, notePts, noteFold, documentPath, calloutGeom, hexagonPts, cardPts, crossPts, processBar } from "./diagram-shapes";
import type { TextRun } from "./diagram-shapes";
import { ChartSpec, chartTrozo, effectiveChartSpec } from "./diagram-charts";
import { aTexto, color, esColor, limpiaValores, svg, TrozoSvg, uneSvg } from "../../shared/svg-valores";
export interface SvgNode extends ShapeParams {
    pen?: PenData;
    link?: string;
    bold?: boolean;
    italic?: boolean;
    fontSize?: number;
    textColor?: string;
    font?: string;
    align?: string;
    valign?: string;
    kind: ShapeKind;
    x: number;
    y: number;
    w: number;
    h: number;
    text: string;
    fill?: string;
    stroke?: string;
    borderStyle?: string;
    borderWidth?: number;
    borderPattern?: string;
    rotation?: number;
    corners?: CornerPreset;
    path?: PathPt[];
    paths?: PathPt[][];
    opacity?: number;
    chart?: ChartSpec;
    titleH?: number;
}
export function shapePreviewSvg(kind: ShapeKind, slant?: number): string | null {
    if (kind === "icon" || kind === "image" || kind === "text" || kind === "container")
        return null;
    const W = 26, H = 18, pad = 2;
    const nat = SHAPE_SIZES[kind] ?? { w: 120, h: 60 };
    const scale = Math.min((W - pad * 2) / nat.w, (H - pad * 2) / nat.h);
    const n: SvgNode = { kind, x: W / 2, y: H / 2, w: nat.w * scale, h: nat.h * scale, text: "", fill: "#e3f2fd", stroke: "#1565c0", slant };
    return svg `<svg viewBox="0 0 ${W} ${H}" width="21" height="15" xmlns="http://www.w3.org/2000/svg" display="block">${shapeSvg(n)}</svg>`.toString();
}
export interface SvgEdge {
    pts: number[];
    label?: string;
    color?: string;
    dash?: number[];
    arrows?: "none" | "end" | "start" | "both";
    head?: "line" | "triangle" | "diamond" | "circle";
    width?: number;
    toCenter?: {
        x: number;
        y: number;
    };
    fromCenter?: {
        x: number;
        y: number;
    };
}
export const ARROW_GRAZE = 0.15;
export function aimBase(ex: number, ey: number, bx: number, by: number, center?: {
    x: number;
    y: number;
}): [
    number,
    number
] {
    let tx = ex - bx, ty = ey - by;
    const tl = Math.hypot(tx, ty);
    if (!center || tl < 0.5)
        return [bx, by];
    tx /= tl;
    ty /= tl;
    const dx = center.x - ex, dy = center.y - ey, d = Math.hypot(dx, dy);
    if (d < 1 || tx * dx / d + ty * dy / d > ARROW_GRAZE)
        return [ex - tx * 12, ey - ty * 12];
    return [ex - (dx / d) * 12, ey - (dy / d) * 12];
}
const FILL = "#e3f2fd", STROKE = "#1565c0", EDGE = "#607d8b", ARROW = "#455a64", TEXT = "#263238";
const nodoLimpio = (n: SvgNode): SvgNode => limpiaValores(n, { coords: true });
export function buildSvg(nodes: SvgNode[], edges: SvgEdge[], background?: string, clip?: {
    x: number;
    y: number;
    width: number;
    height: number;
}, a11y?: {
    title: string;
    desc: string;
}): string {
    nodes = nodes.map(nodoLimpio);
    edges = edges.map(e => limpiaValores(e, { coords: true }));
    background = color(background, undefined);
    clip = clip && limpiaValores(clip, { coords: true });
    let x: number, y: number, w: number, h: number;
    if (clip) {
        x = clip.x;
        y = clip.y;
        w = clip.width;
        h = clip.height;
    }
    else {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const n of nodes) {
            const ext = n.rotation ? Math.hypot(n.w, n.h) / 2 : 0;
            const ex = Math.max(n.w / 2, ext), ey = Math.max(n.h / 2, ext);
            minX = Math.min(minX, n.x - ex);
            minY = Math.min(minY, n.y - ey);
            maxX = Math.max(maxX, n.x + ex);
            maxY = Math.max(maxY, n.y + ey);
        }
        for (const e of edges)
            for (let i = 0; i + 1 < e.pts.length; i += 2) {
                minX = Math.min(minX, e.pts[i]);
                maxX = Math.max(maxX, e.pts[i]);
                minY = Math.min(minY, e.pts[i + 1]);
                maxY = Math.max(maxY, e.pts[i + 1]);
            }
        if (!isFinite(minX)) {
            minX = minY = 0;
            maxX = maxY = 100;
        }
        const pad = 16;
        x = minX - pad;
        y = minY - pad;
        w = maxX - minX + 2 * pad;
        h = maxY - minY + 2 * pad;
    }
    const parts: TrozoSvg[] = [];
    if (background)
        parts.push(svg `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${background}"/>`);
    const labels: TrozoSvg[] = [];
    for (const e of edges) {
        if (e.pts.length < 4)
            continue;
        let d = `M ${e.pts[0]} ${e.pts[1]}`;
        for (let i = 2; i + 1 < e.pts.length; i += 2)
            d += ` L ${e.pts[i]} ${e.pts[i + 1]}`;
        const col = e.color ?? EDGE;
        const dash = e.dash && e.dash.length ? svg ` stroke-dasharray="${e.dash.join(" ")}"` : "";
        parts.push(svg `<path d="${d}" fill="none" stroke="${col}" stroke-width="${e.width ?? 2}" stroke-linejoin="round" stroke-linecap="round"${dash}/>`);
        const arr = e.arrows ?? "end", hd = e.head ?? "line", n = e.pts.length;
        if (arr === "end" || arr === "both") {
            const [bx, by] = aimBase(e.pts[n - 2], e.pts[n - 1], e.pts[n - 4], e.pts[n - 3], e.toCenter);
            parts.push(arrowhead(bx, by, e.pts[n - 2], e.pts[n - 1], col, hd));
        }
        if (arr === "start" || arr === "both") {
            const [bx, by] = aimBase(e.pts[0], e.pts[1], e.pts[2], e.pts[3], e.fromCenter);
            parts.push(arrowhead(bx, by, e.pts[0], e.pts[1], col, hd));
        }
        if (e.label) {
            const m = midpoint(e.pts);
            labels.push(labelChip(m.x, m.y, e.label));
        }
    }
    parts.push(...labels);
    for (const n of nodes) {
        let m = shapeSvg(n);
        if (n.rotation)
            m = svg `<g transform="rotate(${n.rotation} ${n.x} ${n.y})">${m}</g>`;
        if (n.opacity != null && n.opacity < 1)
            m = svg `<g opacity="${n.opacity}">${m}</g>`;
        if (n.link && /^(https?:|mailto:)/i.test(n.link))
            m = svg `<a href="${n.link}" target="_blank" rel="noopener noreferrer">${m}</a>`;
        parts.push(m);
    }
    const a11yAttrs = a11y ? svg ` role="img" aria-labelledby="d-title d-desc"` : "";
    const a11yTags = a11y ? svg `<title id="d-title">${a11y.title}</title>\n<desc id="d-desc">${a11y.desc}</desc>\n` : "";
    return svg `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x} ${y} ${w} ${h}" width="${w}" height="${h}" font-family="Roboto, sans-serif"${a11yAttrs}>\n${a11yTags}${uneSvg(parts, "\n")}\n</svg>`.toString();
}
export function nodeMiniSvg(sucio: SvgNode): string {
    const n = nodoLimpio(sucio);
    return (n.rotation ? svg `<g transform="rotate(${n.rotation} ${n.x} ${n.y})">${shapeSvg(n, false)}</g>` : shapeSvg(n, false)).toString();
}
function shapeSvg(n: SvgNode, withText = true): TrozoSvg {
    const { x, y, w, h } = n, hw = w / 2, hh = h / 2;
    const fill = n.fill ?? FILL, stroke = n.stroke ?? STROKE;
    const none = n.borderStyle === "none", sw = none ? 0 : (n.borderWidth ?? 2);
    const bdash = none ? [] : dashArrayFor(n.borderStyle, n.borderPattern);
    const attrs = svg `fill="${fill}" stroke="${none ? "none" : stroke}" stroke-width="${sw}"${bdash.length ? svg ` stroke-dasharray="${bdash.join(" ")}"` : ""}`;
    const txt = withText ? textSvg(n) : "";
    if ((n.kind === "line" || n.kind === "ink") && n.pen)
        return penSvg(n, n.pen, stroke);
    if (n.kind === "chart" && n.chart)
        return svg `<g transform="translate(${x} ${y})">${chartTrozo(effectiveChartSpec(n.chart, { fill: n.fill, stroke: n.stroke, borderStyle: n.borderStyle, borderWidth: n.borderWidth, borderPattern: n.borderPattern }), w, h)}</g>`;
    if (n.paths && n.paths.length)
        return svg `<path d="${buildCompoundPathData(n.paths)}" transform="translate(${x} ${y})" ${attrs} fill-rule="nonzero"/>${txt}`;
    if (n.path && n.path.length >= 3)
        return svg `<path d="${buildPathData(n.path)}" transform="translate(${x} ${y})" ${attrs}/>${txt}`;
    let shape: TrozoSvg | "" = "";
    const pointsAttr = (pts: number[]) => { const s: string[] = []; for (let i = 0; i + 1 < pts.length; i += 2)
        s.push(`${pts[i]},${pts[i + 1]}`); return s.join(" "); };
    switch (n.kind) {
        case "round":
        case "rect": {
            const r = shapeRadii(n.kind, w, h, n.corners, n.radii);
            shape = r.some(v => v > 0) ? svg `<path d="${roundRectPath(x - hw, y - hh, w, h, r)}" ${attrs}/>` : svg `<rect x="${x - hw}" y="${y - hh}" width="${w}" height="${h}" ${attrs}/>`;
            break;
        }
        case "ellipse":
            shape = svg `<ellipse cx="${x}" cy="${y}" rx="${hw}" ry="${hh}" ${attrs}/>`;
            break;
        case "diamond":
            shape = svg `<polygon points="${pointsAttr([x, y - hh, x + hw, y, x, y + hh, x - hw, y])}" ${attrs}/>`;
            break;
        case "parallelogram": {
            const s = Math.min(hw * 0.9, (n.slant ?? 0.2) * w);
            shape = svg `<polygon points="${pointsAttr([x - hw + s, y - hh, x + hw, y - hh, x + hw - s, y + hh, x - hw, y + hh])}" ${attrs}/>`;
            break;
        }
        case "hexagon":
            shape = svg `<polygon points="${pointsAttr(hexagonPts(w, h, n.cut).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "cylinder": {
            const cp = cylinderPaths(w, h, n.depth, x, y);
            shape = svg `<path d="${cp.body}" ${attrs}/><path d="${cp.lip}" fill="none" stroke="${none ? "none" : stroke}" stroke-width="${sw}"/>`;
            break;
        }
        case "note": {
            const f = noteFold(w, h, n.fold);
            shape = svg `<polygon points="${pointsAttr(notePts(w, h, n.fold).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/><polyline points="${pointsAttr([x + hw - f, y - hh, x + hw - f, y - hh + f, x + hw, y - hh + f])}" fill="none" stroke="${none ? "none" : stroke}" stroke-width="${sw}"/>`;
            break;
        }
        case "triangle":
            shape = svg `<polygon points="${pointsAttr(trianglePts(w, h, n.apex).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "card":
            shape = svg `<polygon points="${pointsAttr(cardPts(w, h, n.cut).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "star":
            shape = svg `<polygon points="${pointsAttr(starPts(w, h, n.points, n.inner).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "cross":
            shape = svg `<polygon points="${pointsAttr(crossPts(w, h, n.arm).map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "document":
            shape = svg `<path d="${documentPath(w, h, n.wave, x, y)}" ${attrs}/>`;
            break;
        case "process": {
            const bar = processBar(w, n.bar);
            shape = svg `<rect x="${x - hw}" y="${y - hh}" width="${w}" height="${h}" ${attrs}/><line x1="${x - hw + bar}" y1="${y - hh}" x2="${x - hw + bar}" y2="${y + hh}" stroke="${none ? "none" : stroke}" stroke-width="${sw}"/><line x1="${x + hw - bar}" y1="${y - hh}" x2="${x + hw - bar}" y2="${y + hh}" stroke="${none ? "none" : stroke}" stroke-width="${sw}"/>`;
            break;
        }
        case "callout":
            shape = svg `<polygon points="${pointsAttr(calloutGeom(w, h, n.tailX, n.tailH).pts.map((v, i) => v + (i % 2 ? y : x)))}" ${attrs}/>`;
            break;
        case "actor": {
            const headR = Math.min(w, h) * 0.17, headCy = -hh + headR + 2, bodyTop = headCy + headR, hipY = h * 0.12, footY = hh - 2;
            const shoulderY = bodyTop + (hipY - bodyTop) * 0.32, armSpan = w * 0.42, legSpan = w * 0.32;
            const ls = svg `stroke="${stroke}" stroke-width="2.5" stroke-linecap="round" fill="none"`;
            return svg `<g transform="translate(${x} ${y})"><circle cx="0" cy="${headCy}" r="${headR}" ${attrs}/><line x1="0" y1="${bodyTop}" x2="0" y2="${hipY}" ${ls}/><line x1="${-armSpan}" y1="${shoulderY}" x2="${armSpan}" y2="${shoulderY}" ${ls}/><line x1="0" y1="${hipY}" x2="${-legSpan}" y2="${footY}" ${ls}/><line x1="0" y1="${hipY}" x2="${legSpan}" y2="${footY}" ${ls}/></g>${txt}`;
        }
        case "cloud": {
            const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => { const pts: number[] = []; const steps = Math.max(4, Math.ceil(Math.abs(a1 - a0) / (Math.PI / 8))); for (let i = 0; i <= steps; i++) {
                const a = a0 + (a1 - a0) * i / steps;
                pts.push(x + cx + r * Math.cos(a), y + cy + r * Math.sin(a));
            } return pts; };
            const pts = [...arc(-hw * 0.45, hh * 0.2, hh * 0.5, Math.PI * 0.5, Math.PI * 1.5), ...arc(-hw * 0.1, -hh * 0.35, hh * 0.55, Math.PI, Math.PI * 1.85), ...arc(hw * 0.45, -hh * 0.2, hh * 0.5, Math.PI * 1.37, Math.PI * 2), ...arc(hw * 0.55, hh * 0.35, hh * 0.42, Math.PI * 1.7, Math.PI * 2.5)];
            shape = svg `<polygon points="${pointsAttr(pts)}" ${attrs}/>`;
            break;
        }
        case "text":
        case "icon":
            shape = "";
            break;
        default:
            shape = svg `<rect x="${x - hw}" y="${y - hh}" width="${w}" height="${h}" rx="4" ${attrs}/>`;
            break;
        case "container": {
            const bar = Math.max(26, Math.min(n.titleH ?? 26, h - 8));
            return svg `<rect x="${x - hw}" y="${y - hh}" width="${w}" height="${h}" rx="6" fill="${n.fill ?? "rgba(21,101,192,0.04)"}" stroke="${stroke}" stroke-width="1.5"/><path d="M ${x - hw} ${y - hh + bar} L ${x - hw} ${y - hh + 6} Q ${x - hw} ${y - hh} ${x - hw + 6} ${y - hh} L ${x + hw - 6} ${y - hh} Q ${x + hw} ${y - hh} ${x + hw} ${y - hh + 6} L ${x + hw} ${y - hh + bar} Z" fill="${stroke}"/>${withText ? svg `<text x="${x - hw + 8}" y="${y - hh + bar / 2 + 4}" font-size="13" font-weight="bold" fill="#fff">${n.text || "Carril"}</text>` : ""}`;
        }
    }
    return svg `${shape}${txt}`;
}
function textSvg(n: SvgNode): TrozoSvg | "" {
    if (!n.text)
        return "";
    const lines = aTexto(n.text).split("\n");
    const fs = n.fontSize ?? 14, lh = Math.round(fs * 1.15);
    const cy = n.y + (n.kind === "cylinder" ? cylinderRy(n.h, n.depth) : 0);
    const block = (lines.length - 1) * lh, pad = 8;
    const startY = n.valign === "top" ? n.y - n.h / 2 + pad + fs * 0.8 : n.valign === "bottom" ? n.y + n.h / 2 - pad - block - fs * 0.2 : cy - block / 2 + fs * 0.35;
    const anchor = n.align === "left" ? "start" : n.align === "right" ? "end" : "middle";
    const tx = n.align === "left" ? n.x - n.w / 2 + pad : n.align === "right" ? n.x + n.w / 2 - pad : n.x;
    const tspans = lines.map((l, i) => svg `<tspan x="${tx}" y="${(startY + i * lh).toFixed(1)}">${l}</tspan>`);
    const style = [n.bold ? svg ` font-weight="bold"` : "", n.italic ? svg ` font-style="italic"` : "", n.font ? svg ` font-family="${n.font}"` : ""];
    return svg `<text text-anchor="${anchor}" font-size="${fs}"${style} fill="${n.textColor ?? TEXT}">${tspans}</text>`;
}
function arrowhead(bx: number, by: number, ex: number, ey: number, color = ARROW, head: "line" | "triangle" | "diamond" | "circle" = "line"): TrozoSvg {
    return headSvg(arrowHead(bx, by, ex, ey, head, 2, 10), color, 2.5);
}
function headSvg(h: ReturnType<typeof arrowHead>, color: string, strokeW: number): TrozoSvg {
    const pts = (p: number[]) => { const o: string[] = []; for (let i = 0; i + 1 < p.length; i += 2)
        o.push(`${p[i].toFixed(1)},${p[i + 1].toFixed(1)}`); return o.join(" "); };
    if (h.kind === "circle")
        return svg `<circle cx="${h.pts[0].toFixed(1)}" cy="${h.pts[1].toFixed(1)}" r="${(h.r ?? 4).toFixed(1)}" fill="${color}"/>`;
    if (h.kind === "fill")
        return svg `<polygon points="${pts(h.pts)}" fill="${color}"/>`;
    return svg `<polyline points="${pts(h.pts)}" fill="none" stroke="${color}" stroke-width="${strokeW}" stroke-linejoin="round" stroke-linecap="round"/>`;
}
function midpoint(pts: number[]): {
    x: number;
    y: number;
} {
    let total = 0;
    const seg: number[] = [];
    for (let i = 0; i + 3 < pts.length; i += 2) {
        const d = Math.hypot(pts[i + 2] - pts[i], pts[i + 3] - pts[i + 1]);
        seg.push(d);
        total += d;
    }
    let acc = 0;
    const half = total / 2;
    for (let i = 0, s = 0; i + 3 < pts.length; i += 2, s++) {
        if (acc + seg[s] >= half) {
            const t = seg[s] ? (half - acc) / seg[s] : 0;
            return { x: pts[i] + (pts[i + 2] - pts[i]) * t, y: pts[i + 1] + (pts[i + 3] - pts[i + 1]) * t };
        }
        acc += seg[s];
    }
    return { x: pts[0], y: pts[1] };
}
function labelChip(x: number, y: number, label: string): TrozoSvg {
    const w = label.length * 7 + 8, h = 16;
    return svg `<rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="3" fill="#fff"/><text x="${x}" y="${y + 4}" text-anchor="middle" font-size="12" fill="${TEXT}">${label}</text>`;
}
function penSvg(n: SvgNode, p: PenData, color: string): TrozoSvg {
    const wd = n.borderWidth ?? (n.kind === "ink" ? 3 : 2.5), tr = svg `transform="translate(${n.x} ${n.y})"`;
    if (n.kind === "line") {
        const dash = dashArrayFor(n.borderStyle, n.borderPattern);
        const heads = lineHeads(p.pts, p, wd).map(h => headSvg(h, color, wd + 0.5));
        return svg `<g ${tr}><path d="${polyPath(p.pts, !!p.curve)}" fill="none" stroke="${color}" stroke-width="${wd}" stroke-linecap="round" stroke-linejoin="round"${dash.length ? svg ` stroke-dasharray="${dash.join(" ")}"` : ""}/>${heads}</g>`;
    }
    const o = inkOutline(p.pts, p.pr, wd), pts: string[] = [];
    for (let i = 0; i + 1 < o.length; i += 2)
        pts.push(`${o[i]},${o[i + 1]}`);
    return svg `<polygon ${tr} points="${pts.join(" ")}" fill="${color}"${p.hl ? svg ` fill-opacity="0.38"` : ""}/>`;
}
export function runsAHtml(runs: readonly TextRun[]): string {
    return runs.map(r => {
        const lineas = aTexto(r.t).split("\n").map(l => svg `${l}`), st = `font-weight:${r.b ? "bold" : "normal"};font-style:${r.i ? "italic" : "normal"}${esColor(r.c) ? `;color:${r.c}` : ""}`;
        return svg `<span style="${st}">${uneConSalto(lineas)}</span>`.toString();
    }).join("");
}
const uneConSalto = (l: TrozoSvg[]): TrozoSvg[] => l.flatMap((t, i) => (i ? [svg `<br>`, t] : [t]));
