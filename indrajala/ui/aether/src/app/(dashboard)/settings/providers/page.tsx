"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plug,
  Key,
  Eye,
  EyeOff,
  Sparkles,
  Check,
  AlertCircle,
  RefreshCw,
  ChevronUp,
  ChevronDown,
  Server,
  Clock,
  TrendingUp,
  Shield,
  Save,
  CheckCircle2,
  AlertTriangle,
  Activity,
  Zap,
  Search,
  LockKeyhole,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AppleSwitch as Switch } from "@/components/aether/apple-switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:3000";

// Provider Catalog with Models and Metadata
const PROVIDERS_CATALOG = [
  {
    id: "openai",
    name: "OpenAI",
    icon: "🔷",
    description: "Industry-standard GPT models for complex orchestration and tool-calling.",
    models: [
      { id: "gpt-4o", name: "GPT-4o (Omni agentic flagship)" },
      { id: "gpt-4o-mini", name: "GPT-4o-mini (Blazing fast)" },
      { id: "o1-preview", name: "o1-preview (Deep reasoning)" },
      { id: "o1-mini", name: "o1-mini (Reasoning)" },
      { id: "gpt-4-turbo", name: "GPT-4-turbo (Legacy)" },
    ],
    defaultUrl: "https://api.openai.com/v1/chat/completions",
    placeholderKey: "sk-proj-...",
    docUrl: "https://platform.openai.com/docs",
    color: "from-green-500/20 to-emerald-500/20",
    healthIcon: "✓",
  },
  {
    id: "anthropic",
    name: "Anthropic Claude",
    icon: "🧠",
    description: "Elite reasoning, safety alignment, and advanced state parsing.",
    models: [
      { id: "claude-3-5-sonnet-latest", name: "Claude 3.5 Sonnet (Elite)" },
      { id: "claude-3-5-haiku-latest", name: "Claude 3.5 Haiku (Fast)" },
      { id: "claude-3-opus-20240229", name: "Claude 3 Opus (Reasoning)" },
    ],
    defaultUrl: "https://api.anthropic.com/v1/messages",
    placeholderKey: "sk-ant-...",
    docUrl: "https://docs.anthropic.com",
    color: "from-blue-500/20 to-cyan-500/20",
    healthIcon: "✓",
  },
  {
    id: "google",
    name: "Google Gemini",
    icon: "🌐",
    description: "Massive 2M context window with powerful multi-modal intelligence.",
    models: [
      { id: "gemini-1.5-pro", name: "Gemini 1.5 Pro (Large-context)" },
      { id: "gemini-1.5-flash", name: "Gemini 1.5 Flash (Sub-second)" },
      { id: "gemini-2.0-flash-exp", name: "Gemini 2.0 Flash (Experimental)" },
    ],
    defaultUrl: "https://generativelanguage.googleapis.com/v1beta/models/",
    placeholderKey: "AIzaSy...",
    docUrl: "https://ai.google.dev/docs",
    color: "from-blue-500/20 to-purple-500/20",
    healthIcon: "✓",
  },
  {
    id: "groq",
    name: "Groq LPU",
    icon: "⚡",
    description: "Ultra-low latency inference, perfect for sub-second triaging loops.",
    models: [
      { id: "llama3-70b-8192", name: "Llama 3 70B (8k Context)" },
      { id: "mixtral-8x7b-32768", name: "Mixtral 8x7B (32k Context)" },
      { id: "gemma2-9b-it", name: "Gemma 2 9B (Inference)" },
    ],
    defaultUrl: "https://api.groq.com/openai/v1/chat/completions",
    placeholderKey: "gsk_...",
    docUrl: "https://console.groq.com/docs",
    color: "from-yellow-500/20 to-orange-500/20",
    healthIcon: "✓",
  },
  {
    id: "cerebras",
    name: "Cerebras",
    icon: "🧬",
    description: "Wafer-scale inference — fastest tokens-per-second on the market.",
    models: [
      { id: "llama-3.3-70b", name: "Llama 3.3 70B (Agentic)" },
      { id: "llama3.1-70b", name: "Llama 3.1 70B (Reasoning)" },
      { id: "llama3.1-8b", name: "Llama 3.1 8B (Conversational)" },
    ],
    defaultUrl: "https://api.cerebras.ai/v1/chat/completions",
    placeholderKey: "csk-...",
    docUrl: "https://cerebras.ai/docs",
    color: "from-red-500/20 to-pink-500/20",
    healthIcon: "✓",
  },
  {
    id: "sambanova",
    name: "SambaNova",
    icon: "🔮",
    description: "RDU-accelerated inference — 405B-class models at production latency.",
    models: [
      { id: "Meta-Llama-3.1-405B", name: "Llama 3.1 405B (Ultra-reasoning)" },
      { id: "Meta-Llama-3.1-70B", name: "Llama 3.1 70B (Balanced)" },
      { id: "Meta-Llama-3.1-8B", name: "Llama 3.1 8B (Lightweight)" },
    ],
    defaultUrl: "https://api.sambanova.ai/v1/chat/completions",
    placeholderKey: "sapi_...",
    docUrl: "https://sambanova.ai/docs",
    color: "from-purple-500/20 to-pink-500/20",
    healthIcon: "✓",
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    icon: "🌀",
    description: "Unified gateway to 100+ models — free tier available, single API key.",
    models: [
      { id: "deepseek/deepseek-r1:free", name: "DeepSeek R1 (Free tier)" },
      { id: "meta-llama/llama-3.3-70b-instruct:free", name: "Llama 3.3 70B (Free tier)" },
      { id: "google/gemini-2.0-flash-exp:free", name: "Gemini 2.0 Flash (Free tier)" },
      { id: "mistralai/mistral-7b-instruct:free", name: "Mistral 7B (Free tier)" },
    ],
    defaultUrl: "https://openrouter.ai/api/v1/chat/completions",
    placeholderKey: "sk-or-v1-...",
    docUrl: "https://openrouter.ai/docs",
    color: "from-teal-500/20 to-cyan-500/20",
    healthIcon: "✓",
  },
];

type ProviderPhase = "chat" | "see" | "predict" | "reason" | "heal";

interface ProviderConfig {
  id: string;
  enabled: boolean;
  apiKey: string;
  primaryModel: string;
  fallbackModel: string;
  customUrl: string;
  priority: number;
  models: Record<ProviderPhase, string>;
  healthStatus: "healthy" | "degraded" | "error" | "unknown";
  lastChecked?: string;
  usageStats?: {
    requests: number;
    tokens: number;
    errorRate: number;
    avgLatency: number;
  };
}

interface ProviderState {
  providers: Record<string, ProviderConfig>;
  fallbackChain: string[];
}

export default function ProvidersPage() {
  const [showKeys, setShowKeys] = React.useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedProvider, setSelectedProvider] = React.useState<string | null>(null);
  const [testingStatus, setTestingStatus] = React.useState<
    Record<string, "idle" | "loading" | "success" | "error">
  >({});

  const queryClient = useQueryClient();

  // Fetch provider configuration from BFF
  const { data: providerState, isLoading } = useQuery({
    queryKey: ["providers"],
    queryFn: async () => {
      try {
        const token = typeof window !== "undefined" ? window.localStorage.getItem("aether.token") ?? "" : "";
        const response = await fetch("/api/v1/ai-engine/providers", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) return getDefaultProviderState();
        // BFF returns array of ConnectedAiProviderStatus — convert to ProviderState shape
        const list = await response.json() as Array<{ provider: string; enabled: boolean; api_key_set: boolean; masked_key: string | null; see_model: string; predict_model: string; heal_model: string }>;
        const providers: Record<string, ProviderConfig> = {};
        list.forEach((p) => {
          providers[p.provider] = {
            ...getDefaultProviderConfig(p.provider),
            enabled: p.enabled,
            apiKey: "", // never expose real key from server
          };
        });
        const defaultState = getDefaultProviderState();
        return { ...defaultState, providers: { ...defaultState.providers, ...providers } } as ProviderState;
      } catch {
        return getDefaultProviderState();
      }
    },
  });

  // Save provider configuration — persist each key individually to BFF
  const saveProvidersMutation = useMutation({
    mutationFn: async (state: ProviderState) => {
      const token = typeof window !== "undefined" ? window.localStorage.getItem("aether.token") ?? "" : "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      // Persist each provider key that was set
      const saves = Object.entries(state.providers)
        .filter(([, cfg]) => cfg.apiKey && cfg.apiKey.trim().length > 0)
        .map(([id, cfg]) =>
          fetch(`/api/v1/ai-engine/providers/${id}/key`, {
            method: "POST",
            headers,
            body: JSON.stringify({ api_key: cfg.apiKey.trim(), enabled: cfg.enabled }),
          })
        );
      const results = await Promise.allSettled(saves);
      const failed = results.filter((r) => r.status === "rejected" || (r.status === "fulfilled" && !r.value.ok));
      if (failed.length > 0) throw new Error("One or more provider keys failed to save");
      return true;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["providers"] });
      toast.success("Provider configuration saved", {
        description: "All API keys have been securely stored in the BFF vault.",
      });
    },
    onError: (err) => {
      toast.error("Failed to save configuration", {
        description: err instanceof Error ? err.message : "Please try again.",
      });
    },
  });

  // Test provider connectivity via BFF
  const testProviderMutation = useMutation({
    mutationFn: async (providerId: string) => {
      setTestingStatus((prev) => ({ ...prev, [providerId]: "loading" }));
      const token = typeof window !== "undefined" ? window.localStorage.getItem("aether.token") ?? "" : "";
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers["Authorization"] = `Bearer ${token}`;
      try {
        // Step 1: save the API key to BFF store first (needed before test)
        const apiKey = providerState?.providers[providerId]?.apiKey;
        if (apiKey && apiKey.trim().length > 0) {
          const saveRes = await fetch(`/api/v1/ai-engine/providers/${providerId}/key`, {
            method: "POST",
            headers,
            body: JSON.stringify({ api_key: apiKey.trim(), enabled: true }),
          });
          if (!saveRes.ok) {
            const errBody = await saveRes.json().catch(() => ({})) as Record<string, unknown>;
            throw new Error(String(errBody.error ?? `HTTP ${saveRes.status} saving key`));
          }
        }
        // Step 2: test the live connection
        const testRes = await fetch(`/api/v1/ai-engine/providers/${providerId}/test`, {
          method: "POST",
          headers,
          body: JSON.stringify({ phase: "see" }),
        });
        if (testRes.ok) {
          setTestingStatus((prev) => ({ ...prev, [providerId]: "success" }));
          return true;
        } else {
          const errBody = await testRes.json().catch(() => ({})) as Record<string, unknown>;
          throw new Error(String(errBody.error ?? `HTTP ${testRes.status}`));
        }
      } catch (err) {
        setTestingStatus((prev) => ({ ...prev, [providerId]: "error" }));
        throw err;
      }
    },
  });

  // Fetch usage statistics — uses BFF ai-engine status endpoint
  useQuery({
    queryKey: ["provider-usage", selectedProvider],
    queryFn: async () => {
      if (!selectedProvider) return null;
      try {
        const token = typeof window !== "undefined" ? window.localStorage.getItem("aether.token") ?? "" : "";
        const response = await fetch("/api/v1/ai-engine/providers", {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!response.ok) return null;
        const list = await response.json() as Array<{ provider: string }>;
        return list.find((p) => p.provider === selectedProvider) ?? null;
      } catch {
        return null;
      }
    },
    enabled: !!selectedProvider,
  });

  if (isLoading || !providerState) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="AI Providers Vault"
          description="Configure and manage API keys for AI providers."
          icon={Plug}
        />
        <div className="px-4 lg:px-6">
          <div className="grid gap-4 md:grid-cols-2">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-48" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  const handleToggleProvider = (id: string, enabled: boolean) => {
    const newState = {
      ...providerState,
      providers: {
        ...providerState.providers,
        [id]: {
          ...(providerState.providers[id] || getDefaultProviderConfig(id)),
          enabled,
        },
      },
    };
    saveProvidersMutation.mutate(newState);
  };

  const handleKeyChange = (id: string, key: string) => {
    const newState = {
      ...providerState,
      providers: {
        ...providerState.providers,
        [id]: {
          ...(providerState.providers[id] || getDefaultProviderConfig(id)),
          apiKey: key,
        },
      },
    };
    queryClient.setQueryData(["providers"], newState);
  };

  const handleModelChange = (id: string, phase: ProviderPhase, model: string) => {
    const config = providerState.providers[id] || getDefaultProviderConfig(id);
    const newState = {
      ...providerState,
      providers: {
        ...providerState.providers,
        [id]: {
          ...config,
          models: {
            ...config.models,
            [phase]: model,
          },
        },
      },
    };
    queryClient.setQueryData(["providers"], newState);
  };

  const handlePriorityChange = (
    providerId: string,
    direction: "up" | "down"
  ) => {
    const chain = [...providerState.fallbackChain];
    const index = chain.indexOf(providerId);

    if (direction === "up" && index > 0) {
      [chain[index - 1], chain[index]] = [chain[index], chain[index - 1]];
    } else if (direction === "down" && index < chain.length - 1) {
      [chain[index + 1], chain[index]] = [chain[index], chain[index + 1]];
    }

    const newState = { ...providerState, fallbackChain: chain };
    queryClient.setQueryData(["providers"], newState);
  };

  const handleSave = () => {
    saveProvidersMutation.mutate(providerState);
  };

  const handleTest = async (providerId: string) => {
    const success = await testProviderMutation.mutateAsync(providerId);
    if (success) {
      toast.success(
        `${PROVIDERS_CATALOG.find((p) => p.id === providerId)?.name} verified`,
        {
          description: "API handshake succeeded and token validation completed.",
        }
      );
    } else {
      toast.error("Connection verification failed", {
        description:
          "The API key appears invalid or expired. Check your vault credentials.",
      });
    }
  };

  const filteredProviders = PROVIDERS_CATALOG.filter(
    (p) =>
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.description.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const enabledCount = Object.values(providerState.providers).filter(
    (p) => p.enabled
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Providers Vault"
        description="Securely configure API keys, manage models, and organize provider priority chains for Nārada orchestration."
        icon={Plug}
      />

      <div className="px-4 lg:px-6 space-y-6">
        {/* Header Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="border-primary/10 bg-gradient-to-br from-primary/5 to-primary/0">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">
                    Active Providers
                  </p>
                  <p className="text-2xl font-bold mt-1">{enabledCount}</p>
                </div>
                <Activity className="h-8 w-8 text-primary/40" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-green-500/10 bg-gradient-to-br from-green-500/5 to-green-500/0">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">
                    Healthy Status
                  </p>
                  <p className="text-2xl font-bold mt-1 text-green-600">
                    {Object.values(providerState.providers).filter(
                      (p) => p.healthStatus === "healthy"
                    ).length}
                  </p>
                </div>
                <CheckCircle2 className="h-8 w-8 text-green-500/40" />
              </div>
            </CardContent>
          </Card>

          <Card className="border-amber-500/10 bg-gradient-to-br from-amber-500/5 to-amber-500/0">
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">
                    Priority Chain
                  </p>
                  <p className="text-2xl font-bold mt-1">
                    {providerState.fallbackChain.length}
                  </p>
                </div>
                <Zap className="h-8 w-8 text-amber-500/40" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Tabs for Organization */}
        <Tabs defaultValue="providers" className="space-y-4">
          <TabsList>
            <TabsTrigger value="providers">
              <Plug className="size-3.5 mr-1.5" />
              Providers
            </TabsTrigger>
            <TabsTrigger value="models">
              <Server className="size-3.5 mr-1.5" />
              Model Phases
            </TabsTrigger>
            <TabsTrigger value="priority">
              <Zap className="size-3.5 mr-1.5" />
              Fallback Chain
            </TabsTrigger>
            <TabsTrigger value="usage">
              <TrendingUp className="size-3.5 mr-1.5" />
              Usage Stats
            </TabsTrigger>
            <TabsTrigger value="security">
              <Shield className="size-3.5 mr-1.5" />
              Security
            </TabsTrigger>
          </TabsList>

          {/* Providers Tab */}
          <TabsContent value="providers" className="space-y-4 mt-0">
            <div className="flex gap-2">
              <div className="flex-1 relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search providers..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8"
                />
              </div>
              <Button
                onClick={handleSave}
                disabled={saveProvidersMutation.isPending}
              >
                <Save className="size-4 mr-1.5" />
                Save Configuration
              </Button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <AnimatePresence>
                {filteredProviders.map((provider) => {
                  const config =
                    providerState.providers[provider.id] ||
                    getDefaultProviderConfig(provider.id);
                  const status = testingStatus[provider.id] || "idle";
                  const isShowing = showKeys[provider.id] || false;

                  return (
                    <motion.div
                      key={provider.id}
                      layout
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -20 }}
                      transition={{ duration: 0.2 }}
                    >
                      <Card
                        className={`cursor-pointer transition-all duration-300 ${
                          config.enabled
                            ? "border-primary/30 shadow-lg bg-card/80"
                            : "opacity-60 bg-card/30"
                        }`}
                        onClick={() => setSelectedProvider(provider.id)}
                      >
                        <CardHeader className="pb-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-2xl">{provider.icon}</span>
                              <div>
                                <CardTitle className="text-base">
                                  {provider.name}
                                </CardTitle>
                                {config.enabled && (
                                  <Badge
                                    variant="outline"
                                    className="mt-1 border-primary/20 bg-primary/5 text-primary text-[10px]"
                                  >
                                    Active
                                  </Badge>
                                )}
                              </div>
                            </div>
                            <Switch
                              checked={config.enabled}
                              onCheckedChange={(val) =>
                                handleToggleProvider(provider.id, val)
                              }
                              aria-label={`Enable ${provider.name}`}
                            />
                          </div>
                          <CardDescription className="text-xs mt-1">
                            {provider.description}
                          </CardDescription>
                        </CardHeader>

                        {config.enabled && (
                          <CardContent className="space-y-4 pt-0">
                            {/* API Key Input */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between">
                                <Label className="text-xs font-semibold flex items-center gap-1">
                                  <Key className="size-3" /> API Key
                                </Label>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowKeys((prev) => ({
                                      ...prev,
                                      [provider.id]: !isShowing,
                                    }));
                                  }}
                                  className="text-[10px] text-muted-foreground hover:text-foreground"
                                >
                                  {isShowing ? (
                                    <EyeOff className="size-3" />
                                  ) : (
                                    <Eye className="size-3" />
                                  )}
                                </button>
                              </div>
                              <Input
                                type={isShowing ? "text" : "password"}
                                placeholder={provider.placeholderKey}
                                value={config.apiKey}
                                onChange={(e) =>
                                  handleKeyChange(
                                    provider.id,
                                    e.target.value
                                  )
                                }
                                onClick={(e) => e.stopPropagation()}
                                className="font-mono text-xs"
                              />
                            </div>

                            {/* Primary Model */}
                            <div className="space-y-1.5">
                              <Label className="text-xs font-semibold">
                                Primary Model
                              </Label>
                              <select
                                value={config.models.chat || provider.models[0].id}
                                onChange={(e) => {
                                  handleModelChange(
                                    provider.id,
                                    "chat",
                                    e.target.value
                                  );
                                }}
                                onClick={(e) => e.stopPropagation()}
                                className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-xs"
                              >
                                {provider.models.map((m) => (
                                  <option key={m.id} value={m.id}>
                                    {m.name}
                                  </option>
                                ))}
                              </select>
                            </div>

                            {/* Test Connection */}
                            <div className="flex items-center justify-between pt-2 border-t border-border/40">
                              <div className="text-[11px]">
                                {status === "success" && (
                                  <span className="flex items-center gap-1 text-green-600 font-medium">
                                    <Check className="size-3" /> Validated
                                  </span>
                                )}
                                {status === "error" && (
                                  <span className="flex items-center gap-1 text-red-600 font-medium">
                                    <AlertCircle className="size-3" /> Failed
                                  </span>
                                )}
                              </div>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={!config.apiKey || status === "loading"}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleTest(provider.id);
                                }}
                                className="h-7 text-xs"
                              >
                                {status === "loading" ? (
                                  <RefreshCw className="size-3 mr-1 animate-spin" />
                                ) : (
                                  <Sparkles className="size-3 mr-1" />
                                )}
                                Verify
                              </Button>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          </TabsContent>

          {/* Model Phases Tab */}
          <TabsContent value="models" className="space-y-4 mt-0">
            <div className="grid gap-4">
              {Object.entries(getPhaseDefinitions()).map(([phase, definition]) => (
                <Card key={phase}>
                  <CardHeader>
                    <div className="flex items-center gap-2">
                      {definition.icon}
                      <div>
                        <CardTitle className="text-base">
                          {definition.title}
                        </CardTitle>
                        <CardDescription className="text-xs">
                          {definition.description}
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                      {PROVIDERS_CATALOG.map((provider) => {
                        const config =
                          providerState.providers[provider.id] ||
                          getDefaultProviderConfig(provider.id);
                        if (!config.enabled) return null;

                        return (
                          <div key={provider.id} className="space-y-1.5">
                            <Label className="text-xs">
                              {provider.name}
                            </Label>
                            <select
                              value={config.models[phase as ProviderPhase] || ""}
                              onChange={(e) =>
                                handleModelChange(
                                  provider.id,
                                  phase as ProviderPhase,
                                  e.target.value
                                )
                              }
                              className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs"
                            >
                              <option value="">Select model...</option>
                              {provider.models.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* Priority Chain Tab */}
          <TabsContent value="priority" className="space-y-4 mt-0">
            <Card>
              <CardHeader>
                <CardTitle>Narada Fallback Priority Chain</CardTitle>
                <CardDescription className="text-xs">
                  If the primary provider times out, hits rate limits, or fails,
                  Nārada automatically routes to the next provider in the chain.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {providerState.fallbackChain.map((providerId, index) => {
                    const provider = PROVIDERS_CATALOG.find(
                      (p) => p.id === providerId
                    );
                    const config =
                      providerState.providers[providerId] ||
                      getDefaultProviderConfig(providerId);

                    if (!provider) return null;

                    return (
                      <motion.div
                        key={providerId}
                        layout
                        className={`flex items-center justify-between px-4 py-3 rounded-lg border transition-all ${
                          config.enabled
                            ? "bg-muted/40 border-primary/20"
                            : "bg-muted/10 opacity-50"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <span className="font-bold text-primary w-6">
                            {index + 1}.
                          </span>
                          <span>{provider.name}</span>
                          <Badge
                            variant={config.enabled ? "default" : "secondary"}
                            className="text-[10px]"
                          >
                            {config.enabled ? "Enabled" : "Disabled"}
                          </Badge>
                        </div>
                        <div className="flex gap-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            disabled={index === 0}
                            onClick={() =>
                              handlePriorityChange(providerId, "up")
                            }
                          >
                            <ChevronUp className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-6"
                            disabled={
                              index === providerState.fallbackChain.length - 1
                            }
                            onClick={() =>
                              handlePriorityChange(providerId, "down")
                            }
                          >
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

          {/* Usage Stats Tab */}
          <TabsContent value="usage" className="space-y-4 mt-0">
            <div className="grid gap-4">
              {PROVIDERS_CATALOG.map((provider) => {
                const config =
                  providerState.providers[provider.id] ||
                  getDefaultProviderConfig(provider.id);
                if (!config.enabled) return null;

                const stats = config.usageStats || {
                  requests: 0,
                  tokens: 0,
                  errorRate: 0,
                  avgLatency: 0,
                };

                return (
                  <Card key={provider.id}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-2xl">{provider.icon}</span>
                          <div>
                            <CardTitle className="text-base">
                              {provider.name}
                            </CardTitle>
                            <CardDescription className="text-xs">
                              Last checked:{" "}
                              {config.lastChecked ||
                                "Never"}
                            </CardDescription>
                          </div>
                        </div>
                        <Badge
                          variant={
                            config.healthStatus === "healthy"
                              ? "default"
                              : "secondary"
                          }
                        >
                          {config.healthStatus}
                        </Badge>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Total Requests
                          </p>
                          <p className="text-lg font-bold">{stats.requests}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Tokens Used
                          </p>
                          <p className="text-lg font-bold">
                            {(stats.tokens / 1000).toFixed(1)}k
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Error Rate
                          </p>
                          <p className="text-lg font-bold">
                            {stats.errorRate.toFixed(2)}%
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">
                            Avg Latency
                          </p>
                          <p className="text-lg font-bold">
                            {stats.avgLatency.toFixed(0)}ms
                          </p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </TabsContent>

          {/* Security Tab */}
          <TabsContent value="security" className="space-y-4 mt-0">
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Shield className="size-5" />
                  Security & Compliance
                </CardTitle>
                <CardDescription>
                  Information about API key protection and audit logs
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3 bg-muted/30 p-4 rounded-lg border border-border/50">
                  <div className="flex items-start gap-3">
                    <LockKeyhole className="size-5 text-green-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-sm">
                        End-to-End Encryption
                      </p>
                      <p className="text-xs text-muted-foreground">
                        All API keys are encrypted in transit (TLS 1.3) and at rest
                        using AES-256 encryption in the backend vault.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 bg-muted/30 p-4 rounded-lg border border-border/50">
                  <div className="flex items-start gap-3">
                    <Clock className="size-5 text-amber-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-sm">
                        Key Rotation Policy
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Rotate API keys every 90 days. Set calendar reminders to
                        update credentials and prevent expiration incidents.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="space-y-3 bg-muted/30 p-4 rounded-lg border border-border/50">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="size-5 text-red-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-sm">
                        Audit Trail & Compliance
                      </p>
                      <p className="text-xs text-muted-foreground">
                        All API key access is logged with timestamps and user
                        identifiers. Compliance reports are available via the
                        security dashboard.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="pt-4 border-t">
                  <Button variant="outline" size="sm">
                    <Eye className="size-4 mr-1.5" />
                    View Audit Logs
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Best Practices</CardTitle>
              </CardHeader>
              <CardContent>
                <ul className="space-y-2 text-xs">
                  <li className="flex gap-2">
                    <span className="text-green-600 font-bold">✓</span>
                    <span>
                      Never share API keys in logs, emails, or version control
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-green-600 font-bold">✓</span>
                    <span>
                      Use environment variables or secure vaults for key storage
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-green-600 font-bold">✓</span>
                    <span>
                      Rotate keys immediately if compromised or exposed
                    </span>
                  </li>
                  <li className="flex gap-2">
                    <span className="text-green-600 font-bold">✓</span>
                    <span>
                      Monitor usage patterns and set rate limit alerts
                    </span>
                  </li>
                </ul>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

function getDefaultProviderState(): ProviderState {
  return {
    providers: PROVIDERS_CATALOG.reduce(
      (acc, provider) => {
        acc[provider.id] = getDefaultProviderConfig(provider.id);
        return acc;
      },
      {} as Record<string, ProviderConfig>
    ),
    fallbackChain: PROVIDERS_CATALOG.map((p) => p.id),
  };
}

function getDefaultProviderConfig(providerId: string): ProviderConfig {
  const provider = PROVIDERS_CATALOG.find((p) => p.id === providerId);
  return {
    id: providerId,
    enabled: false,
    apiKey: "",
    primaryModel: provider?.models[0]?.id || "",
    fallbackModel: provider?.models[1]?.id || provider?.models[0]?.id || "",
    customUrl: provider?.defaultUrl || "",
    priority: PROVIDERS_CATALOG.findIndex((p) => p.id === providerId),
    models: {
      chat: provider?.models[0]?.id || "",
      see: provider?.models[0]?.id || "",
      predict: provider?.models[0]?.id || "",
      reason: provider?.models[0]?.id || "",
      heal: provider?.models[0]?.id || "",
    },
    healthStatus: "unknown",
  };
}

function getPhaseDefinitions() {
  return {
    chat: {
      title: "Chat Phase",
      description: "Conversational responses for user interactions",
      icon: <Sparkles className="size-5 text-blue-500" />,
    },
    see: {
      title: "See Phase",
      description: "Context awareness and situation analysis",
      icon: <Eye className="size-5 text-purple-500" />,
    },
    predict: {
      title: "Predict Phase",
      description: "Forecast trends and predict outcomes",
      icon: <TrendingUp className="size-5 text-amber-500" />,
    },
    reason: {
      title: "Reason Phase",
      description: "Deep reasoning and complex problem solving",
      icon: <Server className="size-5 text-green-500" />,
    },
    heal: {
      title: "Heal Phase",
      description: "Auto-remediation and self-healing operations",
      icon: <Zap className="size-5 text-red-500" />,
    },
  };
}
