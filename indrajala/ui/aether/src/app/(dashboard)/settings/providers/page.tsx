"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plug, Key, Eye, EyeOff, Sparkles, Check, AlertCircle, RefreshCw,
  ChevronUp, ChevronDown, Server, Clock, TrendingUp, Shield, Save,
  CheckCircle2, AlertTriangle, Activity, Zap, LockKeyhole, Brain,
  Globe, Bot, Cpu, Layers, ToggleLeft, ToggleRight, Loader2,
  Plus, Trash2, Link2,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppleSwitch as Switch } from "@/components/aether/apple-switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

// ── BFF response shapes ───────────────────────────────────────────────────────
interface BffProvider {
  provider: string;
  label: string;
  enabled: boolean;
  api_key_set: boolean;
  masked_key: string | null;
  see_model: string;
  predict_model: string;
  heal_model: string;
  model_options: { see: string[]; predict: string[]; heal: string[] };
}

interface CustomProviderStatus {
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

interface ProviderHealthEntry {
  provider: string;
  state: "closed" | "open" | "half_open";
  cooldownMs: number;
  consecutiveFailures: number;
  lastErrorClass?: string;
  ewmaLatencyMs: number;
}
interface ProviderHealth {
  providers: ProviderHealthEntry[];
  healthy: number;
  cooling: number;
  failover_enabled: boolean;
}

// ── Static metadata (icon, colour, placeholder key) per provider ──────────────
const META: Record<string, {
  icon: React.ReactNode;
  color: string;
  placeholder: string;
  docUrl: string;
  description: string;
  needsKey: boolean;
}> = {
  groq: {
    icon: <Zap className="size-5 text-yellow-400" />,
    color: "from-yellow-500/15 to-orange-500/15",
    placeholder: "gsk_...",
    docUrl: "https://console.groq.com/docs",
    description: "Ultra-low latency LPU inference — sub-second triaging loops and rapid tool calls.",
    needsKey: true,
  },
  cerebras: {
    icon: <Cpu className="size-5 text-rose-400" />,
    color: "from-rose-500/15 to-pink-500/15",
    placeholder: "csk-...",
    docUrl: "https://cerebras.ai/docs",
    description: "Wafer-scale inference — fastest tokens-per-second in the market for complex reasoning.",
    needsKey: true,
  },
  sambanova: {
    icon: <Layers className="size-5 text-purple-400" />,
    color: "from-purple-500/15 to-secondary/15",
    placeholder: "sapi_...",
    docUrl: "https://sambanova.ai/docs",
    description: "RDU-accelerated inference — 405B-class models at production latency for deep heal tasks.",
    needsKey: true,
  },
  openai: {
    icon: <Brain className="size-5 text-emerald-400" />,
    color: "from-emerald-500/15 to-green-500/15",
    placeholder: "sk-proj-...",
    docUrl: "https://platform.openai.com/docs",
    description: "Industry-standard GPT models — world-class reasoning, tool-calling, and code generation.",
    needsKey: true,
  },
  anthropic: {
    icon: <Bot className="size-5 text-primary" />,
    color: "from-primary/15 to-primary/15",
    placeholder: "sk-ant-api03-...",
    docUrl: "https://docs.anthropic.com",
    description: "Claude family — elite safety alignment, constitutional AI, and long-context reasoning.",
    needsKey: true,
  },
  google: {
    icon: <Globe className="size-5 text-primary" />,
    color: "from-primary/15 to-secondary/15",
    placeholder: "AIzaSy...",
    docUrl: "https://ai.google.dev/docs",
    description: "Gemini family — 2M context window, multi-modal intelligence, and Google ecosystem integration.",
    needsKey: true,
  },
  huggingface: {
    icon: <Sparkles className="size-5 text-amber-400" />,
    color: "from-amber-500/15 to-yellow-500/15",
    placeholder: "hf_... (FREE token — real FLUX images)",
    docUrl: "https://huggingface.co/settings/tokens",
    description: "Image generation — FLUX.1 & SDXL via a FREE Hugging Face token (no billing). Powers Nārada's photorealistic image creation.",
    needsKey: true,
  },
  openrouter: {
    icon: <Server className="size-5 text-teal-400" />,
    color: "from-teal-500/15 to-primary/15",
    placeholder: "sk-or-v1-...",
    docUrl: "https://openrouter.ai/docs",
    description: "Unified gateway to 300+ models — free tier available. One key, every frontier model.",
    needsKey: true,
  },
  tavily: {
    icon: <Globe className="size-5 text-primary" />,
    color: "from-primary/15 to-primary/15",
    placeholder: "tvly-... (FREE tier — reliable web search)",
    docUrl: "https://app.tavily.com",
    description: "Web search built for AI agents — clean, ranked, citable results. Free tier. Makes Nārada's research efficient and accurate.",
    needsKey: true,
  },
  brave: {
    icon: <Globe className="size-5 text-orange-400" />,
    color: "from-orange-500/15 to-amber-500/15",
    placeholder: "BSA... (FREE tier — independent search index)",
    docUrl: "https://brave.com/search/api",
    description: "Independent web search index — privacy-first, no big-tech gatekeeping. Free tier. Fallback search provider for Nārada.",
    needsKey: true,
  },
  local: {
    icon: <Cpu className="size-5 text-slate-400" />,
    color: "from-slate-500/15 to-zinc-500/15",
    placeholder: "(no key needed for local endpoints)",
    docUrl: "https://ollama.com",
    description: "Self-hosted OpenAI-compatible endpoints — Ollama, vLLM, llama.cpp, LM Studio.",
    needsKey: false,
  },
};

// Ordered list for display — openrouter first so it's always visible
const PROVIDER_ORDER = ["openrouter", "groq", "cerebras", "sambanova", "openai", "anthropic", "google", "huggingface", "tavily", "brave", "local"];

// ── Draft state per provider ──────────────────────────────────────────────────
interface Draft {
  newKey: string;         // empty = don't change stored key
  see: string;
  predict: string;
  heal: string;
  saving: boolean;
  testing: boolean;
  testResult: "idle" | "ok" | "fail";
}

function getToken() {
  return typeof window !== "undefined" ? (window.localStorage.getItem("aether.token") ?? "") : "";
}

function authHeaders(): Record<string, string> {
  const t = getToken();
  return t ? { Authorization: `Bearer ${t}`, "Content-Type": "application/json" }
           : { "Content-Type": "application/json" };
}

// ── Static provider catalog (mirrors BFF PROVIDER_CATALOG) ───────────────────
interface CatalogEntry { catalogId: string; label: string; endpoint: string; keyPlaceholder: string; needsCustomUrl: boolean; models: string[] }
const CATALOG: CatalogEntry[] = [
  { catalogId: "openai",      label: "OpenAI",           endpoint: "https://api.openai.com/v1/chat/completions",
    keyPlaceholder: "sk-proj-...",    needsCustomUrl: false,
    models: ["gpt-4o","gpt-4o-mini","gpt-4.1","gpt-4.1-mini","o3","o4-mini","gpt-3.5-turbo"] },
  { catalogId: "google",      label: "Google Gemini",    endpoint: "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    keyPlaceholder: "AIzaSy...",      needsCustomUrl: false,
    models: ["gemini-2.5-pro","gemini-2.5-flash","gemini-2.0-flash","gemini-1.5-pro","gemini-1.5-flash"] },
  { catalogId: "huggingface", label: "Hugging Face (Images)", endpoint: "https://router.huggingface.co/hf-inference",
    keyPlaceholder: "hf_... (FREE token — real FLUX images)", needsCustomUrl: false,
    models: ["black-forest-labs/FLUX.1-schnell","stabilityai/stable-diffusion-xl-base-1.0"] },
  { catalogId: "groq",        label: "Groq",             endpoint: "https://api.groq.com/openai/v1/chat/completions",
    keyPlaceholder: "gsk_...",        needsCustomUrl: false,
    models: ["openai/gpt-oss-120b","llama-3.3-70b-versatile","llama-3.1-8b-instant","qwen/qwen3-32b","mistral-saba-24b"] },
  { catalogId: "cerebras",    label: "Cerebras",         endpoint: "https://api.cerebras.ai/v1/chat/completions",
    keyPlaceholder: "csk-...",        needsCustomUrl: false,
    models: ["gpt-oss-120b","zai-glm-4.7","qwen-3-235b-a22b-instruct-2507","llama3.1-8b"] },
  { catalogId: "sambanova",   label: "SambaNova",        endpoint: "https://api.sambanova.ai/v1/chat/completions",
    keyPlaceholder: "sapi_...",       needsCustomUrl: false,
    models: ["gpt-oss-120b","DeepSeek-V3.1","Meta-Llama-3.3-70B-Instruct","Llama-4-Maverick-17B-128E-Instruct"] },
  { catalogId: "openrouter",  label: "OpenRouter",       endpoint: "https://openrouter.ai/api/v1/chat/completions",
    keyPlaceholder: "sk-or-v1-...",   needsCustomUrl: false,
    models: ["deepseek/deepseek-r1","thudm/glm-4-5-air:free","anthropic/claude-opus-4","openai/gpt-4o","google/gemini-2.5-pro","meta-llama/llama-3.3-70b-instruct:free"] },
  { catalogId: "together",    label: "Together AI",      endpoint: "https://api.together.xyz/v1/chat/completions",
    keyPlaceholder: "...",            needsCustomUrl: false,
    models: ["meta-llama/Llama-3.3-70B-Instruct-Turbo","deepseek-ai/DeepSeek-R1","Qwen/Qwen2.5-72B-Instruct-Turbo","mistralai/Mixtral-8x22B-Instruct-v0.1"] },
  { catalogId: "fireworks",   label: "Fireworks AI",     endpoint: "https://api.fireworks.ai/inference/v1/chat/completions",
    keyPlaceholder: "fw_...",         needsCustomUrl: false,
    models: ["accounts/fireworks/models/llama-v3p3-70b-instruct","accounts/fireworks/models/deepseek-r1","accounts/fireworks/models/qwen2p5-72b-instruct"] },
  { catalogId: "mistral",     label: "Mistral AI",       endpoint: "https://api.mistral.ai/v1/chat/completions",
    keyPlaceholder: "...",            needsCustomUrl: false,
    models: ["mistral-large-latest","mistral-small-latest","codestral-latest","open-mistral-nemo","open-mixtral-8x22b"] },
  { catalogId: "perplexity",  label: "Perplexity AI",    endpoint: "https://api.perplexity.ai/chat/completions",
    keyPlaceholder: "pplx-...",       needsCustomUrl: false,
    models: ["sonar-pro","sonar","sonar-reasoning-pro","sonar-reasoning"] },
  { catalogId: "deepseek",    label: "DeepSeek",         endpoint: "https://api.deepseek.com/v1/chat/completions",
    keyPlaceholder: "sk-...",         needsCustomUrl: false,
    models: ["deepseek-chat","deepseek-reasoner","deepseek-coder"] },
  { catalogId: "xai",         label: "xAI (Grok)",       endpoint: "https://api.x.ai/v1/chat/completions",
    keyPlaceholder: "xai-...",        needsCustomUrl: false,
    models: ["grok-3","grok-3-mini","grok-2-1212","grok-beta"] },
  { catalogId: "cohere",      label: "Cohere",           endpoint: "https://api.cohere.ai/compatibility/v1/chat/completions",
    keyPlaceholder: "...",            needsCustomUrl: false,
    models: ["command-r-plus-08-2024","command-r-08-2024","command-r7b-12-2024"] },
  { catalogId: "azure-openai",label: "Azure OpenAI",     endpoint: "",
    keyPlaceholder: "your-azure-key", needsCustomUrl: true,
    models: ["gpt-4o","gpt-4o-mini","gpt-4-turbo","gpt-35-turbo"] },
  { catalogId: "ollama",      label: "Ollama (local)",   endpoint: "http://localhost:11434/v1/chat/completions",
    keyPlaceholder: "(no key needed)",needsCustomUrl: false,
    models: ["llama3.1:70b","llama3.1:8b","mistral:7b","codellama:34b","phi3:14b","qwen2.5:72b","gemma2:27b"] },
  { catalogId: "lmstudio",    label: "LM Studio",        endpoint: "http://localhost:1234/v1/chat/completions",
    keyPlaceholder: "(no key needed)",needsCustomUrl: false,
    models: [] },
  { catalogId: "vllm",        label: "vLLM (self-hosted)",endpoint: "http://localhost:8000/v1/chat/completions",
    keyPlaceholder: "(usually none)", needsCustomUrl: true,
    models: [] },
  { catalogId: "custom",      label: "Custom endpoint",  endpoint: "",
    keyPlaceholder: "...",            needsCustomUrl: true,
    models: [] },
];

// ── New Custom Provider form state ────────────────────────────────────────────
interface NewCustomForm {
  catalogId: string;
  id: string;
  label: string;
  endpoint: string;
  apiKey: string;
  model: string;
  saving: boolean;
  testing: boolean;
}

const OPENAI_CAT = { catalogId: "openai", label: "OpenAI", endpoint: "https://api.openai.com/v1/chat/completions", models: ["gpt-4o"] };
const EMPTY_FORM: NewCustomForm = { catalogId: "openai", id: "", label: OPENAI_CAT.label, endpoint: OPENAI_CAT.endpoint, apiKey: "", model: OPENAI_CAT.models[0] ?? "", saving: false, testing: false };

function slugify(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
}

function nextInstanceId(catalogId: string, existing: CustomProviderStatus[]): string {
  const base = slugify(catalogId);
  const taken = new Set(existing.map((c) => c.id));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) {
    const candidate = `${base}-${i}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now()}`;
}

export default function ProvidersPage() {
  const queryClient = useQueryClient();
  const [showKeys, setShowKeys] = React.useState<Record<string, boolean>>({});
  const [drafts, setDrafts] = React.useState<Record<string, Draft>>({});
  const [fallbackChain, setFallbackChain] = React.useState<string[]>(PROVIDER_ORDER);
  const [customForm, setCustomForm] = React.useState<NewCustomForm>(EMPTY_FORM);

  // ── Fetch live BFF provider status ──────────────────────────────────────────
  const { data: providers = [], isLoading } = useQuery<BffProvider[]>({
    queryKey: ["ai-providers"],
    queryFn: async () => {
      const res = await fetch("/api/v1/ai-engine/providers", { headers: authHeaders() });
      if (!res.ok) return [];
      return res.json() as Promise<BffProvider[]>;
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  // ── Fetch custom providers ───────────────────────────────────────────────────
  const { data: customProviders = [] } = useQuery<CustomProviderStatus[]>({
    queryKey: ["ai-custom-providers"],
    queryFn: async () => {
      const res = await fetch("/api/v1/ai-engine/custom-providers", { headers: authHeaders() });
      if (!res.ok) return [];
      return res.json() as Promise<CustomProviderStatus[]>;
    },
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  // Live runtime failover health — the circuit-breaker snapshot. Polls so the
  // operator SEES routing auto-avoid a rate-limited provider in real time.
  const { data: health } = useQuery<ProviderHealth>({
    queryKey: ["ai-provider-health"],
    queryFn: async () => {
      const res = await fetch("/api/v1/ai/provider-health", { headers: authHeaders() });
      if (!res.ok) return { providers: [], healthy: 0, cooling: 0, failover_enabled: true };
      return res.json() as Promise<ProviderHealth>;
    },
    refetchInterval: 5_000,
    staleTime: 2_000,
  });
  const healthByProvider = React.useMemo(() => {
    const m: Record<string, ProviderHealthEntry> = {};
    for (const p of health?.providers ?? []) m[p.provider] = p;
    return m;
  }, [health]);

  // Initialise drafts whenever BFF data arrives
  React.useEffect(() => {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const p of providers) {
        if (!next[p.provider]) {
          next[p.provider] = {
            newKey: "",
            see: p.see_model,
            predict: p.predict_model,
            heal: p.heal_model,
            saving: false,
            testing: false,
            testResult: "idle",
          };
        }
      }
      return next;
    });
    // Sync fallback chain order to match loaded providers
    setFallbackChain(PROVIDER_ORDER);
  }, [providers]);

  // Sync BFF provider enabled state → localStorage so Narada can read it
  React.useEffect(() => {
    if (!providers.length) return;
    try {
      const enabledMap: Record<string, boolean> = {};
      for (const p of providers) {
        enabledMap[p.provider] = p.enabled && (p.api_key_set || p.provider === "local");
      }
      localStorage.setItem("aether.providers.enabled", JSON.stringify(enabledMap));
    } catch { /* ignore */ }
  }, [providers]);

  // ── Toggle provider enabled (requires key to already be set) ────────────────
  const toggleEnabled = async (pid: string, bff: BffProvider) => {
    if (!bff.api_key_set && pid !== "local") {
      toast.warning("Save an API key first before enabling this provider.");
      return;
    }
    try {
      const res = await fetch(`/api/v1/ai-engine/providers/${pid}/enabled`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ enabled: !bff.enabled }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      queryClient.invalidateQueries({ queryKey: ["ai-providers"] });
      toast.success(`${bff.label} ${!bff.enabled ? "enabled" : "disabled"}`);
    } catch (e) {
      toast.error(`Toggle failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ── Save key + models for one provider ──────────────────────────────────────
  const saveProvider = async (pid: string, bff?: BffProvider) => {
    const d = drafts[pid];
    const displayLabel = bff?.label ?? META[pid]?.description?.split("—")[0]?.trim() ?? pid;
    if (!d && !drafts[pid]) setDrafts((prev) => ({ ...prev, [pid]: { newKey: "", see: "", predict: "", heal: "", saving: false, testing: false, testResult: "idle" } }));
    const draft = drafts[pid] ?? { newKey: "", see: "", predict: "", heal: "", saving: false, testing: false, testResult: "idle" as const };
    setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], saving: true } }));
    try {
      // 1. Save API key (only if a new one was typed)
      if (draft.newKey.trim()) {
        const res = await fetch(`/api/v1/ai-engine/providers/${pid}/key`, {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ api_key: draft.newKey.trim(), enabled: true }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({})) as Record<string, unknown>;
          throw new Error(String(body.error ?? `HTTP ${res.status}`));
        }
      }
      // 2. Save model selections for see / predict / heal
      const modelSaves = (["see", "predict", "heal"] as const).map((phase) => {
        const model = draft[phase];
        if (!model) return Promise.resolve();
        return fetch("/api/v1/ai-engine/config/platform-model", {
          method: "POST",
          headers: authHeaders(),
          body: JSON.stringify({ provider: pid, phase, model }),
        });
      });
      await Promise.all(modelSaves);

      setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], newKey: "", saving: false } }));
      queryClient.invalidateQueries({ queryKey: ["ai-providers"] });
      toast.success(`${displayLabel} configuration saved`, {
        description: draft.newKey.trim() ? "API key stored securely." : "Model selections updated.",
      });
    } catch (e) {
      setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], saving: false } }));
      toast.error(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  // ── Test provider live connection ────────────────────────────────────────────
  const testProvider = async (pid: string, bff?: BffProvider) => {
    const d = drafts[pid];
    const displayLabel = bff?.label ?? META[pid]?.description?.split("—")[0]?.trim() ?? pid;

    // Save key first if a new one was typed
    if (d?.newKey.trim()) {
      await saveProvider(pid, bff);
    }

    setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], testing: true, testResult: "idle" } }));
    try {
      const res = await fetch(`/api/v1/ai-engine/providers/${pid}/test`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ phase: "see" }),
      });
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (res.ok && body.ok) {
        setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], testing: false, testResult: "ok" } }));
        toast.success(`${displayLabel} verified`, {
          description: `Model: ${body.model ?? "?"} · ${body.latency_ms ?? "?"}ms`,
        });
      } else {
        throw new Error(String(body.error ?? `HTTP ${res.status}`));
      }
    } catch (e) {
      setDrafts((prev) => ({ ...prev, [pid]: { ...prev[pid], testing: false, testResult: "fail" } }));
      toast.error("Connection failed", { description: e instanceof Error ? e.message : String(e) });
    }
  };

  const updateDraft = (pid: string, patch: Partial<Draft>) => {
    setDrafts((prev) => ({ ...prev, [pid]: { ...(prev[pid] ?? {} as Draft), ...patch } }));
  };

  // ── Custom provider CRUD ──────────────────────────────────────────────────
  const saveCustomProvider = async () => {
    setCustomForm((f) => ({ ...f, saving: true }));
    try {
      const id = customForm.id || nextInstanceId(customForm.catalogId, customProviders);
      const res = await fetch("/api/v1/ai-engine/custom-providers", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          id,
          label: customForm.label || (CATALOG.find((c) => c.catalogId === customForm.catalogId)?.label ?? customForm.catalogId),
          endpoint: customForm.endpoint,
          apiKey: customForm.apiKey || undefined,
          model: customForm.model,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as Record<string, unknown>;
        throw new Error(String(body.error ?? `HTTP ${res.status}`));
      }
      queryClient.invalidateQueries({ queryKey: ["ai-custom-providers"] });
      setCustomForm(EMPTY_FORM);
      toast.success("Custom provider saved");
    } catch (e) {
      toast.error(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setCustomForm((f) => ({ ...f, saving: false }));
    }
  };

  const deleteCustom = async (id: string, label: string) => {
    try {
      const res = await fetch(`/api/v1/ai-engine/custom-providers/${id}`, { method: "DELETE", headers: authHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      queryClient.invalidateQueries({ queryKey: ["ai-custom-providers"] });
      toast.success(`${label} removed`);
    } catch (e) {
      toast.error(`Delete failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const toggleCustom = async (cp: CustomProviderStatus) => {
    try {
      const res = await fetch(`/api/v1/ai-engine/custom-providers/${cp.id}/enabled`, {
        method: "PATCH",
        headers: authHeaders(),
        body: JSON.stringify({ enabled: !cp.enabled }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      queryClient.invalidateQueries({ queryKey: ["ai-custom-providers"] });
      toast.success(`${cp.label} ${!cp.enabled ? "enabled" : "disabled"}`);
    } catch (e) {
      toast.error(`Toggle failed: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const testCustom = async (cp: CustomProviderStatus) => {
    setCustomForm((f) => ({ ...f, testing: true, testResult: "idle" }));
    try {
      const res = await fetch(`/api/v1/ai-engine/custom-providers/${cp.id}/test`, {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({ phase: "see" }),
      });
      const body = await res.json().catch(() => ({})) as Record<string, unknown>;
      if (res.ok && body.ok) {
        toast.success(`${cp.label} verified`, { description: `Model: ${body.model ?? "?"} · ${body.latency_ms ?? "?"}ms` });
      } else {
        throw new Error(String(body.error ?? `HTTP ${res.status}`));
      }
    } catch (e) {
      toast.error("Connection failed", { description: e instanceof Error ? e.message : String(e) });
    } finally {
      setCustomForm((f) => ({ ...f, testing: false }));
    }
  };

  const movePriority = (pid: string, dir: "up" | "down") => {
    setFallbackChain((prev) => {
      const arr = [...prev];
      const i = arr.indexOf(pid);
      if (dir === "up" && i > 0) [arr[i - 1], arr[i]] = [arr[i], arr[i - 1]];
      if (dir === "down" && i < arr.length - 1) [arr[i + 1], arr[i]] = [arr[i], arr[i + 1]];
      return arr;
    });
  };

  // Map providers by id for quick lookup
  const providerMap = React.useMemo(() => {
    const m: Record<string, BffProvider> = {};
    for (const p of providers) m[p.provider] = p;
    return m;
  }, [providers]);

  const activeCount = providers.filter((p) => p.enabled && p.api_key_set).length + customProviders.filter((c) => c.enabled).length;
  const keySetCount = providers.filter((p) => p.api_key_set).length + customProviders.filter((c) => c.api_key_set).length;
  const totalModels = providers.reduce((n, p) => {
    const opts = p.model_options;
    return n + new Set([...(opts?.see ?? []), ...(opts?.predict ?? []), ...(opts?.heal ?? [])]).size;
  }, 0);

  if (isLoading) {
    return (
      <div className="space-y-6">
        <PageHeader title="AI Neural Providers" description="Configure API keys and model phases for Nārada orchestration." icon={Plug} />
        <div className="px-4 lg:px-6 grid gap-4 md:grid-cols-2">
          {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-52" />)}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Neural Providers"
        description="Configure API keys, select models per intelligence phase, and manage the Nārada fallback chain."
        icon={Plug}
      />

      {/* Quick links */}
      <div className="px-4 lg:px-6 flex flex-col gap-2">
        <a href="/settings/integrations" className="flex items-center gap-3 rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 hover:bg-primary/10 transition-colors">
          <Link2 className="size-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">External Integrations</p>
            <p className="text-xs text-muted-foreground">Connect Notion, GitHub, Slack, Linear, Figma, Jira, Airtable and more for agentic tool use.</p>
          </div>
          <span className="text-xs text-primary font-medium shrink-0">Configure →</span>
        </a>
        <a href="/settings/reports" className="flex items-center gap-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-3 hover:bg-emerald-500/10 transition-colors">
          <Brain className="size-4 text-emerald-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">Reports & Export</p>
            <p className="text-xs text-muted-foreground">Download PDF/Excel/HTML reports, configure SMTP delivery, and send incident alerts.</p>
          </div>
          <span className="text-xs text-emerald-400 font-medium shrink-0">Configure →</span>
        </a>
        <a href="/settings/billing" className="flex items-center gap-3 rounded-xl border border-amber-500/20 bg-amber-500/5 px-4 py-3 hover:bg-amber-500/10 transition-colors">
          <Server className="size-4 text-amber-400 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-foreground">Cloud Billing</p>
            <p className="text-xs text-muted-foreground">Connect AWS / GCP / Azure billing so Nārada layers real $/month cost intelligence + budget alerts.</p>
          </div>
          <span className="text-xs text-amber-400 font-medium shrink-0">Configure →</span>
        </a>
      </div>

      <div className="px-4 lg:px-6 space-y-6">
        {/* Stats row */}
        <div className="grid grid-cols-3 gap-4">
          <Card className="border-primary/10 bg-gradient-to-br from-primary/5 to-primary/0">
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Active providers</p>
                  <p className="text-2xl font-bold mt-0.5">{activeCount}</p>
                </div>
                <Activity className="size-7 text-primary/30" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-green-500/10 bg-gradient-to-br from-green-500/5 to-green-500/0">
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Keys stored</p>
                  <p className="text-2xl font-bold mt-0.5 text-green-600">{keySetCount}</p>
                </div>
                <CheckCircle2 className="size-7 text-green-500/30" />
              </div>
            </CardContent>
          </Card>
          <Card className="border-primary/10 bg-gradient-to-br from-primary/5 to-primary/0">
            <CardContent className="pt-5 pb-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground">Total models</p>
                  <p className="text-2xl font-bold mt-0.5">{totalModels}</p>
                </div>
                <Sparkles className="size-7 text-primary/30" />
              </div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="providers" className="space-y-4">
          <TabsList>
            <TabsTrigger value="providers"><Plug className="size-3.5 mr-1.5" />Providers</TabsTrigger>
            <TabsTrigger value="models"><Server className="size-3.5 mr-1.5" />Model Phases</TabsTrigger>
            <TabsTrigger value="priority"><Zap className="size-3.5 mr-1.5" />Fallback Chain</TabsTrigger>
            <TabsTrigger value="custom"><Link2 className="size-3.5 mr-1.5" />Custom{customProviders.length > 0 && <span className="ml-1 rounded-full bg-primary/20 px-1.5 text-[9px] font-bold">{customProviders.length}</span>}</TabsTrigger>
            <TabsTrigger value="security"><Shield className="size-3.5 mr-1.5" />Security</TabsTrigger>
          </TabsList>

          {/* ── Providers Tab ─────────────────────────────────────────────────── */}
          <TabsContent value="providers" className="mt-0 space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <AnimatePresence>
                {PROVIDER_ORDER.map((pid) => {
                  const bff = providerMap[pid];
                  const meta = META[pid];
                  if (!meta) return null;
                  const d = drafts[pid];
                  const isActive = bff?.enabled && (bff?.api_key_set || pid === "local");
                  const keySet = bff?.api_key_set || pid === "local";
                  const showKey = showKeys[pid] ?? false;
                  const testResult = d?.testResult ?? "idle";
                  const opts = bff?.model_options ?? { see: [], predict: [], heal: [] };

                  return (
                    <motion.div
                      key={pid}
                      layout
                      initial={{ opacity: 0, y: 16 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -16 }}
                      transition={{ duration: 0.18 }}
                    >
                      <Card className={`transition-all duration-200 ${isActive ? "border-primary/40 shadow-lg shadow-primary/10" : "border-border/60"} bg-gradient-to-br ${meta.color}`}>
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div className="p-1.5 rounded-lg bg-background/60">{meta.icon}</div>
                              <div>
                                <CardTitle className="text-sm font-semibold">{bff?.label ?? (META[pid] ? (pid === "openrouter" ? "OpenRouter" : pid.charAt(0).toUpperCase() + pid.slice(1)) : pid)}</CardTitle>
                                <div className="flex gap-1 mt-0.5 flex-wrap">
                                  {isActive && <Badge variant="outline" className="text-[9px] border-primary/20 bg-primary/5 text-primary px-1.5 py-0">Active</Badge>}
                                  {keySet && !isActive && <Badge variant="outline" className="text-[9px] px-1.5 py-0">Key stored</Badge>}
                                  {!keySet && pid !== "local" && <Badge variant="outline" className="text-[9px] border-amber-400/40 bg-amber-400/10 text-amber-600 dark:text-amber-400 px-1.5 py-0">Add key to activate</Badge>}
                                  {testResult === "ok" && <Badge variant="outline" className="text-[9px] border-green-500/30 bg-green-500/10 text-green-600 px-1.5 py-0"><Check className="size-2.5 mr-0.5" />Verified</Badge>}
                                </div>
                              </div>
                            </div>
                            <Switch
                              checked={isActive}
                              onCheckedChange={() => { if (bff) toggleEnabled(pid, bff); }}
                              aria-label={`Enable ${pid}`}
                            />
                          </div>
                          <CardDescription className="text-[11px] mt-1 leading-relaxed">{meta.description}</CardDescription>
                        </CardHeader>

                        <CardContent className="space-y-3 pt-0">
                          {/* API Key */}
                          {meta.needsKey && (
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-medium flex items-center gap-1">
                                  <Key className="size-3" />
                                  API Key
                                  {keySet && <span className="text-[9px] text-muted-foreground ml-1">(stored — enter new to rotate)</span>}
                                </Label>
                                <button
                                  type="button"
                                  onClick={() => setShowKeys((p) => ({ ...p, [pid]: !showKey }))}
                                  className="text-muted-foreground hover:text-foreground"
                                >
                                  {showKey ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                                </button>
                              </div>
                              <Input
                                type={showKey ? "text" : "password"}
                                placeholder={keySet ? "••••••••••••••••••••••••" : meta.placeholder}
                                value={d?.newKey ?? ""}
                                onChange={(e) => updateDraft(pid, { newKey: e.target.value, testResult: "idle" })}
                                className="font-mono text-xs h-8"
                              />
                            </div>
                          )}

                          {/* Model selectors — see / predict / heal */}
                          {(opts.see.length > 0 || opts.predict.length > 0 || opts.heal.length > 0) && (
                            <div className="grid grid-cols-3 gap-2">
                              {(["see", "predict", "heal"] as const).map((phase) => {
                                const phaseOpts = opts[phase] ?? [];
                                const currentVal = d?.[phase] ?? bff?.[`${phase}_model` as "see_model" | "predict_model" | "heal_model"] ?? "";
                                const phaseLabel = phase === "see" ? "See" : phase === "predict" ? "Predict" : "Heal";
                                if (phaseOpts.length === 0) return null;
                                return (
                                  <div key={phase} className="space-y-1">
                                    <Label className="text-[10px] text-muted-foreground uppercase tracking-wider">{phaseLabel}</Label>
                                    <select
                                      value={currentVal}
                                      onChange={(e) => updateDraft(pid, { [phase]: e.target.value } as Partial<Draft>)}
                                      className="w-full rounded border border-input bg-background/80 px-2 py-1 text-[10px] leading-tight"
                                    >
                                      {phaseOpts.map((m) => (
                                        <option key={m} value={m}>{m}</option>
                                      ))}
                                    </select>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {/* Actions */}
                          <div className="flex items-center justify-between pt-1 border-t border-border/40">
                            <div className="text-[10px]">
                              {testResult === "fail" && (
                                <span className="flex items-center gap-1 text-red-500">
                                  <AlertCircle className="size-3" /> Connection failed
                                </span>
                              )}
                            </div>
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={(!d?.newKey && !keySet) || d?.testing}
                                onClick={() => testProvider(pid, bff)}
                                className="h-7 text-[11px]"
                              >
                                {d?.testing ? <Loader2 className="size-3 mr-1 animate-spin" /> : <Sparkles className="size-3 mr-1" />}
                                Test
                              </Button>
                              <Button
                                size="sm"
                                disabled={(!d?.newKey?.trim() && pid !== "local") || d?.saving}
                                onClick={() => saveProvider(pid, bff)}
                                className="h-7 text-[11px]"
                              >
                                {d?.saving ? <Loader2 className="size-3 mr-1 animate-spin" /> : <Save className="size-3 mr-1" />}
                                Save
                              </Button>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </TabsContent>

          {/* ── Model Phases Tab ────────────────────────────────────────────── */}
          <TabsContent value="models" className="mt-0">
            <div className="grid gap-4">
              {(["see", "predict", "heal"] as const).map((phase) => {
                const info = {
                  see: { title: "See Phase", desc: "Context awareness — observes cluster state, reads events, surfaces insights.", icon: <Eye className="size-4 text-purple-500" /> },
                  predict: { title: "Predict Phase", desc: "Forecasting — root-cause analysis, risk scoring, trend detection.", icon: <TrendingUp className="size-4 text-amber-500" /> },
                  heal: { title: "Heal Phase", desc: "Auto-remediation — generates manifests, executes rollbacks, self-heals.", icon: <Zap className="size-4 text-red-500" /> },
                }[phase];
                const activeProviders = providers.filter((p) => p.enabled && p.api_key_set && (p.model_options?.[phase]?.length ?? 0) > 0);
                return (
                  <Card key={phase}>
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        {info.icon}
                        <div>
                          <CardTitle className="text-sm">{info.title}</CardTitle>
                          <CardDescription className="text-xs">{info.desc}</CardDescription>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      {activeProviders.length === 0 ? (
                        <p className="text-xs text-muted-foreground">No active providers. Enable at least one provider on the Providers tab.</p>
                      ) : (
                        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                          {activeProviders.map((bff) => {
                            const opts = bff.model_options?.[phase] ?? [];
                            const d = drafts[bff.provider];
                            const currentVal = d?.[phase] ?? bff[`${phase}_model` as "see_model" | "predict_model" | "heal_model"] ?? "";
                            return (
                              <div key={bff.provider} className="space-y-1.5">
                                <Label className="text-xs flex items-center gap-1.5">
                                  {META[bff.provider]?.icon}
                                  {bff.label}
                                </Label>
                                <select
                                  value={currentVal}
                                  onChange={async (e) => {
                                    updateDraft(bff.provider, { [phase]: e.target.value } as Partial<Draft>);
                                    await fetch("/api/v1/ai-engine/config/platform-model", {
                                      method: "POST",
                                      headers: authHeaders(),
                                      body: JSON.stringify({ provider: bff.provider, phase, model: e.target.value }),
                                    });
                                    queryClient.invalidateQueries({ queryKey: ["ai-providers"] });
                                  }}
                                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                                >
                                  {opts.map((m) => <option key={m} value={m}>{m}</option>)}
                                </select>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          {/* ── Fallback Chain Tab ──────────────────────────────────────────── */}
          <TabsContent value="priority" className="mt-0">
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm">Nārada Fallback Priority Chain</CardTitle>
                    <CardDescription className="text-xs">
                      Nārada auto-routes to the next provider when the current one fails, rate-limits, or times out. Drag to reorder — only active providers are used at runtime.
                    </CardDescription>
                  </div>
                  {/* Live circuit-breaker status — proves zero-interruption failover */}
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="relative flex size-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-60" />
                      <span className="relative inline-flex size-2 rounded-full bg-green-500" />
                    </span>
                    <span className="text-[10px] font-medium text-muted-foreground">
                      {health?.cooling ? `${health.cooling} cooling · auto-rerouted` : "All providers healthy · failover armed"}
                    </span>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {fallbackChain.map((pid, index) => {
                    const bff = providerMap[pid];
                    const meta = META[pid];
                    if (!meta) return null;
                    const isActive = bff?.enabled && (bff?.api_key_set || pid === "local");
                    const hp = healthByProvider[pid];
                    const cooling = hp?.state === "open";
                    return (
                      <motion.div
                        key={pid}
                        layout
                        className={`flex items-center justify-between px-4 py-3 rounded-lg border transition-all ${cooling ? "bg-amber-500/5 border-amber-500/30" : isActive ? "bg-muted/40 border-primary/20" : "bg-muted/10 opacity-40"}`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-primary w-6 text-sm">{index + 1}.</span>
                          <div className="p-1 rounded bg-background/40">{meta.icon}</div>
                          <span className="text-sm font-medium">{bff?.label ?? pid}</span>
                          <Badge variant={isActive ? "default" : "secondary"} className="text-[9px]">
                            {isActive ? "Active" : bff?.api_key_set ? "Disabled" : "No key"}
                          </Badge>
                          {/* Live runtime health from the circuit breaker */}
                          {cooling ? (
                            <Badge className="text-[9px] bg-amber-500/15 text-amber-600 border-amber-500/30">
                              Cooling {Math.ceil((hp?.cooldownMs ?? 0) / 1000)}s{hp?.lastErrorClass ? ` · ${hp.lastErrorClass}` : ""}
                            </Badge>
                          ) : hp && hp.ewmaLatencyMs > 0 ? (
                            <Badge variant="outline" className="text-[9px] text-green-600 border-green-500/30">
                              {Math.round(hp.ewmaLatencyMs)}ms
                            </Badge>
                          ) : null}
                        </div>
                        <div className="flex gap-1">
                          <Button variant="ghost" size="icon" className="size-6" disabled={index === 0} onClick={() => movePriority(pid, "up")}>
                            <ChevronUp className="size-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="size-6" disabled={index === fallbackChain.length - 1} onClick={() => movePriority(pid, "down")}>
                            <ChevronDown className="size-4" />
                          </Button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── Custom Providers Tab ────────────────────────────────────────── */}
          <TabsContent value="custom" className="mt-0 space-y-4">
            {/* Add new custom provider form */}
            <Card>
              <CardHeader>
                <CardTitle className="text-sm flex items-center gap-2"><Plus className="size-4" />Add Provider</CardTitle>
                <CardDescription className="text-xs">
                  Pick any provider from the catalog — endpoint URL auto-fills. Add the same provider multiple times with different API keys. All connected providers are used automatically in Nārada&apos;s fallback chain.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {/* Step 1: pick from catalog → auto-fills URL + models */}
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Provider platform</Label>
                  <select
                    value={customForm.catalogId}
                    onChange={(e) => {
                      const cat = CATALOG.find((c) => c.catalogId === e.target.value) ?? CATALOG[CATALOG.length - 1]!;
                      const autoId = nextInstanceId(cat.catalogId, customProviders);
                      const autoLabel = cat.label;
                      setCustomForm((f) => ({
                        ...f,
                        catalogId: cat.catalogId,
                        endpoint: cat.needsCustomUrl ? f.endpoint : cat.endpoint,
                        id: autoId,
                        label: autoLabel,
                        model: cat.models[0] ?? f.model,
                      }));
                    }}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                  >
                    {CATALOG.map((c) => <option key={c.catalogId} value={c.catalogId}>{c.label}</option>)}
                  </select>
                </div>

                {/* Step 2: label (editable) + ID (auto-slug) */}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Display name</Label>
                    <Input
                      placeholder="e.g. Work OpenAI"
                      value={customForm.label}
                      onChange={(e) => setCustomForm((f) => ({ ...f, label: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Instance ID (auto)</Label>
                    <Input
                      value={customForm.id}
                      onChange={(e) => setCustomForm((f) => ({ ...f, id: slugify(e.target.value) }))}
                      className="h-8 text-xs font-mono opacity-70"
                    />
                  </div>
                </div>

                {/* Step 3: endpoint (editable for custom/azure) */}
                {(() => {
                  const cat = CATALOG.find((c) => c.catalogId === customForm.catalogId);
                  return (
                    <div className="space-y-1">
                      <Label className="text-xs">
                        Endpoint URL
                        {!cat?.needsCustomUrl && <span className="ml-1.5 text-[10px] text-green-600 font-normal">✓ auto-filled</span>}
                      </Label>
                      <Input
                        placeholder="https://…/v1/chat/completions"
                        value={customForm.endpoint}
                        onChange={(e) => setCustomForm((f) => ({ ...f, endpoint: e.target.value }))}
                        className={`h-8 text-xs font-mono ${!cat?.needsCustomUrl ? "opacity-70" : ""}`}
                      />
                    </div>
                  );
                })()}

                {/* Step 4: API key */}
                <div className="space-y-1">
                  <Label className="text-xs">
                    API key
                    {(() => {
                      const cat = CATALOG.find((c) => c.catalogId === customForm.catalogId);
                      return cat?.keyPlaceholder.startsWith("(") ? <span className="ml-1.5 text-[10px] text-muted-foreground">{cat.keyPlaceholder}</span> : null;
                    })()}
                  </Label>
                  <Input
                    type="password"
                    placeholder={CATALOG.find((c) => c.catalogId === customForm.catalogId)?.keyPlaceholder ?? "sk-..."}
                    value={customForm.apiKey}
                    onChange={(e) => setCustomForm((f) => ({ ...f, apiKey: e.target.value }))}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                {/* Step 5: Model — dropdown if catalog has models, else text input */}
                {(() => {
                  const catalogModels = CATALOG.find((c) => c.catalogId === customForm.catalogId)?.models ?? [];
                  return (
                    <div className="space-y-1">
                      <Label className="text-xs">Model <span className="text-muted-foreground text-[10px]">(used for See · Predict · Heal)</span></Label>
                      {catalogModels.length > 0 ? (
                        <select
                          value={customForm.model}
                          onChange={(e) => setCustomForm((f) => ({ ...f, model: e.target.value }))}
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono"
                        >
                          {catalogModels.map((m) => <option key={m} value={m}>{m}</option>)}
                        </select>
                      ) : (
                        <Input
                          placeholder="model-name"
                          value={customForm.model}
                          onChange={(e) => setCustomForm((f) => ({ ...f, model: e.target.value }))}
                          className="h-8 text-xs font-mono"
                        />
                      )}
                    </div>
                  );
                })()}

                <div className="flex justify-end pt-1">
                  <Button
                    size="sm"
                    disabled={!customForm.label.trim() || !customForm.endpoint.trim() || !customForm.model.trim() || customForm.saving}
                    onClick={saveCustomProvider}
                    className="h-7 text-[11px]"
                  >
                    {customForm.saving ? <Loader2 className="size-3 mr-1 animate-spin" /> : <Plus className="size-3 mr-1" />}
                    Add to fallback chain
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* List of existing custom providers */}
            {customProviders.length === 0 ? (
              <Card className="border-dashed">
                <CardContent className="pt-8 pb-8 text-center text-muted-foreground text-xs">
                  No custom providers yet. Add one above — it will appear in Nārada&apos;s hedged fallback chain automatically.
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {customProviders.map((cp) => (
                  <Card key={cp.id} className={`transition-all ${cp.enabled ? "border-primary/20" : "opacity-60"}`}>
                    <CardHeader className="pb-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-muted/50"><Link2 className="size-4 text-primary" /></div>
                          <div>
                            <CardTitle className="text-sm">{cp.label}</CardTitle>
                            <p className="text-[10px] text-muted-foreground font-mono truncate max-w-[180px]">{cp.endpoint}</p>
                          </div>
                        </div>
                        <Switch checked={cp.enabled} onCheckedChange={() => toggleCustom(cp)} aria-label={`Enable ${cp.label}`} />
                      </div>
                    </CardHeader>
                    <CardContent className="pt-0 space-y-2">
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="outline" className="text-[9px] font-mono px-1.5 max-w-[160px] truncate">{cp.see_model}</Badge>
                        {cp.api_key_set && <Badge variant="outline" className="text-[9px] text-green-600 border-green-500/30 px-1.5"><Key className="size-2.5 mr-0.5" />Key set</Badge>}
                        {cp.enabled && <Badge variant="outline" className="text-[9px] text-primary border-primary/20 px-1.5">In fallback chain</Badge>}
                      </div>
                      <div className="flex items-center justify-between pt-1 border-t border-border/40">
                        <span className="text-[10px] text-muted-foreground font-mono">{cp.id}</span>
                        <div className="flex gap-1">
                          <Button size="sm" variant="outline" className="h-6 text-[10px]" onClick={() => testCustom(cp)}>
                            {customForm.testing ? <Loader2 className="size-2.5 mr-1 animate-spin" /> : <Sparkles className="size-2.5 mr-1" />}Test
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 text-[10px] text-red-500 hover:text-red-600 hover:bg-red-50/10" onClick={() => deleteCustom(cp.id, cp.label)}>
                            <Trash2 className="size-2.5 mr-1" />Remove
                          </Button>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          {/* ── Security Tab ────────────────────────────────────────────────── */}
          <TabsContent value="security" className="mt-0 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Shield className="size-4" /> Security & Key Vault
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {[
                  { icon: <LockKeyhole className="size-4 text-green-600" />, title: "End-to-End Encryption", body: "All API keys are encrypted with AES-256 at rest and transit uses TLS 1.3. Keys are never returned to the browser — only masked hashes are sent back." },
                  { icon: <Clock className="size-4 text-amber-600" />, title: "Key Rotation Policy", body: "Rotate API keys every 90 days. Stored keys are SHA-256 hashed for tamper detection. Use the Rotate button above to update without downtime." },
                  { icon: <AlertTriangle className="size-4 text-red-600" />, title: "Audit Trail", body: "All key operations are logged with timestamps, user identifiers, and source IPs. Access logs are available in the Security dashboard." },
                ].map((item) => (
                  <div key={item.title} className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 border border-border/40">
                    <div className="mt-0.5">{item.icon}</div>
                    <div>
                      <p className="font-semibold text-xs">{item.title}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">{item.body}</p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><CardTitle className="text-sm">Best Practices</CardTitle></CardHeader>
              <CardContent>
                <ul className="space-y-2 text-xs text-muted-foreground">
                  {[
                    "Never share API keys in logs, code comments, or version control.",
                    "Use the Test button to verify connectivity before enabling for production.",
                    "Disable unused providers to reduce attack surface.",
                    "Rotate keys immediately if compromised or accidentally exposed.",
                    "Monitor usage patterns via provider dashboards and set spend limits.",
                  ].map((tip) => (
                    <li key={tip} className="flex gap-2">
                      <span className="text-green-600 font-bold shrink-0">✓</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
