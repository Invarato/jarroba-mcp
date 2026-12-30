import * as jsYaml from "js-yaml";
import { ArchNode, ArchEdge, ArchState } from "./archsim-model";
import { CicdNodeKind, defaultCicdSpec } from "./archsim-cicd";
export type PipelineFormat = "github" | "azure" | "gitlab" | "jenkins";
export type PipelineError = {
    code: "empty";
} | {
    code: "yaml";
    detail: string;
} | {
    code: "unknown-format";
} | {
    code: "jenkins-scripted";
} | {
    code: "no-jobs";
    elsewhere: string[];
};
export type PipelineNote = {
    code: "reusable-workflow";
    name: string;
} | {
    code: "template";
    name: string;
} | {
    code: "include";
    names: string[];
} | {
    code: "child-pipeline";
    name: string;
} | {
    code: "unread";
    what: "job" | "stage" | "step" | "section";
    names: string[];
} | {
    code: "needs-missing";
    name: string;
    missing: string[];
} | {
    code: "conditions";
    count: number;
} | {
    code: "deploy-copies";
    name: string;
    count: number;
} | {
    code: "extends";
    name: string;
} | {
    code: "conditional";
} | {
    code: "matrix-dynamic";
    name: string;
} | {
    code: "durations-estimated";
} | {
    code: "cycle";
} | {
    code: "placeholders";
};
const LOST = new Set<PipelineNote["code"]>(["reusable-workflow", "template", "include", "child-pipeline", "extends", "conditional", "matrix-dynamic", "unread", "needs-missing", "deploy-copies", "cycle"]);
export const isPipelineLoss = (n: PipelineNote): boolean => LOST.has(n.code);
export interface ImportedStep {
    name: string;
    minutes: number;
}
export interface ImportedJob {
    id: string;
    name: string;
    needs: string[];
    steps: ImportedStep[];
    cache: boolean;
    shards: number;
    matrix: number;
    deployEnv?: "dev" | "staging" | "prod";
    manual?: boolean;
}
export interface ImportedPipeline {
    format: PipelineFormat;
    name?: string;
    trigger: "push" | "pr" | "schedule";
    runner: "small" | "large" | "self";
    jobs: ImportedJob[];
    notes: PipelineNote[];
    found: number;
}
export interface PipelineResult {
    pipeline?: ImportedPipeline;
    state?: ArchState;
    error?: PipelineError;
}
const STEP_KINDS: [
    RegExp,
    number
][] = [
    [/^\s*echo\b/i, 0.05],
    [/checkout|git clone/i, 0.2],
    [/setup[-_ ]?(node|dotnet|java|python|go|ruby)|use(node|dotnet|python)|install.*(sdk|toolchain)|\bnvm\b/i, 0.5],
    [/\b(npm (ci|install)|yarn( install)?|pnpm i|pip install|poetry install|bundle install|dotnet restore|nuget restore|mvn .*dependency|go mod download|composer install|restore)\b/i, 1.5],
    [/docker (build|buildx)|docker\/build-push|buildah|kaniko/i, 4],
    [/\b(test|pytest|jest|vitest|mocha|junit|surefire|rspec|go test|ctest|playwright|cypress)\b/i, 5],
    [/\b(lint|eslint|ruff|flake8|stylelint|checkstyle|sonar|format|prettier)\b/i, 1],
    [/\b(build|compile|mvn .*package|gradle.*(build|assemble)|dotnet build|tsc|webpack|vite build|ng build|make)\b/i, 3],
    [/deploy|kubectl|helm|terraform apply|tofu apply|az webapp|aws deploy|gcloud .*deploy|serverless/i, 3],
    [/upload|publish|artifact|coverall|codecov|release|push/i, 0.5],
    [/cache/i, 0.3],
];
export function estimateStep(text: string): number {
    for (const [re, min] of STEP_KINDS)
        if (re.test(text))
            return min;
    return 1;
}
const isCacheStep = (text: string) => /actions\/cache|Cache@\d|\bcache:\s*['"]?(npm|yarn|pnpm|pip|maven|gradle)/i.test(text);
export function envOf(name: string): "dev" | "staging" | "prod" {
    const s = name.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
    if (/(^|[^a-z])(pre|non?)[^a-z]*(prod|prd|live|release)/.test(s))
        return "staging";
    const words = s.split(/[^a-zñóü]+/).filter(Boolean);
    if (words.some(w => /^prod(?!uct(?!ion))|prod$|production$|^prd$/.test(w)))
        return "prod";
    if (words.some(w => /^(stag|stg|uat|qa|test|preview|pre$)/.test(w)))
        return "staging";
    if (words.some(w => /^dev/.test(w)))
        return "dev";
    return words.some(w => /^(live|releases?)$/.test(w)) ? "prod" : "dev";
}
const DEPLOY_NAME = /deploy|release|publish to|despleg/i;
export const PLACEHOLDER = "__placeholder__";
function stripPlaceholders(t: string): string {
    return t.split("\n").filter(l => !/^\s*\{\{[#/^!]|^\s*\{\{else\}\}/.test(l)).join("\n").replace(/(?<![$])\{\{[^}]*\}\}/g, PLACEHOLDER);
}
class Reference {
    path: unknown[] = [];
}
const CI_SCHEMA = jsYaml.CORE_SCHEMA.withTags(jsYaml.mergeTag, jsYaml.defineSequenceTag<Reference>("!reference", {
    create: () => new Reference(),
    addItem: (r, item) => { r.path.push(item); },
    identify: d => d instanceof Reference,
}));
function loadCi(text: string): unknown {
    const docs = jsYaml.loadAll(text, { schema: CI_SCHEMA }).filter(d => d != null);
    if (docs.length === 2 && typeof docs[0] === "object" && Object.keys(docs[0] as object).join() === "spec")
        return docs[1];
    if (docs.length > 1)
        throw new Error("expected a single document in the stream, but found more");
    return docs[0];
}
const AZ_EXPR = /^\$\{\{\s*(if|elseif|else|each|insert)\b/;
function flattenAzure(v: unknown, seen: {
    cond: boolean;
}): unknown {
    if (Array.isArray(v))
        return v.flatMap(x => {
            const keys = x && typeof x === "object" && !Array.isArray(x) ? Object.keys(x) : [];
            if (!keys.length || !keys.every(k => AZ_EXPR.test(k)))
                return [flattenAzure(x, seen)];
            seen.cond = true;
            return keys.filter(k => !/^\$\{\{\s*else/.test(k)).flatMap(k => arr(flattenAzure((x as Record<string, unknown>)[k], seen)));
        });
    if (!v || typeof v !== "object")
        return v;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
        if (!AZ_EXPR.test(k)) {
            out[k] = flattenAzure(x, seen);
            continue;
        }
        seen.cond = true;
        if (/^\$\{\{\s*else/.test(k))
            continue;
        const inner = flattenAzure(x, seen);
        if (inner && typeof inner === "object" && !Array.isArray(inner))
            for (const [ik, iv] of Object.entries(inner))
                out[ik] ??= iv;
    }
    return out;
}
export function detectFormat(text: string): PipelineFormat | null | {
    scripted: true;
} | {
    yaml: string;
} {
    const t = text.trim();
    if (/^\s*pipeline\s*\{/m.test(t))
        return "jenkins";
    if (/\bnode\s*(\([^)]*\))?\s*\{|\bstage\s*\(|^\s*def\s+\w+\s*=|\bparallel\s*\(/m.test(t) && !/^\s*[\w-]+:\s/m.test(t))
        return { scripted: true };
    let d: unknown;
    try {
        d = flattenAzure(loadCi(t), { cond: false });
    }
    catch (e) {
        return { yaml: (e as Error).message.split("\n")[0] };
    }
    if (!d || typeof d !== "object" || Array.isArray(d))
        return null;
    const o = d as Record<string, unknown>;
    const jobs = o["jobs"];
    if (jobs && typeof jobs === "object" && !Array.isArray(jobs) && Object.values(jobs).some(j => j && typeof j === "object" && ("runs-on" in j || "steps" in j || "uses" in j)))
        return "github";
    if (Array.isArray(o["stages"]) && o["stages"].some(s => s && typeof s === "object" && ("stage" in s || "jobs" in s || "template" in s)))
        return "azure";
    if (Array.isArray(jobs) || (Array.isArray(o["steps"]) && ("pool" in o || "trigger" in o || "pr" in o || o["steps"].some(s => s && typeof s === "object" && ("task" in s || "script" in s || "checkout" in s)))))
        return "azure";
    if (isMap(o["extends"]) && "template" in o["extends"])
        return "azure";
    if (Object.values(o).some(v => v && typeof v === "object" && !Array.isArray(v) && ("script" in v || "run" in v && "stage" in v || "trigger" in v && "stage" in v)))
        return "gitlab";
    if ("include" in o && !isMap(o["services"]))
        return "gitlab";
    return null;
}
export function importPipeline(text: string): PipelineResult {
    if (!text || !text.trim())
        return { error: { code: "empty" } };
    const placeholders = /(?<![$])\{\{/.test(text), cond = { cond: false };
    if (placeholders)
        text = stripPlaceholders(text);
    const f = detectFormat(text);
    if (f && typeof f === "object")
        return { error: "scripted" in f ? { code: "jenkins-scripted" } : { code: "yaml", detail: f.yaml } };
    if (!f)
        return { error: { code: "unknown-format" } };
    let p: ImportedPipeline;
    try {
        p = f === "jenkins" ? fromJenkins(text) : f === "github" ? fromGithub(loadCi(text) as Record<string, unknown>)
            : f === "azure" ? fromAzure(flattenAzure(loadCi(text), cond) as Record<string, unknown>) : fromGitlab(loadCi(text) as Record<string, unknown>);
    }
    catch {
        return { error: { code: "unknown-format" } };
    }
    if (!p.jobs.length)
        return { error: { code: "no-jobs", elsewhere: [...new Set(p.notes.flatMap(n => n.code === "template" ? [n.name] : n.code === "include" || n.code === "unread" ? n.names : []))] } };
    const ids = new Set(p.jobs.map(j => j.id));
    for (const j of p.jobs) {
        const missing = j.needs.filter(n => !ids.has(n));
        if (missing.length)
            p.notes.push({ code: "needs-missing", name: j.name, missing });
    }
    if (cond.cond)
        p.notes.push({ code: "conditional" });
    if (placeholders && p.format !== "jenkins")
        p.notes.push({ code: "placeholders" });
    p.notes.push({ code: "durations-estimated" });
    return { pipeline: p, state: toState(p) };
}
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Reference);
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v as Record<string, unknown> : {});
const SHARD_AXIS = /^(shards?|shard[-_]?(index|id|number)|(test[-_]?)?(split|chunk|partition)s?|ci[-_]?node[-_]?index|node[-_]?index)$/i;
class Unread {
    readonly job: string[] = [];
    readonly stage: string[] = [];
    readonly step: string[] = [];
    readonly section: string[] = [];
    conditions = 0;
    sections(d: Record<string, unknown>, known: Set<string>): void { this.section.push(...Object.keys(d).filter(k => !known.has(k))); }
    notes(): PipelineNote[] {
        const out: PipelineNote[] = (["job", "stage", "step", "section"] as const).filter(w => this[w].length).map(w => ({ code: "unread", what: w, names: [...new Set(this[w])] }));
        if (this.conditions)
            out.push({ code: "conditions", count: this.conditions });
        return out;
    }
    found(drawn: number): number { return drawn + this.job.length + this.stage.length; }
}
interface MatrixSize {
    shards: number;
    matrix: number;
    dynamic: boolean;
}
const ONE: MatrixSize = { shards: 1, matrix: 1, dynamic: false };
function matrixOf(m: unknown): MatrixSize {
    if (typeof m === "string")
        return { ...ONE, dynamic: true };
    const o = obj(m);
    let dynamic = false;
    const axes = Object.entries(o).filter(([k, v]) => {
        if (typeof v === "string" && /\$\{\{/.test(v))
            dynamic = true;
        return k !== "include" && k !== "exclude" && Array.isArray(v) && v.length;
    }) as [
        string,
        unknown[]
    ][];
    const same = (a: unknown, b: unknown) => str(a) === str(b);
    let combos: Record<string, unknown>[] = axes.length ? [{}] : [];
    for (const [k, vals] of axes)
        combos = combos.flatMap(c => vals.map(v => ({ ...c, [k]: v }))).slice(0, 1024);
    const exclude = arr(o["exclude"]).map(obj).filter(e => Object.keys(e).length);
    combos = combos.filter(c => !exclude.some(e => Object.entries(e).every(([k, v]) => same(c[k], v))));
    const axisNames = axes.map(([k]) => k), originals = combos.length;
    if (Array.isArray(o["include"]))
        for (const e of o["include"].map(obj)) {
            const fits = combos.slice(0, originals).some(c => axisNames.every(k => !(k in e) || same(c[k], e[k])));
            if (!fits)
                combos.push(e);
        }
    const total = Math.max(1, combos.length);
    const splits = axes.filter(([k]) => SHARD_AXIS.test(k)).reduce((n, [k]) => n * Math.max(1, new Set(combos.map(c => str(c[k])).filter(Boolean)).size), 1);
    return { shards: splits, matrix: Math.max(1, Math.round(total / splits)), dynamic };
}
export const tidyName = (s: string): string => s.replace(/\$\{\{\s*([\w.-]+)\s*\}\}|\$\[\[\s*([\w.-]+)\s*\]\]/g, (_, p?: string, q?: string) => `‹${(p ?? q)!.split(".").pop()}›`);
const stepOf = (name: string, cmd = ""): ImportedStep => ({ name: tidyName(name || cmd.split("\n")[0].slice(0, 60) || "\u00B7"), minutes: estimateStep(name + " " + cmd) });
const GITHUB_KEYS = new Set(["name", "run-name", "on", "true", "permissions", "env", "defaults", "concurrency", "jobs"]);
function fromGithub(d: Record<string, unknown>): ImportedPipeline {
    const on = d["on"] ?? d["true"];
    const evs = typeof on === "string" ? [on] : Array.isArray(on) ? on.map(str) : Object.keys(obj(on));
    const trigger = evs.some(e => e.startsWith("pull_request")) ? "pr" : evs.includes("push") ? "push" : evs.includes("schedule") ? "schedule" : "push";
    const notes: PipelineNote[] = [];
    let runner: ImportedPipeline["runner"] = "small";
    const jobs: ImportedJob[] = [], un = new Unread();
    un.sections(d, GITHUB_KEYS);
    for (const [id, raw] of Object.entries(obj(d["jobs"]))) {
        if (!isMap(raw)) {
            un.job.push(id);
            continue;
        }
        const j = raw;
        if (j["if"] != null)
            un.conditions++;
        const runsOn = str(j["runs-on"]);
        if (/self-hosted/i.test(runsOn))
            runner = "self";
        else if (/large|xlarge|\d+-?core/i.test(runsOn) && runner !== "self")
            runner = "large";
        if (j["uses"])
            notes.push({ code: "reusable-workflow", name: id });
        const steps = arr(j["steps"]).map(s => {
            const o = obj(s), key = Object.keys(o)[0] ?? str(s);
            if (o["uses"] == null && o["run"] == null) {
                un.step.push(`${id} › ${str(o["name"]) || key}`);
                return stepOf(str(o["name"]) || key);
            }
            return stepOf(str(o["name"]), str(o["uses"]) + " " + str(o["run"]));
        });
        if (!steps.length) {
            if (!j["uses"])
                un.step.push(id);
            steps.push(stepOf(str(j["uses"]) || id));
        }
        const env = j["environment"] ? str(typeof j["environment"] === "object" ? obj(j["environment"])["name"] : j["environment"]) : "";
        const size = matrixOf(obj(j["strategy"])["matrix"]);
        if (size.dynamic)
            notes.push({ code: "matrix-dynamic", name: id });
        jobs.push({
            id,
            name: str(j["name"]) || id,
            needs: arr(j["needs"]).map(str),
            steps,
            shards: size.shards,
            matrix: size.matrix,
            cache: arr(j["steps"]).some(s => isCacheStep(JSON.stringify(s))),
            deployEnv: env ? envOf(env) : DEPLOY_NAME.test(id + " " + str(j["name"])) ? envOf(id + " " + str(j["name"])) : undefined,
        });
    }
    return { format: "github", name: str(d["name"]) || undefined, trigger, runner, jobs, notes: [...un.notes(), ...notes], found: un.found(jobs.length) };
}
const AZURE_KEYS = new Set(["name", "trigger", "pr", "schedules", "resources", "variables", "parameters", "pool", "stages", "jobs", "steps", "extends", "lockBehavior", "appendCommitMessageToRunName", "container", "services", "workspace", "strategy", "continueOnError", "displayName", "timeoutInMinutes", "cancelTimeoutInMinutes", "dependsOn", "condition", "uses"]);
const AZURE_CMD = ["task", "script", "bash", "pwsh", "powershell"], AZURE_FILES = ["download", "downloadBuild", "publish", "getPackage", "reviewApp"];
function fromAzure(d: Record<string, unknown>): ImportedPipeline {
    const notes: PipelineNote[] = [], un = new Unread();
    un.sections(d, AZURE_KEYS);
    if (isMap(d["extends"])) {
        if (d["extends"]["template"])
            notes.push({ code: "template", name: str(d["extends"]["template"]) });
        const prm = obj(d["extends"]["parameters"]);
        d = { ...d, ...Object.fromEntries(["stages", "jobs", "steps"].filter(k => Array.isArray(prm[k])).map(k => [k, prm[k]])) };
    }
    const trigger: ImportedPipeline["trigger"] = d["pr"] && d["pr"] !== "none" ? "pr" : d["schedules"] && !d["trigger"] ? "schedule" : "push";
    let runner: ImportedPipeline["runner"] = "small";
    const poolKind = (p: unknown) => { const o = obj(p); if (str(p).includes(PLACEHOLDER))
        return; if (typeof p === "string" || o["name"])
        runner = "self"; };
    poolKind(d["pool"]);
    const azSteps = (steps: unknown, job: string): ImportedStep[] => arr(steps).map(s => {
        const o = obj(s), files = AZURE_FILES.find(k => k in o);
        if (files)
            return stepOf(str(o["displayName"]), `${files} artifact ${str(o[files])}`);
        if (!AZURE_CMD.some(k => k in o) && !("checkout" in o) && !("template" in o)) {
            const name = str(o["displayName"]) || (Object.keys(o)[0] ?? str(s));
            un.step.push(`${job} › ${name}`);
            return stepOf(name);
        }
        if (o["template"])
            notes.push({ code: "template", name: str(o["template"]) });
        const cmd = str(o["task"] ?? o["script"] ?? o["bash"] ?? o["pwsh"] ?? o["powershell"] ?? (o["checkout"] != null ? "checkout" : o["template"] ?? ""));
        return stepOf(str(o["displayName"]), cmd + " " + str(obj(o["inputs"])["command"]) + " " + str(obj(o["inputs"])["arguments"]));
    });
    const jobs: ImportedJob[] = [];
    const toJob = (j: Record<string, unknown>, stageName: string, idx: number): ImportedJob => {
        if (j["template"])
            notes.push({ code: "template", name: str(j["template"]) });
        poolKind(j["pool"]);
        const isDeploy = j["deployment"] != null;
        const id = (stageName ? stageName + "." : "") + str(j["job"] ?? j["deployment"] ?? j["template"] ?? `job${idx + 1}`);
        const strategy = obj(j["strategy"]);
        const strat = Object.values(strategy).map(obj).find(x => x["deploy"]);
        const steps = isDeploy ? ["preDeploy", "deploy", "routeTraffic", "postRouteTraffic"].flatMap(k => azSteps(obj(strat?.[k])["steps"], id)) : azSteps(j["steps"], id);
        if (!steps.length) {
            if (!j["template"])
                un.step.push(id);
            steps.push(stepOf(isDeploy ? "deploy" : id));
        }
        if (j["condition"] != null)
            un.conditions++;
        const env = str(typeof j["environment"] === "object" ? obj(j["environment"])["name"] : j["environment"]);
        const dynamic = typeof strategy["matrix"] === "string";
        if (dynamic)
            notes.push({ code: "matrix-dynamic", name: id });
        return {
            id,
            name: str(j["displayName"]) || id,
            needs: arr(j["dependsOn"]).map(x => (stageName ? stageName + "." : "") + str(x)),
            steps,
            shards: Math.max(1, Number(strategy["parallel"]) || 1),
            matrix: Math.max(1, Object.keys(obj(strategy["matrix"])).length),
            cache: arr(j["steps"]).some(s => isCacheStep(JSON.stringify(s))),
            deployEnv: isDeploy || env ? envOf(env || id) : undefined,
        };
    };
    const readable = (j: unknown, where: string, i: number): j is Record<string, unknown> => {
        if (isMap(j) && ["job", "deployment", "template", "steps"].some(k => k in j))
            return true;
        un.job.push((where ? where + "." : "") + (Object.keys(obj(j))[0] ?? `job${i + 1}`));
        return false;
    };
    const jobsOf = (list: unknown, where: string) => arr(list).flatMap((j, i) => (readable(j, where, i) ? [toJob(j, where, i)] : []));
    if (Array.isArray(d["stages"])) {
        let prevExits: string[] = [];
        const exitsByStage = new Map<string, string[]>();
        d["stages"].forEach((rawS, si) => {
            const s = obj(rawS);
            if (s["template"]) {
                notes.push({ code: "template", name: str(s["template"]) });
                return;
            }
            const sName = str(s["stage"] ?? `stage${si + 1}`);
            if (!Array.isArray(s["jobs"])) {
                un.stage.push(s["stage"] != null ? sName : Object.keys(s)[0] ?? sName);
                return;
            }
            const sJobs = jobsOf(s["jobs"], sName);
            if (s["condition"] != null)
                un.conditions += sJobs.length;
            const gone = "dependsOn" in s ? arr(s["dependsOn"]).map(str).filter(x => x && !exitsByStage.has(x)) : [];
            if (gone.length)
                notes.push({ code: "needs-missing", name: sName, missing: gone });
            const deps = "dependsOn" in s ? arr(s["dependsOn"]).flatMap(x => exitsByStage.get(str(x)) ?? []) : prevExits;
            for (const j of sJobs)
                if (!j.needs.length)
                    j.needs = [...deps];
            const needed = new Set(sJobs.flatMap(j => j.needs));
            const exits = sJobs.filter(j => !needed.has(j.id)).map(j => j.id);
            exitsByStage.set(sName, exits);
            prevExits = exits;
            jobs.push(...sJobs);
        });
    }
    else if (Array.isArray(d["jobs"])) {
        jobs.push(...jobsOf(d["jobs"], ""));
    }
    else if (Array.isArray(d["steps"])) {
        jobs.push(toJob({ job: "job", displayName: "Job", steps: d["steps"], strategy: d["strategy"] }, "", 0));
    }
    return { format: "azure", name: str(d["name"]) || undefined, trigger, runner, jobs, notes: [...un.notes(), ...notes], found: un.found(jobs.length) };
}
const GITLAB_RESERVED = new Set(["image", "services", "stages", "types", "variables", "include", "default", "workflow", "cache", "before_script", "after_script", "spec"]);
function fromGitlab(d: Record<string, unknown>): ImportedPipeline {
    const notes: PipelineNote[] = [], un = new Unread();
    if (d["include"])
        notes.push({ code: "include", names: arr(d["include"]).map(x => {
                const o = obj(x);
                return typeof x === "string" ? x : [o["project"], arr(o["file"]).map(str).join(", ") || o["local"] || o["remote"] || o["template"] || o["component"]].filter(Boolean).map(str).join(" \u203A ");
            }).filter(Boolean) });
    const stages = Array.isArray(d["stages"]) ? d["stages"].map(str) : ["build", "test", "deploy"];
    const order = [".pre", ...stages.filter(s => s !== ".pre" && s !== ".post"), ".post"];
    const missing = new Set<string>();
    const deepMerge = (a: Record<string, unknown>, b: Record<string, unknown>): Record<string, unknown> => {
        const out = { ...a };
        for (const [k, v] of Object.entries(b))
            out[k] = isMap(v) && isMap(out[k]) ? deepMerge(obj(out[k]), obj(v)) : v;
        return out;
    };
    const inherit = (id: string, job: string, trail: string[] = []): Record<string, unknown> => {
        const j = obj(d[id]);
        let base: Record<string, unknown> = {};
        for (const t of arr(j["extends"]).map(str)) {
            if (!isMap(d[t]) || trail.includes(t)) {
                missing.add(job);
                continue;
            }
            base = deepMerge(base, inherit(t, job, [...trail, id]));
        }
        return deepMerge(base, j);
    };
    const deref = (v: unknown, job: string, depth = 0): unknown => {
        if (v instanceof Reference) {
            let x: unknown = d;
            v.path.map(str).forEach((k, i) => { x = i === 1 ? inherit(str(v.path[0]), job)[k] : obj(x)[k]; });
            if (x === undefined || depth > 10) {
                missing.add(job);
                return [];
            }
            return deref(x, job, depth + 1);
        }
        if (Array.isArray(v))
            return v.flatMap(x => { const y = deref(x, job, depth); return x instanceof Reference ? arr(y) : [y]; });
        return isMap(v) ? Object.fromEntries(Object.entries(obj(v)).map(([k, x]) => [k, deref(x, job, depth)])) : v;
    };
    const own = Object.entries(d).filter(([k]) => !GITLAB_RESERVED.has(k) && !k.startsWith("."));
    const defs = own.filter(([, v]) => isMap(v));
    un.job.push(...own.filter(([, v]) => !isMap(v)).map(([k]) => k));
    const raw = defs.map(([id]) => ({ id, j: obj(deref(inherit(id, id), id)) }));
    const dflt = obj(d["default"]);
    const byStage = (s: string) => raw.filter(r => str(r.j["stage"] || "test") === s).map(r => r.id);
    const workflowRules = JSON.stringify(d["workflow"] ?? "") + JSON.stringify(raw.map(r => r.j["rules"] ?? r.j["only"] ?? ""));
    const trigger: ImportedPipeline["trigger"] = /merge_request/.test(workflowRules) ? "pr" : /schedule/.test(workflowRules) && !/push/.test(workflowRules) ? "schedule" : "push";
    let runner: ImportedPipeline["runner"] = "small";
    const jobs: ImportedJob[] = raw.map(({ id, j }) => {
        if (missing.has(id))
            notes.push({ code: "extends", name: id });
        if (arr(j["tags"] ?? dflt["tags"]).length)
            runner = "self";
        const stage = str(j["stage"] || "test");
        let needs: string[];
        if ("needs" in j)
            needs = arr(j["needs"]).map(n => (typeof n === "object" ? str(obj(n)["job"] ?? obj(n)["pipeline"]) : str(n))).filter(Boolean);
        else {
            const i = order.indexOf(stage);
            needs = [];
            for (let k = i - 1; k >= 0 && !needs.length; k--)
                needs = byStage(order[k]);
        }
        const scr = [...arr(j["before_script"] ?? deref(dflt["before_script"] ?? d["before_script"], id)), ...arr(j["script"]), ...arr(j["after_script"] ?? deref(dflt["after_script"] ?? d["after_script"], id))].flatMap(x => (Array.isArray(x) ? x : [x])).map(str);
        const child = j["trigger"];
        if (child)
            notes.push({ code: "child-pipeline", name: id });
        const run = arr(j["run"]).map(x => { const o = obj(x); return stepOf(str(o["name"]), str(o["script"] ?? o["step"])); });
        if (!child && !missing.has(id) && j["script"] == null && !run.length)
            un.step.push(id);
        const par = j["parallel"];
        const combos = arr(obj(par)["matrix"]).reduce((n: number, m) => n + Object.values(obj(m)).reduce((p: number, v) => p * Math.max(1, arr(v).length), 1), 0);
        const env = j["environment"] ? str(typeof j["environment"] === "object" ? obj(j["environment"])["name"] : j["environment"]) : "";
        const manual = str(j["when"]) === "manual" || arr(j["rules"]).some(r => str(obj(r)["when"]) === "manual");
        if (!manual && ["rules", "only", "except"].some(k => k in j))
            un.conditions++;
        return {
            id,
            name: id,
            needs,
            steps: scr.length || run.length ? [...scr.map(c => stepOf("", c)), ...run] : [stepOf(id)],
            shards: typeof par === "number" ? Math.max(1, par) : 1,
            matrix: Math.max(1, combos),
            cache: !!(j["cache"] ?? dflt["cache"] ?? d["cache"]),
            deployEnv: env ? envOf(env) : stage === "deploy" ? envOf(id) : undefined,
            manual,
        };
    });
    return { format: "gitlab", trigger, runner, jobs, notes: [...un.notes(), ...notes], found: un.found(jobs.length) };
}
interface Blk {
    name: string;
    arg: string;
    body: string;
    children: Blk[];
}
function blocks(src: string): Blk[] {
    const out: Blk[] = [];
    let i = 0;
    const skipStr = (q: string) => { const triple = src.startsWith(q.repeat(3), i); const end = triple ? q.repeat(3) : q; i += end.length; while (i < src.length && !src.startsWith(end, i)) {
        if (src[i] === "\\")
            i++;
        i++;
    } i += end.length; };
    while (i < src.length) {
        const c = src[i];
        if (c === "/" && src[i + 1] === "/") {
            while (i < src.length && src[i] !== "\n")
                i++;
            continue;
        }
        if (c === "/" && src[i + 1] === "*") {
            const e = src.indexOf("*/", i + 2);
            i = e < 0 ? src.length : e + 2;
            continue;
        }
        if (c === "'" || c === "\"") {
            skipStr(c);
            continue;
        }
        const m = /^([A-Za-z_]\w*)\s*(\(((?:'[^'\n]*'|"[^"\n]*"|[^)'"])*)\))?\s*\{/.exec(src.slice(i, i + 300));
        if (m && (i === 0 || /[\s;{}]/.test(src[i - 1]))) {
            const start = i + m[0].length;
            let depth = 1;
            i = start;
            while (i < src.length && depth > 0) {
                const ch = src[i];
                if (ch === "'" || ch === "\"") {
                    skipStr(ch);
                    continue;
                }
                if (ch === "/" && src[i + 1] === "/") {
                    while (i < src.length && src[i] !== "\n")
                        i++;
                    continue;
                }
                if (ch === "{")
                    depth++;
                else if (ch === "}")
                    depth--;
                i++;
            }
            const body = src.slice(start, i - 1);
            out.push({ name: m[1], arg: (m[3] ?? "").trim().replace(/^['"]|['"]$/g, ""), body, children: blocks(body) });
            continue;
        }
        i++;
    }
    return out;
}
function fromJenkins(text: string): ImportedPipeline {
    const pipe = blocks(text).find(b => b.name === "pipeline");
    const root = pipe?.children ?? [];
    const triggers = root.find(b => b.name === "triggers")?.body ?? "";
    const trigger: ImportedPipeline["trigger"] = /cron|pollSCM/.test(triggers) && !/githubPush|gitlab/.test(triggers) ? "schedule" : /pullRequest|changeRequest/.test(text) ? "pr" : "push";
    const jobs: ImportedJob[] = [], un = new Unread(), seen: string[] = [];
    let seq = 0;
    const walkStages = (list: Blk[], prev: string[]): string[] => {
        let last = prev;
        for (const st of list.filter(b => b.name === "stage"))
            last = walkStage(st, last);
        return last;
    };
    const walkStage = (st: Blk, prev: string[]): string[] => {
        seen.push(st.arg);
        if (st.children.some(b => b.name === "when"))
            un.conditions++;
        const par = st.children.find(b => b.name === "parallel");
        if (par)
            return par.children.filter(b => b.name === "stage").flatMap(b => walkStage(b, prev));
        const nested = st.children.find(b => b.name === "stages");
        if (nested)
            return walkStages(nested.children, prev);
        const matrix = st.children.find(b => b.name === "matrix");
        const cell = matrix?.children.find(b => b.name === "stages")?.children.filter(b => b.name === "stage") ?? [];
        seen.push(...cell.map(b => b.arg));
        if (matrix?.children.some(b => b.name === "excludes"))
            un.section.push(`${st.arg} › excludes`);
        const bodies = [st, ...cell].flatMap(b => b.children.filter(c => c.name === "steps")).map(b => b.body);
        const stepsBody = bodies.join("\n");
        if (!bodies.length)
            un.step.push(st.arg);
        const lines = stepsBody.split("\n").map(l => l.trim())
            .filter(l => /^[a-z]\w*(\.\w+)*\s*(\(|['"]|\s+['"\w-])/.test(l) && !/^(if|else|for|while|def|return|try|catch|finally|switch|case|script|String|int|boolean|currentBuild|env)\b/.test(l));
        const steps = lines.length ? lines.map(l => stepOf("", l)) : [stepOf(st.arg)];
        let combos = 1;
        if (matrix) {
            const axes = matrix.children.find(b => b.name === "axes")?.children.filter(b => b.name === "axis") ?? [];
            for (const a of axes) {
                const vals = /values\s+(.+)/.exec(a.body)?.[1] ?? "";
                combos *= Math.max(1, vals.split(",").length);
            }
        }
        const id = `stage${++seq}`;
        jobs.push({
            id,
            name: st.arg || id,
            needs: prev,
            steps,
            shards: 1,
            matrix: combos,
            cache: /cache\s*\(|stash|unstash/.test(stepsBody),
            deployEnv: DEPLOY_NAME.test(st.arg) ? envOf(st.arg) : undefined,
            manual: st.children.some(b => b.name === "input") || /\binput\s*(\(|message)/.test(stepsBody),
        });
        return [id];
    };
    walkStages(root.find(b => b.name === "stages")?.children ?? [], []);
    const plain = text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1");
    for (const m of plain.matchAll(/(^|[{};])\s*stage\s*\(\s*(?:'([^'\n]*)'|"([^"\n]*)"|([^)\n]*))/gm)) {
        const name = m[2] ?? m[3] ?? m[4].trim(), i = seen.indexOf(name);
        if (i < 0)
            un.stage.push(name);
        else
            seen.splice(i, 1);
    }
    return { format: "jenkins", trigger, runner: "self", jobs, notes: un.notes(), found: un.found(jobs.length) };
}
const COL_W = 210, ROW_H = 120;
export function toState(p: ImportedPipeline): ArchState {
    const nodes: ArchNode[] = [];
    const edges: ArchEdge[] = [];
    let seq = 0;
    const node = (kind: CicdNodeKind, label: string, col: number, row: number, spec: Record<string, unknown> = {}): ArchNode => {
        const n: ArchNode = { id: `${kind}_${++seq}`, kind, x: 60 + col * COL_W, y: 80 + row * ROW_H, label, ai: { ...defaultCicdSpec(kind), ...spec } };
        nodes.push(n);
        return n;
    };
    const link = (a: ArchNode, b: ArchNode) => edges.push({ id: `e_${++seq}`, fromId: a.id, toId: b.id, fromTerm: "out", toTerm: "in" });
    const byId = new Map(p.jobs.map(j => [j.id, j]));
    const depth = new Map<string, number>();
    let cycle = false;
    const dOf = (id: string, seen = new Set<string>()): number => {
        if (depth.has(id))
            return depth.get(id)!;
        if (seen.has(id)) {
            cycle = true;
            return 0;
        }
        seen.add(id);
        const j = byId.get(id);
        const deps = (j?.needs ?? []).filter(n => byId.has(n));
        const v = deps.length ? Math.max(...deps.map(n => dOf(n, seen))) + 1 : 0;
        depth.set(id, v);
        return v;
    };
    for (const j of p.jobs)
        dOf(j.id);
    if (cycle)
        p.notes.push({ code: "cycle" });
    const trig = node("ci_trigger", tidyName(p.name || "Trigger"), 0, 0, { event: p.trigger });
    const rows = new Map<number, number>();
    const gap = p.jobs.some(j => j.manual) ? 2 : 1;
    const colOf = (j: ImportedJob) => 1 + gap * (depth.get(j.id) ?? 0);
    const stageCol = (j: ImportedJob) => colOf(j) + gap - 1;
    const made = new Map<string, ArchNode>(), rowOf = new Map<string, number>();
    for (const j of p.jobs) {
        const col = colOf(j), row = rows.get(col) ?? 0;
        rows.set(col, row + 1);
        rowOf.set(j.id, row);
        const total = Math.round(j.steps.reduce((a, s) => a + s.minutes, 0) * 10) / 10;
        const stepsTxt = j.steps.map(s => `${s.name} · ~${s.minutes} min`).join("\n");
        const label = tidyName(j.name);
        const n = j.deployEnv
            ? node("ci_deploy", label, stageCol(j), row, { env: j.deployEnv, duration: total, steps: stepsTxt, estimated: true })
            : node("ci_stage", label, stageCol(j), row, { duration: total, shards: j.shards, matrix: j.matrix, cacheable: j.cache, steps: stepsTxt, estimated: true });
        made.set(j.id, n);
        if (j.deployEnv && j.shards * j.matrix > 1)
            p.notes.push({ code: "deploy-copies", name: label, count: j.shards * j.matrix });
    }
    for (const j of p.jobs) {
        const n = made.get(j.id)!;
        let entry: ArchNode = n;
        if (j.manual) {
            entry = node("ci_gate", "\u270B " + tidyName(j.name), colOf(j), rowOf.get(j.id)!, { auto: false, wait: 30 });
            link(entry, n);
        }
        if (j.cache) {
            const c = node("ci_cache", "Cache", stageCol(j), rowOf.get(j.id)! - 0.55, {});
            link(c, n);
        }
        const deps = j.needs.filter(x => made.has(x) && !(cycle && (depth.get(x) ?? 0) >= (depth.get(j.id) ?? 0)));
        if (!deps.length)
            link(trig, entry);
        for (const d of deps)
            link(made.get(d)!, entry);
    }
    const maxRow = Math.max(1, ...rows.values());
    node("ci_runners", "Runners", 1, maxRow + 1, { runner_type: p.runner, cost_min: p.runner === "large" ? 0.042 : p.runner === "self" ? 0 : 0.008 });
    return { nodes, edges };
}
