"use client";

import * as React from "react";
import {
  Settings as SettingsIcon,
  User,
  Bell,
  Palette,
  Plug,
  ShieldCheck,
  Key,
  Check,
  AlertCircle,
  Server,
  Sparkles,
  Save,
  RefreshCw,
  Eye,
  EyeOff,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppleSwitch as Switch } from "@/components/aether/apple-switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useTheme } from "next-themes";
import { api } from "@/lib/api";

// 1. Define AI Providers Catalog with the latest agentic & conversational models
const PROVIDERS_CATALOG = [
  {
    id: "openai",
    name: "OpenAI",
    description: "Industry-standard GPT models for complex orchestration and tool-calling.",
    models: [
      { id: "gpt-4o", name: "gpt-4o (Omni agentic flagship)" },
      { id: "gpt-4o-mini", name: "gpt-4o-mini (Blazing fast conversational)" },
      { id: "o1-preview", name: "o1-preview (Deep reasoning agent)" },
      { id: "o1-mini", name: "o1-mini (Reasoning for code & math)" },
      { id: "gpt-4-turbo", name: "gpt-4-turbo (Legacy agent flagship)" },
    ],
    defaultUrl: "https://api.openai.com/v1/chat/completions",
    placeholderKey: "sk-proj-...",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    description: "Elite reasoning, safety alignment, and advanced state parsing.",
    models: [
      { id: "claude-3-5-sonnet-latest", name: "Claude 3.5 Sonnet (Elite SRE co-pilot)" },
      { id: "claude-3-5-haiku-latest", name: "Claude 3.5 Haiku (Fast conversational)" },
      { id: "claude-3-opus-20240229", name: "Claude 3 Opus (High-context reasoning)" },
    ],
    defaultUrl: "https://api.anthropic.com/v1/messages",
    placeholderKey: "sk-ant-...",
  },
  {
    id: "google",
    name: "Google Gemini",
    description: "Massive 2M context window, multi-modal intelligence, and FREE Google Search grounding.",
    models: [
      { id: "gemini-2.5-flash", name: "Gemini 2.5 Flash (Fast agentic + Search)" },
      { id: "gemini-2.5-pro", name: "Gemini 2.5 Pro (Deep reasoning, 2M ctx)" },
      { id: "gemini-2.0-flash", name: "Gemini 2.0 Flash (Sub-second response)" },
    ],
    defaultUrl: "https://generativelanguage.googleapis.com/v1beta/models/",
    placeholderKey: "AIzaSy...",
  },
  {
    id: "groq",
    name: "Groq LPU",
    description: "Ultra-low latency inference, perfect for sub-second triaging loops.",
    models: [
      { id: "llama3-70b-8192", name: "Llama 3 70B (8k Context Agentic)" },
      { id: "mixtral-8x7b-32768", name: "Mixtral 8x7B (32k Context Conversational)" },
      { id: "gemma2-9b-it", name: "Gemma 2 9B (Inference powerhouse)" },
    ],
    defaultUrl: "https://api.groq.com/openai/v1/chat/completions",
    placeholderKey: "gsk_...",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    description: "Wafer-scale inference — the fastest tokens-per-second tier on the market.",
    models: [
      { id: "llama-3.3-70b",    name: "Llama 3.3 70B (Frontier agentic, 8k ctx)" },
      { id: "llama3.1-70b",     name: "Llama 3.1 70B (Reasoning workhorse)" },
      { id: "llama3.1-8b",      name: "Llama 3.1 8B (Sub-second conversational)" },
    ],
    defaultUrl: "https://api.cerebras.ai/v1/chat/completions",
    placeholderKey: "csk-...",
  },
  {
    id: "sambanova",
    name: "SambaNova",
    description: "RDU-accelerated inference — 405B-class models at production latency.",
    models: [
      { id: "Meta-Llama-3.1-405B-Instruct", name: "Llama 3.1 405B (Frontier agentic)" },
      { id: "Meta-Llama-3.1-70B-Instruct",  name: "Llama 3.1 70B (Tool-use SRE pilot)" },
      { id: "Meta-Llama-3.1-8B-Instruct",   name: "Llama 3.1 8B (Fast conversational)" },
      { id: "Meta-Llama-3.2-3B-Instruct",   name: "Llama 3.2 3B (Edge-class)" },
    ],
    defaultUrl: "https://api.sambanova.ai/v1/chat/completions",
    placeholderKey: "<sambanova-api-key>",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    description: "Unified gateway to 300+ frontier models — one key, every provider. Free tier available.",
    models: [
      { id: "deepseek/deepseek-r1:free",                   name: "DeepSeek R1 (Free · Deep reasoning)" },
      { id: "meta-llama/llama-3.3-70b-instruct:free",      name: "Llama 3.3 70B (Free · Frontier agentic)" },
      { id: "thudm/glm-4-5-air:free",                      name: "GLM-4.5 Air (Free · Fast conversational)" },
      { id: "mistralai/mistral-7b-instruct:free",          name: "Mistral 7B (Free · Efficient)" },
      { id: "deepseek/deepseek-r1",                        name: "DeepSeek R1 (Premium · Supreme reasoning)" },
      { id: "anthropic/claude-opus-4",                     name: "Claude Opus 4 (Premium · Elite)" },
      { id: "openai/gpt-4o",                               name: "GPT-4o (Premium · Tool-calling)" },
      { id: "google/gemini-2.5-pro",                       name: "Gemini 2.5 Pro (Premium · 2M context)" },
    ],
    defaultUrl: "https://openrouter.ai/api/v1/chat/completions",
    placeholderKey: "sk-or-v1-...",
  },
  {
    id: "huggingface",
    name: "Hugging Face (Images)",
    description: "Image generation — FLUX.1 & SDXL via a FREE token (no billing). Powers Nārada's photorealistic image creation.",
    models: [
      { id: "black-forest-labs/FLUX.1-schnell", name: "FLUX.1-schnell (Free · fast photoreal)" },
      { id: "stabilityai/stable-diffusion-xl-base-1.0", name: "SDXL 1.0 (Free · high detail)" },
    ],
    defaultUrl: "https://router.huggingface.co/hf-inference",
    placeholderKey: "hf_... (FREE token — real FLUX images)",
  },
  {
    id: "tavily",
    name: "Tavily (Web Search)",
    description: "Web search built for AI agents — clean, ranked, citable results. Free tier. Makes Nārada's research efficient and accurate.",
    models: [{ id: "search", name: "Tavily Search API" }],
    defaultUrl: "https://api.tavily.com/search",
    placeholderKey: "tvly-... (FREE tier)",
  },
  {
    id: "brave",
    name: "Brave (Web Search)",
    description: "Independent, privacy-first web search index. Free tier. Fallback search provider for Nārada.",
    models: [{ id: "search", name: "Brave Search API" }],
    defaultUrl: "https://api.search.brave.com/res/v1/web/search",
    placeholderKey: "BSA... (FREE tier)",
  },
  {
    id: "ollama",
    name: "Ollama (Local LLM)",
    description: "Fully disconnected local inference hosting, 100% private.",
    models: [
      { id: "llama3", name: "Llama 3 (8B Local Flagship)" },
      { id: "mistral", name: "Mistral (7B Flexible Runner)" },
      { id: "codegemma", name: "CodeGemma (Local SRE specialist)" },
      { id: "phi3", name: "Phi-3 (Lightweight fast runner)" },
    ],
    defaultUrl: "http://localhost:11434/v1/chat/completions",
    placeholderKey: "No key needed (Local Auth)",
  },
];

export default function SettingsPage() {
  const { theme, setTheme } = useTheme();

  // Local storage state for API keys vault
  const [enabledProviders, setEnabledProviders] = React.useState<Record<string, boolean>>({});
  const [apiKeys, setApiKeys] = React.useState<Record<string, string>>({});
  const [selectedModels, setSelectedModels] = React.useState<Record<string, string>>({});
  const [fallbackModels, setFallbackModels] = React.useState<Record<string, string>>({});
  const [testingStatus, setTestingStatus] = React.useState<Record<string, "idle" | "loading" | "success" | "error">>({});
  const [showKeys, setShowKeys] = React.useState<Record<string, boolean>>({});
  
  // Base URLs overrides
  const [customUrls, setCustomUrls] = React.useState<Record<string, string>>({});

  // Fallback priority list
  const [fallbackChain, setFallbackChain] = React.useState<string[]>([
    "anthropic",
    "openai",
    "google",
    "cerebras",
    "groq",
    "sambanova",
    "openrouter",
    "ollama",
  ]);

  // Load vault configurations from localStorage + backend on mount
  React.useEffect(() => {
    if (typeof window === "undefined") return;
    // 1. Restore from localStorage first (immediate)
    try {
      const enabled = localStorage.getItem("aether.providers.enabled");
      const keys = localStorage.getItem("aether.providers.keys");
      const models = localStorage.getItem("aether.providers.models");
      const fallbacks = localStorage.getItem("aether.providers.fallbacks");
      const chain = localStorage.getItem("aether.providers.chain");
      const urls = localStorage.getItem("aether.providers.urls");

      if (enabled) setEnabledProviders(JSON.parse(enabled));
      if (keys) setApiKeys(JSON.parse(keys));
      if (models) setSelectedModels(JSON.parse(models));
      if (fallbacks) setFallbackModels(JSON.parse(fallbacks));
      if (chain) setFallbackChain(JSON.parse(chain));
      if (urls) setCustomUrls(JSON.parse(urls));
    } catch (e) {
      console.warn("Could not load vault config:", e);
    }
    // 2. Merge backend state — mark providers that already have keys stored in
    //    the BFF vault (the actual key is never returned, so we use a sentinel).
    api.listAiProviders().then((list) => {
      setEnabledProviders((prev) => {
        const next = { ...prev };
        list.forEach((p) => { if (p.api_key_set) next[p.provider] = p.enabled; });
        return next;
      });
      setApiKeys((prev) => {
        const next = { ...prev };
        list.forEach((p) => {
          // Only set sentinel if no key is already stored locally for this provider
          if (p.api_key_set && !prev[p.provider]) next[p.provider] = "••••••••";
        });
        return next;
      });
    }).catch(() => { /* BFF may be offline — local cache is fine */ });
  }, []);

  const saveVaultSettings = async () => {
    try {
      // Persist locally so the Nārada client can read keys without a round-trip
      // (the BFF still needs the raw key in the body of /ai/chat-stream).
      localStorage.setItem("aether.providers.enabled", JSON.stringify(enabledProviders));
      localStorage.setItem("aether.providers.keys", JSON.stringify(apiKeys));
      localStorage.setItem("aether.providers.models", JSON.stringify(selectedModels));
      localStorage.setItem("aether.providers.fallbacks", JSON.stringify(fallbackModels));
      localStorage.setItem("aether.providers.chain", JSON.stringify(fallbackChain));
      localStorage.setItem("aether.providers.urls", JSON.stringify(customUrls));

      // Mirror credentials and selected model to the BFF / Rust connected-AI
      // vault so other operator sessions and headless agents share the same
      // configuration. Best-effort: a backend that's offline shouldn't block
      // the local-only mirror.
      const eligibleProviders = ["groq", "cerebras", "sambanova", "openrouter", "google", "huggingface", "tavily", "brave"] as const;
      const mirrored: string[] = [];
      const failed: string[] = [];
      for (const id of eligibleProviders) {
        const key = apiKeys[id]?.trim() ?? "";
        const enabled = !!enabledProviders[id];
        if (!key || key === "••••••••") continue; // skip empty or sentinel placeholder
        try {
          await api.setAiProviderKey(id, { api_key: key, enabled });
          const model = selectedModels[id]?.trim();
          if (model) {
            await api.setAiProviderModel(id, "see", model);
          }
          mirrored.push(id);
        } catch (e) {
          failed.push(`${id}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }

      if (failed.length > 0) {
        toast.warning("Saved locally — backend mirror partially failed", {
          description: failed.join(" · "),
        });
      } else if (mirrored.length > 0) {
        toast.success("AI Vault saved & mirrored to backend", {
          description: `Synced credentials for ${mirrored.join(", ")}.`,
        });
      } else {
        toast.success("AI Vault settings saved", {
          description: "Nārada will use these credentials on the next request.",
        });
      }
    } catch {
      toast.error("Failed to write to LocalStorage vault.");
    }
  };

  const handleToggleProvider = (id: string, val: boolean) => {
    setEnabledProviders((prev) => ({ ...prev, [id]: val }));
  };

  const handleKeyChange = (id: string, val: string) => {
    setApiKeys((prev) => ({ ...prev, [id]: val }));
  };

  const handleModelChange = (id: string, val: string) => {
    setSelectedModels((prev) => ({ ...prev, [id]: val }));
  };

  const handleFallbackModelChange = (id: string, val: string) => {
    setFallbackModels((prev) => ({ ...prev, [id]: val }));
  };

  const handleUrlChange = (id: string, val: string) => {
    setCustomUrls((prev) => ({ ...prev, [id]: val }));
  };

  const testProviderConnection = async (id: string) => {
    setTestingStatus((prev) => ({ ...prev, [id]: "loading" }));
    const providerName = PROVIDERS_CATALOG.find((p) => p.id === id)?.name ?? id;
    const key = apiKeys[id]?.trim() ?? "";

    // For backend-managed providers, push the key first and ask the BFF to
    // run a real connectivity check. For the rest, fall back to a heuristic
    // since browser-side CORS would block direct provider hits anyway.
    const backendManaged = new Set(["groq", "cerebras", "sambanova", "openrouter", "google", "huggingface", "tavily", "brave"]);

    try {
      if (backendManaged.has(id)) {
        if (!key) {
          setTestingStatus((prev) => ({ ...prev, [id]: "error" }));
          toast.error(`Connection check failed for ${providerName}`, {
            description: "Paste an API key before testing.",
          });
          return;
        }
        // Only push the key to BFF if it's a real key (not the sentinel placeholder
        // shown when a key is already stored server-side but not locally).
        const isSentinel = key === "••••••••";
        if (!isSentinel) {
          await api.setAiProviderKey(id, { api_key: key, enabled: true });
        }
        const result = (await api.testAiProvider(id, "see")) as Record<string, unknown>;
        const ok = result.ok ?? result.connected ?? result.success;
        if (ok === false) {
          throw new Error(String(result.error ?? result.detail ?? "Connection failed"));
        }
        setTestingStatus((prev) => ({ ...prev, [id]: "success" }));
        toast.success(`${providerName} connected`, {
          description: result.model ? `Verified with model ${result.model}.` : "Backend handshake successful.",
        });
      } else if (id === "ollama") {
        // Best-effort local probe; Ollama runs on the operator's machine.
        try {
          const probeUrl =
            (customUrls[id]?.trim() || "http://localhost:11434") + "/api/tags";
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 2000);
          const resp = await fetch(probeUrl, { signal: ctrl.signal });
          clearTimeout(t);
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          setTestingStatus((prev) => ({ ...prev, [id]: "success" }));
          toast.success(`${providerName} reachable`, {
            description: "Local Ollama daemon responded.",
          });
        } catch (e) {
          throw new Error(e instanceof Error ? e.message : "unreachable");
        }
      } else {
        // Browser cannot directly call OpenAI / Anthropic / Google due to CORS.
        // Validate the shape of the key as a quick sanity check and rely on the
        // BFF's real-time chain fallback during a Nārada request to surface
        // genuine auth errors.
        const looksValid =
          (id === "openai" && /^sk-[A-Za-z0-9_-]{20,}$/.test(key)) ||
          (id === "anthropic" && /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) ||
          (id === "google" && /^[A-Za-z0-9_-]{20,}$/.test(key)) ||
          (key.length >= 16);
        if (!looksValid) {
          throw new Error("API key shape does not match the expected prefix");
        }
        setTestingStatus((prev) => ({ ...prev, [id]: "success" }));
        toast.success(`${providerName} key accepted`, {
          description: "Browser cannot CORS-test this provider directly — Nārada will validate live on first chat request.",
        });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setTestingStatus((prev) => ({ ...prev, [id]: "error" }));
      toast.error(`Connection check failed for ${providerName}`, { description: msg });
    }
  };

  const movePriority = (index: number, direction: "up" | "down") => {
    const nextChain = [...fallbackChain];
    if (direction === "up" && index > 0) {
      const temp = nextChain[index - 1];
      nextChain[index - 1] = nextChain[index];
      nextChain[index] = temp;
    } else if (direction === "down" && index < nextChain.length - 1) {
      const temp = nextChain[index + 1];
      nextChain[index + 1] = nextChain[index];
      nextChain[index] = temp;
    }
    setFallbackChain(nextChain);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Tune INDRAJĀLA — security, integrations, AI vault, and operator preferences."
        icon={SettingsIcon}
      />

      <div className="px-4 lg:px-6">
        <Tabs defaultValue="providers">
          <TabsList className="mb-4">
            <TabsTrigger value="providers">
              <Plug className="size-3.5 mr-1.5 text-primary animate-pulse" />
              AI Providers Vault
            </TabsTrigger>
            <TabsTrigger value="profile">
              <User className="size-3.5 mr-1.5" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="appearance">
              <Palette className="size-3.5 mr-1.5" />
              Appearance
            </TabsTrigger>
            <TabsTrigger value="notifications">
              <Bell className="size-3.5 mr-1.5" />
              Notifications
            </TabsTrigger>
            <TabsTrigger value="api">
              <Server className="size-3.5 mr-1.5" />
              API Gateway
            </TabsTrigger>
            <TabsTrigger value="security">
              <ShieldCheck className="size-3.5 mr-1.5" />
              Security
            </TabsTrigger>
          </TabsList>

          {/* AI Providers Catalog and Credentials Tab (High-Fidelity Apple spatial design) */}
          <TabsContent value="providers" className="space-y-6 mt-0">
            
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold tracking-tight">AI Swarm & Narada Providers Catalog</h3>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Configure API keys and model options for agentic auto-healing loops and conversational prompts.
                </p>
              </div>
              <Button onClick={saveVaultSettings} className="gap-2 shadow-lg hover:shadow-primary/20">
                <Save className="size-4" /> Save AI Vault
              </Button>
            </div>

            {/* Providers Bento Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {PROVIDERS_CATALOG.map((prov) => {
                const isEnabled = enabledProviders[prov.id] || false;
                const activeKey = apiKeys[prov.id] || "";
                const selectedModel = selectedModels[prov.id] || prov.models[0].id;
                const fallbackModel = fallbackModels[prov.id] || prov.models[1]?.id || prov.models[0].id;
                const status = testingStatus[prov.id] || "idle";
                const isShowing = showKeys[prov.id] || false;
                const customUrl = customUrls[prov.id] || prov.defaultUrl;

                return (
                  <Card key={prov.id} className={`transition-all duration-300 ${isEnabled ? 'border-primary/30 shadow-md bg-card/60' : 'opacity-85 bg-card/25'}`}>
                    <CardHeader className="pb-3 flex flex-row items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <CardTitle className="text-base font-semibold">{prov.name}</CardTitle>
                          {isEnabled && (
                            <span className="bg-primary/10 text-primary border border-primary/20 text-[10px] font-mono px-2 py-0.5 rounded-full">
                              Active
                            </span>
                          )}
                        </div>
                        <CardDescription className="text-xs">{prov.description}</CardDescription>
                      </div>
                      <Switch
                        checked={isEnabled}
                        onCheckedChange={(val) => handleToggleProvider(prov.id, val)}
                        aria-label={`Enable ${prov.name}`}
                      />
                    </CardHeader>

                    {isEnabled && (
                      <CardContent className="space-y-4 pt-0 transition-all duration-300">
                        {/* API Key Input */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs font-semibold flex items-center gap-1.5">
                              <Key className="size-3 text-muted-foreground" /> API Authentication Key
                            </Label>
                            {prov.id !== "ollama" && (
                              <button
                                type="button"
                                onClick={() => setShowKeys(prev => ({ ...prev, [prov.id]: !isShowing }))}
                                className="text-[10px] text-muted-foreground hover:text-foreground flex items-center gap-1"
                              >
                                {isShowing ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
                                {isShowing ? "Hide" : "Show"}
                              </button>
                            )}
                          </div>
                          
                          {prov.id === "ollama" ? (
                            <Input value="Local integration - no key required" disabled className="bg-muted/40 font-mono text-xs" />
                          ) : (
                            <Input
                              type={isShowing ? "text" : "password"}
                              placeholder={prov.placeholderKey}
                              value={activeKey}
                              onChange={(e) => handleKeyChange(prov.id, e.target.value)}
                              className="font-mono text-xs"
                            />
                          )}
                        </div>

                        {/* Model Selections (Primary and Fallback Model Selector Catalog) */}
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-1.5">
                            <Label className="text-[11px] font-semibold text-muted-foreground">Primary Model</Label>
                            <select
                              value={selectedModel}
                              onChange={(e) => handleModelChange(prov.id, e.target.value)}
                              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs shadow-sm focus:border-primary focus:ring-1 focus:ring-primary"
                            >
                              {prov.models.map((m) => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <Label className="text-[11px] font-semibold text-muted-foreground">Fallback Model</Label>
                            <select
                              value={fallbackModel}
                              onChange={(e) => handleFallbackModelChange(prov.id, e.target.value)}
                              className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs shadow-sm focus:border-primary focus:ring-1 focus:ring-primary"
                            >
                              {prov.models.map((m) => (
                                <option key={m.id} value={m.id}>{m.name}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        {/* Custom Endpoint Input Override */}
                        <div className="space-y-1.5">
                          <Label className="text-[11px] font-semibold text-muted-foreground">Custom Endpoint Host (Optional)</Label>
                          <Input
                            value={customUrl}
                            onChange={(e) => handleUrlChange(prov.id, e.target.value)}
                            className="font-mono text-xs h-7"
                          />
                        </div>

                        {/* Verification controls */}
                        <div className="flex items-center justify-between pt-2 border-t border-border/40">
                          <div className="flex items-center gap-1.5">
                            {status === "success" && (
                              <span className="flex items-center gap-1 text-[11px] text-green-500 font-medium">
                                <Check className="size-3" /> Validated
                              </span>
                            )}
                            {status === "error" && (
                              <span className="flex items-center gap-1 text-[11px] text-destructive font-medium">
                                <AlertCircle className="size-3" /> Failed Check
                              </span>
                            )}
                          </div>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs font-medium"
                            disabled={status === "loading"}
                            onClick={() => testProviderConnection(prov.id)}
                          >
                            {status === "loading" ? (
                              <RefreshCw className="size-3 mr-1 animate-spin" />
                            ) : (
                              <Sparkles className="size-3 mr-1" />
                            )}
                            Verify Handshake
                          </Button>
                        </div>

                      </CardContent>
                    )}
                  </Card>
                );
              })}
            </div>

            {/* Fallback Priority Settings Section */}
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Narada Swarm Fallback Priority Chains</CardTitle>
                <CardDescription className="text-xs">
                  Arrange the priority of LLM API providers. If the primary provider times out, hits limits, or throws SRE alerts, Nārada will automatically route requests to the next active fallback node.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-2 max-w-xl">
                  {fallbackChain.map((provId, index) => {
                    const prov = PROVIDERS_CATALOG.find((p) => p.id === provId);
                    const isEnabled = enabledProviders[provId];
                    if (!prov) return null;

                    return (
                      <div
                        key={provId}
                        className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-mono transition-colors ${isEnabled ? 'bg-muted/30 border-primary/20' : 'bg-muted/10 opacity-60'}`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-primary">{index + 1}.</span>
                          <span>{prov.name}</span>
                          <span className="text-[10px] text-muted-foreground">({isEnabled ? "Enabled" : "Disabled"})</span>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6 text-muted-foreground hover:text-foreground"
                            disabled={index === 0}
                            onClick={() => movePriority(index, "up")}
                          >
                            ▲
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6 text-muted-foreground hover:text-foreground"
                            disabled={index === fallbackChain.length - 1}
                            onClick={() => movePriority(index, "down")}
                          >
                            ▼
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>

          </TabsContent>

          {/* Profile tab */}
          <TabsContent value="profile" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Operator profile</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <div className="space-y-1.5"><Label>Name</Label><Input defaultValue="Operator" /></div>
                <div className="space-y-1.5"><Label>Email</Label><Input type="email" defaultValue="operator@indrajala.dev" /></div>
                <div className="space-y-1.5"><Label>Role</Label><Input defaultValue="SRE Lead" /></div>
                <Button onClick={() => toast.success("Profile saved")}>Save</Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Appearance tab */}
          <TabsContent value="appearance" className="mt-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Appearance</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Theme</Label>
                    <p className="text-xs text-muted-foreground mt-0.5">Light, dark, or system.</p>
                  </div>
                  <div className="flex gap-1.5">
                    {(["light", "dark", "system"] as const).map((t) => (
                      <Button
                        key={t}
                        variant={theme === t ? "default" : "outline"}
                        size="sm"
                        onClick={() => setTheme(t)}
                      >
                        {t}
                      </Button>
                    ))}
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Notifications tab */}
          <TabsContent value="notifications" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">Notifications</CardTitle></CardHeader>
              <CardContent className="space-y-4 max-w-lg">
                <NotificationToggleRows />
              </CardContent>
            </Card>
          </TabsContent>

          {/* API tab */}
          <TabsContent value="api" className="mt-4">
            <Card>
              <CardHeader><CardTitle className="text-base">API endpoint</CardTitle></CardHeader>
              <CardContent className="space-y-3 max-w-lg">
                <div className="space-y-1.5">
                  <Label>Base URL</Label>
                  <Input defaultValue="http://localhost:3000" className="font-mono" />
                  <p className="text-[11px] text-muted-foreground">
                    The v2 api-server crate. Configure via <code className="font-mono">NEXT_PUBLIC_API_BASE_URL</code>.
                  </p>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Security tab */}
          <TabsContent value="security" className="mt-4" id="security-tab">
            <Card>
              <CardHeader><CardTitle className="text-base">Security</CardTitle></CardHeader>
              <CardContent className="space-y-3 max-w-lg">
                <div className="space-y-1.5"><Label>Bearer token</Label><Input type="password" placeholder="Paste your auth token" /></div>
                <Button>Save token</Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function NotificationToggleRows() {
  const NOTIFS = [
    { id: "critical",  label: "Critical incidents", desc: "Immediate email + browser push" },
    { id: "approvals", label: "Approval requests",  desc: "When the swarm needs HITL" },
    { id: "digest",    label: "Daily digest",       desc: "Summary of overnight activity" },
  ];
  const [state, setState] = React.useState<Record<string, boolean>>({
    critical: true,
    approvals: true,
    digest: true,
  });
  return (
    <>
      {NOTIFS.map((n) => (
        <div key={n.id} className="flex items-start justify-between gap-3">
          <div>
            <Label>{n.label}</Label>
            <p className="text-xs text-muted-foreground mt-0.5">{n.desc}</p>
          </div>
          <Switch
            checked={!!state[n.id]}
            onCheckedChange={(v) => setState((s) => ({ ...s, [n.id]: v }))}
          />
        </div>
      ))}
    </>
  );
}
