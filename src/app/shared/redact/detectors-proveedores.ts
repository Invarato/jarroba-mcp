import { Detector } from "./detectors";
import { GITLEAKS_VERSION, REGLAS_GITLEAKS } from "./detectors-gitleaks";
export { GITLEAKS_VERSION };
export const ID_PROVEEDORES = "proveedores";
const DE_AQUI: readonly {
    id: string;
    regex: RegExp;
    keywords: string[];
    group?: number;
}[] = [
    { id: "cloudflare", regex: /\bcf(?:k|ut|at)_[A-Za-z0-9]{40,}/g, keywords: ["cfk_", "cfut_", "cfat_"] },
    { id: "supabase", regex: /\b(?:sb_secret_[A-Za-z0-9_-]{20,}|sbp_[a-z0-9_-]{40,})/g, keywords: ["sb_secret_", "sbp_"] },
    { id: "vercel", regex: /\bvc[parik]_[A-Za-z0-9_-]{56}(?![A-Za-z0-9_-])/g, keywords: ["vcp_", "vca_", "vcr_", "vci_", "vck_"] },
    { id: "vault", regex: /(?<![A-Za-z0-9_-])hv[sr]\.[A-Za-z0-9_-]{24,}/g, keywords: ["hvs.", "hvr."] },
    { id: "webhook-secret", regex: /\bwhsec_[A-Za-z0-9+/_-]{24,100}={0,2}/g, keywords: ["whsec_"] },
    { id: "google-oauth", regex: /\b(?:GOCSPX-[A-Za-z0-9_-]{28,}|ya29\.[A-Za-z0-9_-]{20,})/g, keywords: ["gocspx-", "ya29."] },
    { id: "docker", regex: /(?<![A-Za-z0-9_-])dckr_[po]at_[A-Za-z0-9_-]{27,}/g, keywords: ["dckr_pat_", "dckr_oat_"] },
    { id: "figma", regex: /\bfigd_[A-Za-z0-9_-]{38,}/g, keywords: ["figd_"] },
    { id: "resend", regex: /\bre_[1-9A-HJ-NP-Za-km-z]{8}_[1-9A-HJ-NP-Za-km-z]{24}\b/g, keywords: ["re_"] },
    { id: "langsmith", regex: /\blsv2_(?:pt|sk)_[a-fA-F0-9]{32}_[a-fA-F0-9]{10}\b/g, keywords: ["lsv2_"] },
    { id: "nvidia", regex: /\bnvapi-[A-Za-z0-9_-]{60,}/g, keywords: ["nvapi-"] },
    { id: "neon", regex: /\bnapi_[A-Za-z0-9]{64}\b/g, keywords: ["napi_"] },
    { id: "elevenlabs", regex: /\bsk_[a-f0-9]{48}\b/g, keywords: ["sk_"] },
    { id: "tavily", regex: /\btvly-(?:[A-Za-z0-9]{1,8}-)?[A-Za-z0-9]{32,}/g, keywords: ["tvly-"] },
    { id: "doppler", regex: /\bdp\.(?:ct|sa|said|scim|audit|st(?:\.[a-z0-9_-]{2,35})?)\.[A-Za-z0-9]{40,44}\b/g, keywords: ["dp.ct.", "dp.sa", "dp.scim.", "dp.audit.", "dp.st."] },
    { id: "telegram-bot", regex: /(?<![\d:])\d{8,10}:A[A-Za-z0-9_-]{34}(?![A-Za-z0-9_-])/g, keywords: [":a"] },
    { id: "discord-webhook", regex: /https:\/\/(?:(?:canary|ptb)\.)?discord(?:app)?\.com\/api(?:\/v\d{1,2})?\/webhooks\/\d{17,20}\/[A-Za-z0-9_-]{60,}/g, keywords: ["discord"] },
];
const DE_GITLEAKS: readonly Detector[] = REGLAS_GITLEAKS.map(r => ({
    id: r.id,
    label: r.id.slice(3),
    category: "secret",
    regex: r.regex,
    group: r.group,
    entropyMin: r.entropyMin,
    keywords: r.keywords,
    placeholder: "REDACTED",
}));
export const DETECTORES_PROVEEDORES: readonly Detector[] = [
    ...DE_AQUI.map((r): Detector => ({ ...r, id: "pv:" + r.id, label: r.id, category: "secret", placeholder: "REDACTED" })),
    ...DE_GITLEAKS,
];
export function esDeProveedor(id: string): boolean { return id.startsWith("gl:") || id.startsWith("pv:"); }
