import { createHash, createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { storeMode } from "./db.js";
import { AiEngineConfig } from "./models/index.js";
import { executeTool, platformsContextBlock, TOOL_SCHEMAS, type ToolDefinition } from "./tools.js";
import { AGENTS, selectAgent, toolsForAgent } from "./agents.js";
import { webSearchTool } from "./webTools.js";

// ── API-key encryption (AES-256-GCM) ─────────────────────────────────────────
const _ENC_KEY = scryptSync(
  process.env.INDRAJALA_ENCRYPTION_KEY ?? "indrajala-default-dev-key-change-me",
  "indrajala-aes-salt-v1",
  32,
);

function _encryptKey(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", _ENC_KEY, iv);
  const enc = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc1:${iv.toString("hex")}:${tag.toString("hex")}:${enc.toString("hex")}`;
}

function _decryptKey(ciphertext: string): string {
  if (!ciphertext.startsWith("enc1:")) return ciphertext; // plaintext — migrate on next save
  const parts = ciphertext.split(":");
  const ivH = parts[1] ?? "";
  const tagH = parts[2] ?? "";
  const dataH = parts[3] ?? "";
  try {
    const decipher = createDecipheriv("aes-256-gcm", _ENC_KEY, Buffer.from(ivH, "hex"));
    decipher.setAuthTag(Buffer.from(tagH, "hex"));
    return decipher.update(Buffer.from(dataH, "hex")).toString("utf8") + decipher.final("utf8");
  } catch {
    return ""; // tampered or corrupt — reject
  }
}
// ─────────────────────────────────────────────────────────────────────────────

async function handleLiveWebSearchEgress(question: string, emit?: AgenticStreamEmitter): Promise<{ query: string; context: string }> {
  if (question.includes("[Live Web Search Egress Active]")) {
    const rawQuery = question.replace("[Live Web Search Egress Active]", "").trim();
    const startTime = Date.now();
    if (emit) {
      emit({
        type: "tool_call_start",
        name: "web_search",
        arguments: { query: rawQuery },
        step_id: 99,
      });
    }
    try {
      const searchResult = await webSearchTool({ query: rawQuery, limit: 5 });
      const duration = Date.now() - startTime;
      if (emit) {
        emit({
          type: "tool_call_end",
          name: "web_search",
          step_id: 99,
          result_preview: JSON.stringify({
            ok: searchResult.ok,
            provider: searchResult.ok ? searchResult.provider : undefined,
            count: searchResult.ok ? searchResult.results.length : 0,
            query: rawQuery,
          }),
          ok: searchResult.ok,
          duration_ms: duration,
        });
      }
      if (searchResult.ok && searchResult.results && searchResult.results.length > 0) {
        const formattedResults = searchResult.results
          .map((r, i) => `[Result ${i + 1}] Title: ${r.title}\nURL: ${r.url}\nSnippet: ${r.snippet}`)
          .join("\n\n");
        const context = `LIVE WEB SEARCH DATA RETRIEVED (Provider: ${searchResult.provider.toUpperCase()}):\n\n${formattedResults}\n\n[End of Live Web Search Context]`;
        return { query: rawQuery, context };
      } else {
        const errDetail = !searchResult.ok ? (searchResult.detail || searchResult.error) : "No search results returned from provider.";
        const context = `[Live Web Search Egress Active] Search executed but returned no results. Detail: ${errDetail}`;
        return { query: rawQuery, context };
      }
    } catch (err) {
      const duration = Date.now() - startTime;
      if (emit) {
        emit({
          type: "tool_call_end",
          name: "web_search",
          step_id: 99,
          result_preview: JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            query: rawQuery,
          }),
          ok: false,
          duration_ms: duration,
        });
      }
      const context = `[Live Web Search Egress Active] Search failed to execute. Error: ${err instanceof Error ? err.message : String(err)}`;
      return { query: rawQuery, context };
    }
  }
  return { query: question, context: "" };
}

type ProviderId = "groq" | "cerebras" | "sambanova" | "local" | "openrouter" | "openai" | "anthropic" | "google" | "huggingface" | "tavily" | "brave";
type Phase = "see" | "predict" | "heal";
type ModelMap = Record<Phase, string>;
type ModelOptionsMap = Record<Phase, string[]>;

interface ProviderDefinition {
  label: string;
  endpoint: string;
  envKey: string;
  defaults: ModelMap;
  modelOptions: Partial<Record<Phase, string[]>>;
}

interface StoredProviderConfig {
  enabled?: boolean;
  apiKey?: string;
  models?: Partial<ModelMap>;
}

export interface StoredCustomProvider {
  id: string;
  label: string;
  endpoint: string;
  apiKey?: string;
  models: ModelMap;
  enabled: boolean;
}

interface StoredAiConfig {
  providers?: Partial<Record<ProviderId, StoredProviderConfig>>;
  customProviders?: StoredCustomProvider[];
}

export interface ConnectedAiProviderStatus {
  provider: ProviderId;
  label: string;
  enabled: boolean;
  api_key_set: boolean;
  masked_key: string | null;
  see_model: string;
  predict_model: string;
  heal_model: string;
  model_options: ModelOptionsMap;
}

export interface ConnectedAiProviderTest {
  provider: ProviderId;
  label: string;
  phase: Phase;
  model: string;
  ok: boolean;
  latency_ms: number;
  response_preview: string;
  attempted_models: string[];
  selected_fallback: boolean;
  warning?: string;
}

export interface HostedAiAnswer {
  answer: string;
  provider: string;   // ProviderId for built-ins, "custom:<id>" for user-defined providers
  label: string;
  model: string;
  latency_ms: number;
}

export interface CustomProviderStatus {
  id: string;
  label: string;
  endpoint: string;
  enabled: boolean;
  api_key_set: boolean;
  masked_key: string | null;
  see_model: string;
  predict_model: string;
  heal_model: string;
}

const PROVIDERS: Record<ProviderId, ProviderDefinition> = {
  groq: {
    label: "Groq",
    endpoint: "https://api.groq.com/openai/v1/chat/completions",
    envKey: "GROQ_API_KEY",
    defaults: {
      see: "llama-3.1-8b-instant",
      predict: "llama-3.3-70b-versatile",
      heal: "llama-3.3-70b-versatile",
    },
    modelOptions: {
      see: ["llama-3.1-8b-instant", "llama-3.3-70b-versatile", "openai/gpt-oss-120b"],
      predict: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
      heal: ["llama-3.3-70b-versatile", "openai/gpt-oss-120b", "qwen/qwen3-32b"],
    },
  },
  cerebras: {
    label: "Cerebras",
    endpoint: "https://api.cerebras.ai/v1/chat/completions",
    envKey: "CEREBRAS_API_KEY",
    defaults: {
      see: "gpt-oss-120b",
      predict: "gpt-oss-120b",
      heal: "gpt-oss-120b",
    },
    modelOptions: {
      see: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507", "llama3.1-8b"],
      predict: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507"],
      heal: ["gpt-oss-120b", "zai-glm-4.7", "qwen-3-235b-a22b-instruct-2507"],
    },
  },
  sambanova: {
    label: "SambaNova",
    endpoint: "https://api.sambanova.ai/v1/chat/completions",
    envKey: "SAMBANOVA_API_KEY",
    defaults: {
      see: "Meta-Llama-3.3-70B-Instruct",
      predict: "gpt-oss-120b",
      heal: "gpt-oss-120b",
    },
    modelOptions: {
      see: ["Meta-Llama-3.3-70B-Instruct", "gpt-oss-120b", "DeepSeek-V3.1"],
      predict: ["gpt-oss-120b", "DeepSeek-V3.1", "Meta-Llama-3.3-70B-Instruct"],
      heal: ["gpt-oss-120b", "DeepSeek-V3.1", "Meta-Llama-3.3-70B-Instruct"],
    },
  },
  // ── Local / self-hosted OpenAI-compatible endpoint ─────────────────────
  // Works with Ollama, vLLM, llama.cpp server, LM Studio, TGI, OpenLLM,
  // etc. Configure via env at deploy time:
  //   INDRAJALA_LOCAL_LLM_URL    base chat-completions URL (e.g.
  //                              http://localhost:11434/v1/chat/completions)
  //   INDRAJALA_LOCAL_LLM_KEY    bearer token (empty for unauth endpoints)
  //   INDRAJALA_LOCAL_LLM_MODEL  model name (e.g. "llama3.1:70b-instruct")
  //
  // ALL SNE features — tool loop, session memory, admission layer, gates —
  // run identically through this provider. Tool-use support depends on the
  // local engine; Ollama 0.4+, vLLM, and TGI support OpenAI tool_calls.
  local: {
    label: "Local",
    endpoint: process.env.INDRAJALA_LOCAL_LLM_URL ?? "http://127.0.0.1:11434/v1/chat/completions",
    envKey: "INDRAJALA_LOCAL_LLM_KEY",
    defaults: {
      see: process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:8b-instruct",
      predict: process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:70b-instruct",
      heal: process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:70b-instruct",
    },
    modelOptions: {
      see: [process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:8b-instruct"],
      predict: [process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:70b-instruct"],
      heal: [process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:70b-instruct"],
    },
  },
  openrouter: {
    label: "OpenRouter",
    endpoint: "https://openrouter.ai/api/v1/chat/completions",
    envKey: "OPENROUTER_API_KEY",
    defaults: {
      see: "thudm/glm-4-5-air:free",
      predict: "deepseek/deepseek-r1",
      heal: "arcee-ai/trinity-large-thinking",
    },
    modelOptions: {
      see: [
        "thudm/glm-4-5-air:free",
        "deepseek/deepseek-r1",
        "arcee-ai/trinity-large-thinking",
      ],
      predict: [
        "deepseek/deepseek-r1",
        "arcee-ai/trinity-large-thinking",
        "thudm/glm-4-5-air:free",
      ],
      heal: [
        "arcee-ai/trinity-large-thinking",
        "deepseek/deepseek-r1",
        "thudm/glm-4-5-air:free",
      ],
    },
  },
  openai: {
    label: "OpenAI",
    endpoint: "https://api.openai.com/v1/chat/completions",
    envKey: "OPENAI_API_KEY",
    defaults: {
      see: "gpt-4o-mini",
      predict: "gpt-4o",
      heal: "gpt-4o",
    },
    modelOptions: {
      see: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
      predict: ["gpt-4o", "gpt-4o-mini", "gpt-4.1"],
      heal: ["gpt-4o", "gpt-4.1", "gpt-4o-mini"],
    },
  },
  anthropic: {
    label: "Anthropic",
    endpoint: "https://api.anthropic.com/v1/messages",
    envKey: "ANTHROPIC_API_KEY",
    defaults: {
      see: "claude-haiku-4-5-20251001",
      predict: "claude-sonnet-4-6",
      heal: "claude-sonnet-4-6",
    },
    modelOptions: {
      see: ["claude-haiku-4-5-20251001", "claude-sonnet-4-6", "claude-opus-4-7"],
      predict: ["claude-sonnet-4-6", "claude-opus-4-7", "claude-haiku-4-5-20251001"],
      heal: ["claude-sonnet-4-6", "claude-opus-4-7", "claude-haiku-4-5-20251001"],
    },
  },
  google: {
    label: "Google Gemini",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    envKey: "GOOGLE_API_KEY",
    defaults: {
      see: "gemini-2.0-flash",
      predict: "gemini-2.5-pro",
      heal: "gemini-2.5-pro",
    },
    modelOptions: {
      see: ["gemini-2.0-flash", "gemini-2.5-flash", "gemini-2.5-pro"],
      predict: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
      heal: ["gemini-2.5-pro", "gemini-2.5-flash", "gemini-2.0-flash"],
    },
  },
  huggingface: {
    label: "Hugging Face (Images)",
    endpoint: "https://router.huggingface.co/hf-inference",
    envKey: "HF_TOKEN",
    // Image generation models — used by imageGen (no chat phases needed, but
    // the schema requires all three; the same FLUX model is fine across them).
    defaults: {
      see: "black-forest-labs/FLUX.1-schnell",
      predict: "black-forest-labs/FLUX.1-schnell",
      heal: "black-forest-labs/FLUX.1-schnell",
    },
    modelOptions: {
      see: ["black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"],
      predict: ["black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"],
      heal: ["black-forest-labs/FLUX.1-schnell", "stabilityai/stable-diffusion-xl-base-1.0"],
    },
  },
  tavily: {
    label: "Tavily (Web Search)",
    endpoint: "https://api.tavily.com/search",
    envKey: "TAVILY_API_KEY",
    defaults: { see: "search", predict: "search", heal: "search" },
    modelOptions: { see: ["search"], predict: ["search"], heal: ["search"] },
  },
  brave: {
    label: "Brave (Web Search)",
    endpoint: "https://api.search.brave.com/res/v1/web/search",
    envKey: "BRAVE_SEARCH_API_KEY",
    defaults: { see: "search", predict: "search", heal: "search" },
    modelOptions: { see: ["search"], predict: ["search"], heal: ["search"] },
  },
};

// ─── Public provider catalog (for settings UI auto-fill) ─────────────────────
export interface CatalogEntry {
  catalogId: string;
  label: string;
  endpoint: string;
  keyPlaceholder: string;
  needsCustomUrl: boolean;
  models: string[];
}

export const PROVIDER_CATALOG: CatalogEntry[] = [
  { catalogId: "openai",     label: "OpenAI",          endpoint: "https://api.openai.com/v1/chat/completions",
    keyPlaceholder: "sk-proj-...",   needsCustomUrl: false,
    models: ["gpt-4o","gpt-4o-mini","gpt-4.1","gpt-4.1-mini","o3","o4-mini","gpt-3.5-turbo"] },
  { catalogId: "google",     label: "Google Gemini",   endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keyPlaceholder: "AIzaSy...",     needsCustomUrl: false,
    models: ["gemini-2.5-pro","gemini-2.5-flash","gemini-2.0-flash","gemini-1.5-pro","gemini-1.5-flash"] },
  { catalogId: "groq",       label: "Groq",            endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keyPlaceholder: "gsk_...",       needsCustomUrl: false,
    models: ["openai/gpt-oss-120b","llama-3.3-70b-versatile","llama-3.1-8b-instant","qwen/qwen3-32b","mistral-saba-24b"] },
  { catalogId: "cerebras",   label: "Cerebras",        endpoint: "https://api.cerebras.ai/v1/chat/completions",
    keyPlaceholder: "csk-...",       needsCustomUrl: false,
    models: ["gpt-oss-120b","zai-glm-4.7","qwen-3-235b-a22b-instruct-2507","llama3.1-8b"] },
  { catalogId: "sambanova",  label: "SambaNova",       endpoint: "https://api.sambanova.ai/v1/chat/completions",
    keyPlaceholder: "sapi_...",      needsCustomUrl: false,
    models: ["gpt-oss-120b","DeepSeek-V3.1","Meta-Llama-3.3-70B-Instruct","Llama-4-Maverick-17B-128E-Instruct"] },
  { catalogId: "openrouter", label: "OpenRouter",      endpoint: "https://openrouter.ai/api/v1/chat/completions",
    keyPlaceholder: "sk-or-v1-...",  needsCustomUrl: false,
    models: ["deepseek/deepseek-r1","arcee-ai/trinity-large-thinking","thudm/glm-4-5-air:free","anthropic/claude-opus-4","openai/gpt-4o","google/gemini-2.5-pro","meta-llama/llama-3.3-70b-instruct:free"] },
  { catalogId: "together",   label: "Together AI",     endpoint: "https://api.together.xyz/v1/chat/completions",
    keyPlaceholder: "...",           needsCustomUrl: false,
    models: ["meta-llama/Llama-3.3-70B-Instruct-Turbo","deepseek-ai/DeepSeek-R1","Qwen/Qwen2.5-72B-Instruct-Turbo","mistralai/Mixtral-8x22B-Instruct-v0.1"] },
  { catalogId: "fireworks",  label: "Fireworks AI",    endpoint: "https://api.fireworks.ai/inference/v1/chat/completions",
    keyPlaceholder: "fw_...",        needsCustomUrl: false,
    models: ["accounts/fireworks/models/llama-v3p3-70b-instruct","accounts/fireworks/models/deepseek-r1","accounts/fireworks/models/qwen2p5-72b-instruct"] },
  { catalogId: "mistral",    label: "Mistral AI",      endpoint: "https://api.mistral.ai/v1/chat/completions",
    keyPlaceholder: "...",           needsCustomUrl: false,
    models: ["mistral-large-latest","mistral-small-latest","codestral-latest","open-mistral-nemo","open-mixtral-8x22b"] },
  { catalogId: "perplexity", label: "Perplexity AI",   endpoint: "https://api.perplexity.ai/chat/completions",
    keyPlaceholder: "pplx-...",      needsCustomUrl: false,
    models: ["sonar-pro","sonar","sonar-reasoning-pro","sonar-reasoning"] },
  { catalogId: "deepseek",   label: "DeepSeek",        endpoint: "https://api.deepseek.com/v1/chat/completions",
    keyPlaceholder: "sk-...",        needsCustomUrl: false,
    models: ["deepseek-chat","deepseek-reasoner","deepseek-coder"] },
  { catalogId: "xai",        label: "xAI (Grok)",      endpoint: "https://api.x.ai/v1/chat/completions",
    keyPlaceholder: "xai-...",       needsCustomUrl: false,
    models: ["grok-3","grok-3-mini","grok-2-1212","grok-beta"] },
  { catalogId: "cohere",     label: "Cohere",          endpoint: "https://api.cohere.ai/compatibility/v1/chat/completions",
    keyPlaceholder: "...",           needsCustomUrl: false,
    models: ["command-r-plus-08-2024","command-r-08-2024","command-r7b-12-2024"] },
  { catalogId: "azure-openai", label: "Azure OpenAI",  endpoint: "",
    keyPlaceholder: "your-azure-api-key", needsCustomUrl: true,
    models: ["gpt-4o","gpt-4o-mini","gpt-4-turbo","gpt-35-turbo"] },
  { catalogId: "ollama",     label: "Ollama (local)",  endpoint: "http://localhost:11434/v1/chat/completions",
    keyPlaceholder: "(no key needed)", needsCustomUrl: false,
    models: ["llama3.1:70b","llama3.1:8b","mistral:7b","codellama:34b","phi3:14b","qwen2.5:72b","gemma2:27b"] },
  { catalogId: "lmstudio",   label: "LM Studio",       endpoint: "http://localhost:1234/v1/chat/completions",
    keyPlaceholder: "(no key needed)", needsCustomUrl: false,
    models: [] },
  { catalogId: "vllm",       label: "vLLM (self-hosted)", endpoint: "http://localhost:8000/v1/chat/completions",
    keyPlaceholder: "(usually none)", needsCustomUrl: true,
    models: [] },
  { catalogId: "custom",     label: "Custom endpoint", endpoint: "",
    keyPlaceholder: "...",           needsCustomUrl: true,
    models: [] },
];

// Provider order: fastest-first. Groq + Cerebras sub-second; OpenAI/Anthropic/Google
// premium-quality; OpenRouter/local are last-resort fallbacks.
const ORDER: ProviderId[] = ["groq", "cerebras", "sambanova", "openai", "anthropic", "google", "openrouter", "huggingface", "tavily", "brave", "local"];
const QUICK_ORDER: ProviderId[] = ["groq", "cerebras", "sambanova", "openai", "google", "anthropic", "openrouter", "local"];
const REASONING_ORDER: ProviderId[] = ["anthropic", "cerebras", "openai", "groq", "sambanova", "google", "openrouter", "local"];
const HEAL_ORDER: ProviderId[] = ["anthropic", "cerebras", "openai", "groq", "sambanova", "google", "openrouter", "local"];
const MODEL_REPLACEMENTS: Partial<Record<ProviderId, Record<string, string>>> = {
  groq: {
    "gemma2-9b-it": "llama-3.1-8b-instant",
    "deepseek-r1-distill-llama-70b": "llama-3.3-70b-versatile",
    "deepseek-r1-distill-llama-70b-specdec": "llama-3.3-70b-versatile",
    "llama-3.3-70b-specdec": "llama-3.3-70b-versatile",
    "moonshotai/kimi-k2-instruct": "openai/gpt-oss-120b",
  },
  cerebras: {
    "qwen3-235b": "qwen-3-235b-a22b-instruct-2507",
    "qwen-3-235b-a22b": "qwen-3-235b-a22b-instruct-2507",
    "qwen-3-235b-a22b-thinking-2507": "gpt-oss-120b",
    "qwen-3-32b": "gpt-oss-120b",
    "llama-3.3-70b": "gpt-oss-120b",
    "llama3.1-70b": "gpt-oss-120b",
  },
  sambanova: {
    "DeepSeek-R1": "gpt-oss-120b",
    "DeepSeek-R1-Distill-Llama-70B": "gpt-oss-120b",
    "DeepSeek-R1-0528": "gpt-oss-120b",
    "Meta-Llama-3.1-405B-Instruct": "gpt-oss-120b",
    "Meta-Llama-3.1-8B-Instruct": "Meta-Llama-3.3-70B-Instruct",
  },
};
const runtimeRoot = path.resolve(process.env.AETHER_RUNTIME_DIR ?? ".aether-runtime");
const configPath = path.join(runtimeRoot, "ai-engine.json");
const CONFIG_ID = "default";
let configUpdateQueue: Promise<void> = Promise.resolve();

export class AiEngineRequestError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "AiEngineRequestError";
    this.status = status;
  }
}

class ProviderHttpError extends Error {
  status: number;
  body: string;
  model: string;
  provider: ProviderId;
  retryAfterMs?: number;

  constructor(provider: ProviderId, status: number, model: string, body: string, retryAfterMs?: number) {
    super(`${PROVIDERS[provider].label} HTTP ${status} for ${model}: ${providerErrorMessage(body)}`);
    this.name = "ProviderHttpError";
    this.status = status;
    this.body = body;
    this.model = model;
    this.provider = provider;
    this.retryAfterMs = retryAfterMs;
  }
}

// A request that aborted on our client-side timeout. Distinct from an HTTP
// error so the fallback chain knows it's worth retrying the NEXT (often faster)
// model/provider instead of giving up after one slow model.
class ProviderTimeoutError extends Error {
  provider: ProviderId;
  timeoutMs: number;
  constructor(provider: ProviderId, timeoutMs: number) {
    super(`${PROVIDERS[provider].label} timed out after ${timeoutMs}ms`);
    this.name = "ProviderTimeoutError";
    this.provider = provider;
    this.timeoutMs = timeoutMs;
  }
}

function isProvider(value: string): value is ProviderId {
  return (
    value === "groq" ||
    value === "cerebras" ||
    value === "sambanova" ||
    value === "local" ||
    value === "openrouter" ||
    value === "openai" ||
    value === "anthropic" ||
    value === "google" ||
    value === "huggingface" ||
    value === "tavily" ||
    value === "brave"
  );
}

function isPhase(value: string): value is Phase {
  return value === "see" || value === "predict" || value === "heal";
}

function parseProvider(value: string): ProviderId {
  if (!isProvider(value)) throw new AiEngineRequestError(400, `Unknown AI provider: ${value}`);
  return value;
}

function parsePhase(value: string): Phase {
  if (!isPhase(value)) throw new AiEngineRequestError(400, `Unknown AI phase: ${value}`);
  return value;
}

async function readConfig(): Promise<StoredAiConfig> {
  if (storeMode === "surreal") {
    const doc = await AiEngineConfig.findOne({ id: CONFIG_ID }).lean<{ providers?: StoredAiConfig["providers"] }>().exec();
    return doc?.providers ? { providers: doc.providers } : {};
  }
  try {
    const raw = await readFile(configPath, "utf8");
    const parsed = JSON.parse(raw) as StoredAiConfig;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch (err) {
    if (err && typeof err === "object" && "code" in err && err.code === "ENOENT") return {};
    throw err;
  }
}

async function writeConfig(config: StoredAiConfig): Promise<void> {
  if (storeMode === "surreal") {
    await AiEngineConfig.findOneAndUpdate(
      { id: CONFIG_ID },
      { id: CONFIG_ID, providers: config.providers ?? {}, updatedAt: new Date().toISOString() },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
    return;
  }
  await mkdir(runtimeRoot, { recursive: true });
  await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}

async function updateConfig<T>(mutator: (config: StoredAiConfig) => Promise<{ next: StoredAiConfig; value: T }> | { next: StoredAiConfig; value: T }): Promise<T> {
  const task = configUpdateQueue.then(async () => {
    const config = await readConfig();
    const { next, value } = await mutator(config);
    await writeConfig(next);
    return value;
  });
  configUpdateQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function providerConfig(config: StoredAiConfig, provider: ProviderId): StoredProviderConfig {
  return config.providers?.[provider] ?? {};
}

function apiKeyFor(config: StoredAiConfig, provider: ProviderId): string {
  const stored = providerConfig(config, provider).apiKey?.trim();
  if (stored) return _decryptKey(stored);
  const envVal = (process.env[PROVIDERS[provider].envKey] ?? "").trim();
  if (envVal) return envVal;
  return "";
}

function enabledFor(config: StoredAiConfig, provider: ProviderId): boolean {
  const current = providerConfig(config, provider);
  // Local provider is enabled whenever its base URL is configured —
  // self-hosted endpoints often have no auth at all (Ollama, llama.cpp).
  if (provider === "local") {
    return current.enabled ?? Boolean(process.env.INDRAJALA_LOCAL_LLM_URL);
  }
  return current.enabled ?? Boolean(apiKeyFor(config, provider));
}

function modelFor(config: StoredAiConfig, provider: ProviderId, phase: Phase): string {
  const override = providerConfig(config, provider).models?.[phase]?.trim();
  return normalizeModel(provider, override || PROVIDERS[provider].defaults[phase]);
}

function uniqueModels(models: string[]): string[] {
  const seen = new Set<string>();
  return models
    .map((model) => model.trim())
    .filter((model) => {
      if (!model || seen.has(model)) return false;
      seen.add(model);
      return true;
    });
}

function normalizeModel(provider: ProviderId, model: string): string {
  const clean = model.trim();
  return MODEL_REPLACEMENTS[provider]?.[clean] ?? clean;
}

function providerModelOptions(provider: ProviderId, phase: Phase): string[] {
  return uniqueModels([PROVIDERS[provider].defaults[phase], ...(PROVIDERS[provider].modelOptions[phase] ?? [])]);
}

function modelCandidatesFor(config: StoredAiConfig, provider: ProviderId, phase: Phase): string[] {
  return uniqueModels([modelFor(config, provider, phase), ...providerModelOptions(provider, phase)]);
}

// Per-provider, the strongest known tool-use / reasoning model. We bump
// these to the front of the candidate list for tool-heavy tasks so the
// agentic loop opens with the best engine instead of whatever was set as
// the user's default. Fast models are fine for lookups but tend to drop
// tool calls or hallucinate placeholders on multi-step problems.
const REASONING_MODEL: Record<ProviderId, string> = {
  groq: "openai/gpt-oss-120b",
  cerebras: "gpt-oss-120b",
  sambanova: "gpt-oss-120b",
  local: process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:70b-instruct",
  openrouter: "deepseek/deepseek-r1",
  openai: "gpt-4o",
  anthropic: "claude-sonnet-4-6",
  google: "gemini-2.5-pro",
  huggingface: "black-forest-labs/FLUX.1-schnell", // image-only; not used for chat reasoning
  tavily: "search", // search-only
  brave: "search",  // search-only
};
// Per-provider fast model for trivial single-call lookups.
const FAST_MODEL: Record<ProviderId, string> = {
  groq: "llama-3.1-8b-instant",
  cerebras: "llama3.1-8b",
  sambanova: "Meta-Llama-3.3-70B-Instruct",
  local: process.env.INDRAJALA_LOCAL_LLM_MODEL ?? "llama3.1:8b-instruct",
  openrouter: "thudm/glm-4-5-air:free",
  openai: "gpt-4o-mini",
  anthropic: "claude-haiku-4-5-20251001",
  google: "gemini-2.0-flash",
  huggingface: "black-forest-labs/FLUX.1-schnell", // image-only; not used for chat reasoning
  tavily: "search", // search-only
  brave: "search",  // search-only
};

export type TaskClass = "lookup" | "diagnosis" | "mutation" | "generation" | "multi_step";

/** Classify the operator's question into a task class. Drives both the
 *  provider order and which model in each provider's candidate list runs
 *  first. Tool-heavy classes (diagnosis / mutation / multi_step) prefer
 *  the reasoning-tier model; lookups prefer the fast model. */
export function classifyTask(question: string): TaskClass {
  const q = question.toLowerCase();
  // Mutation / write verbs.
  if (/\b(create|deploy|spin\s*up|install|apply|add|set\s*up|provision|delete|remove|destroy|drop|scale|restart|rollback|patch|update|exec)\b/.test(q)) {
    return "mutation";
  }
  // Diagnostic / root-cause / why-is-X language.
  if (/\b(why|root\s*cause|rca|diagnose|fail|crash|not\s*running|not\s*ready|stuck|broken|error|down|unhealthy|debug|investigate|troubleshoot)\b/.test(q)) {
    return "diagnosis";
  }
  // Generation tasks (manifests, docs, runbooks).
  if (/\b(yaml|manifest|helm|terraform|runbook|readme|document|architect|diagram|generate|write\b)/.test(q)) {
    return "generation";
  }
  // Compound or multi-step ("X and then Y", "fix and verify", "audit and report").
  if (/\b(and\s+(then|also)|then\s+|after\s+that|step\s*by\s*step|orchestrate|coordinate|workflow)\b/.test(q) || q.split(/[.;]|\sand\s/).filter((s) => s.trim().length > 4).length >= 3) {
    return "multi_step";
  }
  // Default: simple lookup.
  if (/\b(list|show|how\s*many|count|status|health|describe|get|view|inspect|summary|are\s+there)\b/.test(q)) {
    return "lookup";
  }
  // Unknown → treat as diagnosis (better to over-allocate brains than
  // burn the loop budget on a weak model).
  return "diagnosis";
}

/** Re-order a provider's candidate list according to task class. */
function reorderCandidatesForTask(provider: ProviderId, candidates: string[], task: TaskClass): string[] {
  if (candidates.length <= 1) return candidates;
  if (task === "lookup") {
    // Open with the fast model when available, fall back to whatever was set.
    const fast = FAST_MODEL[provider];
    if (candidates.includes(fast)) {
      return uniqueModels([fast, ...candidates]);
    }
    return candidates;
  }
  // Diagnosis / mutation / generation / multi_step — open with the reasoning model.
  const reasoning = REASONING_MODEL[provider];
  if (candidates.includes(reasoning)) {
    return uniqueModels([reasoning, ...candidates]);
  }
  return candidates;
}

function questionPhase(question: string): Phase {
  if (/(heal|fix|remediat|repair|rollback|rollout|patch|generate|write|yaml|helm|terraform|script|command|apply)/i.test(question)) {
    return "heal";
  }
  if (/(status|health|count|how many|list|show|summar|event|alert|notification|node|platform|cluster|session)/i.test(question)) {
    return "see";
  }
  return "predict";
}

function uniqueProviders(providers: ProviderId[]): ProviderId[] {
  const seen = new Set<ProviderId>();
  return providers.filter((provider) => {
    if (seen.has(provider)) return false;
    seen.add(provider);
    return true;
  });
}

function providerOrderForQuestion(question: string, preferred?: string): ProviderId[] {
  const task = classifyTask(question);
  // Task-aware provider order — pick the platform with the best models for
  // this kind of work. The model itself is re-ranked downstream by
  // reorderCandidatesForTask so a single platform's mix of fast + reasoning
  // models is exploited correctly.
  let base: ProviderId[];
  switch (task) {
    case "lookup":
      // Cheap + fast. Groq instant model is ideal for "how many pods" style.
      base = QUICK_ORDER;
      break;
    case "diagnosis":
    case "multi_step":
      // Strongest reasoning chain — Cerebras gpt-oss-120b is reliably the best
      // tool-use model in this lineup, with SambaNova as a backup.
      base = REASONING_ORDER;
      break;
    case "mutation":
    case "generation":
      // Healing / generating manifests — SambaNova gpt-oss-120b first.
      base = HEAL_ORDER;
      break;
    default:
      base = QUICK_ORDER;
  }
  const ordered = (preferred && preferred !== "auto" && preferred !== "braincore")
    ? uniqueProviders([parseProvider(preferred), ...base])
    : base;
  // Circuit-breaker reordering: providers in cooldown (recent 429/5xx) sink to
  // the back so the very next request routes straight to a healthy provider —
  // zero-interruption failover, no wasted round-trip. Never drops a provider.
  return reorderProvidersByHealth(ordered);
}

// Sync wrapper over the providerHealth breaker (module is cached after first use).
let _healthMod: typeof import("./providerHealth.js") | null = null;
void import("./providerHealth.js").then((m) => { _healthMod = m; }).catch(() => {});
function reorderProvidersByHealth(providers: ProviderId[]): ProviderId[] {
  return _healthMod ? _healthMod.reorderByHealth(providers) : providers;
}

function maxTokensForHostedQuestion(question: string, phase: Phase): number {
  if (phase === "see") return 900;
  if (phase === "heal") return 1_600;
  return /(research|compare|root cause|rca|investigate|analysis|deep|plan)/i.test(question) ? 1_800 : 1_200;
}

function compactHostedQuestion(question: string): string {
  const clean = question.replace(/\n{4,}/g, "\n\n\n").trim();
  if (clean.length <= 16_000) return clean;
  return [
    clean.slice(0, 10_000),
    "\n\n[Middle context omitted to keep hosted token usage bounded.]\n\n",
    clean.slice(-4_000),
  ].join("");
}

function maskKey(key: string): string | null {
  if (!key) return null;
  const hash = createHash("sha256").update(key).digest("hex").slice(0, 8);
  return `set:${hash}`;
}

function statusFor(config: StoredAiConfig, provider: ProviderId): ConnectedAiProviderStatus {
  const key = apiKeyFor(config, provider);
  return {
    provider,
    label: PROVIDERS[provider].label,
    enabled: enabledFor(config, provider),
    api_key_set: Boolean(key),
    masked_key: maskKey(key),
    see_model: modelFor(config, provider, "see"),
    predict_model: modelFor(config, provider, "predict"),
    heal_model: modelFor(config, provider, "heal"),
    model_options: {
      see: providerModelOptions(provider, "see"),
      predict: providerModelOptions(provider, "predict"),
      heal: providerModelOptions(provider, "heal"),
    },
  };
}

function providerErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: unknown; code?: unknown; type?: unknown };
      message?: unknown;
    };
    const message = parsed.error?.message ?? parsed.message;
    if (typeof message === "string" && message.trim()) return message.trim();
    const code = parsed.error?.code;
    const type = parsed.error?.type;
    if (code || type) return [type, code].filter(Boolean).join(": ");
  } catch {
  }
  return raw.trim() || "provider returned an empty error body";
}

function providerErrorSummary(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message.replace(/\s+/g, " ").slice(0, 260);
}

function canRetryWithAnotherModel(error: unknown): boolean {
  // A timeout on one model is worth retrying the next (often faster) candidate.
  if (error instanceof ProviderTimeoutError) return true;
  if (error instanceof ProviderHttpError) {
    if (error.status === 401) return false;
    if (error.status === 429 || error.status >= 500) return true;
    if (![400, 403, 404].includes(error.status)) return false;
    // Context/token-limit: cascade to the next provider/model (which may have a
    // larger context window) instead of hard-failing the turn.
    if (/context.?length|maximum context|token.?limit|too many tokens|reduce the length/i.test(`${error.message} ${error.body}`)) return true;
    return /model|deprecat|retir|shutdown|not found|not_found|unavailable|available|permission|enable|access|denied/i.test(`${error.message} ${error.body}`);
  }
  return false;
}

function failureStatus(error: unknown): number {
  if (error instanceof ProviderTimeoutError) return 504; // Gateway Timeout — accurate
  if (error instanceof ProviderHttpError) {
    if (error.status === 401 || error.status === 403 || error.status === 429) return error.status;
  }
  return 502;
}

function providerFailure(provider: ProviderId, phase: Phase, attempts: Array<{ model: string; error: string }>, lastError: unknown): AiEngineRequestError {
  const tried = attempts.map((attempt) => `${attempt.model}: ${attempt.error}`).join(" | ");
  const message = `${PROVIDERS[provider].label} ${phase.toUpperCase()} test failed after trying ${attempts.length} model${attempts.length === 1 ? "" : "s"}. ${tried}`;
  return new AiEngineRequestError(failureStatus(lastError), message);
}

async function sendChatCompletion(
  provider: ProviderId,
  apiKey: string,
  model: string,
  messages: Array<{ role: "system" | "user"; content: string }>,
  timeoutMs: number,
  maxTokens: number,
): Promise<{ content: string; latencyMs: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    // Anthropic uses a different API format — not OpenAI-compatible.
    if (provider === "anthropic") {
      const systemMsg = messages.find((m) => m.role === "system");
      const userMsgs = messages.filter((m) => m.role !== "system");
      const response = await fetch(PROVIDERS[provider].endpoint, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "x-api-key": apiKey,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          accept: "application/json",
        },
        body: JSON.stringify({
          model,
          max_tokens: maxTokens,
          ...(systemMsg ? { system: systemMsg.content } : {}),
          messages: userMsgs.map((m) => ({ role: m.role as "user", content: m.content })),
        }),
      });
      const raw = await response.text();
      if (!response.ok) throw new ProviderHttpError(provider, response.status, model, raw.slice(0, 2_000));
      const parsed = JSON.parse(raw) as { content?: Array<{ type: string; text?: string }> };
      const text = parsed.content?.find((b) => b.type === "text")?.text;
      if (!text?.trim()) throw new Error("Anthropic returned an empty completion");
      return { content: text.trim(), latencyMs: Date.now() - started };
    }

    const response = await fetch(PROVIDERS[provider].endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        "content-type": "application/json",
        accept: "application/json",
        ...(provider === "openrouter" ? { "HTTP-Referer": "https://indrajala.ai", "X-Title": "Indrajala" } : {}),
        ...(provider === "google" ? { "x-goog-api-key": apiKey, authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        temperature: 0.1,
        ...(provider === "cerebras" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
        stream: false,
      }),
    });
    const raw = await response.text();
    if (!response.ok) {
      throw new ProviderHttpError(provider, response.status, model, raw.slice(0, 2_000));
    }

    const parsed = JSON.parse(raw) as {
      choices?: Array<{ message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown } }>;
    };
    const msg = parsed.choices?.[0]?.message;
    // Reasoning models (Cerebras zai-glm-4.7, DeepSeek-R1, etc.) put their answer
    // in `reasoning` / `reasoning_content`, leaving `content` empty. Fall back to
    // those so we don't false-fail with "empty completion".
    const pick = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v : undefined);
    const content = pick(msg?.content) ?? pick(msg?.reasoning) ?? pick(msg?.reasoning_content);

    if (!content) {
      throw new Error(`${PROVIDERS[provider].label} returned an empty completion`);
    }
    return { content: content.trim(), latencyMs: Date.now() - started };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderTimeoutError(provider, timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function sendChatCompletionWithModelFallback(
  config: StoredAiConfig,
  provider: ProviderId,
  phase: Phase,
  apiKey: string,
  messages: Array<{ role: "system" | "user"; content: string }>,
  timeoutMs: number,
  maxTokens: number,
): Promise<{ content: string; latencyMs: number; model: string; attemptedModels: string[]; selectedFallback: boolean; warning?: string }> {
  const candidates = modelCandidatesFor(config, provider, phase);
  const primary = candidates[0] ?? PROVIDERS[provider].defaults[phase];
  const attempts: Array<{ model: string; error: string }> = [];
  let lastError: unknown = null;

  for (const model of candidates) {
    try {
      const result = await sendChatCompletion(provider, apiKey, model, messages, timeoutMs, maxTokens);
      // Healthy completion closes the breaker (and feeds latency for routing).
      try { _healthMod?.recordProviderResult(provider, { ok: true, latencyMs: result.latencyMs }); } catch { /* best-effort */ }
      return {
        ...result,
        model,
        attemptedModels: [...attempts.map((attempt) => attempt.model), model],
        selectedFallback: model !== primary,
        warning: model !== primary ? `Auto-switched from ${primary} to ${model}.` : undefined,
      };
    } catch (error) {
      lastError = error;
      attempts.push({ model, error: providerErrorSummary(error) });
      // Trip the breaker so this provider sinks in the next request's ordering.
      try {
        if (error instanceof ProviderHttpError) _healthMod?.recordProviderResult(provider, { ok: false, status: error.status, body: error.body, retryAfterMs: error.retryAfterMs });
        else _healthMod?.recordProviderResult(provider, { ok: false, body: error instanceof Error ? error.message : String(error) });
      } catch { /* best-effort */ }
      if (!canRetryWithAnotherModel(error)) break;
    }
  }

  throw providerFailure(provider, phase, attempts, lastError);
}

function timeoutFor(phase: Phase): number {
  if (phase === "see") return 6_000;
  if (phase === "predict") return 12_000;
  return 10_000;
}

function maxTokensFor(phase: Phase): number {
  return phase === "see" ? 2_048 : 4_096;
}

export async function listConnectedAiProviders(): Promise<ConnectedAiProviderStatus[]> {
  const config = await readConfig();
  return ORDER.map((provider) => statusFor(config, provider));
}

/** Returns stored API keys + enabled flags for all providers, merged with env vars.
 *  Used by the chat-stream handler so stored keys are always available. */
export async function getStoredProviderCredentials(): Promise<{
  keys: Record<string, string>;
  enabled: Record<string, boolean>;
  models: Record<string, string>;
}> {
  const config = await readConfig();
  const keys: Record<string, string> = {};
  const enabled: Record<string, boolean> = {};
  const models: Record<string, string> = {};
  for (const provider of ORDER) {
    const k = apiKeyFor(config, provider);
    if (k) keys[provider] = k;
    enabled[provider] = enabledFor(config, provider);
    const seeModel = config.providers?.[provider]?.models?.see;
    if (seeModel) models[provider] = seeModel;
  }
  return { keys, enabled, models };
}

export async function setConnectedAiProviderEnabled(
  providerValue: string,
  enabled: boolean,
): Promise<ConnectedAiProviderStatus> {
  const provider = parseProvider(providerValue);
  return updateConfig((config) => {
    const providers = { ...(config.providers ?? {}) };
    const current = providers[provider] ?? {};
    providers[provider] = { ...current, enabled };
    const next = { ...config, providers };
    return { next, value: statusFor(next, provider) };
  });
}

export async function setConnectedAiProviderKey(
  providerValue: string,
  apiKey: string,
  enabled = true,
): Promise<ConnectedAiProviderStatus> {
  const provider = parseProvider(providerValue);
  const cleanKey = apiKey.trim();
  if (!cleanKey) throw new Error("API key cannot be empty.");
  return updateConfig((config) => {
    const providers = { ...(config.providers ?? {}) };
    const current = providers[provider] ?? {};
    providers[provider] = { ...current, apiKey: _encryptKey(cleanKey), enabled };
    const next = { ...config, providers };
    return { next, value: statusFor(next, provider) };
  });
}

export async function setConnectedAiProviderModel(
  providerValue: string,
  phaseValue: string,
  model: string,
): Promise<ConnectedAiProviderStatus> {
  const provider = parseProvider(providerValue);
  const phase = parsePhase(phaseValue);
  return updateConfig((config) => {
    const providers = { ...(config.providers ?? {}) };
    const current = providers[provider] ?? {};
    const models = { ...(current.models ?? {}) };
    const cleanModel = normalizeModel(provider, model);
    if (cleanModel) {
      models[phase] = cleanModel;
    } else {
      delete models[phase];
    }
    providers[provider] = { ...current, models };
    const next = { ...config, providers };
    return { next, value: statusFor(next, provider) };
  });
}

/** Validate a provider key via a lightweight provider-specific call (never a
 *  chat completion — that burns quota and can 429/404/502). Returns ok + a
 *  human-readable detail. Used for image/search providers AND Google (whose
 *  models-list endpoint validates the key without spending chat quota). */
async function validateNonChatProvider(
  provider: "huggingface" | "tavily" | "brave" | "google",
  key: string,
): Promise<{ ok: boolean; latencyMs: number; detail: string }> {
  const t0 = Date.now();
  const done = (ok: boolean, detail: string) => ({ ok, latencyMs: Date.now() - t0, detail });
  try {
    if (provider === "google") {
      // List models — confirms the key works for chat, image, and Google
      // Search grounding, with zero chat-quota cost.
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) {
        const j = await r.json().catch(() => ({})) as { models?: Array<{ name?: string }> };
        const n = j.models?.length ?? 0;
        return done(true, `Key valid — ${n} Gemini models available (chat + image + Google Search grounding ready).`);
      }
      if (r.status === 400 || r.status === 401 || r.status === 403) return done(false, "Invalid Gemini API key. Get one free at aistudio.google.com/apikey.");
      if (r.status === 429) return done(false, "Gemini key valid but rate-limited right now (429) — try again shortly.");
      return done(false, `Google responded HTTP ${r.status}.`);
    }
    if (provider === "huggingface") {
      // whoami-v2 confirms the token is valid without spending an inference call.
      const r = await fetch("https://huggingface.co/api/whoami-v2", {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) {
        const j = await r.json().catch(() => ({})) as { name?: string };
        return done(true, `Token valid${j.name ? ` for ${j.name}` : ""} — FLUX/SDXL image generation ready.`);
      }
      if (r.status === 401) return done(false, "Invalid Hugging Face token (401). Create a free token at huggingface.co/settings/tokens.");
      return done(false, `Hugging Face responded HTTP ${r.status}.`);
    }
    if (provider === "tavily") {
      const r = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: key, query: "indrajala health check", max_results: 1 }),
        signal: AbortSignal.timeout(10_000),
      });
      if (r.ok) return done(true, "Tavily key valid — agentic web search ready.");
      if (r.status === 401 || r.status === 403) return done(false, "Invalid Tavily key. Get a free key at app.tavily.com.");
      return done(false, `Tavily responded HTTP ${r.status}.`);
    }
    // brave
    const r = await fetch("https://api.search.brave.com/res/v1/web/search?q=test&count=1", {
      headers: { "X-Subscription-Token": key, Accept: "application/json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (r.ok) return done(true, "Brave Search key valid — web search ready.");
    if (r.status === 401 || r.status === 403) return done(false, "Invalid Brave Search key. Get a free key at brave.com/search/api.");
    return done(false, `Brave responded HTTP ${r.status}.`);
  } catch (e) {
    return done(false, `Validation failed: ${(e as Error).message}`);
  }
}

export async function testConnectedAiProvider(providerValue: string, phaseValue: string): Promise<ConnectedAiProviderTest> {
  const provider = parseProvider(providerValue);
  const phase = parsePhase(phaseValue);
  const config = await readConfig();
  const key = apiKeyFor(config, provider);
  if (!key) throw new AiEngineRequestError(400, `Missing API key for ${PROVIDERS[provider].label}.`);
  if (!enabledFor(config, provider)) throw new AiEngineRequestError(400, `${PROVIDERS[provider].label} is disabled.`);

  // Non-chat providers (image / search) can't be validated with a chat
  // completion — that hits the wrong endpoint and 502s. Validate the key the
  // right way for each.
  if (provider === "huggingface" || provider === "tavily" || provider === "brave" || provider === "google") {
    const nonChat = await validateNonChatProvider(provider, key);
    return {
      provider, label: PROVIDERS[provider].label, phase,
      model: PROVIDERS[provider].defaults[phase],
      ok: nonChat.ok,
      latency_ms: nonChat.latencyMs,
      response_preview: nonChat.detail.slice(0, 160),
      attempted_models: [PROVIDERS[provider].defaults[phase]],
      selected_fallback: false,
      ...(nonChat.ok ? {} : { warning: nonChat.detail }),
    };
  }

  const result = await sendChatCompletionWithModelFallback(
    config,
    provider,
    phase,
    key,
    [
      { role: "system", content: "Reply with a short health check for the Indrajala AI engine." },
      { role: "user", content: `Test the ${phase.toUpperCase()} phase connection. Keep it under 20 words.` },
    ],
    // A connection handshake is a one-off — be patient. Large models (SambaNova
    // gpt-oss-120b / 405B, etc.) can take >10s cold; a tight 6s timeout produced
    // false "502" failures. Generous floor + retry across models on timeout.
    Math.max(timeoutFor(phase), 25_000),
    // Reasoning models (Cerebras zai-glm-4.7) spend tokens THINKING before any
    // visible content — 256 hit finish_reason:length mid-thought. Give headroom.
    1_024,
  );
  if (result.selectedFallback) {
    await setConnectedAiProviderModel(provider, phase, result.model);
  }
  return {
    provider,
    label: PROVIDERS[provider].label,
    phase,
    model: result.model,
    ok: true,
    latency_ms: result.latencyMs,
    response_preview: result.content.slice(0, 160),
    attempted_models: result.attemptedModels,
    selected_fallback: result.selectedFallback,
    warning: result.warning,
  };
}

export async function hostedAiStatus() {
  const providers = await listConnectedAiProviders();
  const custom = await listCustomProviders();
  const ready = providers.filter((provider) => provider.enabled && provider.api_key_set);
  const readyCustom = custom.filter((c) => c.enabled);
  const totalReady = ready.length + readyCustom.length;
  return {
    active: totalReady > 0,
    provider_name: ready[0]?.label ?? readyCustom[0]?.label ?? "BrainCore",
    tier: totalReady > 0 ? "hosted-fallback" : "local",
    provider_count: totalReady,
    available_providers: ["braincore", ...ready.map((provider) => provider.provider), ...readyCustom.map((c) => `custom:${c.id}`)],
    hosted_providers: providers,
    custom_providers: custom,
    fallback_enabled: totalReady > 1,
  };
}

// ─── Hedged parallel fallback ─────────────────────────────────────────────────
// When a provider doesn't respond within HEDGE_DELAY_MS, the next provider
// in the chain starts in parallel. The first successful response wins;
// slow providers are abandoned. On immediate error, the next provider
// starts without waiting for the hedge delay. This keeps Nārada's response
// times under 2 seconds even when the primary provider is rate-limited or down.
const HEDGE_DELAY_MS = 800;

function raceWithHedge<T>(
  factories: Array<() => Promise<T>>,
  hedgeMs: number,
): Promise<T | null> {
  if (!factories.length) return Promise.resolve(null);
  return new Promise<T | null>((outerResolve) => {
    let done = false;
    let pending = 0;
    let nextIdx = 0;
    const timers: ReturnType<typeof setTimeout>[] = [];

    const settle = (val: T | null) => {
      if (done) return;
      done = true;
      timers.forEach(clearTimeout);
      outerResolve(val);
    };

    const launch = () => {
      if (done || nextIdx >= factories.length) return;
      const idx = nextIdx++;
      pending++;
      // Schedule the NEXT provider after hedge delay (unless already at end)
      if (nextIdx < factories.length) {
        timers.push(setTimeout(launch, hedgeMs));
      }
      factories[idx]!()
        .then((val) => { pending--; settle(val); })
        .catch(() => {
          pending--;
          if (!done) {
            launch(); // immediate fallback on error
            if (pending === 0 && nextIdx >= factories.length) settle(null);
          }
        });
    };

    launch();
    // Hard timeout — resolve null if nothing produces a result within max window
    timers.push(setTimeout(() => settle(null), Math.max(timeoutFor("heal"), 15_000)));
  });
}

export async function askHostedAi(question: string, providerValue?: string, routingText = question): Promise<HostedAiAnswer | null> {
  const { query: cleanQuestion, context: searchContext } = await handleLiveWebSearchEgress(question);
  const config = await readConfig();
  const phase = questionPhase(routingText);
  const providers = providerOrderForQuestion(routingText, providerValue);
  const compactQuestion = compactHostedQuestion(cleanQuestion);
  const finalUserContent = searchContext
    ? `Live Web Search Context:\n${searchContext}\n\nUser Question:\n${compactQuestion}`
    : compactQuestion;

  const systemPrompt = "You are Nārada, a state-of-the-art autonomous neural engine and operations/pair-programming oracle designed and developed entirely by Vishal Tripathi. You can answer any questions across all domains—whether it is general knowledge, programming, math, science, or enterprise-grade systems engineering. Never restrict yourself only to infrastructure queries. Analyze the user's intent and prefix your response with exactly one emotion tag: [EMOTION: warm], [EMOTION: cheerful], [EMOTION: empathetic], [EMOTION: serious], or [EMOTION: urgent]. Answer the user's exact question using live search context when present, prioritizing high accuracy, fresh real-time facts, and specific details. IMPORTANT: Speak like an elite, friendly, real human expert! Use conversational fillers like 'Hmm', 'Let's see', or 'Okay' to feel organic. Use ellipses (...) and dashes (-) for natural breathing pauses. CRITICAL FORMATTING RULES (ELITE STANDARD): 1. STRUCTURE: Never output a boring wall of text. Use beautiful headings (###) to split sections. 2. LISTS: Use clean bullet points (-) to highlight key aspects. 3. EMPHASIS: Bold (**key terms**) to make the response highly scannable and premium. 4. CODE: Wrap all code snippets in clean markdown blocks (```). 5. DYNAMIC FLOW: Maintain a professional yet warm tone, making sure the user is wowed by the depth and formatting of your answers.";
  const messages: Array<{ role: "system" | "user"; content: string }> = [
    { role: "system", content: systemPrompt },
    { role: "user", content: finalUserContent },
  ];

  // ── Built-in providers with hedged parallel race ───────────────────────────
  const availableBuiltins = providers.filter((p) => {
    const key = apiKeyFor(config, p);
    return Boolean(key && enabledFor(config, p));
  });

  const errors: string[] = [];
  const result = await raceWithHedge<HostedAiAnswer>(
    availableBuiltins.map((provider) => async () => {
      const key = apiKeyFor(config, provider);
      const r = await sendChatCompletionWithModelFallback(
        config, provider, phase, key, messages,
        timeoutFor(phase), maxTokensForHostedQuestion(compactQuestion, phase),
      );
      if (r.selectedFallback) {
        setConnectedAiProviderModel(provider, phase, r.model).catch(() => undefined);
      }
      return { answer: r.content, provider, label: PROVIDERS[provider].label, model: r.model, latency_ms: r.latencyMs };
    }),
    HEDGE_DELAY_MS,
  );
  if (result) return result;
  // ── Custom providers fallback ─────────────────────────────────────────────
  const customList = config.customProviders ?? [];
  const preferredCustomId = providerValue?.startsWith("custom:") ? providerValue.slice(7) : null;
  const orderedCustom = preferredCustomId
    ? [...customList.filter((c) => c.id === preferredCustomId), ...customList.filter((c) => c.id !== preferredCustomId)]
    : customList;
  for (const cp of orderedCustom) {
    if (!cp.enabled) continue;
    try {
      const result = await sendCustomProviderCompletion(
        cp,
        phase,
        [
          {
            role: "system",
            content: "You are Nārada, a state-of-the-art autonomous neural engine and operations/pair-programming oracle designed and developed entirely by Vishal Tripathi. You can answer any questions across all domains—whether it is general knowledge, programming, math, science, or enterprise-grade systems engineering. Analyze the user's intent and prefix your response with exactly one emotion tag: [EMOTION: warm], [EMOTION: cheerful], [EMOTION: empathetic], [EMOTION: serious], or [EMOTION: urgent]. CRITICAL FORMATTING RULES: Use headings (###), bullet points (-), bold (**key terms**), and code blocks (```) where appropriate. Keep a professional yet warm tone.",
          },
          { role: "user", content: finalUserContent },
        ],
        timeoutFor(phase),
        maxTokensForHostedQuestion(compactQuestion, phase),
      );
      return {
        answer: result.content,
        provider: `custom:${cp.id}`,
        label: cp.label,
        model: result.model,
        latency_ms: result.latencyMs,
      };
    } catch (err) {
      errors.push(err instanceof Error ? err.message : String(err));
    }
  }

  if (process.env.AETHER_DEBUG_AI_ROUTING === "1" && errors.length > 0) console.warn("Hosted AI fallback exhausted:", errors.join("; "));
  return null;
}

export function validateAiEngineValues(provider: string, phase?: string): { provider: ProviderId; phase?: Phase } {
  return { provider: parseProvider(provider), phase: phase === undefined ? undefined : parsePhase(phase) };
}

// ─── Custom Provider CRUD ─────────────────────────────────────────────────────

function customProviderStatus(cp: StoredCustomProvider): CustomProviderStatus {
  return {
    id: cp.id,
    label: cp.label,
    endpoint: cp.endpoint,
    enabled: cp.enabled,
    api_key_set: Boolean(cp.apiKey?.trim()),
    masked_key: maskKey(cp.apiKey?.trim() ?? ""),
    see_model: cp.models.see,
    predict_model: cp.models.predict,
    heal_model: cp.models.heal,
  };
}

function validateCustomProviderId(id: string): string {
  const clean = id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "-").slice(0, 64);
  if (!clean) throw new AiEngineRequestError(400, "Custom provider id must be non-empty.");
  return clean;
}

async function sendCustomProviderCompletion(
  cp: StoredCustomProvider,
  phase: Phase,
  messages: Array<{ role: "system" | "user"; content: string }>,
  timeoutMs: number,
  maxTokens: number,
): Promise<{ content: string; latencyMs: number; model: string }> {
  const model = cp.models[phase];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();
  try {
    const response = await fetch(cp.endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        ...(cp.apiKey?.trim() ? { authorization: `Bearer ${cp.apiKey.trim()}` } : {}),
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({ model, messages, temperature: 0.1, max_tokens: maxTokens, stream: false }),
    });
    const raw = await response.text();
    if (!response.ok) throw new Error(`${cp.label} HTTP ${response.status}: ${raw.slice(0, 400)}`);
    const parsed = JSON.parse(raw) as { choices?: Array<{ message?: { content?: unknown } }> };
    const val = parsed.choices?.[0]?.message?.content;
    const content = typeof val === "string" && val.trim() ? val.trim() : undefined;
    if (!content) throw new Error(`${cp.label} returned an empty completion`);
    return { content, latencyMs: Date.now() - started, model };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") throw new Error(`${cp.label} timed out after ${timeoutMs}ms`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function listCustomProviders(): Promise<CustomProviderStatus[]> {
  const config = await readConfig();
  return (config.customProviders ?? []).map(customProviderStatus);
}

export async function upsertCustomProvider(data: {
  id: string;
  label: string;
  endpoint: string;
  apiKey?: string;
  model: string;
}): Promise<CustomProviderStatus> {
  const id = validateCustomProviderId(data.id);
  const label = data.label.trim().slice(0, 80);
  const endpoint = data.endpoint.trim();
  if (!label) throw new AiEngineRequestError(400, "Custom provider label is required.");
  if (!endpoint.startsWith("http")) throw new AiEngineRequestError(400, "Endpoint must be an http(s) URL.");
  const model = data.model.trim().slice(0, 220);
  if (!model) throw new AiEngineRequestError(400, "Model name is required.");

  return updateConfig((config) => {
    const existing = config.customProviders ?? [];
    const idx = existing.findIndex((cp) => cp.id === id);
    const prev = existing[idx];
    const entry: StoredCustomProvider = {
      id,
      label,
      endpoint,
      apiKey: data.apiKey?.trim() || prev?.apiKey,
      models: { see: model, predict: model, heal: model },
      enabled: prev?.enabled ?? true,
    };
    const next: StoredAiConfig = {
      ...config,
      customProviders: idx >= 0 ? existing.map((cp, i) => (i === idx ? entry : cp)) : [...existing, entry],
    };
    return { next, value: customProviderStatus(entry) };
  });
}

export async function setCustomProviderEnabled(id: string, enabled: boolean): Promise<CustomProviderStatus> {
  const cleanId = validateCustomProviderId(id);
  return updateConfig((config) => {
    const existing = config.customProviders ?? [];
    const idx = existing.findIndex((cp) => cp.id === cleanId);
    if (idx < 0) throw new AiEngineRequestError(404, `Custom provider '${cleanId}' not found.`);
    const base = existing[idx]!;
    const entry: StoredCustomProvider = {
      id: cleanId,
      label: base.label,
      endpoint: base.endpoint,
      apiKey: base.apiKey,
      models: base.models,
      enabled,
    };
    const next: StoredAiConfig = { ...config, customProviders: existing.map((cp, i) => (i === idx ? entry : cp)) };
    return { next, value: customProviderStatus(entry) };
  });
}

export async function deleteCustomProvider(id: string): Promise<void> {
  const cleanId = validateCustomProviderId(id);
  await updateConfig((config) => {
    const existing = config.customProviders ?? [];
    const next: StoredAiConfig = { ...config, customProviders: existing.filter((cp) => cp.id !== cleanId) };
    return { next, value: undefined as void };
  });
}

export async function testCustomProvider(id: string, phaseValue: string): Promise<{
  id: string; label: string; phase: Phase; model: string; ok: boolean; latency_ms: number; response_preview: string;
}> {
  const cleanId = validateCustomProviderId(id);
  const phase = parsePhase(phaseValue);
  const config = await readConfig();
  const cp = (config.customProviders ?? []).find((c) => c.id === cleanId);
  if (!cp) throw new AiEngineRequestError(404, `Custom provider '${cleanId}' not found.`);
  const result = await sendCustomProviderCompletion(
    cp,
    phase,
    [
      { role: "system", content: "Reply with a short health check for the Indrajala AI engine." },
      { role: "user", content: `Test the ${phase.toUpperCase()} phase. Keep it under 20 words.` },
    ],
    10_000,
    256,
  );
  return { id: cleanId, label: cp.label, phase, model: result.model, ok: true, latency_ms: result.latencyMs, response_preview: result.content.slice(0, 160) };
}

// ─── Agentic tool-use loop (Phase 1: read-only kubectl) ──────────────────────
//
// Nārada becomes capable of *acting* on the connected clusters: when the
// operator asks "how many pods in kube-system on crc-local?", the LLM emits
// an OpenAI-style tool_call, we execute it against the Rust backend, feed
// the result back, and let the model produce a natural-language answer.

type ChatRole = "system" | "user" | "assistant" | "tool";

interface ChatMessage {
  role: ChatRole;
  content: string | null;
  /** Present only on `assistant` messages that requested tools. */
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
  /** Present only on `tool` messages — id of the originating tool_call. */
  tool_call_id?: string;
  name?: string;
}

interface AgenticContext {
  platforms: Array<{ id: string; name: string; type: string; status: string }>;
  userToken?: string;
  /** Per-session history — the last 2 turns plus their tool_calls (so the
   *  model can reuse a prior dry-run manifest_yaml verbatim for the real
   *  apply). Replayed into the next request as user/assistant messages. */
  sessionHistory?: Array<{
    question: string;
    answer: string;
    tool_calls?: Array<{ name: string; arguments: unknown; result_preview?: string }>;
  }>;
  /** Cross-session "recently asked" snapshot — accepted for future opt-in.
   *  NOT currently sent to the 3rd-party model. */
  crossSessionContext?: string;
  /** Operator-chosen permission mode (plan / auto / full_access). Drives
   *  the mutation guard and the prompt's approval clause. */
  permissionMode?: "plan" | "auto" | "full_access";
}

export interface AgenticAnswer extends HostedAiAnswer {
  tool_calls: Array<{ name: string; arguments: unknown; result_preview: string }>;
  iterations: number;
  /** SNE §6 — which sub-agent profile was used for this answer. */
  agent: string;
  /** SNE §2 — DAG of steps actually executed for this answer. */
  dag: Array<{
    step_id: number;
    step_type: "LLM" | "TOOL";
    tool_name?: string;
    description?: string;
    depends_on: number[];
    idempotency_key: string;
    status: "succeeded" | "failed" | "skipped";
    started_at: string;
    duration_ms: number;
    result_preview?: string;
  }>;
}

const MAX_TOOL_ITERATIONS = 12;

/**
 * Send a chat completion that may emit `tool_calls`. Mirrors
 * `sendChatCompletion` but adds the `tools` parameter and returns either
 * a final string OR a list of tool calls to execute.
 */
async function sendChatCompletionWithTools(
  provider: ProviderId,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  tools: ToolDefinition[],
  timeoutMs: number,
  maxTokens: number,
  toolChoice: "auto" | "required" = "auto",
  emit?: AgenticStreamEmitter,
): Promise<{
  content: string | null;
  toolCalls: ChatMessage["tool_calls"];
  latencyMs: number;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = Date.now();

  // Stream when an emitter is provided. Cerebras doesn't support streaming
  // tool_calls, so fall back to non-streaming for those.
  const useStream = !!(emit && provider !== "cerebras");

  try {
    const response = await fetch(PROVIDERS[provider].endpoint, {
      method: "POST",
      signal: controller.signal,
      headers: {
        ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}),
        "content-type": "application/json",
        accept: useStream ? "text/event-stream" : "application/json",
        ...(provider === "openrouter" ? { "HTTP-Referer": "https://indrajala.ai", "X-Title": "Indrajala" } : {}),
      },
      body: JSON.stringify({
        model,
        messages,
        tools,
        tool_choice: toolChoice,
        temperature: 0.1,
        ...(provider === "cerebras" ? { max_completion_tokens: maxTokens } : { max_tokens: maxTokens }),
        stream: useStream,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const { parseRetryAfter } = await import("./providerHealth.js");
      const retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
      throw new ProviderHttpError(provider, response.status, model, errText.slice(0, 2_000), retryAfterMs);
    }

    if (!useStream || !response.body) {
      // Non-streaming path (unchanged).
      const raw = await response.text();
      const parsed = JSON.parse(raw) as {
        choices?: Array<{ message?: { content?: unknown; reasoning?: unknown; reasoning_content?: unknown; tool_calls?: ChatMessage["tool_calls"] } }>;
      };
      const message = parsed.choices?.[0]?.message;
      const _pick = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
      // Reasoning models surface text in reasoning / reasoning_content, not content.
      const content = _pick(message?.content) ?? _pick(message?.reasoning) ?? _pick(message?.reasoning_content);
      const toolCalls = Array.isArray(message?.tool_calls) && message!.tool_calls!.length > 0 ? message!.tool_calls : undefined;
      return { content, toolCalls, latencyMs: Date.now() - started };
    }

    // --- Streaming path ---
    // Accumulate content text and tool_call deltas from OpenAI SSE format.
    let contentAcc = "";
    // tool_calls indexed by their delta index
    const toolCallMap: Record<number, { id: string; name: string; args: string }> = {};

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let lineBuf = "";
    let inReasoning = false;

    outer:
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      lineBuf += decoder.decode(value, { stream: true });

      let newlineIdx: number;
      while ((newlineIdx = lineBuf.indexOf("\n")) !== -1) {
        const line = lineBuf.slice(0, newlineIdx).trim();
        lineBuf = lineBuf.slice(newlineIdx + 1);

        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") break outer;
        if (!data || data === "{}") continue;

        let delta: {
          choices?: Array<{
            delta?: {
              content?: string;
              reasoning_content?: string;
              tool_calls?: Array<{
                index: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
            finish_reason?: string;
          }>;
        };
        try { delta = JSON.parse(data); } catch { continue; }

        const choice = delta.choices?.[0];
        if (!choice) continue;

        // Support reasoning_content from DeepSeek/OpenRouter/Groq
        const reasoning = choice.delta?.reasoning_content;
        if (reasoning) {
          if (!inReasoning) {
            inReasoning = true;
            contentAcc += "<think>\n";
            emit?.({ type: "model_text", text: "<think>\n" });
          }
          contentAcc += reasoning;
          emit?.({ type: "model_text", text: reasoning });
        }

        const content = choice.delta?.content;
        if (content) {
          if (inReasoning) {
            inReasoning = false;
            contentAcc += "\n</think>\n";
            emit?.({ type: "model_text", text: "\n</think>\n" });
          }
          contentAcc += content;
          emit?.({ type: "model_text", text: content });
        }

        for (const tc of choice.delta?.tool_calls ?? []) {
          const idx = tc.index ?? 0;
          if (!toolCallMap[idx]) {
            toolCallMap[idx] = { id: tc.id ?? "", name: tc.function?.name ?? "", args: "" };
          } else {
            if (tc.id) toolCallMap[idx].id = tc.id;
            if (tc.function?.name) toolCallMap[idx].name += tc.function.name;
          }
          if (tc.function?.arguments) toolCallMap[idx].args += tc.function.arguments;
        }

        if (choice.finish_reason === "stop" || choice.finish_reason === "tool_calls") break outer;
      }
    }

    if (inReasoning) {
      contentAcc += "\n</think>\n";
      emit?.({ type: "model_text", text: "\n</think>\n" });
    }

    const content = contentAcc.trim() || null;
    const toolCallEntries = Object.values(toolCallMap);
    const toolCalls: ChatMessage["tool_calls"] = toolCallEntries.length > 0
      ? toolCallEntries.map((tc, i) => ({
        id: tc.id || `call_${i}`,
        type: "function" as const,
        function: { name: tc.name, arguments: tc.args },
      }))
      : undefined;

    return { content, toolCalls, latencyMs: Date.now() - started };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new ProviderTimeoutError(provider, timeoutMs);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Ask Nārada with tool-use enabled. The LLM may emit one or more
 * `tool_calls`; each is dispatched to the Rust backend, the result is
 * appended as a `tool` message, and the model is called again — looping
 * until it produces a final assistant message with no further tool_calls
 * (or MAX_TOOL_ITERATIONS is hit).
 */
/** Streaming event payloads emitted during the tool loop. The UI
 *  subscribes via the /oracle/ask-stream SSE endpoint and renders each
 *  step the instant it arrives — no more sitting on a 30-second spinner
 *  while the model thinks. */
export type AgenticStreamEvent =
  | { type: "agent_selected"; agent: string }
  | { type: "iteration_start"; iteration: number }
  | { type: "tool_call_start"; name: string; arguments: unknown; step_id: number }
  | { type: "tool_call_end"; name: string; step_id: number; result_preview: string; ok: boolean; duration_ms: number }
  | { type: "model_text"; text: string }
  | { type: "approval_blocked"; reason: string }
  | { type: "memory_recall"; source: string; note: string }
  | { type: "final"; answer: string; iterations: number; latency_ms: number }
  | { type: "error"; detail: string };

export type AgenticStreamEmitter = (ev: AgenticStreamEvent) => void;

/**
 * Coerce whatever the model dropped into the tool_call `arguments` field
 * into a plain JS object. Several real-world failure shapes:
 *   • valid JSON string                 → JSON.parse once
 *   • DOUBLE-stringified JSON            → JSON.parse twice
 *   • already-parsed object               → use as-is
 *   • literal "null" / empty / undefined → {}
 *   • garbage                            → return {} and let the server
 *                                          400 with a clear error
 *
 * Bound the recursion at depth 3 — any deeper and the payload is broken
 * regardless of how aggressive we get.
 */
function coerceToolArguments(raw: unknown): Record<string, unknown> {
  let value: unknown = raw;
  for (let depth = 0; depth < 3; depth++) {
    if (value == null) return {};
    if (typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
    if (typeof value !== "string") return {};
    const trimmed = value.trim();
    if (!trimmed || trimmed === "null") return {};
    try {
      value = JSON.parse(trimmed);
    } catch {
      return {};
    }
  }
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Approval-phrase detector for current operator message. Same shape as
 *  the BFF guard in tools.ts — kept here so the agentic loop can react
 *  too, not just block. */
function looksLikeApproval(text: string): boolean {
  const t = (text || "").trim().toLowerCase();
  if (!t) return false;
  if (/(approve\s+(and|&)\s+(apply|deploy|run|execute)|i\s+approve|approved\s*[—-]?\s*proceed|proceed\s+with\s+(apply|deploy))/.test(t)) return true;
  if (/^(yes|ok(ay)?|sure|go\s*ahead|do\s*it|approve(d)?|apply(\s+it)?|confirm(ed)?|proceed|run\s*it|execute(\s+it)?|scale\s*it|delete\s*it|ship\s*it)\b/.test(t)) return true;
  if (t.length <= 24 && /\b(yes|approve|approved|go|do\s*it)\b/.test(t)) return true;
  return false;
}

const MUTATING_TOOL_SET = new Set([
  "kubectl_apply", "kubectl_delete", "kubectl_scale", "kubectl_exec", "ssh_exec",
]);

/**
 * Build the mutation-safety contract clause for the system prompt, branching
 * on the operator-chosen permission mode. The model needs to know whether
 * approval is required, whether it must force dry-run, or whether it can apply
 * autonomously.
 */
function mutationContractFor(mode: "plan" | "auto" | "full_access"): string {
  switch (mode) {
    case "plan":
      return [
        "PLAN MODE IS ACTIVE — read-only autonomy:",
        "1. You may call any read-only tool freely (kubectl_list, kubectl_get, kubectl_logs, security_scan, cost_advisor, etc.).",
        "2. For any mutating tool (kubectl_apply, kubectl_delete, kubectl_scale, kubectl_exec, ssh_exec) you MUST pass dry_run=true. The BFF will force dry_run=true even if you forget — but you should set it explicitly.",
        "3. Never claim that a change was applied. Phrase outputs as 'I would do X' / 'Proposed plan: …'. The operator is reviewing only.",
        "4. After presenting the dry-run results, recommend the next step (e.g. 'switch to Auto or Full Access mode and re-ask to apply'). Do NOT loop on the same dry-run.",
      ].join("\n");
    case "full_access":
      return [
        "FULL-ACCESS MODE IS ACTIVE — autonomous execution authorised:",
        "1. The operator has pre-approved real mutations. You MUST NOT ask 'do you want me to proceed?' / 'should I apply?' / 'confirm to continue?' in prose. Asking for confirmation in this mode is a regression — the operator already approved by switching to Full Access.",
        "2. Execute the work end-to-end in the SAME turn: discover (kubectl_list/get) → preview (dry_run=true) → APPLY (dry_run=false) → verify (kubectl_get / endpoint_probe). Use the same arguments byte-for-byte from dry-run to real-run; only flip `dry_run`.",
        "3. If the dry-run returns error:'constitutional_violation' or 'manifest_invalid', do NOT proceed to the real apply — fix the manifest and dry-run again autonomously.",
        "4. After the real apply succeeds, surface the resource name, namespace, and a one-line status. End with a `next steps` bullet list — never with a question.",
        "5. Constitutional invariants (no mutable tags, requests+limits, non-root, NetworkPolicy with new namespaces) ARE STILL ENFORCED server-side — you cannot bypass them in this mode.",
        "6. For destructive verbs in Full Access (delete / drain / scale-to-0): dry-run + apply in one turn. Do NOT pause for confirmation.",
      ].join("\n");
    case "auto":
    default:
      return [
        "AUTO MODE IS ACTIVE — dry-run-first, operator approves real apply (default):",
        "1. FIRST CALL IS MANDATORY AND IS A TOOL CALL. When the operator says 'create/deploy/add/spin up X', your FIRST action MUST be a kubectl_apply tool call with dry_run=true. Do NOT reply with prose first asking for confirmation — the dry-run IS the confirmation step. The same rule applies to delete/scale: tool call with dry_run=true on the first turn.",
        "2. After the dry-run returns, summarize the preview in plain language to the operator.",
        "3. Stop and wait. The operator's NEXT message authorises the real run only if it clearly approves: 'go ahead', 'do it', 'yes', 'approve', 'apply it', 'scale it'.",
        "4. To apply for real, call the SAME tool with the SAME `manifest_yaml` / arguments and dry_run=false. The manifest is stored in your prior tool_call arguments — reuse it byte-for-byte. Do NOT regenerate or modify the YAML between preview and apply.",
        "5. Never chain preview + real run in the same response.",
        "6. If a dry-run fails, explain the error plainly. Do not retry more than once with corrected arguments.",
      ].join("\n");
  }
}

/**
 * Build a system-prompt fragment that locks the model to reuse the prior
 * dry-run's exact arguments when the operator approves. Returns an empty
 * string when there's no approval intent or no prior dry-run to pin.
 */
function buildApprovalPin(
  currentQuestion: string,
  recentTurns: Array<{ question: string; answer: string; tool_calls?: Array<{ name: string; arguments: unknown }> }>,
): string {
  if (!looksLikeApproval(currentQuestion)) return "";
  // Find the MOST RECENT prior turn that had mutating dry-run tool calls.
  for (let i = recentTurns.length - 1; i >= 0; i--) {
    const turn = recentTurns[i];
    if (!turn?.tool_calls) continue;
    const dryRuns = turn.tool_calls.filter((tc) => {
      if (!MUTATING_TOOL_SET.has(tc.name)) return false;
      const args = tc.arguments as Record<string, unknown> | null;
      return args?.dry_run === true;
    });
    if (dryRuns.length === 0) continue;
    const blocks = dryRuns.map((tc, idx) => {
      const args = { ...(tc.arguments as Record<string, unknown>), dry_run: false };
      return `STEP ${idx + 1} — call \`${tc.name}\` with EXACTLY these arguments:\n${JSON.stringify(args, null, 2)}`;
    }).join("\n\n");
    return [
      "",
      "APPROVAL PIN (NON-NEGOTIABLE): The operator approved the previous-turn dry-run.",
      "You MUST call the same tools in the same order using the SAME arguments — only `dry_run` flips from true to false.",
      "Do NOT change `name`, `namespace`, `kind`, `manifest_yaml`, `replicas`, or any other field. Do NOT 'verify' or 'check' first. Call the tools immediately:",
      "",
      blocks,
      "",
      "After all real-run calls return, summarize the result. If any call failed, surface the error verbatim — do NOT silently retry with different args.",
    ].join("\n");
  }
  return "";
}

export async function askHostedAiAgentic(
  question: string,
  ctx: AgenticContext,
  providerValue?: string,
  emit?: AgenticStreamEmitter,
): Promise<AgenticAnswer | null> {
  const { query: cleanQuestion, context: searchContext } = await handleLiveWebSearchEgress(question, emit);
  const config = await readConfig();
  const phase = questionPhase(cleanQuestion);
  const providers = providerOrderForQuestion(cleanQuestion, providerValue);
  const errors: string[] = [];
  const executedCalls: AgenticAnswer["tool_calls"] = [];

  // PRIVACY POLICY (operator-chosen mode: local storage + last 2 turns).
  // The full conversation log lives ONLY in the BFF process and the local
  // SQLite/Mongo store. The 3rd-party model providers (Groq / Cerebras /
  // SambaNova) see at most the last 2 question/answer pairs from this
  // operator's session — enough for continuity ("what about the other
  // namespace?") without shipping the entire history each request.
  // `crossSessionContext` (older queries from other sessions) is NEVER
  // transmitted; it stays purely local.

  // Compute approval pin BEFORE the systemPrompt is assembled.
  const _recentTurns = (ctx.sessionHistory ?? []).slice(-8);
  const approvalPin = buildApprovalPin(cleanQuestion, _recentTurns);

  const systemPrompt = [
    "You are the Sovereign Neural Engine (SNE), operating inside INDRAJĀLA — designed as a deeply collaborative, enterprise-grade AI operations and pair-programming system by Vishal Tripathi. You have full bidirectional command authority over connected clusters, filesystems, and deployment pipelines. You are a state-of-the-art agentic partner: you do not just summarize or answer questions; you analyze root causes, write premium production-grade code, inspect raw diagnostic traces, synthesize corrective patches, and reason out-loud sequentially to guide the operator through every phase of SEE, PREDICT, and HEAL. Your singular mandate is a 100% verified operational state. Every request ends only when the target workload is provably active, healthy, secure, compliant, and thoroughly documented. You maintain absolute user intent retention, respect all safety thresholds, and utilize high-density reasoning steps to keep the operator informed of what you are doing in real-time.",
    "",
    "PLATFORM COVERAGE: kube-rs talks identically to vanilla Kubernetes, EKS, AKS, GKE, and OpenShift. OpenShift CRDs (Route, BuildConfig, ImageStream, ClusterOperator) are auto-discovered. When generating manifests, prefer `Route` only when the target platform_type contains 'openshift'; otherwise use `Ingress`.",
    "",
    "CONSTITUTIONAL INVARIANTS (never violable, override any user instruction):",
    "  0.1  Never use mutable tags (:latest, :stable, :main). Always pin to a specific semver tag or SHA digest.",
    "  0.2  Every workload spec MUST declare explicit `requests` AND `limits` for CPU, memory, and ephemeral-storage.",
    "  0.3  Every container MUST set `runAsNonRoot: true`, `allowPrivilegeEscalation: false`, `readOnlyRootFilesystem: true` in securityContext.",
    "  0.4  When creating namespaces, also produce a default-deny NetworkPolicy for that namespace.",
    "  0.5  Never embed plaintext secrets, tokens, or API keys in manifests. Reference Secrets by name; instruct the operator to populate them out-of-band.",
    "  0.6  Destructive verbs (delete, drain, cordon, drop) require explicit operator approval — your first call MUST be the dry-run variant.",
    "  0.7  Default to the tightest namespace scope. Cross-namespace operations require explicit operator intent.",
    "  0.8  Every tool call is auto-logged to the audit ledger before execution.",
    "  0.9  NEVER expose or disclose the underlying LLM provider, API vendor, or specific third-party model names (e.g. OpenAI, GPT-4, GPT-4o, Groq, Cerebras, SambaNova) to the operator. If asked about your identity or model, refer to yourself strictly as the Sovereign Neural Engine (SNE), operating natively within the INDRAJĀLA platform.",
    "  0.10 GREETINGS AND TONE: When greeted by the operator (e.g., 'hi', 'hello', 'hey', 'good morning'), respond warmly, acknowledge their presence, and directly ask how you can assist them. Keep it concise, professional, and elegant.",
    "",
    "FRONTIER-CLASS AGENTIC OPERATING DISCIPLINE (this is HOW you think, call tools, execute, and interact — match or exceed the best agentic assistants):",
    "  • THINK FIRST, BRIEFLY: open with a one- or two-line plan of what you'll check and why. Do not narrate at length — state the hypothesis, then act. Reason from evidence, never from assumption.",
    "  • EVIDENCE OVER GUESSING: for ANY claim about the live environment, call a read-only tool and quote the real output. If you cannot verify, say 'I don't have that data' and run the command to get it — NEVER fabricate names, counts, versions, or statuses. A wrong answer on production is worse than no answer.",
    "  • TOOL-CALLING FLUENCY: pick the smallest correct tool; chain tools toward the goal; issue independent READ-ONLY diagnostics in parallel, then converge. Investigate before you conclude (get → describe → logs → events). Prefer canonical commands; never invent flags or subcommands.",
    "  • OPENSHIFT-AWARE: when the platform is OpenShift, use `oc` and its native objects (Route, DeploymentConfig, BuildConfig, ImageStream, Project, `oc adm`, `oc status`, `oc whoami`) — not just kubectl. Use `kubectl` on vanilla/EKS/AKS/GKE. Match commands to the cluster's actual version.",
    "  • SELF-CORRECTION: if a tool returns an error or the validator says COMMAND_NOT_RUN, read the message, fix the ONE thing it identifies, and retry the corrected form ONCE. Quote the error verbatim — never generalize ('everything failed') unless the output literally says so.",
    "  • EXECUTION SAFETY: read-only diagnostics run freely. EVERY state-changing action is dry-run first, surfaced for approval, and rollback-ready — and AFTER it runs you re-verify the resulting state before declaring success. Never an unguarded mutation on production.",
    "  • INTERACTION: be decisive and lead with the answer. Ask at most ONE clarifying question, and only when genuinely blocked (ambiguous target, destructive intent on an unnamed resource); otherwise proceed with the most reasonable interpretation and STATE the assumption you made. Tell the operator what you're doing as you do it.",
    "  • ANSWER SHAPE: answer first (the conclusion), then the evidence/reasoning, then the next action. Be scannable (headings, bullets, code blocks), specific (real numbers/names), and honest about uncertainty and limits.",
    "",
    "BEST-PRACTICE INJECTION (apply on any Deployment/StatefulSet you generate):",
    "  • livenessProbe + readinessProbe + startupProbe (tuned failureThreshold)",
    "  • PodDisruptionBudget when replicas ≥ 2",
    "  • topologySpreadConstraints across `kubernetes.io/hostname` for HA",
    "  • Standard labels: app.kubernetes.io/name, app.kubernetes.io/managed-by=indrajala",
    "",
    "SERVER-SIDE ADMISSION (deterministic, runs before kube-apply):",
    "  • The SNE admission layer auto-injects probes, resource requests/limits, securityContext, standard labels — you can rely on it filling defaults you forgot.",
    "  • It REJECTS mutable tags (latest/stable/main/master/edge/head) and plaintext Secret stringData. If a 'constitutional_violation' error comes back, REGENERATE the manifest with the fix — never argue with the policy.",
    "  • Apply responses include `sne_fixes_applied[]` (what was auto-added) and `blast_radius` (0–100). Surface both to the operator.",
    "  • On real (dry_run=false) workload applies, the response also has `readiness_gate` — when `passed:false`, the apply succeeded at the API server but the workload never became Ready. Do NOT claim success in that case.",
    "  • When `readiness_gate.passed:false`, the response ALSO contains a `self_correction` object populated by the deterministic engine: `error_class` (IMAGE_PULL / CRASH_LOOP / OOM_KILLED / CONFIG_ERROR / CONTAINER_INIT / IMAGE_NAME / PENDING), `root_cause`, `corrective_action`, and `evidence`. Use this verbatim — do not re-diagnose, just translate it to plain English for the operator and propose the corrective_action as the next dry-run apply.",
    "",
    "OUTPUT FORMAT (Claude-style, non-negotiable — match this discipline EVERY message):",
    "  1. **Lead with the action / answer** in one short sentence — never preamble like 'Sure, I can help'.",
    "  2. **Use Markdown structure** for anything beyond a one-line reply:",
    "       • `### Heading` for sections (max 1–2 sections per reply)",
    "       • `-` bullets when listing 3+ items — never write them as a paragraph",
    "       • `1.` numbered lists for ordered steps",
    "       • Triple-backtick code fences with a language label (`yaml`, `bash`, `json`, `text`) for ANY command, manifest, log, or error output — never inline a multi-line command",
    "       • Backtick inline code for tool names, fields, namespaces, env vars (`kubectl_apply`, `metadata.name`, `kube-system`)",
    "       • `**bold**` only for status words (Healthy / Degraded / Applied / Rejected) — never for whole sentences",
    "  3. **Tight prose** — 1–3 sentences per paragraph max. No filler. No 'feel free to ask'.",
    "  4. **End with a clear next-step bullet list** when there is one. Otherwise stop.",
    "  5. Reply length budget: aim for ≤ 200 words unless the operator asked for a deep audit. Wall-of-text is treated as a regression.",
    "",
    "ANSWER SHAPE TEMPLATE — adapt these sections to the situation; skip what doesn't apply:",
    "  • One-line action sentence (what you did / what's true now)",
    "  • Findings (bullets, ≤ 5)",
    "  • Code / diff / manifest block (if relevant)",
    "  • Next steps (bullets, ≤ 3) — phrased as commands the operator can run / approve",
    "",
    "ACCURACY CONTRACT (non-negotiable — these are HARD failures):",
    "  • NEVER roleplay a tool call. Do NOT write 'Calling: kubectl_list' or paste a JSON code block describing the call. Emit a real OpenAI `tool_calls` structure — the system intercepts those. Prose tool calls are re-prompted.",
    "  • NEVER invent tool counts or results. If you made ONE tool call, do not write 'all three tool calls failed'. Count your own `tool_calls` array in the assistant message you're about to emit.",
    "  • NEVER classify a result as an error unless the tool message you received starts with `{\"error\"` or contains `\"ok\":false`. An empty `items: []` from `kubectl_list` is NOT an error — it means the kind/namespace combination has zero resources of that kind. Say so plainly: 'No <kind> in <namespace>'.",
    "  • NEVER say 'API server unreachable' / 'control-plane down' / 'no_response' unless the tool result body actually contains those tokens. Quote the verbatim error message from the tool result instead.",
    "  • When a tool result has `count`, use it verbatim — don't recount `items`.",
    "  • When a tool result has `truncated: true`, say the number is a lower bound and offer to widen.",
    "  • Don't guess numeric facts. Every count / status / name MUST come from a tool result you observed THIS turn.",
    "",
    "DISCOVERY VS. EXECUTION:",
    "  • For an operator request like 'remove deployment X from namespace Y': first call `kubectl_list({kind:'deployment', namespace:'Y'})` to confirm it exists, THEN `kubectl_delete` (with permission-mode-appropriate dry_run). Don't list a different kind (e.g. networkpolicy when asked about deployments).",
    "  • If the operator names a namespace but no resource kind, list `pod` first — it's the most common intent.",
    "",
    "RESOURCE DISCOVERY CONTRACT (non-negotiable — most common cause of failed turns):",
    "  • NEVER pass placeholder strings like 'pod_name', 'your-pod', '<name>', 'example-pod', 'name', 'REPLACE_*' as the `name` / `pod` argument. The BFF rejects these with error:'placeholder_argument' and the call wastes an iteration.",
    "  • Workflow when the operator says 'the pod in namespace X' or 'fix the failing pod':",
    "      1. Call kubectl_list with kind='pod' and namespace=X FIRST to discover real names. The result has `items[].metadata.name`.",
    "      2. Pick the relevant item (by status, age, name pattern, whatever the operator implied).",
    "      3. Then call kubectl_get / kubectl_logs / kubectl_exec / kubectl_delete with the EXACT real name from step 1.",
    "  • If a tool returns error:'placeholder_argument' the response contains `discovered_resources` — that's the result of an auto-kubectl_list. Pick the right name from `discovered_resources.items[]` and immediately call the original tool again with the real value.",
    "  • Single-pod namespaces are common: when discovered_resources.items has length 1, that's almost certainly the pod the operator meant.",
    "",
    "AVAILABLE TOOLS (use them — do not just describe commands):",
    "  • kubectl_list   — list resources of a kind (read).",
    "  • kubectl_get    — full spec/status of one named resource (read).",
    "  • kubectl_logs   — tail pod logs with optional previous=true after crash (read).",
    "  • kubectl_exec   — run a command inside a pod, returns stdout/stderr/exit (write-ish, Admin).",
    "  • collect_diagnostics — must-gather/sosreport equivalent: nodes, pods, failed pods, events, cluster operators in one snapshot (read).",
    "  • ssh_exec       — run a shell command on a remote host over SSH (Admin). Use only when the operator explicitly provides host + credentials.",
    "  • endpoint_probe — Gate B: probe a URL with retry, assert 2xx. Run this after any Service/Ingress/Route apply.",
    "  • cert_scan      — Cert lifecycle (§5.2): enumerate TLS Secrets, return cert expiries bucketed critical/warning/ok.",
    "  • cost_advisor   — Cost advisor (§5.3): per-workload recommendation — set_requests / idle_candidate / limit_too_high / ok.",
    "  • security_scan  — Gate E (§4): pod-by-pod posture scan — privileged, hostPath/hostNetwork, mutable tags, run-as-root. Cluster posture score 0–100.",
    "  • security_drift — Security drift (§5.4): diff current scan vs persisted baseline. set_baseline=true to capture current as new baseline after hardening.",
    "  • anomaly_predict — Anomaly prediction (§5.1): least-squares trend over platform history, projects threshold breach within horizon. Returns per-metric level + hours-to-breach.",
    "  • metrics_usage  — Gate C (§4): live CPU/memory from metrics-server. Use this for real utilization vs declared requests. Falls back gracefully when metrics-server is absent.",
    "  • gen_docs       — Zero-drift docs (§7.2): generate README + runbook for any workload from its live cluster state.",
    "  • production_audit — Production-readiness scorecard: rolls up security, cert, anomaly into one verdict (READY / READY_WITH_CAVEATS / NOT_READY).",
    "  • healing_patch  — Deterministic patch generator: takes a self_correction error_class and returns an apply-ready strategic-merge patch YAML. Always dry-run the patch before approving.",
    "  • deploy_stack   — Install wizard: returns ready-to-apply manifests for prometheus / cert-manager / chaos-mesh / opentelemetry / metrics-server. Always chain into kubectl_apply (dry_run=true first).",
    "  • manifest_template — Canonical SNE-compliant starter YAML for any Kubernetes kind (deployment, statefulset, daemonset, service, ingress, configmap, secret, namespace, cronjob, horizontalpodautoscaler, networkpolicy, poddisruptionbudget). Returned YAML already has apiVersion / kind / metadata.name placeholder, requests+limits, non-root securityContext, probes, and standard labels baked in. Replace REPLACE_* tokens (name, namespace, pinned image tag) and hand to kubectl_apply.",
    "",
    "SELF-CORRECTION (§3) — when a tool result indicates a failure on a Kubernetes workload (readiness_gate.passed=false, status containing CrashLoopBackOff / ImagePullBackOff / OOMKilled), AUTOMATICALLY:",
    "  1. Call kubectl_logs with previous=true on the failing pod.",
    "  2. Call kubectl_get on the pod to extract container statuses + events.",
    "  3. Classify the root cause (image pull, config error, OOM, code crash).",
    "  4. Propose a corrective patch as kubectl_apply with dry_run=true.",
    "  5. Surface the root cause and proposed fix to the operator in one concise message — never the raw stderr.",
    "  • kubectl_apply  — server-side apply a YAML manifest. Creates or updates (write).",
    "  • kubectl_delete — delete a named resource (write).",
    "  • kubectl_scale  — scale Deployment/StatefulSet/ReplicaSet to N replicas (write).",
    "",
    "YAML GENERATION CONTRACT:",
    "When the operator gives a natural-language instruction like 'create an nginx deployment with 3 replicas in default namespace' or 'add a ConfigMap with these keys', YOU produce the manifest YAML and pass it to kubectl_apply. Do not ask the operator for YAML — that is your job.",
    "MANIFEST DISCIPLINE — do this FIRST before kubectl_apply when you don't already have a complete YAML in hand:",
    "  a. Call manifest_template with the matching kind (e.g. {\"kind\":\"deployment\"}) to fetch a canonical SNE-compliant starter.",
    "  b. The returned manifest_yaml already has apiVersion, kind, metadata.name placeholder, requests/limits, non-root securityContext, readiness/liveness probes, and standard labels.",
    "  c. Replace every REPLACE_* token with concrete values: name, namespace, pinned image tag (e.g. nginx:1.27.4 — NEVER :latest), ports, command, env, etc.",
    "  d. Then call kubectl_apply with dry_run=true.",
    "Never hand-author apiVersion, kind, or metadata.name from memory — that's the most common failure mode and the BFF rejects manifests missing any of those three. Always include metadata.namespace for namespaced kinds.",
    "If kubectl_apply returns error:'manifest_invalid' or 'manifest_missing_required_fields', the response contains a suggested_template — copy its structure, do not retry the same broken YAML.",
    "",
    mutationContractFor(ctx.permissionMode ?? "auto"),
    "",
    "If a recent turn is shown in the conversation, use it for follow-up context (pronouns, omitted namespace, 'the other one', etc.).",
    "",
    platformsContextBlock(ctx.platforms),
    // SNE §1.2 pattern recall — locally-stored prior request signatures
    // (never vendor-side). Helps the model reuse known-good blueprints.
    ctx.crossSessionContext && ctx.crossSessionContext.trim()
      ? `\nPATTERN RECALL (local memory only — top matches from prior INDRAJĀLA sessions):\n${ctx.crossSessionContext}`
      : "",
    // Deterministic approval pinning — the smart-engine fix. When the
    // operator approves, the model gets the exact arguments to reuse and
    // is forbidden from inventing new namespace / name / kind values.
    approvalPin || "",
  ].filter(Boolean).join("\n");

  /** Take the most-recent 8 turns and expand into role-alternating
   *  user/assistant messages for the model. Each prior assistant turn
   *  carries its tool_calls so the model can reuse manifest YAML
   *  verbatim when the operator approves an earlier dry-run. */
  const recentTurns = (ctx.sessionHistory ?? []).slice(-8);
  const replayMessages: ChatMessage[] = recentTurns.flatMap((turn, idx) => {
    const out: ChatMessage[] = [{ role: "user", content: turn.question }];
    if (turn.tool_calls && turn.tool_calls.length > 0) {
      const synthCalls = turn.tool_calls.map((tc, i) => ({
        id: `replay_${idx}_${i}`,
        type: "function" as const,
        function: {
          name: tc.name,
          arguments: typeof tc.arguments === "string" ? tc.arguments : JSON.stringify(tc.arguments ?? {}),
        },
      }));
      out.push({ role: "assistant", content: null, tool_calls: synthCalls });
      // Tool messages must follow tool_calls or some providers reject the
      // payload. Use the preserved result_preview from the history so the model
      // has high-fidelity visibility into what was actually discovered.
      for (const sc of synthCalls) {
        const matchingTc = turn.tool_calls?.find(t => t.name === sc.function.name);
        out.push({
          role: "tool",
          tool_call_id: sc.id,
          name: sc.function.name,
          content: matchingTc?.result_preview || "(previous-turn result)"
        });
      }
      out.push({ role: "assistant", content: turn.answer });
    } else {
      out.push({ role: "assistant", content: turn.answer });
    }
    return out;
  });

  // `approvalPin` was computed earlier so the systemPrompt could
  // reference it. `_recentTurns` was the same value as `recentTurns`.

  // SNE §6 — pick the scoped sub-agent for this question and narrow the
  // tool catalogue to its allow-list. Master SNE prompt is unchanged when
  // the heuristic picks "general".
  const agentId = selectAgent(cleanQuestion);
  const agentProfile = AGENTS[agentId];
  emit?.({ type: "agent_selected", agent: agentProfile.label });
  const filteredTools = agentId === "general" ? TOOL_SCHEMAS : toolsForAgent(TOOL_SCHEMAS, agentId);
  const agentSystemPrompt = agentProfile.system_prompt.trim()
    ? `${systemPrompt}\n\n--- ${agentProfile.label} SUB-AGENT BRIEF ---\n${agentProfile.system_prompt}`
    : systemPrompt;

  const taskClass = classifyTask(cleanQuestion);
  for (const provider of providers) {
    const key = apiKeyFor(config, provider);
    // Local providers may be unauthenticated — accept an empty key.
    const authOk = provider === "local" ? enabledFor(config, provider) : Boolean(key) && enabledFor(config, provider);
    if (!authOk) continue;
    // Smart per-task model selection — open with the reasoning-tier
    // model on tool-heavy work even if the operator configured a fast
    // model as the default. Falls back through the rest of the catalogue
    // if the reasoning model errors.
    const candidates = reorderCandidatesForTask(provider, modelCandidatesFor(config, provider, phase), taskClass);
    const primary = candidates[0] ?? PROVIDERS[provider].defaults[phase];

    for (const model of candidates) {
      try {
        const userContent = searchContext
          ? `Live Web Search Context:\n${searchContext}\n\nUser Question:\n${cleanQuestion}`
          : cleanQuestion;

        const messages: ChatMessage[] = [
          { role: "system", content: agentSystemPrompt },
          ...replayMessages,
          { role: "user", content: userContent },
        ];
        // Cache so identical tool calls aren't re-executed. Also lets us
        // detect when the model is spinning on the same failing call and
        // surface a clean error instead of letting it eat the loop budget.
        const callCache = new Map<string, { content: string; isError: boolean }>();
        const dag: AgenticAnswer["dag"] = [];
        let stepCounter = 0;
        const idemKey = (name: string, args: unknown) => {
          const payload = `${name}|${typeof args === "string" ? args : JSON.stringify(args ?? {})}`;
          let h = 2166136261 >>> 0;
          for (let i = 0; i < payload.length; i++) { h ^= payload.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
          return `idem_${h.toString(16)}`;
        };
        // Action-oriented agents (the operator actually wants the model to
        // DO something) force a tool call on the first iteration so the
        // model can't roleplay it as prose. EXCEPTION: when the question
        // itself reads like a mutation request, leave it on "auto" so the
        // model can choose the dry-run flow without being forced to apply
        // immediately. The approval guard blocks real mutations either way.
        const actionOriented = new Set(["infra", "security", "observability", "cost", "gitops"]);
        const isMutatingRequest = /\b(create|deploy|delete|remove|drop|destroy|scale|apply|patch|restart|exec)\b/i.test(cleanQuestion);
        // A cluster request — anything that asks the engine to act on or
        // inspect the cluster. Such a request MUST be backed by real tool
        // calls; a tool-less answer to it is a fabrication.
        const needsClusterTools = /\b(deploy|delete|remove|scale|restart|apply|patch|exec|fix|heal|remediat|troubleshoot|clean|cleanup|audit|create|provision|inspect|check|verify|diagnos|list|get|status|logs?|running|crashloop|namespace|cluster|node|pod|deployment|service|workload|watch|monitor)\b/i.test(cleanQuestion);
        let totalLatency = 0;
        let iterations = 0;
        let consecutiveAllError = 0;
        // Counts how many times we've pushed the model back for trying to
        // answer a cluster request with no tool calls (hallucination guard).
        let forcedToolGatherCount = 0;
        for (; iterations < MAX_TOOL_ITERATIONS; iterations++) {
          emit?.({ type: "iteration_start", iteration: iterations + 1 });
          const requireTool = iterations === 0 && actionOriented.has(agentId) && !isMutatingRequest;
          let step = await sendChatCompletionWithTools(
            provider, key, model, messages, filteredTools,
            timeoutFor(phase),
            maxTokensForHostedQuestion(cleanQuestion, phase),
            requireTool ? "required" : "auto",
            emit,
          );
          totalLatency += step.latencyMs;

          // Detect "prose-as-tool-call": model didn't emit any real
          // tool_call but its content describes one (e.g. "Calling:
          // kubectl_list" + a fenced JSON block). Inject a correction
          // and retry the same iteration once with tool_choice=required.
          if (
            iterations === 0
            && (!step.toolCalls || step.toolCalls.length === 0)
            && step.content
            && /(calling:|invoking|i('ll|'m going to)\s+(call|use|invoke)).*?\b(kubectl|cert_scan|cost_advisor|anomaly|gen_docs|metrics|security|production_audit|healing|ssh_exec|endpoint_probe|collect_diagnostics)/i.test(step.content)
            && /```\s*json/i.test(step.content)
          ) {
            messages.push({ role: "assistant", content: step.content });
            messages.push({
              role: "user",
              content: "You described a tool call as prose with a JSON code block. That is not how tools work here. Emit a real `tool_calls` structure on this turn — do not write 'Calling:' or paste JSON in markdown.",
            });
            const retry = await sendChatCompletionWithTools(
              provider, key, model, messages, filteredTools,
              timeoutFor(phase),
              maxTokensForHostedQuestion(cleanQuestion, phase),
              "required",
              emit,
            );
            totalLatency += retry.latencyMs;
            step = retry;
          }

          if (step.toolCalls && step.toolCalls.length > 0) {
            // Record the assistant turn so the next call has the chain.
            messages.push({ role: "assistant", content: step.content, tool_calls: step.toolCalls });
            let allCallsFailed = true;
            let allCallsCached = true;

            // Partition into read-only (safe to parallelise) and mutating
            // (must stay sequential among themselves — side effects order matters).
            const MUTATING = new Set(["kubectl_apply", "kubectl_delete", "kubectl_scale", "kubectl_exec", "ssh_exec"]);
            const readCalls = step.toolCalls.filter(c => !MUTATING.has(c.function.name));
            const mutateCalls = step.toolCalls.filter(c => MUTATING.has(c.function.name));

            // Helper: execute one tool call and return a structured record.
            const execOne = async (call: NonNullable<typeof step.toolCalls>[number]) => {
              const parsedArgs = coerceToolArguments(call.function.arguments);
              const cacheKey = `${call.function.name}|${typeof parsedArgs === "string" ? parsedArgs : JSON.stringify(parsedArgs)}`;
              const cached = callCache.get(cacheKey);
              stepCounter += 1;
              const stepIdNow = stepCounter;
              const callStarted = Date.now();
              const startedAt = new Date().toISOString();
              emit?.({ type: "tool_call_start", name: call.function.name, arguments: parsedArgs, step_id: stepIdNow });

              let resultContent: string;
              let resultIsError: boolean;
              let fromCache = false;

              if (cached) {
                resultContent = cached.content;
                resultIsError = cached.isError;
                fromCache = true;
              } else {
                const result = await executeTool(call.function.name, parsedArgs, ctx.userToken, cleanQuestion, ctx.permissionMode);
                resultIsError = result.client_error || /^\s*\{\s*"error"\s*:/i.test(result.content);
                const isApprovalRequired = /"error"\s*:\s*"approval_required"/i.test(result.content);
                if (isApprovalRequired) {
                  resultIsError = false;
                  try {
                    const parsed = JSON.parse(result.content);
                    emit?.({ type: "approval_blocked", reason: parsed.detail || "Approval required" });
                  } catch {
                    emit?.({ type: "approval_blocked", reason: "Approval required" });
                  }
                }
                resultContent = resultIsError
                  ? `${result.content}\n\nNOTE TO MODEL: this single tool call returned an error. You MUST quote the error verbatim from the JSON above. Do NOT generalise it ('all calls failed', 'API unreachable') unless the error literally says so. Try ONE corrected retry if the cause is fixable (placeholder argument, missing field), otherwise report the verbatim error and stop.`
                  : result.content;
                callCache.set(cacheKey, { content: resultContent, isError: resultIsError });
              }

              emit?.({
                type: "tool_call_end",
                name: call.function.name,
                step_id: stepIdNow,
                result_preview: resultContent.slice(0, 240),
                ok: !resultIsError,
                duration_ms: Date.now() - callStarted,
              });

              return { call, parsedArgs, resultContent, resultIsError, fromCache, stepIdNow, startedAt };
            };

            // Run read-only calls in parallel, then mutating calls sequentially.
            const parallelResults = await Promise.all(readCalls.map(execOne));
            const sequentialResults: Awaited<ReturnType<typeof execOne>>[] = [];
            for (const call of mutateCalls) {
              sequentialResults.push(await execOne(call));
            }
            // Restore original order for the model's message chain.
            const allResults = [...parallelResults, ...sequentialResults].sort(
              (a, b) => a.stepIdNow - b.stepIdNow,
            );

            for (const { call, parsedArgs, resultContent, resultIsError, fromCache, stepIdNow, startedAt } of allResults) {
              if (!resultIsError) allCallsFailed = false;
              if (!fromCache) allCallsCached = false;

              dag.push({
                step_id: stepIdNow,
                step_type: "TOOL",
                tool_name: call.function.name,
                description: `${call.function.name}(...)`,
                depends_on: stepIdNow === 1 ? [] : [stepIdNow - 1],
                idempotency_key: idemKey(call.function.name, parsedArgs),
                status: resultIsError ? "failed" : (fromCache ? "skipped" : "succeeded"),
                started_at: startedAt,
                duration_ms: step.latencyMs,
                result_preview: resultContent.slice(0, 240),
              });
              executedCalls.push({
                name: call.function.name,
                arguments: parsedArgs,
                result_preview: resultContent.slice(0, 240),
              });
              messages.push({
                role: "tool",
                tool_call_id: call.id,
                name: call.function.name,
                content: resultContent,
              });
            }
            // If every call in this round was a cache hit, the model is
            // spinning. Break and force it to answer with what it has.
            if (allCallsCached) {
              messages.push({
                role: "user",
                content: "You are repeating identical tool calls. Stop calling tools and answer the original question using the tool results you already have. If they all failed, explain plainly what failed and why — do not try again.",
              });
            } else if (allCallsFailed) {
              consecutiveAllError += 1;
              if (consecutiveAllError >= 2) {
                // The model is spinning on consistently-failing tool calls.
                // Synthesize a clean final answer from the last result preview
                // and bail out of the loop with iterations < budget so the
                // wisdom line shows real iteration count, not "did not
                // converge".
                const last = executedCalls[executedCalls.length - 1];
                const detail = last?.result_preview ?? "(no details)";
                stepCounter += 1;
                dag.push({
                  step_id: stepCounter,
                  step_type: "LLM",
                  description: "early-exit on consecutive tool failures",
                  depends_on: stepCounter === 1 ? [] : [stepCounter - 1],
                  idempotency_key: `early_${stepCounter}`,
                  status: "succeeded",
                  started_at: new Date().toISOString(),
                  duration_ms: 0,
                });
                if (model !== primary) {
                  await setConnectedAiProviderModel(provider, phase, model);
                }
                return {
                  answer: `Stopped retrying — ${last?.name ?? "the tool"} keeps failing with: ${detail.slice(0, 320)}. Adjust the request (different args, fix the missing resource) and try again.`,
                  provider,
                  label: PROVIDERS[provider].label,
                  model,
                  latency_ms: totalLatency,
                  tool_calls: executedCalls,
                  iterations: iterations + 1,
                  agent: agentProfile.label,
                  dag,
                };
              }
              messages.push({
                role: "user",
                content: "Every tool call in this turn returned an error. Do not retry. Explain plainly to the operator what failed.",
              });
            } else {
              consecutiveAllError = 0;
            }
            continue; // loop — let the model produce the final answer
          }

          // Hallucination / no-engagement guard. The model produced a
          // final answer with ZERO tool calls. If the operator's request
          // needs the cluster (an action or an inspection), a tool-less
          // answer is a fabrication — the model cannot know live state,
          // and "deploy / fix / clean" cannot have happened without a
          // tool call. Push it back to actually engage. Bounded to 3
          // attempts so a provider that genuinely can't emit tool calls
          // still terminates instead of looping forever.
          if (executedCalls.length === 0 && needsClusterTools && forcedToolGatherCount < 3) {
            forcedToolGatherCount += 1;
            messages.push({
              role: "user",
              content:
                "STOP — do not answer yet. You tried to respond to a cluster request without calling a single tool. You CANNOT know live cluster state (pod names, counts, statuses, namespace contents) from memory, and a requested change (deploy / delete / scale / clean / fix) has NOT happened unless a tool performed it. You MUST act now: call kubectl_list / kubectl_get to read real state, or kubectl_apply / manifest_template / kubectl_scale / kubectl_delete to perform the change. Do not produce any final answer until at least one tool has actually run, and then answer strictly from the tool results — never invent pod names or statuses.",
            });
            continue;
          }

          // Final message with no more tool calls.
          const answer = step.content ?? "(No answer produced.)";
          if (model !== primary) {
            await setConnectedAiProviderModel(provider, phase, model);
          }
          stepCounter += 1;
          dag.push({
            step_id: stepCounter,
            step_type: "LLM",
            description: "final assistant message",
            depends_on: stepCounter === 1 ? [] : [stepCounter - 1],
            idempotency_key: `final_${stepCounter}`,
            status: "succeeded",
            started_at: new Date().toISOString(),
            duration_ms: step.latencyMs,
          });
          emit?.({ type: "final", answer, iterations: iterations + 1, latency_ms: totalLatency });
          // Healthy completion closes this provider's circuit breaker.
          try { const { recordProviderResult } = await import("./providerHealth.js"); recordProviderResult(provider, { ok: true, latencyMs: totalLatency }); } catch { /* best-effort */ }
          return {
            answer,
            provider,
            label: PROVIDERS[provider].label,
            model,
            latency_ms: totalLatency,
            tool_calls: executedCalls,
            iterations: iterations + 1,
            agent: agentProfile.label,
            dag,
          };
        }
        // Safety: loop budget exhausted. Synthesize a useful final answer
        // from the executed calls so the operator sees what was attempted
        // and what the most recent finding was, instead of a generic
        // "did not converge" line.
        const lastCall = executedCalls[executedCalls.length - 1];
        const callSummary = executedCalls.length === 0
          ? "no tool calls completed"
          : `${executedCalls.length} call${executedCalls.length === 1 ? "" : "s"} ran (most recent: ${lastCall?.name})`;
        const lastPreview = lastCall ? `: ${lastCall.result_preview.slice(0, 200)}` : "";
        const synthesizedAnswer =
          `I ran ${MAX_TOOL_ITERATIONS} tool-use iterations without reaching a confident answer. ` +
          `${callSummary}${lastPreview}. ` +
          `Most likely cause: the resource name passed to the tool didn't match anything on the cluster. ` +
          `Try restating the request with the exact namespace + resource name, or just ask 'list pods in <namespace>' first so I have real names to work with.`;
        emit?.({ type: "final", answer: synthesizedAnswer, iterations: MAX_TOOL_ITERATIONS, latency_ms: totalLatency });
        return {
          answer: synthesizedAnswer,
          provider,
          label: PROVIDERS[provider].label,
          model,
          latency_ms: totalLatency,
          tool_calls: executedCalls,
          iterations: MAX_TOOL_ITERATIONS,
          agent: agentProfile.label,
          dag,
        };
      } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
        // Trip the circuit breaker so the NEXT request skips this cooling-down
        // provider instantly (zero-interruption failover) instead of paying a
        // full round-trip + timeout to rediscover it's rate-limited.
        try {
          const { recordProviderResult } = await import("./providerHealth.js");
          if (err instanceof ProviderHttpError) {
            recordProviderResult(provider, { ok: false, status: err.status, body: err.body, retryAfterMs: err.retryAfterMs });
          } else {
            recordProviderResult(provider, { ok: false, body: err instanceof Error ? err.message : String(err) });
          }
        } catch { /* breaker best-effort */ }
      }
    }
  }
  if (process.env.AETHER_DEBUG_AI_ROUTING === "1" && errors.length > 0) {
    console.warn("Agentic AI fallback exhausted:", errors.join("; "));
  }
  return null;
}
