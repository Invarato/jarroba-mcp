import { ApiCampo, ApiColeccion, ApiPeticion, ResultadoImport, campo, cuerpoVacio, authVacia, peticionVacia, partirUrl, unirUrl, queryEfectiva, tipoImplicito, tokenPortador, codificar, msg, MsgConv, TEXTOS_ES, TextosApi, comoSeEnvia, } from "./api-ir";
export interface Token {
    texto: string;
    entrecomillado: boolean;
}
export function tokenizar(texto: string): Token[] {
    const out: Token[] = [];
    let cur = "";
    let hay = false;
    let comillado = false;
    let q: "\"" | "'" | null = null;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (q === "'") {
            if (c === "'") {
                q = null;
            }
            else {
                cur += c;
            }
            continue;
        }
        if (q === "\"") {
            if (c === "\\" && ["\"", "\\", "$", "`", "\n"].includes(texto[i + 1])) {
                i++;
                if (texto[i] !== "\n")
                    cur += texto[i];
                continue;
            }
            if (c === "\"") {
                q = null;
                continue;
            }
            cur += c;
            continue;
        }
        if (c === "\\") {
            if (texto[i + 1] === "\n" || (texto[i + 1] === "\r" && texto[i + 2] === "\n")) {
                i += texto[i + 1] === "\r" ? 2 : 1;
                continue;
            }
            if (i + 1 < texto.length) {
                cur += texto[++i];
                hay = true;
                continue;
            }
            continue;
        }
        if (c === "$" && texto[i + 1] === "'") {
            const a = leerAnsi(texto, i);
            cur += a.valor;
            i = a.fin;
            hay = true;
            comillado = true;
            continue;
        }
        if (c === "\"" || c === "'") {
            q = c;
            hay = true;
            comillado = true;
            continue;
        }
        if (/\s/.test(c)) {
            if (cur === "^" && (c === "\n" || c === "\r")) {
                cur = "";
                hay = false;
                comillado = false;
                continue;
            }
            if (hay) {
                out.push({ texto: cur, entrecomillado: comillado });
                cur = "";
                hay = false;
                comillado = false;
            }
            continue;
        }
        cur += c;
        hay = true;
    }
    if (hay)
        out.push({ texto: cur, entrecomillado: comillado });
    return out;
}
function leerAnsi(texto: string, ini: number): {
    valor: string;
    fin: number;
} {
    const SUELTOS: Record<string, string> = {
        n: "\n",
        t: "\t",
        r: "\r",
        a: "\u0007",
        b: "\b",
        e: "\u001B",
        E: "\u001B",
        f: "\f",
        v: "\v",
        "\\": "\\",
        "'": "'",
        "\"": "\"",
        "?": "?",
    };
    let valor = "";
    let i = ini + 2;
    for (; i < texto.length && texto[i] !== "'"; i++) {
        if (texto[i] !== "\\") {
            valor += texto[i];
            continue;
        }
        const num = /^(?:x([0-9a-f]{1,2})|u([0-9a-f]{1,4})|U([0-9a-f]{1,8})|([0-7]{1,3}))/i.exec(texto.slice(i + 1, i + 10));
        if (num) {
            const punto = num[4] !== undefined ? parseInt(num[4], 8) : parseInt(num[1] ?? num[2] ?? num[3], 16);
            valor += punto < 65536 ? String.fromCharCode(punto) : punto <= 1114111 ? String.fromCodePoint(punto) : "";
            i += num[0].length;
            continue;
        }
        const c = texto[++i] ?? "";
        valor += SUELTOS[c] ?? `\\${c}`;
    }
    return { valor, fin: i };
}
function deshacerCmd(texto: string): string {
    const t = texto.replace(/\r\n/g, "\n");
    let out = "";
    for (let i = 0; i < t.length; i++) {
        if (t[i] !== "^") {
            out += t[i];
            continue;
        }
        if (t[i + 1] === "\n")
            i++;
        out += t[++i] ?? "";
    }
    return out;
}
const esCmd = (t: string): boolean => /(?:^|\s)\^"/.test(t);
const SIN_VALOR = new Set([
    "--location",
    "--insecure",
    "--compressed",
    "--silent",
    "--verbose",
    "--include",
    "--fail",
    "--globoff",
    "--show-error",
    "--progress-bar",
    "--no-buffer",
    "--http1.0",
    "--http1.1",
    "--http2",
    "--http2-prior-knowledge",
    "--http3",
    "--no-keepalive",
    "--path-as-is",
    "--tlsv1",
    "--tlsv1.0",
    "--tlsv1.1",
    "--tlsv1.2",
    "--tlsv1.3",
    "--raw",
    "--anyauth",
    "--basic",
    "--ipv4",
    "--ipv6",
    "--remote-name",
    "--remote-header-name",
    "--create-dirs",
    "--location-trusted",
    "--fail-with-body",
    "--no-progress-meter",
    "--ssl-reqd",
    "--parallel",
    "--junk-session-cookies",
    "--disable",
    "--tcp-nodelay",
    "--post301",
    "--post302",
    "--post303",
]);
const CORTAS_SIN_VALOR = new Set([..."LksvifgS#N460123OJjqZ"]);
const VALOR_IRRELEVANTE = new Set([
    "-o",
    "--output",
    "-w",
    "--write-out",
    "--max-time",
    "-m",
    "--connect-timeout",
    "--retry",
    "--retry-delay",
    "--retry-max-time",
    "--max-redirs",
    "--limit-rate",
    "--cacert",
    "--capath",
    "--cert",
    "-E",
    "--cert-type",
    "--key",
    "--key-type",
    "--pass",
    "--ciphers",
    "--pinnedpubkey",
    "--proxy",
    "-x",
    "--proxy-user",
    "-U",
    "--noproxy",
    "--resolve",
    "--connect-to",
    "--interface",
    "--unix-socket",
    "-c",
    "--cookie-jar",
    "-D",
    "--dump-header",
    "--trace",
    "--trace-ascii",
    "--stderr",
    "-y",
    "--speed-time",
    "-Y",
    "--speed-limit",
]);
const CORTAS_CON_VALOR = new Set([..."AbcCdDeEFHKmoPQrtTuUwxXyYz"]);
const AUTH_AJENA = new Set(["--digest", "--ntlm", "--negotiate", "--aws-sigv4"]);
const FIN_COMANDO = new Set(["|", "||", "&", "&&", ";", ">", ">>", "<"]);
export interface OpcionesCurl {
    nombrePorDefecto?: string;
    textos?: TextosApi;
}
export function leerCurl(texto: string, op: OpcionesCurl = {}): ResultadoImport {
    let bruto = texto.trim();
    if (!bruto)
        return { ok: false, error: msg("vacio-convertir") };
    const cmd = esCmd(bruto);
    if (cmd)
        bruto = deshacerCmd(bruto);
    if (/^[$%#]\s+\S*curl/.test(bruto))
        bruto = bruto.replace(/^[ \t]*[$%#]\s+(?=\S*curl)/gm, "");
    const textos = op.textos ?? TEXTOS_ES;
    const trozos = partirComandos(bruto);
    if (!trozos.length)
        return { ok: false, error: msg("curl-ninguno") };
    const avisos: MsgConv[] = [];
    const peticiones: ApiPeticion[] = [];
    for (const t of trozos) {
        const r = unComando(t, avisos, peticiones.length + 1, cmd, textos);
        if (r)
            peticiones.push(r);
    }
    if (!peticiones.length) {
        return { ok: false, error: msg("curl-sin-url") };
    }
    return {
        ok: true,
        avisos,
        coleccion: {
            nombre: op.nombrePorDefecto ?? textos.importadoDe("curl"),
            variables: [],
            peticiones,
        },
    };
}
function partirComandos(texto: string): string[] {
    const cortes: number[] = [];
    let q: "\"" | "'" | null = null;
    for (let i = 0; i < texto.length; i++) {
        const c = texto[i];
        if (q) {
            if (c === "\\" && q === "\"") {
                i++;
                continue;
            }
            if (c === q)
                q = null;
            continue;
        }
        if (c === "$" && texto[i + 1] === "'") {
            i = leerAnsi(texto, i).fin;
            continue;
        }
        if (c === "\"" || c === "'") {
            q = c;
            continue;
        }
        if (c === "\\") {
            i++;
            continue;
        }
        if (/\S/.test(c) && !texto.slice(texto.lastIndexOf("\n", i - 1) + 1, i).trim()
            && /^(?:[^\s'"]*[\\/])?curl(?:\.exe)?(?=[\s\\]|$)/i.test(texto.slice(i, i + 200)))
            cortes.push(i);
    }
    if (!cortes.length)
        return [texto];
    return cortes.map((ini, k) => texto.slice(ini, cortes[k + 1] ?? texto.length).trim()).filter(Boolean);
}
function unComando(texto: string, avisos: MsgConv[], n: number, cmd: boolean, textos: TextosApi): ApiPeticion | null {
    if (!cmd)
        avisarDeLoQueNoSePuedeSaber(texto, avisos, n);
    const tk = tokenizar(texto);
    if (!tk.length)
        return null;
    const p = peticionVacia({ nombre: textos.peticion(n) });
    let metodoExplicito = "";
    let url = "";
    const datos: Dato[] = [];
    const form: ApiCampo[] = [];
    const queryExtra: string[] = [];
    let usarGet = false, soloCabeceras = false, subirFichero = "", esJson = false, authAjena = "";
    const cabecera = (h: string): void => {
        const sinDosPuntos = h.trim();
        if (!sinDosPuntos.includes(":") && sinDosPuntos.endsWith(";")) {
            p.headers.push(campo(sinDosPuntos.slice(0, -1).trim(), ""));
            return;
        }
        const j = h.indexOf(":");
        if (j < 0) {
            avisos.push(msg("curl-cabecera-sin-dos-puntos", { n, texto: h }));
            return;
        }
        p.headers.push(campo(h.slice(0, j).trim(), h.slice(j + 1).trim()));
    };
    const conValor = (flag: string, v: string): boolean => {
        switch (flag) {
            case "-X":
            case "--request":
                metodoExplicito = v.toUpperCase();
                return true;
            case "-H":
            case "--header":
                cabecera(v);
                return true;
            case "-d":
            case "--data":
            case "--data-ascii":
            case "--data-binary":
                datos.push(leerDato(v));
                return true;
            case "--data-raw":
                datos.push({ texto: v });
                return true;
            case "--data-urlencode":
                datos.push(leerDatoCodificado(v));
                return true;
            case "--json":
                datos.push(leerDato(v));
                esJson = true;
                return true;
            case "--url-query":
                queryExtra.push(leerDatoCodificado(v).texto);
                return true;
            case "-F":
            case "--form":
            case "--form-string": {
                const j = v.indexOf("=");
                if (j < 0)
                    avisos.push(msg("curl-campo-sin-igual", { n, texto: v }));
                else
                    form.push(campo(v.slice(0, j), v.slice(j + 1)));
                return true;
            }
            case "-u":
            case "--user": {
                const j = v.indexOf(":");
                p.auth = { tipo: "basic", clave: j < 0 ? v : v.slice(0, j), secreto: j < 0 ? "" : v.slice(j + 1) };
                return true;
            }
            case "--oauth2-bearer":
                p.auth = { tipo: "bearer", clave: v };
                return true;
            case "-b":
            case "--cookie":
                p.headers.push(campo("Cookie", v));
                return true;
            case "-A":
            case "--user-agent":
                p.headers.push(campo("User-Agent", v));
                return true;
            case "-e":
            case "--referer":
                p.headers.push(campo("Referer", v));
                return true;
            case "-r":
            case "--range":
                p.headers.push(campo("Range", `bytes=${v}`));
                return true;
            case "-T":
            case "--upload-file":
                subirFichero = v;
                return true;
            case "--url":
                url = v;
                return true;
            case "--aws-sigv4":
                authAjena = "aws-sigv4";
                return true;
            default: return VALOR_IRRELEVANTE.has(flag);
        }
    };
    const LARGAS_CON_VALOR = /^--(?:request|header|data|data-ascii|data-binary|data-raw|data-urlencode|json|url-query|form|form-string|user|oauth2-bearer|cookie|user-agent|referer|range|upload-file|url|aws-sigv4)$/;
    for (let i = 1 - Number(!esElCurl(tk[0].texto)); i < tk.length; i++) {
        const a = tk[i].texto;
        if (!tk[i].entrecomillado && FIN_COMANDO.has(a))
            break;
        const sig = () => tk[++i]?.texto ?? "";
        if (/^-[^-]/.test(a)) {
            for (let k = 1; k < a.length; k++) {
                const c = a[k];
                if (CORTAS_CON_VALOR.has(c)) {
                    const v = k + 1 < a.length ? a.slice(k + 1) : sig();
                    if (!conValor(`-${c}`, v))
                        avisos.push(msg("curl-opcion-desconocida", { n, flag: `-${c}` }));
                    break;
                }
                if (c === "G")
                    usarGet = true;
                else if (c === "I")
                    soloCabeceras = true;
                else if (!CORTAS_SIN_VALOR.has(c))
                    avisos.push(msg("curl-opcion-desconocida", { n, flag: `-${c}` }));
            }
            continue;
        }
        if (a.startsWith("--")) {
            const eq = a.indexOf("=");
            const flag = eq > 0 ? a.slice(0, eq) : a;
            if (flag === "--get")
                usarGet = true;
            else if (flag === "--head")
                soloCabeceras = true;
            else if (LARGAS_CON_VALOR.test(flag) || VALOR_IRRELEVANTE.has(flag))
                conValor(flag, eq > 0 ? a.slice(eq + 1) : sig());
            else if (AUTH_AJENA.has(flag))
                authAjena = flag.slice(2);
            else if (!SIN_VALOR.has(flag))
                avisos.push(msg("curl-opcion-desconocida", { n, flag }));
            continue;
        }
        if (!url)
            url = a;
        else
            avisos.push(msg("curl-sobra", { n, texto: a }));
    }
    if (!url)
        return null;
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(url))
        url = `https://${url}`;
    const { base, query } = partirUrl(url);
    p.url = base;
    p.query = query;
    for (const q of queryExtra)
        p.query.push(...comoCampos(q));
    if (authAjena) {
        p.auth = authVacia();
        avisos.push(msg("auth-no-traducida", { esquema: authAjena, n: 1 }));
    }
    const falta = (nombre: string) => !p.headers.some(h => h.nombre.toLowerCase() === nombre);
    if (esJson) {
        if (falta("content-type"))
            p.headers.push(campo("Content-Type", "application/json"));
        if (falta("accept"))
            p.headers.push(campo("Accept", "application/json"));
    }
    else if (datos.length && !usarGet && falta("content-type")) {
        p.headers.push(campo("Content-Type", "application/x-www-form-urlencoded"));
    }
    for (const d of datos)
        if (d.fichero)
            avisos.push(msg("curl-fichero-datos", { n, fichero: d.fichero }));
    if (usarGet && datos.length) {
        for (const d of datos)
            p.query.push(...comoCampos(d.texto));
    }
    else if (form.length) {
        p.cuerpo = { tipo: "form-data", campos: form };
    }
    else if (subirFichero) {
        p.cuerpo = { tipo: "binario", texto: subirFichero };
        avisos.push(msg("curl-sube-fichero", { n, fichero: subirFichero }));
    }
    else if (datos.length === 1 && datos[0].fichero) {
        p.cuerpo = { tipo: "binario", texto: datos[0].fichero };
    }
    else if (datos.length) {
        const junto = datos.map(d => d.texto).join(esJson ? "" : "&");
        const ct = (p.headers.find(h => h.nombre.toLowerCase() === "content-type")?.valor ?? "").toLowerCase();
        if (ct.includes("json") || pareceJson(junto))
            p.cuerpo = { tipo: "json", texto: junto };
        else if (ct.includes("xml"))
            p.cuerpo = { tipo: "xml", texto: junto };
        else if (pareceUrlencoded(junto)) {
            p.cuerpo = { tipo: "urlencoded", campos: comoCampos(junto) };
        }
        else
            p.cuerpo = { tipo: "texto", texto: junto };
    }
    else {
        p.cuerpo = cuerpoVacio();
    }
    p.metodo = metodoExplicito
        || (soloCabeceras ? "HEAD"
            : subirFichero ? "PUT"
                : (!usarGet && (datos.length || form.length)) ? "POST" : "GET");
    const iAuth = p.headers.findIndex(h => h.nombre.toLowerCase() === "authorization");
    if (iAuth >= 0 && p.auth.tipo === "ninguna") {
        const v = p.headers[iAuth].valor;
        const m = /^Bearer\s+(.+)$/i.exec(v);
        if (m) {
            p.auth = { tipo: "bearer", clave: m[1] };
            p.headers.splice(iAuth, 1);
        }
    }
    p.nombre = nombreDesdeUrl(base, p.metodo, textos.peticion(n));
    return p;
}
interface Dato {
    texto: string;
    fichero?: string;
}
function leerDato(v: string): Dato {
    return v.startsWith("@") && v.length > 1 ? { texto: v, fichero: v.slice(1) } : { texto: v };
}
function leerDatoCodificado(v: string): Dato {
    const m = /^([^=@]*)([=@])([\s\S]*)$/.exec(v);
    if (!m)
        return { texto: encodeURIComponent(v) };
    const [, nombre, sep, resto] = m;
    const pre = nombre ? `${nombre}=` : "";
    return sep === "@" ? { texto: `${pre}@${resto}`, fichero: resto } : { texto: pre + encodeURIComponent(resto) };
}
function esElCurl(t: string): boolean {
    return /(?:^|[\\/])curl(?:\.exe)?$/i.test(t);
}
function avisarDeLoQueNoSePuedeSaber(texto: string, avisos: MsgConv[], n: number): void {
    const fuera = sinComillasSimples(texto);
    if (/\$\(|`[^`]*`/.test(fuera)) {
        avisos.push(msg("curl-sustitucion", { n }));
    }
    if (/\$\{?[A-Za-z_][A-Za-z0-9_]*/.test(fuera)) {
        avisos.push(msg("curl-variables-entorno", { n }));
    }
    if (/(?:^|[^|])\|(?!\|)|(?:^|\s)>>?\s/.test(fuera)) {
        avisos.push(msg("curl-tuberia", { n }));
    }
}
function sinComillasSimples(s: string): string {
    let out = "";
    let dobles = false;
    for (let i = 0; i < s.length; i++) {
        if (s[i] === "\\") {
            i++;
            continue;
        }
        if (s[i] === "\"")
            dobles = !dobles;
        if (!dobles && s[i] === "$" && s[i + 1] === "'") {
            i = leerAnsi(s, i).fin;
            continue;
        }
        if (!dobles && s[i] === "'") {
            const fin = s.indexOf("'", i + 1);
            if (fin < 0)
                break;
            i = fin;
            continue;
        }
        out += dobles && /[|<>]/.test(s[i]) ? " " : s[i];
    }
    return out;
}
function pareceJson(s: string): boolean {
    try {
        const v: unknown = JSON.parse(s);
        return typeof v === "object" && v !== null;
    }
    catch {
        return false;
    }
}
function pareceUrlencoded(s: string): boolean {
    return /^[^=&\s]+=[^&]*(&[^=&\s]+=[^&]*)*$/.test(s.trim());
}
function comoCampos(s: string): ApiCampo[] {
    return partirUrl(`?${s}`).query;
}
function nombreDesdeUrl(url: string, metodo: string, siFalla: string): string {
    try {
        const sinProto = url.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, "");
        const barra = sinProto.indexOf("/");
        if (barra < 0)
            return `${metodo} ${sinProto}`;
        const tramos = sinProto.slice(barra + 1).split("/").filter(Boolean);
        const esRelleno = (t: string) => /^\{\{.*\}\}$/.test(t) || /^[0-9a-f-]{8,}$/i.test(t) || /^\d+$/.test(t) || /^:/.test(t);
        const ultimo = [...tramos].reverse().find(t => !esRelleno(t));
        return `${metodo} ${ultimo ?? sinProto.slice(0, barra)}`;
    }
    catch {
        return siFalla;
    }
}
export interface OpcionesEscribirCurl {
    multilinea?: boolean;
    comilla?: "'" | "\"";
}
export function escribirCurl(peticion: ApiPeticion, op: OpcionesEscribirCurl = {}): string {
    const p = comoSeEnvia(peticion);
    const multi = op.multilinea ?? true;
    const q = op.comilla ?? "'";
    const cita = (s: string) => entrecomillar(s, q);
    const partes: string[] = ["curl"];
    if (p.metodo && p.metodo !== "GET")
        partes.push(`-X ${p.metodo}`);
    partes.push(cita(unirUrl(p.url, queryEfectiva(p))));
    for (const h of p.headers) {
        if (h.activo)
            partes.push(`-H ${cita(`${h.nombre}: ${h.valor}`)}`);
    }
    const ct = tipoImplicito(p);
    if (ct && p.cuerpo.tipo !== "urlencoded")
        partes.push(`-H ${cita(`Content-Type: ${ct}`)}`);
    const token = tokenPortador(p.auth);
    if (token) {
        partes.push(`-H ${cita(`Authorization: Bearer ${token}`)}`);
    }
    else if (p.auth.tipo === "basic") {
        partes.push(`-u ${cita(`${p.auth.clave ?? ""}:${p.auth.secreto ?? ""}`)}`);
    }
    else if (p.auth.tipo === "apikey" && p.auth.clave && p.auth.donde !== "query") {
        partes.push(`-H ${cita(`${p.auth.clave}: ${p.auth.secreto ?? ""}`)}`);
    }
    const c = p.cuerpo;
    if (c.tipo === "form-data") {
        for (const f of c.campos ?? [])
            if (f.activo)
                partes.push(`-F ${cita(`${f.nombre}=${f.valor}`)}`);
    }
    else if (c.tipo === "urlencoded") {
        for (const f of c.campos ?? [])
            if (f.activo)
                partes.push(`--data-urlencode ${cita(`${codificar(f.nombre)}=${f.valor}`)}`);
    }
    else if (c.tipo === "binario") {
        partes.push(`-T ${cita(c.texto ?? "")}`);
    }
    else if (c.texto) {
        partes.push(`${c.texto.startsWith("@") ? "--data-raw" : "-d"} ${cita(c.texto)}`);
    }
    return partes.join(multi ? " \\\n  " : " ");
}
export function entrecomillar(s: string, q: "'" | "\"" = "'"): string {
    if (q === "'")
        return `'${s.replace(/'/g, `'\\''`)}'`;
    return `"${s.replace(/[\\"$`]/g, m => `\\${m}`)}"`;
}
