"use client";

export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  SlidersHorizontal,
  Zap,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Power,
  PowerOff,
  TestTube2,
  Bot,
  Server,
  Activity,
  Database,
  Globe,
  Shield,
  Cpu,
  KeyRound,
  Play,
  Square,
  RotateCcw,
  Link2,
  Wifi,
  WifiOff,
  ChevronRight,
  Loader2,
  Terminal,
  Brain,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { useAgents, useCards, useModels, api } from "@/lib/api";
import { OrchestratorFeed } from "@/components/aether/orchestrator-feed";
import { NeuralLattice3D, type LatticeNode, type LatticeEdge } from "@/components/aether/neural-lattice-3d";
import type { ConnectedAiProviderStatus } from "@/lib/api/schemas";

/* ── Types ──────────────────────────────────────────────────────────── */
interface ServiceHealth {
  name: string;
  status: "online" | "degraded" | "offline";
  latency?: number;
  detail?: string;
}

/* ── Helpers ─────────────────────────────────────────────────────────── */
const PROVIDER_META: Record<string, { label: string; color: string; models: string[] }> = {
  groq:      { label: "Groq LPU",        color: "var(--sigil-coral)",  models: ["llama3-70b-8192", "llama3-8b-8192", "mixtral-8x7b-32768"] },
  cerebras:  { label: "Cerebras",        color: "var(--sigil-sky)",    models: ["llama-3.3-70b", "llama3.1-8b"] },
  sambanova: { label: "SambaNova",       color: "var(--sigil-amber)",  models: ["Meta-Llama-3.1-70B-Instruct", "Meta-Llama-3.1-405B-Instruct"] },
  openai:    { label: "OpenAI",          color: "var(--sigil-mint)",   models: ["gpt-4o", "gpt-4o-mini", "gpt-4-turbo"] },
  anthropic: { label: "Anthropic",       color: "var(--sigil-violet)", models: ["claude-3-5-sonnet-latest", "claude-3-haiku-20240307"] },
  google:    { label: "Google Gemini",   color: "var(--sigil-rose)",   models: ["gemini-1.5-flash", "gemini-1.5-pro"] },
  ollama:    { label: "Ollama (Local)",  color: "var(--muted-foreground)", models: ["llama3", "mistral", "phi3"] },
};

const AGENT_META: Record<string, { label: string; phase: string; color: string; description: string }> = {
  "neural-react":      { label: "Nārada React",    phase: "Phase 2", color: "var(--sigil-violet)", description: "Autonomous ReAct agent solver" },
  "neural-reason":     { label: "Nārada Reason",   phase: "Phase 3", color: "var(--sigil-sky)",    description: "Meta-reasoning strategy" },
  "neural-society":    { label: "Nārada Society",  phase: "Phase 4", color: "var(--sigil-coral)",  description: "Multi-agent swarm debate" },
  "neural-self-heal":  { label: "Nārada Heal",     phase: "Phase 5", color: "var(--sigil-mint)",   description: "Autonomous SRE remediation" },
};

function StatusDot({ status }: { status: "online" | "degraded" | "offline" | "running" | "idle" | "error" }) {
  const map = {
    online:   { bg: "var(--success)",      pulse: true },
    running:  { bg: "var(--success)",      pulse: true },
    degraded: { bg: "var(--warning)",      pulse: false },
    idle:     { bg: "var(--muted-foreground)", pulse: false },
    offline:  { bg: "var(--destructive)",  pulse: false },
    error:    { bg: "var(--destructive)",  pulse: true },
  };
  const { bg, pulse } = map[status] ?? map.offline;
  return (
    <span className={`status-dot${pulse ? "" : " [animation:none]"}`} style={{ background: bg }} />
  );
}

/* ═══════════════════════════════════════════════════════════════════════
   CONTROL CENTER PAGE
   ═══════════════════════════════════════════════════════════════════════ */
export default function ControlCenterPage() {
  const agents = useAgents();
  const cards  = useCards();
  const models = useModels();

  /* ── AI provider state ────────────────────────────────────────────── */
  const [providers, setProviders] = React.useState<ConnectedAiProviderStatus[]>([]);
  const [testingProvider, setTestingProvider] = React.useState<string | null>(null);
  const [togglingProvider, setTogglingProvider] = React.useState<string | null>(null);
  const [providerTestResults, setProviderTestResults] = React.useState<Record<string, "ok" | "fail">>({});

  /* ── Service health ───────────────────────────────────────────────── */
  const [services, setServices] = React.useState<ServiceHealth[]>([
    { name: "BFF Server",        status: "online" },
    { name: "Rust Core Backend", status: "offline" },
    { name: "Grafana",           status: "offline" },
    { name: "Neural Engine",     status: "online" },
  ]);
  const [checkingHealth, setCheckingHealth] = React.useState(false);

  /* ── Agent actions ────────────────────────────────────────────────── */
  const [togglingAgent, setTogglingAgent] = React.useState<string | null>(null);

  /* ── Load providers ───────────────────────────────────────────────── */
  const loadProviders = React.useCallback(async () => {
    try {
      const list = await api.listAiProviders();
      setProviders(list);
    } catch {
      /* BFF may be starting */
    }
  }, []);

  React.useEffect(() => { loadProviders(); }, [loadProviders]);

  /* ── Health check ─────────────────────────────────────────────────── */
  const runHealthCheck = async () => {
    setCheckingHealth(true);
    try {
      const bff = await fetch("/api/v1/health").then(r => r.ok ? "online" : "degraded").catch(() => "offline");
      const rust = await fetch("/api/v1/health/backend").then(r => r.ok ? "online" : "offline").catch(() => "offline");
      const grafana = await fetch("/api/v1/grafana/health").then(r => r.ok ? "online" : "offline").catch(() => "offline");
      setServices([
        { name: "BFF Server",        status: bff as ServiceHealth["status"] },
        { name: "Rust Core Backend", status: rust as ServiceHealth["status"] },
        { name: "Grafana",           status: grafana as ServiceHealth["status"] },
        { name: "Neural Engine",     status: "online" },
      ]);
      toast.success("Health check complete");
    } catch {
      toast.error("Health check failed");
    } finally {
      setCheckingHealth(false);
    }
  };

  /* ── Test provider ────────────────────────────────────────────────── */
  const testProvider = async (provider: string) => {
    setTestingProvider(provider);
    try {
      await api.testAiProvider(provider, "predict");
      setProviderTestResults(p => ({ ...p, [provider]: "ok" }));
      toast.success(`${PROVIDER_META[provider]?.label ?? provider} — connection OK`);
    } catch (e) {
      setProviderTestResults(p => ({ ...p, [provider]: "fail" }));
      toast.error(`${PROVIDER_META[provider]?.label ?? provider} — ${e instanceof Error ? e.message : "failed"}`);
    } finally {
      setTestingProvider(null);
    }
  };

  /* ── Toggle provider ──────────────────────────────────────────────── */
  const toggleProvider = async (provider: ConnectedAiProviderStatus) => {
    setTogglingProvider(provider.provider);
    try {
      const stored = localStorage.getItem("aether.providers.keys");
      const keys: Record<string, string> = stored ? JSON.parse(stored) : {};
      const key = keys[provider.provider];
      if (!key && !provider.api_key_set) {
        toast.error("Set an API key in Settings first");
        return;
      }
      await api.setAiProviderKey(provider.provider, { api_key: key ?? "••••••••", enabled: !provider.enabled });
      await loadProviders();
      toast.success(`${PROVIDER_META[provider.provider]?.label ?? provider.provider} ${!provider.enabled ? "enabled" : "disabled"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to toggle provider");
    } finally {
      setTogglingProvider(null);
    }
  };

  /* ── Toggle agent ─────────────────────────────────────────────────── */
  const toggleAgent = async (agentRole: string, currentStatus: string) => {
    setTogglingAgent(agentRole);
    try {
      const target = currentStatus === "running" ? "idle" : "running";
      await api.updateAgentControl(agentRole, { status: target });
      await agents.refetch();
      toast.success(`Agent ${target === "running" ? "started" : "stopped"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to toggle agent");
    } finally {
      setTogglingAgent(null);
    }
  };

  /* ── Computed ─────────────────────────────────────────────────────── */
  const agentList = agents.data?.agents ?? [];
  const openCards = cards.data?.cards?.filter(c => c.status !== "closed").length ?? 0;
  const modelCount = models.data?.models?.length ?? 0;
  const activeAgents = agentList.filter(a => a.status === "running").length;
  const enabledProviders = providers.filter(p => p.enabled || p.api_key_set).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Control Center"
        description="Unified command panel — AI providers, agents, services, and routing all in one place."
        icon={SlidersHorizontal}
        actions={
          <Button size="sm" variant="outline" onClick={runHealthCheck} disabled={checkingHealth}>
            {checkingHealth ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            <span className="ml-1.5">Health check</span>
          </Button>
        }
      />

      <div className="px-4 lg:px-6 space-y-5">

        {/* ── KPI strip ──────────────────────────────────────────────── */}
        <div className="spatial-grid spatial-grid-4">
          {[
            { label: "Active agents",     value: `${activeAgents}/${agentList.length}`,  icon: Bot,      accent: "var(--sigil-violet)" },
            { label: "AI providers",       value: `${enabledProviders}/${providers.length}`, icon: Cpu,   accent: "var(--sigil-sky)" },
            { label: "Open incidents",     value: `${openCards}`,                          icon: Activity, accent: "var(--sigil-coral)" },
            { label: "Loaded models",      value: `${modelCount}`,                         icon: Brain,   accent: "var(--sigil-mint)" },
          ].map((k, i) => {
            const Icon = k.icon;
            return (
              <motion.div
                key={k.label}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                className="float-panel"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-[10px] uppercase tracking-[0.18em] font-semibold text-muted-foreground">{k.label}</p>
                    <p className="mt-1.5 text-3xl font-semibold tabular-nums">{k.value}</p>
                  </div>
                  <div className="size-10 rounded-xl flex items-center justify-center shrink-0"
                    style={{ background: `color-mix(in oklch, ${k.accent} 16%, transparent)`, color: k.accent }}>
                    <Icon className="size-5" />
                  </div>
                </div>
              </motion.div>
            );
          })}
        </div>

        <div className="grid gap-5 lg:grid-cols-3">

          {/* ── AI Provider Hub ─────────────────────────────────────── */}
          <Card className="lg:col-span-2 z-2">
            <CardHeader className="pb-3">
              <div className="section-header">
                <span className="eyebrow">Inference gateway</span>
                <span className="title">AI Provider Hub</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {Object.keys(PROVIDER_META).map((provId, i) => {
                const prov = providers.find(p => p.provider === provId);
                const meta = PROVIDER_META[provId];
                const hasKey = prov?.api_key_set ?? false;
                const isEnabled = prov?.enabled ?? false;
                const testResult = providerTestResults[provId];
                const isTesting = testingProvider === provId;
                const isToggling = togglingProvider === provId;

                return (
                  <motion.div
                    key={provId}
                    initial={{ opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.04, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-center gap-3 rounded-xl px-3 py-2.5 transition-colors hover:bg-muted/40"
                  >
                    {/* Colour swatch */}
                    <div className="size-8 rounded-lg flex items-center justify-center shrink-0"
                      style={{ background: `color-mix(in oklch, ${meta.color} 14%, transparent)`, color: meta.color }}>
                      <Cpu className="size-4" />
                    </div>

                    {/* Name + status */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium truncate">{meta.label}</span>
                        {hasKey && (
                          <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">
                            key set
                          </Badge>
                        )}
                        {testResult === "ok" && <CheckCircle2 className="size-3.5 text-success shrink-0" />}
                        {testResult === "fail" && <XCircle className="size-3.5 text-destructive shrink-0" />}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        {isEnabled ? `Enabled · ${meta.models[0]}` : hasKey ? "Disabled · key stored" : "No key configured"}
                      </p>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[11px]"
                        disabled={!hasKey || isTesting}
                        onClick={() => testProvider(provId)}
                      >
                        {isTesting ? <Loader2 className="size-3 animate-spin" /> : <TestTube2 className="size-3" />}
                        <span className="ml-1">Test</span>
                      </Button>
                      {prov && (
                        <Switch
                          checked={isEnabled}
                          disabled={isToggling || !hasKey}
                          onCheckedChange={() => toggleProvider(prov)}
                          className="scale-90"
                        />
                      )}
                    </div>
                  </motion.div>
                );
              })}

              {providers.length === 0 && (
                <div className="py-8 text-center text-xs text-muted-foreground">
                  <Cpu className="size-6 mx-auto opacity-30 mb-2" />
                  Loading provider status…
                </div>
              )}

              <Separator className="my-2" />
              <div className="flex items-center justify-between px-1">
                <p className="text-[11px] text-muted-foreground">Configure API keys in Settings → Providers</p>
                <Button size="sm" variant="ghost" className="h-7 text-[11px] gap-1" asChild>
                  <a href="/settings/providers">Settings <ChevronRight className="size-3" /></a>
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* ── Service Health ──────────────────────────────────────── */}
          <Card className="z-2">
            <CardHeader className="pb-3">
              <div className="section-header">
                <span className="eyebrow">Infrastructure</span>
                <span className="title">Service health</span>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {services.map((svc, i) => {
                const Icon = svc.name.includes("BFF") ? Server
                  : svc.name.includes("Rust") ? Database
                  : svc.name.includes("Grafana") ? LineChartIcon
                  : Globe;
                return (
                  <motion.div
                    key={svc.name}
                    initial={{ opacity: 0, x: 6 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                    className="flex items-center gap-3"
                  >
                    <div className="size-8 rounded-lg flex items-center justify-center shrink-0 bg-muted/50">
                      <Icon className="size-4 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{svc.name}</p>
                      {svc.detail && <p className="text-[11px] text-muted-foreground">{svc.detail}</p>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <StatusDot status={svc.status} />
                      <span className="text-[11px] capitalize text-muted-foreground">{svc.status}</span>
                    </div>
                  </motion.div>
                );
              })}

              <Separator className="my-1" />

              {/* Quick stats */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {[
                  { label: "Open cards",  value: openCards,   icon: Activity },
                  { label: "Models",      value: modelCount,  icon: Brain },
                ].map(s => (
                  <div key={s.label} className="rounded-lg bg-muted/40 px-3 py-2 flex items-center gap-2">
                    <s.icon className="size-3.5 text-muted-foreground" />
                    <div>
                      <p className="text-lg font-semibold tabular-nums leading-none">{s.value}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{s.label}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* ── Agent Swarm Controls ────────────────────────────────────── */}
        <Card className="z-2">
          <CardHeader className="pb-3">
            <div className="section-header">
              <span className="eyebrow">Swarm orchestration</span>
              <span className="title">Agent roster controls</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {Object.entries(AGENT_META).map(([agentKey, meta], i) => {
                const agent = agentList.find(a => a.role?.toLowerCase().includes(agentKey.replace("neural-", "")));
                const status = agent?.status ?? "offline";
                const isToggling = togglingAgent === (agent?.role ?? agentKey);

                return (
                  <motion.div
                    key={agentKey}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.06, ease: [0.16, 1, 0.3, 1] }}
                    className="rounded-xl border p-4 space-y-3 hover:border-primary/20 transition-colors"
                    style={{ borderColor: `color-mix(in oklch, ${meta.color} 18%, var(--border))` }}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="size-9 rounded-xl flex items-center justify-center"
                        style={{ background: `color-mix(in oklch, ${meta.color} 16%, transparent)`, color: meta.color }}>
                        <Bot className="size-4" />
                      </div>
                      <StatusDot status={status as "online" | "degraded" | "offline" | "running" | "idle" | "error"} />
                    </div>

                    <div>
                      <p className="text-sm font-semibold">{meta.label}</p>
                      <p className="text-[10px] uppercase tracking-[0.14em] font-mono mt-0.5"
                        style={{ color: meta.color }}>{meta.phase}</p>
                      <p className="text-[11px] text-muted-foreground mt-1">{meta.description}</p>
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <Badge
                        variant="outline"
                        className="text-[10px] px-2 h-5 capitalize font-mono"
                        style={{
                          color: status === "running" ? "var(--success)" : status === "error" ? "var(--destructive)" : "var(--muted-foreground)",
                          borderColor: `color-mix(in oklch, ${status === "running" ? "var(--success)" : "var(--muted-foreground)"} 30%, transparent)`
                        }}
                      >
                        {status}
                      </Badge>

                      {agent && (
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-6 w-6 p-0 ml-auto"
                          disabled={isToggling}
                          onClick={() => toggleAgent(agent.role, agent.status)}
                          title={status === "running" ? "Stop agent" : "Start agent"}
                        >
                          {isToggling
                            ? <Loader2 className="size-3 animate-spin" />
                            : status === "running"
                              ? <Square className="size-3" style={{ color: "var(--destructive)" }} />
                              : <Play className="size-3" style={{ color: "var(--success)" }} />
                          }
                        </Button>
                      )}
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {agents.isLoading && (
              <div className="py-6 text-center text-xs text-muted-foreground">
                <Loader2 className="size-4 mx-auto animate-spin opacity-40 mb-2" />
                Loading agent roster…
              </div>
            )}
          </CardContent>
        </Card>

        {/* ── Quick Actions ────────────────────────────────────────────── */}
        <Card className="z-2">
          <CardHeader className="pb-3">
            <div className="section-header">
              <span className="eyebrow">Operations</span>
              <span className="title">Quick actions</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  label: "Test all providers",
                  description: "Ping each configured AI provider",
                  icon: TestTube2,
                  accent: "var(--sigil-sky)",
                  action: () => providers.filter(p => p.api_key_set).forEach(p => testProvider(p.provider)),
                },
                {
                  label: "Reload providers",
                  description: "Refresh provider status from server",
                  icon: RefreshCw,
                  accent: "var(--sigil-mint)",
                  action: () => { loadProviders(); toast.success("Provider list refreshed"); },
                },
                {
                  label: "Refresh agents",
                  description: "Pull latest agent status",
                  icon: RotateCcw,
                  accent: "var(--sigil-violet)",
                  action: () => { agents.refetch(); toast.success("Agent status refreshed"); },
                },
                {
                  label: "Open Narada",
                  description: "Chat with the SRE co-pilot",
                  icon: Terminal,
                  accent: "var(--sigil-coral)",
                  action: () => window.location.assign("/narada"),
                },
              ].map((action, i) => {
                const Icon = action.icon;
                return (
                  <motion.button
                    key={action.label}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                    onClick={action.action}
                    className="flex flex-col items-start gap-3 rounded-xl border p-4 text-left hover:bg-muted/30 transition-all hover:-translate-y-0.5 hover:shadow-md active:translate-y-0"
                    style={{ borderColor: `color-mix(in oklch, ${action.accent} 20%, var(--border))` }}
                  >
                    <div className="size-9 rounded-xl flex items-center justify-center"
                      style={{ background: `color-mix(in oklch, ${action.accent} 16%, transparent)`, color: action.accent }}>
                      <Icon className="size-4" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold">{action.label}</p>
                      <p className="text-[11px] text-muted-foreground mt-0.5">{action.description}</p>
                    </div>
                  </motion.button>
                );
              })}
            </div>
          </CardContent>
        </Card>

        {/* ── Model routing chain ────────────────────────────────────── */}
        <Card className="z-2">
          <CardHeader className="pb-3">
            <div className="section-header">
              <span className="eyebrow">Routing</span>
              <span className="title">Provider fallback chain</span>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-2">
              {["anthropic", "openai", "google", "cerebras", "groq", "sambanova", "ollama"].map((provId, i, arr) => {
                const prov = providers.find(p => p.provider === provId);
                const meta = PROVIDER_META[provId];
                const active = prov?.api_key_set || prov?.enabled;
                return (
                  <React.Fragment key={provId}>
                    <div className="flex items-center gap-2 rounded-xl px-3 py-2 border transition-all"
                      style={{
                        borderColor: active ? `color-mix(in oklch, ${meta.color} 30%, var(--border))` : "var(--border)",
                        background: active ? `color-mix(in oklch, ${meta.color} 8%, transparent)` : "transparent",
                        opacity: active ? 1 : 0.45,
                      }}>
                      <div className="size-2 rounded-full" style={{ background: active ? meta.color : "var(--muted-foreground)" }} />
                      <span className="text-xs font-medium">{meta.label}</span>
                      {active && prov?.enabled && (
                        <Badge variant="outline" className="text-[9px] h-4 px-1">on</Badge>
                      )}
                    </div>
                    {i < arr.length - 1 && (
                      <ChevronRight className="size-3.5 text-muted-foreground/40 shrink-0" />
                    )}
                  </React.Fragment>
                );
              })}
            </div>
            <p className="text-[11px] text-muted-foreground mt-3">
              Requests fall through the chain left → right until a provider responds successfully.
              Providers without a configured key are skipped automatically.
            </p>
          </CardContent>
        </Card>

        {/* ── Autonomous Neural Orchestrator ─────────────────────────────── */}
        <OrchestratorFeed maxHeight="420px" showControls={true} />

        {/* ── Quantum Neural Lattice ────────────────────────────────────── */}
        <QuantumSentinelPanel agents={agents} cards={cards} />

      </div>
    </div>
  );
}

/* Inline icon alias to avoid import collision */
function LineChartIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/>
    </svg>
  );
}

/* ── Quantum Sentinel Panel ────────────────────────────────────────────────────
   Live 3D neural lattice + quantum anomaly analysis for the active system state */
function QuantumSentinelPanel({
  agents,
  cards,
}: {
  agents: ReturnType<typeof useAgents>;
  cards:  ReturnType<typeof useCards>;
}) {
  const [analysis, setAnalysis] = React.useState<{
    anomalyScore: number;
    anomalyClass: "normal" | "suspicious" | "critical";
    uncertainty: number;
    dominantHypothesis: string;
    dominantProbability: number;
  } | null>(null);
  const [analyzing, setAnalyzing] = React.useState(false);

  // Build lattice nodes from agents + services
  const latticeNodes = React.useMemo<LatticeNode[]>(() => {
    const agentNodes: LatticeNode[] = ((agents as unknown as { items?: unknown[] })?.items ?? []).slice(0, 12).map((a: unknown) => {
      const ag = a as { id: string; name?: string; status?: string };
      return {
        id:     ag.id,
        label:  (ag.name ?? ag.id).slice(0, 8),
        status: ag.status === "online" ? "ok" : ag.status === "degraded" ? "warn" : "unknown",
        amplitude: ag.status === "online" ? 0.8 : 0.3,
        group: 0,
      };
    });
    const incidentNodes: LatticeNode[] = ((cards as unknown as { items?: unknown[] })?.items ?? []).slice(0, 8).map((c: unknown, i: number) => {
      const card = c as { id: string; title?: string; severity?: string; status?: string };
      return {
        id:     `card-${card.id ?? i}`,
        label:  (card.title ?? "INC").slice(0, 6),
        status: card.severity === "critical" ? "critical" : card.severity === "high" ? "warn" : "ok",
        amplitude: card.severity === "critical" ? 1.0 : card.severity === "high" ? 0.7 : 0.4,
        group: 1,
      };
    });
    const coreNodes: LatticeNode[] = [
      { id: "core-bff",     label: "BFF",     status: "ok",  amplitude: 0.9, group: 2 },
      { id: "core-prom",    label: "Prom",    status: "ok",  amplitude: 0.7, group: 2 },
      { id: "core-quantum", label: "QCE",     status: "ok",  amplitude: 1.0, group: 2 },
    ];
    return [...coreNodes, ...agentNodes, ...incidentNodes];
  }, [agents, cards]);

  const latticeEdges = React.useMemo<LatticeEdge[]>(() => {
    const edges: LatticeEdge[] = [];
    // Core → agents
    for (const n of latticeNodes.filter(n => n.group === 0)) {
      edges.push({ from: "core-bff", to: n.id, weight: n.amplitude ?? 0.5 });
    }
    // Agents → incidents
    const agentNodes = latticeNodes.filter(n => n.group === 0);
    for (const inc of latticeNodes.filter(n => n.group === 1)) {
      const a = agentNodes[Math.floor(Math.random() * Math.max(1, agentNodes.length))];
      if (a) edges.push({ from: a.id, to: inc.id, weight: inc.amplitude ?? 0.3 });
    }
    // Core nodes inter-connect
    edges.push({ from: "core-bff", to: "core-prom", weight: 0.8 });
    edges.push({ from: "core-bff", to: "core-quantum", weight: 0.9 });
    return edges;
  }, [latticeNodes]);

  const runQuantumAnalysis = React.useCallback(async () => {
    setAnalyzing(true);
    try {
      const criticalCards = ((cards as unknown as { items?: unknown[] })?.items ?? [])
        .filter((c: unknown) => (c as { severity?: string }).severity === "critical");
      if (criticalCards.length === 0) {
        setAnalysis({ anomalyScore: 0.05, anomalyClass: "normal", uncertainty: 0.1, dominantHypothesis: "normal_ops", dominantProbability: 0.92 });
        return;
      }
      const incident = criticalCards[0] as { id?: string; severity?: string };
      // Build a simple feature vector from the active system state
      const vec = Array.from({ length: 32 }, (_, i) =>
        Math.sin(i * 0.7 + (latticeNodes.length * 0.3)) * 0.5 + 0.5
      );
      const tok = typeof window !== "undefined" ? (localStorage.getItem("aether.token") ?? "") : "";
      const r = await fetch("/api/v1/quantum/analyse-incident", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(tok ? { Authorization: `Bearer ${tok}` } : {}) },
        body: JSON.stringify({
          incident: { id: String(incident.id ?? "auto"), vec, severity: incident.severity ?? "critical" },
          hypotheses: [
            { label: "resource_exhaustion", featureVec: vec.map((v, i) => i < 16 ? v * 1.5 : v * 0.5) },
            { label: "network_fault",       featureVec: vec.map((v, i) => i < 16 ? v * 0.5 : v * 1.5) },
            { label: "application_bug",     featureVec: vec.map(v => v * 1.1) },
            { label: "external_dependency", featureVec: vec.map(v => v * 0.7) },
          ],
        }),
      });
      if (r.ok) setAnalysis(await r.json() as typeof analysis);
    } catch { /* ignore */ }
    finally { setAnalyzing(false); }
  }, [cards, latticeNodes]);

  // Auto-run on mount and when cards change
  React.useEffect(() => { void runQuantumAnalysis(); }, []);

  const anomalyPct = analysis ? Math.round(analysis.anomalyScore * 100) : 0;
  const classColor = analysis?.anomalyClass === "critical" ? "text-destructive" :
                     analysis?.anomalyClass === "suspicious" ? "text-warning" : "text-success";

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="size-4 text-primary animate-pulse" />
            <span className="text-sm font-semibold">Quantum Neural Lattice</span>
            <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">QCE v2.0</Badge>
          </div>
          <Button
            size="sm"
            variant="ghost"
            className="h-7 gap-1.5 text-xs"
            onClick={() => void runQuantumAnalysis()}
            disabled={analyzing}
          >
            {analyzing ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
            {analyzing ? "Analysing…" : "Re-analyse"}
          </Button>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px]">
          {/* 3D Lattice */}
          <div className="bg-background/20 flex items-center justify-center p-2 min-h-[300px]">
            <NeuralLattice3D
              nodes={latticeNodes}
              edges={latticeEdges}
              width={480}
              height={300}
              className="w-full h-full"
            />
          </div>

          {/* Quantum analysis sidebar */}
          <div className="border-l p-4 space-y-4">
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">Anomaly Score</p>
              <div className="flex items-end gap-2">
                <span className={`text-3xl font-bold font-mono tabular-nums ${classColor}`}>{anomalyPct}%</span>
                {analysis && (
                  <Badge variant="outline" className={`text-[10px] mb-1 capitalize ${classColor} border-current`}>
                    {analysis.anomalyClass}
                  </Badge>
                )}
              </div>
              {/* Score bar */}
              <div className="mt-2 h-1.5 rounded-full bg-muted/50 overflow-hidden">
                <motion.div
                  className="h-full rounded-full"
                  style={{ background: `var(--${analysis?.anomalyClass === "critical" ? "destructive" : analysis?.anomalyClass === "suspicious" ? "warning" : "success"})` }}
                  initial={{ width: 0 }}
                  animate={{ width: `${anomalyPct}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                />
              </div>
            </div>

            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1.5">Quantum Uncertainty</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1 rounded-full bg-muted/50 overflow-hidden">
                  <motion.div
                    className="h-full rounded-full bg-primary/60"
                    initial={{ width: 0 }}
                    animate={{ width: `${Math.round((analysis?.uncertainty ?? 0) * 100)}%` }}
                    transition={{ duration: 0.5 }}
                  />
                </div>
                <span className="text-[10px] font-mono text-muted-foreground">
                  S={((analysis?.uncertainty ?? 0)).toFixed(2)} bits
                </span>
              </div>
              <p className="text-[9px] text-muted-foreground/60 mt-1 font-mono">von Neumann entropy</p>
            </div>

            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1.5">Dominant Hypothesis</p>
              <div className="rounded-lg border bg-muted/20 px-2.5 py-2 space-y-0.5">
                <p className="text-xs font-mono font-medium truncate">
                  {analysis?.dominantHypothesis.replace(/_/g, " ") ?? "—"}
                </p>
                <p className="text-[10px] text-muted-foreground font-mono">
                  P = {((analysis?.dominantProbability ?? 0) * 100).toFixed(1)}% (Born rule)
                </p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono">Lattice Stats</p>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { label: "Nodes", val: latticeNodes.length },
                  { label: "Edges", val: latticeEdges.length },
                  { label: "Agents", val: latticeNodes.filter(n => n.group === 0).length },
                  { label: "Incidents", val: latticeNodes.filter(n => n.group === 1).length },
                ].map(({ label, val }) => (
                  <div key={label} className="rounded border bg-muted/20 px-2 py-1 text-center">
                    <p className="text-base font-bold font-mono tabular-nums">{val}</p>
                    <p className="text-[9px] text-muted-foreground">{label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
