export interface SubnetResult {
    cidr: string;
    prefix: number;
    hostAddress: string;
    network: string;
    broadcast: string;
    firstHost: string;
    lastHost: string;
    mask: string;
    wildcardMask: string;
    totalHosts: number;
    usableHosts: number;
    ipClass: string;
    categoryId: CategoriaV4;
    category: string;
    isPrivate: boolean;
    hostBits: number;
    ipBinary: string;
    maskBinary: string;
    networkBinary: string;
    ipHex: string;
    reverseDns: string;
}
export type CategoriaV4 = "actual" | "privada" | "cgnat" | "loopback" | "linklocal" | "ietf" | "doc1" | "6to4" | "benchmark" | "doc2" | "doc3" | "multicast" | "reservada" | "broadcast" | "publica";
interface SpecialRange {
    cidr: string;
    id: CategoriaV4;
    name: string;
    priv: boolean;
}
const SPECIAL_RANGES: SpecialRange[] = [
    { cidr: "0.0.0.0/8", id: "actual", name: "Red actual (RFC1122)", priv: false },
    { cidr: "10.0.0.0/8", id: "privada", name: "Privada (RFC1918)", priv: true },
    { cidr: "100.64.0.0/10", id: "cgnat", name: "CGNAT (RFC6598)", priv: true },
    { cidr: "127.0.0.0/8", id: "loopback", name: "Loopback", priv: false },
    { cidr: "169.254.0.0/16", id: "linklocal", name: "Link-local / APIPA", priv: false },
    { cidr: "172.16.0.0/12", id: "privada", name: "Privada (RFC1918)", priv: true },
    { cidr: "192.0.0.0/24", id: "ietf", name: "Asignaciones IETF", priv: false },
    { cidr: "192.0.2.0/24", id: "doc1", name: "Documentaci\u00F3n (TEST-NET-1)", priv: false },
    { cidr: "192.88.99.0/24", id: "6to4", name: "6to4 anycast (obsoleto)", priv: false },
    { cidr: "192.168.0.0/16", id: "privada", name: "Privada (RFC1918)", priv: true },
    { cidr: "198.18.0.0/15", id: "benchmark", name: "Benchmarking (RFC2544)", priv: false },
    { cidr: "198.51.100.0/24", id: "doc2", name: "Documentaci\u00F3n (TEST-NET-2)", priv: false },
    { cidr: "203.0.113.0/24", id: "doc3", name: "Documentaci\u00F3n (TEST-NET-3)", priv: false },
    { cidr: "224.0.0.0/4", id: "multicast", name: "Multicast (clase D)", priv: false },
    { cidr: "240.0.0.0/4", id: "reservada", name: "Reservada (clase E)", priv: false },
    { cidr: "255.255.255.255/32", id: "broadcast", name: "Broadcast limitado", priv: false },
];
export function ipToInt(ip: string): number | null {
    const m = ip.trim().match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (!m)
        return null;
    const o = [+m[1], +m[2], +m[3], +m[4]];
    if (o.some(x => x > 255))
        return null;
    return ((o[0] << 24) | (o[1] << 16) | (o[2] << 8) | o[3]) >>> 0;
}
export function cerosDelante(input: string): boolean {
    return !input.includes(":") && /(^|[^\d])0\d+/.test(input.trim().split(/[ /]/)[0]);
}
export function intToIp(n: number): string {
    return [24, 16, 8, 0].map(s => (n >>> s) & 255).join(".");
}
export function maskToPrefix(mask: number): number | null {
    const inv = (~mask >>> 0);
    if (((inv + 1) & inv) !== 0)
        return null;
    let bits = 0, m = mask >>> 0;
    while (m & 2147483648) {
        bits++;
        m = (m << 1) >>> 0;
    }
    return bits;
}
export function prefixToMask(prefix: number): number {
    return prefix === 0 ? 0 : (4294967295 << (32 - prefix)) >>> 0;
}
export type Entorno = "red" | "aws" | "azure" | "gcp";
export const ENTORNOS: Record<Entorno, {
    inicio: number;
    fin: number;
    min: number;
    max: number;
}> = {
    red: { inicio: 1, fin: 1, min: 0, max: 30 },
    aws: { inicio: 4, fin: 1, min: 16, max: 28 },
    azure: { inicio: 4, fin: 1, min: 2, max: 29 },
    gcp: { inicio: 2, fin: 2, min: 4, max: 29 },
};
export function esEntorno(x: unknown): x is Entorno { return typeof x === "string" && Object.hasOwn(ENTORNOS, x); }
export function tamanoPermitido(prefix: number, entorno: Entorno): boolean {
    return entorno === "red" || (prefix >= ENTORNOS[entorno].min && prefix <= ENTORNOS[entorno].max);
}
export function utiles(network: number, prefix: number, entorno: Entorno = "red"): {
    first: number;
    last: number;
    usable: number;
} {
    const size = Math.pow(2, 32 - prefix);
    if (entorno === "red" && prefix >= 31)
        return { first: network, last: network + size - 1, usable: size };
    const { inicio, fin } = ENTORNOS[entorno];
    return { first: network + inicio, last: network + size - 1 - fin, usable: Math.max(0, size - inicio - fin) };
}
export function reservadas(network: string, prefix: number, entorno: Entorno): string[] {
    const net = ipToInt(network), size = Math.pow(2, 32 - prefix);
    const { inicio, fin } = ENTORNOS[entorno];
    if (net === null || (entorno === "red" && prefix >= 31))
        return [];
    const pos = new Set([...Array.from({ length: inicio }, (_, i) => i), ...Array.from({ length: fin }, (_, i) => size - fin + i)]);
    return [...pos].filter(i => i >= 0 && i < size).sort((a, b) => a - b).map(i => intToIp(net + i));
}
export function prefixForHosts(hosts: number, entorno: Entorno = "red"): number | null {
    if (hosts < 1)
        return null;
    const { inicio, fin, min, max } = ENTORNOS[entorno];
    for (let p = max; p >= min; p--) {
        if (Math.pow(2, 32 - p) - inicio - fin >= hosts)
            return p;
    }
    return null;
}
export function ipToBinary(n: number): string {
    return [24, 16, 8, 0].map(s => ((n >>> s) & 255).toString(2).padStart(8, "0")).join(".");
}
export function parseInput(input: string): {
    ipInt: number;
    prefix: number;
} | null {
    const s = input.trim().replace(/\s+/g, " ");
    const parts = s.split(/[ /]/).filter(Boolean);
    if (parts.length === 0 || parts.length > 2)
        return null;
    const ipInt = ipToInt(parts[0]);
    if (ipInt === null)
        return null;
    if (parts.length === 1) {
        return { ipInt, prefix: classfulPrefix(ipInt) };
    }
    const p = parts[1];
    if (/^\d{1,2}$/.test(p)) {
        const prefix = +p;
        return prefix <= 32 ? { ipInt, prefix } : null;
    }
    const maskInt = ipToInt(p);
    if (maskInt === null)
        return null;
    const prefix = maskToPrefix(maskInt);
    return prefix === null ? null : { ipInt, prefix };
}
function classfulPrefix(ipInt: number): number {
    const first = (ipInt >>> 24) & 255;
    if (first < 128)
        return 8;
    if (first < 192)
        return 16;
    return 24;
}
function ipClassOf(ipInt: number): string {
    const first = (ipInt >>> 24) & 255;
    if (first < 128)
        return "A";
    if (first < 192)
        return "B";
    if (first < 224)
        return "C";
    if (first < 240)
        return "D";
    return "E";
}
function classify(ipInt: number): {
    categoryId: CategoriaV4;
    category: string;
    isPrivate: boolean;
} {
    for (const r of SPECIAL_RANGES) {
        const [ip, pfx] = r.cidr.split("/");
        const base = ipToInt(ip)!;
        const mask = prefixToMask(+pfx);
        if (((ipInt & mask) >>> 0) === ((base & mask) >>> 0)) {
            return { categoryId: r.id, category: r.name, isPrivate: r.priv };
        }
    }
    return { categoryId: "publica", category: "P\u00FAblica", isPrivate: false };
}
export interface VlsmReq {
    name: string;
    hosts: number;
}
export interface VlsmAlloc {
    name: string;
    hostsReq: number;
    cidr: string;
    prefix: number;
    network: string;
    mask: string;
    firstHost: string;
    lastHost: string;
    broadcast: string;
    usableHosts: number;
    totalHosts: number;
}
export interface VlsmResult {
    base: string;
    allocations: VlsmAlloc[];
    totalAddresses: number;
    usedAddresses: number;
    freeAddresses: number;
    error?: "no-fit" | "too-big";
}
export function vlsm(baseCidr: string, reqs: VlsmReq[], entorno: Entorno = "red"): VlsmResult | null {
    const parsed = parseInput(baseCidr);
    if (!parsed)
        return null;
    const basePrefix = parsed.prefix;
    const baseMask = prefixToMask(basePrefix);
    const baseNet = (parsed.ipInt & baseMask) >>> 0;
    const totalAddresses = Math.pow(2, 32 - basePrefix);
    const baseEnd = baseNet + totalAddresses;
    const valid = reqs.filter(r => r.hosts >= 1);
    const sorted = [...valid].sort((a, b) => b.hosts - a.hosts);
    const allocations: VlsmAlloc[] = [];
    let cursor = baseNet;
    let error: VlsmResult["error"];
    for (const req of sorted) {
        const prefix = prefixForHosts(req.hosts, entorno);
        if (prefix === null) {
            error = "too-big";
            break;
        }
        const size = Math.pow(2, 32 - prefix);
        const start = Math.ceil(cursor / size) * size;
        if (start + size > baseEnd) {
            error = "no-fit";
            break;
        }
        const network = start >>> 0;
        const mask = prefixToMask(prefix);
        const bcast = (network | (~mask >>> 0)) >>> 0;
        const u = utiles(network, prefix, entorno);
        allocations.push({
            name: req.name || "",
            hostsReq: req.hosts,
            cidr: `${intToIp(network)}/${prefix}`,
            prefix,
            network: intToIp(network),
            mask: intToIp(mask),
            firstHost: intToIp(u.first),
            lastHost: intToIp(u.last),
            broadcast: intToIp(bcast),
            usableHosts: u.usable,
            totalHosts: size,
        });
        cursor = start + size;
    }
    const usedAddresses = allocations.reduce((a, x) => a + x.totalHosts, 0);
    return {
        base: `${intToIp(baseNet)}/${basePrefix}`,
        allocations,
        totalAddresses,
        usedAddresses,
        freeAddresses: totalAddresses - usedAddresses,
        error,
    };
}
export interface IpRange {
    start: number;
    end: number;
    startIp: string;
    endIp: string;
    count: number;
}
export function cidrToRange(cidr: string): IpRange | null {
    const parsed = parseInput(cidr);
    if (!parsed)
        return null;
    const mask = prefixToMask(parsed.prefix);
    const net = (parsed.ipInt & mask) >>> 0;
    const size = Math.pow(2, 32 - parsed.prefix);
    const end = net + size - 1;
    return { start: net, end, startIp: intToIp(net), endIp: intToIp(end), count: size };
}
function alignmentOf(s: number): number {
    if (s === 0)
        return 4294967296;
    let p = 1;
    while (s % (p * 2) === 0)
        p *= 2;
    return p;
}
export function rangeToCidrs(start: number, end: number): string[] {
    if (start > end)
        return [];
    const out: string[] = [];
    let s = start;
    while (s <= end) {
        let size = alignmentOf(s);
        const remaining = end - s + 1;
        while (size > remaining)
            size /= 2;
        out.push(`${intToIp(s)}/${32 - Math.log2(size)}`);
        s += size;
    }
    return out;
}
export interface AggregateResult {
    cidrs: string[];
    invalid: string[];
    mergedRanges: number;
    superred: {
        cidr: string;
        deMas: number;
    } | null;
}
export function aggregate(inputs: string[]): AggregateResult {
    const ranges: {
        start: number;
        end: number;
    }[] = [];
    const invalid: string[] = [];
    for (const raw of inputs) {
        const t = raw.trim();
        if (!t)
            continue;
        const r = cidrToRange(t);
        if (!r) {
            invalid.push(t);
            continue;
        }
        ranges.push({ start: r.start, end: r.end });
    }
    ranges.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged: {
        start: number;
        end: number;
    }[] = [];
    for (const r of ranges) {
        const last = merged[merged.length - 1];
        if (last && r.start <= last.end + 1) {
            last.end = Math.max(last.end, r.end);
        }
        else {
            merged.push({ ...r });
        }
    }
    const cidrs: string[] = [];
    for (const m of merged)
        cidrs.push(...rangeToCidrs(m.start, m.end));
    return { cidrs, invalid, mergedRanges: merged.length, superred: superred(merged) };
}
function superred(merged: {
    start: number;
    end: number;
}[]): AggregateResult["superred"] {
    if (!merged.length)
        return null;
    const ini = merged[0].start, fin = merged[merged.length - 1].end;
    let p = 32;
    while (p > 0 && ((ini & prefixToMask(p)) >>> 0) !== ((fin & prefixToMask(p)) >>> 0))
        p--;
    if (p < 8)
        return null;
    const red = (ini & prefixToMask(p)) >>> 0;
    const cubiertas = merged.reduce((n, m) => n + (m.end - m.start + 1), 0);
    return { cidr: `${intToIp(red)}/${p}`, deMas: 2 ** (32 - p) - cubiertas };
}
export interface SimpleSubnet {
    cidr: string;
    network: string;
    broadcast: string;
    firstHost: string;
    lastHost: string;
    usableHosts: number;
}
export interface SplitResult {
    total: number;
    truncated: boolean;
    subnets: SimpleSubnet[];
}
const SPLIT_CAP = 4096;
export function splitNetwork(cidr: string, newPrefix: number, entorno: Entorno = "red"): SplitResult | null {
    const parsed = parseInput(cidr);
    if (!parsed || newPrefix < parsed.prefix || newPrefix > 32)
        return null;
    const baseMask = prefixToMask(parsed.prefix);
    const net = (parsed.ipInt & baseMask) >>> 0;
    const total = Math.pow(2, newPrefix - parsed.prefix);
    const size = Math.pow(2, 32 - newPrefix);
    const n = Math.min(total, SPLIT_CAP);
    const subnets: SimpleSubnet[] = [];
    for (let i = 0; i < n; i++) {
        const s = net + i * size;
        const b = s + size - 1;
        const u = utiles(s, newPrefix, entorno);
        subnets.push({
            cidr: `${intToIp(s)}/${newPrefix}`,
            network: intToIp(s),
            broadcast: intToIp(b),
            firstHost: intToIp(u.first),
            lastHost: intToIp(u.last),
            usableHosts: u.usable,
        });
    }
    return { total, truncated: total > SPLIT_CAP, subnets };
}
export function contains(cidr: string, ip: string): boolean | null {
    const parsed = parseInput(cidr);
    const ipInt = ipToInt(ip);
    if (!parsed || ipInt === null)
        return null;
    const mask = prefixToMask(parsed.prefix);
    return ((ipInt & mask) >>> 0) === ((parsed.ipInt & mask) >>> 0);
}
export type Relationship = "equal" | "a-contains-b" | "b-contains-a" | "overlap" | "disjoint";
export function relationship(a: string, b: string): Relationship | null {
    const ra = cidrToRange(a), rb = cidrToRange(b);
    if (!ra || !rb)
        return null;
    if (ra.start === rb.start && ra.end === rb.end)
        return "equal";
    if (ra.start <= rb.start && ra.end >= rb.end)
        return "a-contains-b";
    if (rb.start <= ra.start && rb.end >= ra.end)
        return "b-contains-a";
    if (ra.start <= rb.end && rb.start <= ra.end)
        return "overlap";
    return "disjoint";
}
const V6_MAX = (1n << 128n) - 1n;
export function parseIpv6(str: string): bigint | null {
    let s = str.trim().toLowerCase();
    if (s === "")
        return null;
    const v4 = s.match(/:(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (v4) {
        const n = ipToInt(v4[1]);
        if (n === null)
            return null;
        s = s.slice(0, v4.index) + ":" + ((n >>> 16) & 65535).toString(16) + ":" + (n & 65535).toString(16);
    }
    const dc = s.split("::");
    if (dc.length > 2)
        return null;
    const parse = (part: string) => (part === "" ? [] : part.split(":"));
    let groups: string[];
    if (dc.length === 2) {
        const head = parse(dc[0]), tail = parse(dc[1]);
        const missing = 8 - head.length - tail.length;
        if (missing < 1)
            return null;
        groups = [...head, ...Array(missing).fill("0"), ...tail];
    }
    else {
        groups = parse(s);
    }
    if (groups.length !== 8)
        return null;
    let n = 0n;
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/.test(g))
            return null;
        n = (n << 16n) | BigInt(parseInt(g, 16));
    }
    return n;
}
function v6groups(n: bigint): string[] {
    const g: string[] = [];
    for (let i = 0; i < 8; i++)
        g.push(Number((n >> BigInt((7 - i) * 16)) & 0xffffn).toString(16));
    return g;
}
export function expandIpv6(n: bigint): string {
    return v6groups(n).map(g => g.padStart(4, "0")).join(":");
}
export function compressIpv6(n: bigint): string {
    const g = v6groups(n);
    let bestStart = -1, bestLen = 0, curStart = -1, curLen = 0;
    for (let i = 0; i < 8; i++) {
        if (g[i] === "0") {
            if (curStart < 0)
                curStart = i;
            curLen++;
            if (curLen > bestLen) {
                bestLen = curLen;
                bestStart = curStart;
            }
        }
        else {
            curStart = -1;
            curLen = 0;
        }
    }
    if (bestLen >= 2) {
        const before = g.slice(0, bestStart).join(":");
        const after = g.slice(bestStart + bestLen).join(":");
        return `${before}::${after}`;
    }
    return g.join(":");
}
export type TipoV6 = "noespecificada" | "loopback" | "v4mapeada" | "documentacion" | "documentacion2" | "multicast" | "linklocal" | "ula" | "global" | "otra";
const TIPOS_V6: {
    id: TipoV6;
    texto: string;
    es: (n: bigint) => boolean;
}[] = [
    { id: "noespecificada", texto: "No especificada (::)", es: n => n === 0n },
    { id: "loopback", texto: "Loopback (::1)", es: n => n === 1n },
    { id: "v4mapeada", texto: "IPv4 mapeada (::ffff:0:0/96)", es: n => (n >> 32n) === 0xffffn },
    { id: "documentacion", texto: "Documentaci\u00F3n (2001:db8::/32)", es: n => (n >> 96n) === 0x20010db8n },
    { id: "documentacion2", texto: "Documentaci\u00F3n (3fff::/20, RFC 9637)", es: n => (n >> 108n) === 0x3fff0n },
    { id: "multicast", texto: "Multicast (ff00::/8)", es: n => (n >> 120n) === 0xffn },
    { id: "linklocal", texto: "Link-local (fe80::/10)", es: n => (n >> 118n) === 0x3fan },
    { id: "ula", texto: "Unique local / ULA (fc00::/7)", es: n => (n >> 121n) === 0x7en },
    { id: "global", texto: "Global unicast (2000::/3)", es: n => (n >> 125n) === 0x1n },
];
function ipv6Type(n: bigint): {
    id: TipoV6;
    texto: string;
} {
    return TIPOS_V6.find(t => t.es(n)) ?? { id: "otra", texto: "Reservada / otra" };
}
export interface Ipv6Result {
    compressed: string;
    expanded: string;
    prefix: number;
    network: string;
    firstAddress: string;
    lastAddress: string;
    addressCount: string;
    addressPow: number;
    subnets64: string;
    type: string;
    typeId: TipoV6;
}
export function ipv6Info(cidr: string): Ipv6Result | null {
    const m = cidr.trim().match(/^([^/]+?)(?:\/(\d{1,3}))?$/);
    if (!m)
        return null;
    const addr = parseIpv6(m[1]);
    if (addr === null)
        return null;
    const prefix = m[2] === undefined ? 64 : +m[2];
    if (prefix > 128)
        return null;
    const hostBits = BigInt(128 - prefix);
    const mask = prefix === 0 ? 0n : (V6_MAX ^ ((1n << hostBits) - 1n));
    const network = addr & mask;
    const last = network | ((1n << hostBits) - 1n);
    const tipo = ipv6Type(addr);
    return {
        compressed: compressIpv6(addr),
        expanded: expandIpv6(addr),
        prefix,
        network: `${compressIpv6(network)}/${prefix}`,
        firstAddress: compressIpv6(network),
        lastAddress: compressIpv6(last),
        addressCount: (1n << hostBits).toString(),
        addressPow: 128 - prefix,
        subnets64: prefix <= 64 ? (1n << BigInt(64 - prefix)).toString() : "\u2014",
        type: tipo.texto,
        typeId: tipo.id,
    };
}
export function eui64(mac: string): string | null {
    const hex = mac.trim().toLowerCase().replace(/[.:-]/g, "");
    if (!/^[0-9a-f]{12}$/.test(hex))
        return null;
    const b = hex.match(/.{2}/g)!.map(h => parseInt(h, 16));
    b[0] ^= 2;
    const iid = [b[0], b[1], b[2], 255, 254, b[3], b[4], b[5]];
    const groups = [0, 2, 4, 6].map(i => ((iid[i] << 8) | iid[i + 1]).toString(16));
    return `::${groups.join(":")}`;
}
export interface TreeNode {
    net: number;
    prefix: number;
    children?: [
        TreeNode,
        TreeNode
    ];
}
export interface TreeLeaf {
    cidr: string;
    net: number;
    prefix: number;
    hosts: number;
    widthPct: number;
    depth: number;
    canSplit: boolean;
    canMerge: boolean;
    parentNet: number;
    parentPrefix: number;
}
export function buildTree(baseCidr: string): TreeNode | null {
    const parsed = parseInput(baseCidr);
    if (!parsed)
        return null;
    return { net: (parsed.ipInt & prefixToMask(parsed.prefix)) >>> 0, prefix: parsed.prefix };
}
function transformTree(node: TreeNode, tn: number, tp: number, op: "split" | "merge"): TreeNode {
    if (node.net === tn && node.prefix === tp) {
        if (op === "split" && node.prefix < 32 && !node.children) {
            const half = Math.pow(2, 32 - node.prefix - 1);
            return { net: node.net, prefix: node.prefix, children: [{ net: node.net, prefix: node.prefix + 1 }, { net: node.net + half, prefix: node.prefix + 1 }] };
        }
        if (op === "merge")
            return { net: node.net, prefix: node.prefix };
        return node;
    }
    if (node.children) {
        return { net: node.net, prefix: node.prefix, children: [transformTree(node.children[0], tn, tp, op), transformTree(node.children[1], tn, tp, op)] };
    }
    return node;
}
export function splitTree(root: TreeNode, net: number, prefix: number): TreeNode {
    return transformTree(root, net, prefix, "split");
}
export function mergeTree(root: TreeNode, net: number, prefix: number): TreeNode {
    return transformTree(root, net, prefix, "merge");
}
export function treeLeaves(root: TreeNode, entorno: Entorno = "red"): TreeLeaf[] {
    const baseSize = Math.pow(2, 32 - root.prefix);
    const out: TreeLeaf[] = [];
    const walk = (node: TreeNode, parent: TreeNode | null) => {
        if (!node.children) {
            const size = Math.pow(2, 32 - node.prefix);
            out.push({
                cidr: `${intToIp(node.net)}/${node.prefix}`,
                net: node.net,
                prefix: node.prefix,
                hosts: utiles(node.net, node.prefix, entorno).usable,
                widthPct: (size / baseSize) * 100,
                depth: node.prefix - root.prefix,
                canSplit: node.prefix < 32 && (entorno === "red" || node.prefix < ENTORNOS[entorno].max),
                canMerge: !!parent && !parent.children![0].children && !parent.children![1].children
                    && node === parent.children![0],
                parentNet: parent?.net ?? 0,
                parentPrefix: parent?.prefix ?? 0,
            });
        }
        else {
            walk(node.children[0], node);
            walk(node.children[1], node);
        }
    };
    walk(root, null);
    return out;
}
export function familiaDireccion(input: string): "v4" | "v6" | null {
    const s = input.trim();
    if (!s)
        return null;
    return s.includes(":") ? "v6" : "v4";
}
export class SubnetService {
    calculate(input: string, entorno: Entorno = "red"): SubnetResult | null {
        const parsed = parseInput(input);
        if (!parsed)
            return null;
        return this.describe(parsed.ipInt, parsed.prefix, entorno);
    }
    vlsm(baseCidr: string, reqs: VlsmReq[], entorno: Entorno = "red"): VlsmResult | null {
        return vlsm(baseCidr, reqs, entorno);
    }
    split(cidr: string, newPrefix: number, entorno: Entorno = "red"): SplitResult | null { return splitNetwork(cidr, newPrefix, entorno); }
    aggregate(inputs: string[]): AggregateResult { return aggregate(inputs); }
    contains(cidr: string, ip: string): boolean | null { return contains(cidr, ip); }
    relationship(a: string, b: string): Relationship | null { return relationship(a, b); }
    cidrToRange(cidr: string): IpRange | null { return cidrToRange(cidr); }
    rangeToCidrs(startIp: string, endIp: string): string[] | null {
        const s = ipToInt(startIp), e = ipToInt(endIp);
        if (s === null || e === null || s > e)
            return null;
        return rangeToCidrs(s, e);
    }
    ipv6(cidr: string): Ipv6Result | null { return ipv6Info(cidr); }
    eui64(mac: string): string | null { return eui64(mac); }
    private describe(ipInt: number, prefix: number, entorno: Entorno): SubnetResult {
        const mask = prefixToMask(prefix);
        const network = (ipInt & mask) >>> 0;
        const bcast = (network | (~mask >>> 0)) >>> 0;
        const total = Math.pow(2, 32 - prefix);
        const u = utiles(network, prefix, entorno);
        const { categoryId, category, isPrivate } = classify(ipInt);
        const netOcts = [24, 16, 8].map(s => (network >>> s) & 255);
        return {
            cidr: `${intToIp(network)}/${prefix}`,
            prefix,
            hostAddress: intToIp(ipInt),
            network: intToIp(network),
            broadcast: intToIp(bcast),
            firstHost: intToIp(u.first),
            lastHost: intToIp(u.last),
            mask: intToIp(mask),
            wildcardMask: intToIp(~mask >>> 0),
            totalHosts: total,
            usableHosts: u.usable,
            ipClass: ipClassOf(ipInt),
            categoryId,
            category,
            isPrivate,
            hostBits: 32 - prefix,
            ipBinary: ipToBinary(ipInt),
            maskBinary: ipToBinary(mask),
            networkBinary: ipToBinary(network),
            ipHex: "0x" + (ipInt >>> 0).toString(16).toUpperCase().padStart(8, "0"),
            reverseDns: `${netOcts[2]}.${netOcts[1]}.${netOcts[0]}.in-addr.arpa`,
        };
    }
}
