/* ───────────────────────────────────────────────────────────────────────────
 * Model Registry — live, provider-fetched, cached, task-aware.
 * ───────────────────────────────────────────────────────────────────────────
 * Replaces hardcoded model IDs with whatever each provider currently exposes
 * via its /models endpoint. Results are cached per (provider, key-prefix) for
 * 1 hour. Models are scored on (image / reasoning / fast / context window /
 * release recency) so the task router picks the right one without us pinning
 * a specific ID.
 * ─────────────────────────────────────────────────────────────────────────── */

import { logger } from "./logger.js";

export type Capability = "text" | "image-gen" | "image-in" | "vision" | "reasoning" | "fast" | "code" | "embeddings" | "audio" | "long-context";
export type TaskType = "diagram" | "image-gen" | "reasoning" | "fast-chat" | "code" | "long-doc" | "vision" | "embeddings" | "default";

export interface ModelInfo {
  provider: string;
  id: string;
  displayName?: string;
  capabilities: Capability[];
  contextWindow?: number;
  tokenizer?: string;
  score: number; // higher = better, computed during sort
}

const CACHE: Map<string, { models: ModelInfo[]; expires: number; lastError?: string }> = new Map();
const CACHE_TTL_MS = 60 * 60 * 1000; // 1h

function cacheKey(provider: string, key: string): string {
  return `${provider}::${key.slice(0, 12)}`;
}

function cached(provider: string, key: string): ModelInfo[] | null {
  const e = CACHE.get(cacheKey(provider, key));
  if (e && e.expires > Date.now()) return e.models;
  return null;
}

function store(provider: string, key: string, models: ModelInfo[]): void {
  CACHE.set(cacheKey(provider, key), { models, expires: Date.now() + CACHE_TTL_MS });
}

function recordError(provider: string, key: string, err: string): void {
  CACHE.set(cacheKey(provider, key), { models: [], expires: Date.now() + 5 * 60_000, lastError: err });
}

/* ─── Capability heuristics from model id ──────────────────────────────────── */
function inferCapabilities(id: string, providerDefault: Capability[] = ["text"]): Capability[] {
  const caps = new Set<Capability>(providerDefault);
  const l = id.toLowerCase();
  if (/image|imagen|dall|nano-banana/.test(l)) caps.add("image-gen");
  if (/vision|gpt-4o|claude-(3|opus|sonnet|haiku)|gemini.*(flash|pro)|llama-3\.2-vision/.test(l)) caps.add("vision");
  if (/(\bo1|\bo3|reason|thinking|opus)/.test(l)) caps.add("reasoning");
  if (/(flash|mini|haiku|fast|nano|8b|3b)/.test(l) && !/image/.test(l)) caps.add("fast");
  if (/code|coder|claude/.test(l)) caps.add("code");
  if (/embed/.test(l)) caps.add("embeddings");
  if (/audio|whisper|tts/.test(l)) caps.add("audio");
  if (/-1m|-2m|-200k|long|gpt-4-turbo|claude-3|gemini.*pro|gemini-3/.test(l)) caps.add("long-context");
  return Array.from(caps);
}

/* ─── Score a model so the latest / most capable wins ───────────────────────── */
// `created` (unix seconds, when the provider API supplies it) is the most
// reliable recency signal and is future-proof — a brand-new 2027 model wins
// without any code change. We combine it with generic version parsing so the
// system auto-prefers whatever is newest, including model families that don't
// exist yet (gpt-6, gemini-4, claude-5, …).
function scoreModel(id: string, caps: Capability[], created?: number): number {
  let s = 0;
  const l = id.toLowerCase();

  // 2) Explicit calendar-year token (2025/2026/2027…) — newer year wins.
  //    Done first so the year digits are removed before version parsing.
  const yearMatch = l.match(/\b(20\d{2})\b/);
  if (yearMatch) s += (parseInt(yearMatch[1]!, 10) - 2023) * 6;

  // 1) Generic VERSION extraction — the largest family version wins, so higher
  //    major/minor always beats lower regardless of family name. Treat a number
  //    right after a family token as major, an immediately following .N or -N as
  //    minor (so "claude-sonnet-4-6" = 4.6, not 6). 4-digit years are excluded.
  const idNoYear = l.replace(/\b20\d{2}\b/g, " ");
  const versions = [...idNoYear.matchAll(/(?:^|[a-z\-])(\d{1,2})(?:[.\-](\d{1,2}))?(?!\d)/g)]
    .map((m) => parseFloat(`${m[1]}.${(m[2] ?? "0").slice(0, 1)}`))
    .filter((v) => v >= 1 && v <= 20); // model versions live in 1..~20
  const maxVer = versions.length ? Math.max(...versions) : 0;
  s += Math.min(maxVer * 12, 90); // strong, monotonic in version number

  // 3) Created timestamp (OpenAI etc.) — newest absolute recency. Scaled so a
  //    model created this year out-ranks an older one of the same version.
  if (created && created > 1_600_000_000) {
    const ageDays = (Date.now() / 1000 - created) / 86_400;
    s += Math.max(0, 40 - ageDays / 30); // ~40 for brand-new, decaying ~1/mo
  }

  if (/\blatest\b/.test(l)) s += 10;
  if (/preview|exp|next/.test(l)) s += 3;

  // Capabilities bonus
  if (caps.includes("reasoning")) s += 20;
  if (caps.includes("vision")) s += 8;
  if (caps.includes("image-gen")) s += 15;
  if (caps.includes("long-context")) s += 10;
  if (caps.includes("fast")) s += 5;

  // Penalize clearly retired snapshots.
  if (/(deprecated|legacy|old|0301|0613|0314|vision-preview)/.test(l)) s -= 40;
  return s;
}

function sortLatestFirst(models: ModelInfo[]): ModelInfo[] {
  return models.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/* ─── Gemini (Google Generative Language) ──────────────────────────────────── */
export async function fetchGeminiModels(apiKey: string): Promise<ModelInfo[]> {
  if (!apiKey) return [];
  const c = cached("gemini", apiKey);
  if (c) return c;
  try {
    const resp = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`);
    if (!resp.ok) { recordError("gemini", apiKey, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { models?: Array<{ name?: string; displayName?: string; inputTokenLimit?: number; supportedGenerationMethods?: string[] }> };
    const items = (json.models || [])
      .filter((m) => (m.supportedGenerationMethods || []).some((g) => g === "generateContent" || g === "embedContent"))
      .map<ModelInfo>((m) => {
        const id = (m.name || "").replace(/^models\//, "");
        const caps = inferCapabilities(id, ["text"]);
        if ((m.supportedGenerationMethods || []).includes("embedContent")) caps.push("embeddings");
        return {
          provider: "gemini",
          id,
          ...(m.displayName !== undefined ? { displayName: m.displayName } : {}),
          capabilities: Array.from(new Set(caps)),
          ...(m.inputTokenLimit !== undefined ? { contextWindow: m.inputTokenLimit } : {}),
          score: scoreModel(id, caps),
        };
      });
    const sorted = sortLatestFirst(items);
    store("gemini", apiKey, sorted);
    return sorted;
  } catch (err) {
    recordError("gemini", apiKey, (err as Error).message);
    return [];
  }
}

/* ─── OpenAI ───────────────────────────────────────────────────────────────── */
export async function fetchOpenAIModels(apiKey: string): Promise<ModelInfo[]> {
  if (!apiKey) return [];
  const c = cached("openai", apiKey);
  if (c) return c;
  try {
    const resp = await fetch("https://api.openai.com/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!resp.ok) { recordError("openai", apiKey, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { data?: Array<{ id?: string; owned_by?: string; created?: number }> };
    const items = (json.data || [])
      .filter((m) => m.id && !/whisper|tts|embedding/.test(m.id))
      .map<ModelInfo>((m) => {
        const id = m.id || "";
        const caps = inferCapabilities(id, ["text"]);
        // OpenAI supplies `created` (unix seconds) — the strongest recency signal.
        return { provider: "openai", id, capabilities: Array.from(new Set(caps)), score: scoreModel(id, caps, m.created) };
      });
    const sorted = sortLatestFirst(items);
    store("openai", apiKey, sorted);
    return sorted;
  } catch (err) {
    recordError("openai", apiKey, (err as Error).message);
    return [];
  }
}

/* ─── Anthropic (Claude) ────────────────────────────────────────────────────── */
export async function fetchAnthropicModels(apiKey: string): Promise<ModelInfo[]> {
  if (!apiKey) return [];
  const c = cached("anthropic", apiKey);
  if (c) return c;
  try {
    const resp = await fetch("https://api.anthropic.com/v1/models", {
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    });
    if (!resp.ok) { recordError("anthropic", apiKey, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { data?: Array<{ id?: string; display_name?: string; type?: string }> };
    const items = (json.data || [])
      .filter((m) => m.id)
      .map<ModelInfo>((m) => {
        const id = m.id || "";
        const caps = inferCapabilities(id, ["text", "code"]);
        return {
          provider: "anthropic",
          id,
          ...(m.display_name !== undefined ? { displayName: m.display_name } : {}),
          capabilities: Array.from(new Set(caps)),
          score: scoreModel(id, caps),
        };
      });
    const sorted = sortLatestFirst(items);
    store("anthropic", apiKey, sorted);
    return sorted;
  } catch (err) {
    recordError("anthropic", apiKey, (err as Error).message);
    return [];
  }
}

/* ─── Groq (uses OpenAI-compatible endpoint) ───────────────────────────────── */
export async function fetchGroqModels(apiKey: string): Promise<ModelInfo[]> {
  if (!apiKey) return [];
  const c = cached("groq", apiKey);
  if (c) return c;
  try {
    const resp = await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!resp.ok) { recordError("groq", apiKey, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { data?: Array<{ id?: string; context_window?: number; active?: boolean }> };
    const items = (json.data || [])
      .filter((m) => m.id && m.active !== false)
      .map<ModelInfo>((m) => {
        const id = m.id || "";
        const caps = inferCapabilities(id, ["text", "fast"]);
        return {
          provider: "groq",
          id,
          capabilities: Array.from(new Set(caps)),
          ...(m.context_window !== undefined ? { contextWindow: m.context_window } : {}),
          score: scoreModel(id, caps) + 8, // Groq is always fast — bonus
        };
      });
    const sorted = sortLatestFirst(items);
    store("groq", apiKey, sorted);
    return sorted;
  } catch (err) {
    recordError("groq", apiKey, (err as Error).message);
    return [];
  }
}

/* ─── Mistral ──────────────────────────────────────────────────────────────── */
export async function fetchMistralModels(apiKey: string): Promise<ModelInfo[]> {
  if (!apiKey) return [];
  const c = cached("mistral", apiKey);
  if (c) return c;
  try {
    const resp = await fetch("https://api.mistral.ai/v1/models", { headers: { Authorization: `Bearer ${apiKey}` } });
    if (!resp.ok) { recordError("mistral", apiKey, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { data?: Array<{ id?: string; max_context_length?: number }> };
    const items = (json.data || [])
      .filter((m) => m.id)
      .map<ModelInfo>((m) => {
        const id = m.id || "";
        const caps = inferCapabilities(id, ["text"]);
        return {
          provider: "mistral",
          id,
          capabilities: Array.from(new Set(caps)),
          ...(m.max_context_length !== undefined ? { contextWindow: m.max_context_length } : {}),
          score: scoreModel(id, caps),
        };
      });
    const sorted = sortLatestFirst(items);
    store("mistral", apiKey, sorted);
    return sorted;
  } catch (err) {
    recordError("mistral", apiKey, (err as Error).message);
    return [];
  }
}

/* ─── Ollama (local) ───────────────────────────────────────────────────────── */
export async function fetchOllamaModels(baseUrl = "http://localhost:11434"): Promise<ModelInfo[]> {
  const c = cached("ollama", baseUrl);
  if (c) return c;
  try {
    const resp = await fetch(`${baseUrl}/api/tags`);
    if (!resp.ok) { recordError("ollama", baseUrl, `HTTP ${resp.status}`); return []; }
    const json = (await resp.json()) as { models?: Array<{ name?: string; size?: number }> };
    const items = (json.models || [])
      .filter((m) => m.name)
      .map<ModelInfo>((m) => {
        const id = m.name || "";
        const caps = inferCapabilities(id, ["text", "fast"]);
        return { provider: "ollama", id, capabilities: Array.from(new Set(caps)), score: scoreModel(id, caps) };
      });
    const sorted = sortLatestFirst(items);
    store("ollama", baseUrl, sorted);
    return sorted;
  } catch (err) {
    recordError("ollama", baseUrl, (err as Error).message);
    return [];
  }
}

/* ─── Aggregate all providers the user has keys for ────────────────────────── */
export interface ProviderRegistry { [provider: string]: ModelInfo[] }

export async function fetchAllProviders(
  vaultKeys: Record<string, string>,
  vaultUrls: Record<string, string> = {},
): Promise<ProviderRegistry> {
  const out: ProviderRegistry = {};
  const tasks: Promise<void>[] = [];
  if (vaultKeys.gemini || vaultKeys.google)   tasks.push(fetchGeminiModels(vaultKeys.gemini || vaultKeys.google || "").then((m) => { if (m.length) out.gemini = m; }));
  if (vaultKeys.openai)                       tasks.push(fetchOpenAIModels(vaultKeys.openai).then((m) => { if (m.length) out.openai = m; }));
  if (vaultKeys.anthropic)                    tasks.push(fetchAnthropicModels(vaultKeys.anthropic).then((m) => { if (m.length) out.anthropic = m; }));
  if (vaultKeys.groq)                         tasks.push(fetchGroqModels(vaultKeys.groq).then((m) => { if (m.length) out.groq = m; }));
  if (vaultKeys.mistral)                      tasks.push(fetchMistralModels(vaultKeys.mistral).then((m) => { if (m.length) out.mistral = m; }));
  // Ollama is always reachable if the daemon is up
  tasks.push(fetchOllamaModels(vaultUrls.ollama || "http://localhost:11434").then((m) => { if (m.length) out.ollama = m; }));
  await Promise.allSettled(tasks);
  return out;
}

/* ─── Task router — picks best (provider, model) for a task ─────────────────── */
export interface ModelChoice { provider: string; model: ModelInfo; reason: string }

export function selectModelForTask(task: TaskType, registry: ProviderRegistry): ModelChoice | null {
  const has = (p: string) => registry[p] && registry[p]!.length > 0;
  const find = (p: string, pred: (m: ModelInfo) => boolean): ModelInfo | undefined => registry[p]?.find(pred);

  switch (task) {
    case "image-gen": {
      // Gemini image preview (Nano Banana) wins outright
      const g = find("gemini", (m) => m.capabilities.includes("image-gen"));
      if (g) return { provider: "gemini", model: g, reason: "Gemini image-gen (Nano Banana)" };
      const o = find("openai", (m) => /dall|image/.test(m.id));
      if (o) return { provider: "openai", model: o, reason: "OpenAI image model" };
      return null;
    }
    case "reasoning": {
      const o = find("openai", (m) => /(o1|o3)/.test(m.id) || m.capabilities.includes("reasoning"));
      if (o) return { provider: "openai", model: o, reason: "OpenAI reasoning model" };
      const a = find("anthropic", (m) => /opus/.test(m.id) || m.capabilities.includes("reasoning"));
      if (a) return { provider: "anthropic", model: a, reason: "Claude Opus / reasoning" };
      const g = find("gemini", (m) => /pro|reasoning|thinking/.test(m.id));
      if (g) return { provider: "gemini", model: g, reason: "Gemini Pro reasoning" };
      return defaultPick(registry);
    }
    case "fast-chat": {
      // Groq always wins for raw speed; then any flash/haiku/mini
      if (has("groq")) return { provider: "groq", model: registry.groq![0]!, reason: "Groq inference speed" };
      const g = find("gemini", (m) => /flash/.test(m.id) && !m.capabilities.includes("image-gen"));
      if (g) return { provider: "gemini", model: g, reason: "Gemini Flash (fast)" };
      const a = find("anthropic", (m) => /haiku/.test(m.id));
      if (a) return { provider: "anthropic", model: a, reason: "Claude Haiku (fast)" };
      const o = find("openai", (m) => /mini/.test(m.id));
      if (o) return { provider: "openai", model: o, reason: "OpenAI mini (fast)" };
      return defaultPick(registry);
    }
    case "code": {
      // Claude excels at code; then GPT-4 class
      const a = find("anthropic", (m) => /sonnet|opus/.test(m.id));
      if (a) return { provider: "anthropic", model: a, reason: "Claude (code expertise)" };
      const o = find("openai", (m) => /(gpt-4|gpt-5|o1|o3)/.test(m.id));
      if (o) return { provider: "openai", model: o, reason: "GPT-4 class" };
      return defaultPick(registry);
    }
    case "diagram": {
      // Diagrams need good structure following — Claude or top Gemini
      const a = find("anthropic", (m) => /sonnet|opus/.test(m.id));
      if (a) return { provider: "anthropic", model: a, reason: "Claude (structured output)" };
      const g = find("gemini", (m) => /flash/.test(m.id) && !m.capabilities.includes("image-gen"));
      if (g) return { provider: "gemini", model: g, reason: "Gemini Flash (latest)" };
      return defaultPick(registry);
    }
    case "long-doc": {
      const a = find("anthropic", (m) => m.capabilities.includes("long-context") || /sonnet|opus/.test(m.id));
      if (a) return { provider: "anthropic", model: a, reason: "Claude long-context" };
      const g = find("gemini", (m) => m.capabilities.includes("long-context") || /pro/.test(m.id));
      if (g) return { provider: "gemini", model: g, reason: "Gemini Pro long-context" };
      return defaultPick(registry);
    }
    case "vision": {
      const o = find("openai", (m) => m.capabilities.includes("vision") || /gpt-4o/.test(m.id));
      if (o) return { provider: "openai", model: o, reason: "GPT-4o vision" };
      const a = find("anthropic", (m) => m.capabilities.includes("vision"));
      if (a) return { provider: "anthropic", model: a, reason: "Claude vision" };
      const g = find("gemini", (m) => m.capabilities.includes("vision"));
      if (g) return { provider: "gemini", model: g, reason: "Gemini vision" };
      return null;
    }
    case "embeddings": {
      const o = find("openai", (m) => /embedding/.test(m.id));
      if (o) return { provider: "openai", model: o, reason: "OpenAI embeddings" };
      const g = find("gemini", (m) => m.capabilities.includes("embeddings"));
      if (g) return { provider: "gemini", model: g, reason: "Gemini embeddings" };
      return null;
    }
    default:
      return defaultPick(registry);
  }
}

function defaultPick(registry: ProviderRegistry): ModelChoice | null {
  // Best score across providers — uses the score the registry already computed
  let best: ModelChoice | null = null;
  for (const p of Object.keys(registry)) {
    const m = registry[p]?.[0];
    if (!m) continue;
    if (!best || m.score > best.model.score) best = { provider: p, model: m, reason: "highest score" };
  }
  return best;
}

/* ─── Classify a user prompt → TaskType heuristically ──────────────────────── */
export function classifyTask(prompt: string): TaskType {
  const p = prompt.toLowerCase();
  if (/\b(create|generate|make|draw|render|paint|design|illustrate|produce)\b.{0,40}\b(image|picture|photo|illustration|render|art|drawing|painting|3d)\b/.test(p)) return "image-gen";
  if (/\b(architecture|hld|lld|diagram|topology|flow\s*chart|sequence\s*diagram|deployment\s*diagram|microservices|class\s*diagram)\b/.test(p)) return "diagram";
  if (/\b(reason|analyze|prove|derive|step.by.step|chain.of.thought|deeply|carefully|thoroughly)\b/.test(p)) return "reasoning";
  if (/\b(write|generate|fix|debug|refactor|implement|code|function|class|method|script|program|solve\s+the\s+bug)\b/.test(p)) return "code";
  if (/\b(quick|fast|short|summari[sz]e|tldr|one-liner)\b/.test(p)) return "fast-chat";
  if (/\b(extract|summari[sz]e|read|process)\b.{0,40}\b(pdf|document|paper|spec|rfc|contract|long)\b/.test(p)) return "long-doc";
  if (/\b(image|photo|picture|screenshot|describe\s+(this|the)\s+(image|picture|photo))\b/.test(p) && !/generate|create|make|draw/.test(p)) return "vision";
  return "default";
}

logger.info?.("Model registry initialized — fetches latest models per provider with 1h cache");
