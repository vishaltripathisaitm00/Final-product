// ui/aether-server/src/securityPolicy.ts
//
// Centralised security policy for every agentic tool. Anything that
// touches the network, the disk, or the cluster MUST go through these
// helpers — this is the single source of truth for what's allowed.
//
// Design goals
//   1. Egress allowlist — outbound network calls only reach hosts on
//      an operator-controlled list. No silent SSRF, no exfiltration.
//   2. Secret leakage prevention — env-var values, API keys, bearer
//      tokens never appear in tool results, audit ledger, or model
//      prompts. We redact aggressively on the way out.
//   3. Output size guards — every blob a tool returns is bounded so
//      one bad scrape cannot blow context.
//   4. Audit hooks — every gated call emits a structured audit entry
//      that the operator can replay.
//   5. Future-proof — adding a new network tool means calling
//      `safeFetch()`; you cannot accidentally bypass the policy.

import { env } from "./env.js";

// ─── Egress allowlist ───────────────────────────────────────────────
//
// Operator-controlled list of hosts the agent is permitted to fetch
// from. Default is conservative: the public search APIs and a few
// public docs hosts. Override at startup with INDRAJALA_EGRESS_ALLOW
// (comma-separated host suffixes, e.g. "example.com,docs.k8s.io").

const DEFAULT_ALLOW: string[] = [
  // Public search providers
  "api.search.brave.com",
  "api.tavily.com",
  "duckduckgo.com",
  "api.duckduckgo.com",
  "google.com",
  "www.google.com",
  "yahoo.com",
  "search.yahoo.com",
  // Public documentation hosts
  "kubernetes.io",
  "docs.openshift.com",
  "docs.podman.io",
  "developer.hashicorp.com",
  "raw.githubusercontent.com",
  "github.com",
  "api.github.com",
  // Red Hat / OpenShift knowledge base — the operator runs OpenShift,
  // so doc + KCS lookups for cluster reasoning go here.
  "access.redhat.com",
  "docs.redhat.com",
  "registry.redhat.io",
  // Cloud-provider Kubernetes docs
  "cloud.google.com",
  "learn.microsoft.com",
  "docs.aws.amazon.com",
  // Mozilla / MDN
  "developer.mozilla.org",
  "stackoverflow.com",
];

const envAllow = (process.env.INDRAJALA_EGRESS_ALLOW ?? "")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

const ALLOW_HOSTS: ReadonlySet<string> = new Set([...DEFAULT_ALLOW, ...envAllow]);

const DENY_HOSTS: ReadonlySet<string> = new Set([
  // Cloud-provider metadata services — never fetchable from an agent.
  "169.254.169.254",
  "metadata.google.internal",
  "metadata.azure.com",
  "100.100.100.200",
]);

const PRIVATE_CIDR_PATTERNS: RegExp[] = [
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^127\./,
  /^0\./,
  /^169\.254\./,
  /^fc00:/i,
  /^fe80:/i,
  /^::1$/,
];

/** Returns null if the URL is allowed, or a string explaining the rejection. */
export function vetEgressUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return "Not a valid URL";
  }
  if (!/^https?:$/.test(parsed.protocol)) {
    return `Protocol ${parsed.protocol} is not permitted (only http/https)`;
  }
  const host = parsed.hostname.toLowerCase();
  if (DENY_HOSTS.has(host)) {
    return `Host ${host} is on the deny-list (cloud-metadata / loopback proxy)`;
  }
  for (const pat of PRIVATE_CIDR_PATTERNS) {
    if (pat.test(host)) {
      return `Host ${host} is in a private/loopback range — refused to prevent SSRF`;
    }
  }
  // Allow exact match or a suffix match against allowlist hosts.
  const allowed = Array.from(ALLOW_HOSTS).some((entry) =>
    host === entry || host.endsWith(`.${entry}`),
  );
  if (!allowed) {
    return `Host ${host} is not on the egress allowlist. Add it to INDRAJALA_EGRESS_ALLOW to enable.`;
  }
  return null;
}

// ─── Secret redaction ────────────────────────────────────────────────
//
// Strip anything that looks like an API key / bearer token / env-var
// value from a string before letting it reach the model or audit log.
// Operates on a copy — never mutates the input.

const ENV_SECRET_KEYS = [
  "GROQ_API_KEY",
  "CEREBRAS_API_KEY",
  "SAMBANOVA_API_KEY",
  "INDRAJALA_BACKEND_TOKEN",
  "INDRAJALA_LOCAL_LLM_KEY",
  "MONGODB_URI",
  // Generic fall-backs
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "AWS_ACCESS_KEY_ID",
  "AWS_SECRET_ACCESS_KEY",
];

/** Build a snapshot of secret values to redact. Captured once per call
 *  so we never include rotated/new keys post-hoc. */
function currentSecretValues(): string[] {
  const out: string[] = [];
  for (const k of ENV_SECRET_KEYS) {
    const v = process.env[k];
    if (v && v.length >= 8) out.push(v); // skip empty / trivially-short values
  }
  // Built-in env exposure
  if (env.indrajalaBackendToken && env.indrajalaBackendToken.length >= 8) {
    out.push(env.indrajalaBackendToken);
  }
  return out;
}

const TOKEN_PATTERNS: RegExp[] = [
  // OpenAI / Anthropic style — sk-... and sk-ant-...
  /\bsk-(?:ant-)?[a-zA-Z0-9_-]{20,}\b/g,
  // GitHub PAT — ghp_, gho_, ghu_, ghs_, ghr_
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g,
  // AWS access key — AKIA + 16 alphanumerics
  /\bAKIA[0-9A-Z]{16}\b/g,
  // Bearer header value
  /(Authorization:\s*Bearer\s+)[^\s]+/gi,
  // mongodb+srv:// connection strings (contain creds)
  /mongodb(?:\+srv)?:\/\/[^@\s]+@[^\s]+/gi,
];

export function redactSecrets(input: string): string {
  if (!input) return input;
  let out = input;
  // Exact env-value matches (highest priority)
  for (const secret of currentSecretValues()) {
    if (out.includes(secret)) {
      out = out.split(secret).join("[REDACTED:env]");
    }
  }
  // Pattern-based matches
  for (const pat of TOKEN_PATTERNS) {
    out = out.replace(pat, (match, prefix) =>
      prefix ? `${prefix}[REDACTED:token]` : "[REDACTED:token]",
    );
  }
  return out;
}

// ─── Output size guards ──────────────────────────────────────────────

export const MAX_TOOL_RESULT_BYTES = 24_000;
export const MAX_TOOL_RESULT_LINES = 400;

/** Hard-bound a tool result. Truncates long lines and total length so
 *  one bad scrape can never blow the model context. */
export function clampToolOutput(raw: string): { content: string; truncated: boolean } {
  if (!raw) return { content: "", truncated: false };
  const redacted = redactSecrets(raw);
  if (redacted.length <= MAX_TOOL_RESULT_BYTES) {
    const lines = redacted.split("\n");
    if (lines.length <= MAX_TOOL_RESULT_LINES) return { content: redacted, truncated: false };
    const head = lines.slice(0, Math.floor(MAX_TOOL_RESULT_LINES * 0.75));
    const tail = lines.slice(-Math.floor(MAX_TOOL_RESULT_LINES * 0.25));
    return {
      content: `${head.join("\n")}\n... [${lines.length - head.length - tail.length} lines elided by size guard] ...\n${tail.join("\n")}`,
      truncated: true,
    };
  }
  return {
    content: `${redacted.slice(0, MAX_TOOL_RESULT_BYTES)}\n... [${redacted.length - MAX_TOOL_RESULT_BYTES} bytes elided by size guard]`,
    truncated: true,
  };
}

// ─── safeFetch — every network tool MUST go through this ────────────

export interface SafeFetchOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
  /** Hard timeout in milliseconds. Default 8s. */
  timeoutMs?: number;
  /** Max bytes downloaded before aborting. Default 1 MB. */
  maxBytes?: number;
}

export interface SafeFetchResult {
  ok: boolean;
  status: number;
  headers: Record<string, string>;
  body: string;
  truncated: boolean;
  /** When ok=false this carries the verbatim reason (egress rejection,
   *  network error, timeout, byte-cap hit). */
  error?: string;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_BYTES = 1_048_576;

export async function safeFetch(url: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const vet = vetEgressUrl(url);
  if (vet) {
    return { ok: false, status: 0, headers: {}, body: "", truncated: false, error: vet };
  }
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxBytes  = opts.maxBytes  ?? DEFAULT_MAX_BYTES;

  // Strip any Authorization-like header the caller may have set —
  // network tools should NEVER forward operator credentials to external
  // hosts.
  const safeHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(opts.headers ?? {})) {
    const key = k.toLowerCase();
    if (key === "authorization" || key === "cookie" || key === "x-api-key") continue;
    safeHeaders[k] = v;
  }
  // User-agent that identifies INDRAJALA so the target host can rate-limit us.
  if (!safeHeaders["user-agent"]) safeHeaders["user-agent"] = "INDRAJALA-Agent/4 (+sovereign-neural-engine)";

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      method: opts.method ?? "GET",
      headers: safeHeaders,
      body: opts.body,
      signal: ac.signal,
      redirect: "follow",
    });
    const headersObj: Record<string, string> = {};
    resp.headers.forEach((v, k) => { headersObj[k] = v; });

    // Stream the body so we can stop at maxBytes.
    const reader = resp.body?.getReader();
    if (!reader) {
      return { ok: resp.ok, status: resp.status, headers: headersObj, body: "", truncated: false };
    }
    const decoder = new TextDecoder("utf-8");
    let buf = "";
    let bytes = 0;
    let truncated = false;
    // eslint-disable-next-line no-constant-condition
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        truncated = true;
        try { reader.cancel(); } catch { /* ignore */ }
        break;
      }
      buf += decoder.decode(value, { stream: true });
    }
    buf += decoder.decode();
    return {
      ok: resp.ok,
      status: resp.status,
      headers: headersObj,
      body: buf,
      truncated,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isAbort = /abort/i.test(msg);
    return {
      ok: false,
      status: 0,
      headers: {},
      body: "",
      truncated: false,
      error: isAbort ? `Network call timed out after ${timeoutMs}ms` : msg,
    };
  } finally {
    clearTimeout(timer);
  }
}

// ─── HTML → readable text (no JS, no executable content) ─────────────

/** Cheap, dependency-free HTML cleanup. Strips scripts/styles, decodes
 *  basic entities, and collapses whitespace. Not a full readability
 *  parser — just enough to feed the model coherent text. */
export function htmlToText(html: string): string {
  if (!html) return "";
  let out = html;
  // Drop entire <script>, <style>, <noscript>, <iframe>, <svg>, <template> blocks
  out = out.replace(/<script\b[\s\S]*?<\/script>/gi, " ");
  out = out.replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  out = out.replace(/<noscript\b[\s\S]*?<\/noscript>/gi, " ");
  out = out.replace(/<iframe\b[\s\S]*?<\/iframe>/gi, " ");
  out = out.replace(/<svg\b[\s\S]*?<\/svg>/gi, " ");
  out = out.replace(/<template\b[\s\S]*?<\/template>/gi, " ");
  // Drop comments
  out = out.replace(/<!--[\s\S]*?-->/g, " ");
  // Convert <br> and block-end tags to newlines for readability
  out = out.replace(/<\s*br\s*\/?>/gi, "\n");
  out = out.replace(/<\/(p|div|li|h[1-6]|tr|article|section|header|footer)\s*>/gi, "\n");
  // Strip remaining tags
  out = out.replace(/<[^>]+>/g, "");
  // Decode common HTML entities (small set; no external dep)
  out = out
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCharCode(parseInt(h, 16)));
  // Collapse whitespace
  out = out.replace(/[ \t]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  return out;
}

// ─── Audit logging ───────────────────────────────────────────────────

export interface AuditEntry {
  ts: string;
  actor: string;
  tool: string;
  outcome: "ok" | "denied" | "error";
  url?: string;
  reason?: string;
}

const AUDIT_LOG: AuditEntry[] = [];
const AUDIT_MAX = 500;

export function auditTool(entry: Omit<AuditEntry, "ts">): void {
  AUDIT_LOG.push({ ...entry, ts: new Date().toISOString() });
  if (AUDIT_LOG.length > AUDIT_MAX) AUDIT_LOG.splice(0, AUDIT_LOG.length - AUDIT_MAX);
}

export function getAuditLog(): AuditEntry[] {
  return AUDIT_LOG.slice();
}
