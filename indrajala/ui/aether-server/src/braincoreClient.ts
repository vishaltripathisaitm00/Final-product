import { env } from "./env.js";
import { logger } from "./logger.js";

/* ─────────────────────────────────────────────────────────────────────────────
   BrainCore Python client (port 8000)
   All proxy helpers here target the Python FastAPI process — never the Rust
   backend. When BrainCore is offline every function returns null so callers
   can return a graceful fallback instead of crashing.
   ──────────────────────────────────────────────────────────────────────────── */

type JsonValue = string | number | boolean | null | JsonValue[] | { [k: string]: JsonValue };
type JsonBody = Record<string, JsonValue>;

async function bcFetch(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE" = "GET",
  body?: JsonBody,
  timeoutMs = env.braincoreTimeoutMs,
): Promise<unknown> {
  const url = `${env.braincoreUrl}/api/v1${path}`;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: ac.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      logger.warn(`BrainCore ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!msg.includes("ECONNREFUSED") && !msg.includes("fetch failed")) {
      logger.warn(`BrainCore ${method} ${path} error: ${msg}`);
    }
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── Health ───────────────────────────────────────────────────────────────────
export const bcHealth = () => bcFetch("/health");
export const bcReady  = () => bcFetch("/ready");

// ── Model status & list ──────────────────────────────────────────────────────
export const bcModelStatus = () => bcFetch("/model/status");
export const bcModels      = () => bcFetch("/models");

// ── Chat (sidecar — non-streaming) ──────────────────────────────────────────
export const bcChat = (body: JsonBody) => bcFetch("/chat", "POST", body);

// ── Memory ───────────────────────────────────────────────────────────────────
export const bcMemoryStore  = (body: JsonBody) => bcFetch("/memory/store",  "POST", body);
export const bcMemorySearch = (body: JsonBody) => bcFetch("/memory/search", "POST", body);
export const bcMemoryGraph  = ()               => bcFetch("/memory/graph");

// ── Knowledge (RAG document store) ──────────────────────────────────────────
export const bcKnowledgeList        = ()                   => bcFetch("/knowledge");
export const bcKnowledgeDelete      = (sourceId: string)   => bcFetch(`/knowledge/${sourceId}`, "DELETE");
export const bcKnowledgeRefresh     = (sourceId: string)   => bcFetch(`/knowledge/refresh/${sourceId}`, "POST");
export const bcIngestDocument       = (body: JsonBody)     => bcFetch("/ingest/document", "POST", body);
export const bcIngestUrl            = (body: JsonBody)     => bcFetch("/ingest/url", "POST", body);
export const bcIngestKcs            = (body: JsonBody)     => bcFetch("/ingest/kcs", "POST", body);

// ── Graph queries ─────────────────────────────────────────────────────────────
export const bcGraphQuery  = (body: JsonBody) => bcFetch("/graph/query", "POST", body);

// ── Research / crawl ─────────────────────────────────────────────────────────
export const bcResearch = (body: JsonBody) => bcFetch("/research/run", "POST", body);
export const bcCrawl    = (body: JsonBody) => bcFetch("/crawl",        "POST", body);

// ── Embeddings ───────────────────────────────────────────────────────────────
export const bcEmbed = (body: JsonBody) => bcFetch("/embed", "POST", body);

// ── Prediction ───────────────────────────────────────────────────────────────
export const bcPredict = (body: JsonBody) => bcFetch("/predict", "POST", body);

// ── Agentic plan ─────────────────────────────────────────────────────────────
export const bcAgenticPlan = (body: JsonBody) => bcFetch("/agentic/plan", "POST", body);

// ── Analyze & generate ───────────────────────────────────────────────────────
export const bcAnalyzeReport = (body: JsonBody) => bcFetch("/analyze/report", "POST", body, 120_000);
export const bcGenerate      = (body: JsonBody) => bcFetch("/generate",        "POST", body);
export const bcVerify        = (body: JsonBody) => bcFetch("/verify",           "POST", body);
export const bcOptimize      = (body: JsonBody) => bcFetch("/optimize",         "POST", body);

// ── Training & fine-tuning ───────────────────────────────────────────────────
export const bcTrainingCurate   = (body: JsonBody) => bcFetch("/training/curate",         "POST", body);
export const bcPromptOptimize   = (body: JsonBody) => bcFetch("/training/prompt/optimize", "POST", body);
export const bcFinetuneStatus   = ()               => bcFetch("/finetune/status");
export const bcFinetuneTrigger  = (body: JsonBody) => bcFetch("/finetune/trigger",  "POST", body);
export const bcFeedback         = (body: JsonBody) => bcFetch("/feedback",           "POST", body);

// ── Model management ─────────────────────────────────────────────────────────
export const bcModelUpdate       = (body: JsonBody) => bcFetch("/model/update",        "POST", body);
export const bcModelImportOllama = (body: JsonBody) => bcFetch("/model/import/ollama", "POST", body);
export const bcPromptCurrent     = ()               => bcFetch("/prompt/current");

// ── Agent lifecycle (SSE streaming handled separately in routes) ──────────────
export const bcAgentStart      = (body: JsonBody)  => bcFetch("/agent/start",              "POST", body);
export const bcAgentRespond    = (id: string, body: JsonBody) => bcFetch(`/agent/respond/${id}`, "POST", body);
export const bcAgentSessions   = ()                => bcFetch("/agent/sessions");
export const bcAgentSession    = (id: string)      => bcFetch(`/agent/session/${id}`);

// ── Generic pass-through for any unlisted endpoint ───────────────────────────
export async function bcProxy(
  path: string,
  method: "GET" | "POST" | "PUT" | "DELETE",
  body?: JsonBody,
): Promise<unknown> {
  return bcFetch(path, method, body);
}

// ── Availability probe (used by health check aggregator) ─────────────────────
export async function braincoreAvailable(): Promise<boolean> {
  try {
    const r = await bcFetch("/health", "GET", undefined, 3_000);
    return r !== null;
  } catch {
    return false;
  }
}
