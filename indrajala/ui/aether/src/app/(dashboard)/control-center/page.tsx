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
import { useSystemHealth } from "@/stores/systemHealth";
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
const PROVIDER_META: Record<string, { label: string; color: string; tier: string }> = {
  groq:      { label: "Neural LPU Engine",       color: "var(--sigil-coral)",       tier: "Tier I · Rapid Response" },
  cerebras:  { label: "Neural WSC Engine",       color: "var(--sigil-sky)",         tier: "Tier I · Rapid Response" },
  sambanova: { label: "Neural RDU Engine",       color: "var(--sigil-amber)",       tier: "Tier III · Supreme Reasoning" },
  openai:    { label: "Neural Synthesis Engine", color: "var(--sigil-mint)",        tier: "Tier II · Deep Synthesis" },
  anthropic: { label: "Neural Deep Engine",      color: "var(--sigil-violet)",      tier: "Tier II · Deep Synthesis" },
  google:    { label: "Neural Vision Engine",    color: "var(--sigil-rose)",        tier: "Tier II · Deep Synthesis" },
  ollama:    { label: "Neural Local Engine",     color: "var(--muted-foreground)",  tier: "Local · On-Device" },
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
                        {isEnabled ? `Active · ${meta.tier}` : hasKey ? "Configured · inactive" : "No credentials configured"}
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

/* ── Quantum types ────────────────────────────────────────────────────────── */
interface QuantumState {
  systemAnomalyScore: number;
  systemAnomalyClass: "normal" | "suspicious" | "critical";
  systemEntropy: number;
  cardCount: number;
  entangledPairCount: number;
  cardScores: Array<{
    id: string; title: string; severity: string; status: string;
    quantumScore: number; quantumClass: string;
    quantumUncertainty: number; quantumHypothesis: string; quantumConfidence: number;
  }>;
  entangledPairs: Array<{ idA: string; idB: string; titleA: string; titleB: string; strength: number }>;
  coherenceTimeSecs: number;
  timestamp: string;
}

/* ── Quantum Sentinel Panel ────────────────────────────────────────────────────
   Polls /quantum/state every 15s. Shows:
   - 3D neural lattice with entanglement edges for quantum-correlated incidents
   - Per-card anomaly scores, quantum classes and hypothesis
   - System-level anomaly + von Neumann entropy
   - Entangled pair list with concurrence strength */
function QuantumSentinelPanel({
  agents,
  cards,
}: {
  agents: ReturnType<typeof useAgents>;
  cards:  ReturnType<typeof useCards>;
}) {
  const [qState, setQState] = React.useState<QuantumState | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [lastUpdated, setLastUpdated] = React.useState<Date | null>(null);
  const sysHealth = useSystemHealth();

  const fetchQuantumState = React.useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/v1/quantum/state");
      if (r.ok) {
        setQState(await r.json() as QuantumState);
        setLastUpdated(new Date());
      }
    } catch { /* best-effort */ }
    finally { setLoading(false); }
  }, []);

  // Auto-poll every 15 seconds
  React.useEffect(() => {
    void fetchQuantumState();
    const id = setInterval(() => { void fetchQuantumState(); }, 15_000);
    return () => clearInterval(id);
  }, [fetchQuantumState]);

  // Build quantum-aware lattice nodes
  const latticeNodes = React.useMemo<LatticeNode[]>(() => {
    const agentNodes: LatticeNode[] = ((agents as unknown as { items?: unknown[] })?.items ?? []).slice(0, 10).map((a: unknown) => {
      const ag = a as { id: string; name?: string; status?: string };
      return {
        id:        ag.id,
        label:     (ag.name ?? ag.id).slice(0, 8),
        status:    ag.status === "online" ? "ok" : ag.status === "degraded" ? "warn" : "unknown",
        amplitude: ag.status === "online" ? 0.85 : 0.3,
        group: 0,
      };
    });

    // Enrich incident nodes with live quantum scores from /quantum/state
    const qScoreMap = new Map(qState?.cardScores.map(c => [c.id, c]) ?? []);
    const incidentNodes: LatticeNode[] = ((cards as unknown as { items?: unknown[] })?.items ?? []).slice(0, 10).map((c: unknown, i: number) => {
      const card = c as { id: string; title?: string; severity?: string };
      const qs = qScoreMap.get(card.id ?? "");
      const qAmplitude = qs ? Math.max(0.2, qs.quantumScore) : (card.severity === "critical" ? 0.9 : 0.4);
      return {
        id:        `card-${card.id ?? i}`,
        label:     (card.title ?? "INC").slice(0, 6),
        status:    qs?.quantumClass === "critical" ? "critical" : qs?.quantumClass === "suspicious" ? "warn" : card.severity === "critical" ? "critical" : "ok",
        amplitude: qAmplitude,
        group: 1,
      };
    });

    const platformNodeStatus = sysHealth.status === "ok" ? "ok" : sysHealth.status === "warn" ? "warn" : sysHealth.status === "critical" ? "critical" : "unknown";
    const coreNodes: LatticeNode[] = [
      { id: "core-bff",     label: "BFF",      status: platformNodeStatus, amplitude: sysHealth.criticalCount > 0 ? 0.95 : 0.9, group: 2 },
      { id: "core-prom",    label: "Prom",     status: "ok",               amplitude: 0.7, group: 2 },
      { id: "core-quantum", label: "QCE",      status: "ok",               amplitude: 1.0, group: 2 },
    ];
    return [...coreNodes, ...agentNodes, ...incidentNodes];
  }, [agents, cards, qState, sysHealth]);

  const latticeEdges = React.useMemo<LatticeEdge[]>(() => {
    const edges: LatticeEdge[] = [];
    // Core inter-connects
    edges.push({ from: "core-bff", to: "core-prom",    weight: 0.8 });
    edges.push({ from: "core-bff", to: "core-quantum", weight: 0.95 });
    // Core → agents
    for (const n of latticeNodes.filter(n => n.group === 0)) {
      edges.push({ from: "core-bff", to: n.id, weight: n.amplitude ?? 0.5 });
    }
    // Agents → incidents (deterministic mapping by index, not random)
    const agentNodes = latticeNodes.filter(n => n.group === 0);
    latticeNodes.filter(n => n.group === 1).forEach((inc, i) => {
      if (agentNodes.length > 0) {
        const a = agentNodes[i % agentNodes.length]!;
        edges.push({ from: a.id, to: inc.id, weight: inc.amplitude ?? 0.3 });
      }
    });
    // Quantum entanglement edges (high-strength pairs from /quantum/state)
    if (qState?.entangledPairs) {
      for (const pair of qState.entangledPairs.slice(0, 8)) {
        const fromId = `card-${pair.idA}`;
        const toId   = `card-${pair.idB}`;
        if (latticeNodes.some(n => n.id === fromId) && latticeNodes.some(n => n.id === toId)) {
          edges.push({ from: fromId, to: toId, weight: pair.strength });
        }
      }
    }
    return edges;
  }, [latticeNodes, qState]);

  const systemAnomPct = qState ? Math.round(qState.systemAnomalyScore * 100) : 0;
  const sysClass      = qState?.systemAnomalyClass ?? "normal";
  const classColor    = sysClass === "critical" ? "text-destructive" : sysClass === "suspicious" ? "text-amber-400" : "text-emerald-400";

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Brain className="size-4 text-primary animate-pulse" />
            <span className="text-sm font-semibold">Quantum Cognition Engine</span>
            <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">QCE v3.0</Badge>
            {qState && (
              <Badge
                variant="outline"
                className={`text-[10px] font-mono h-5 px-1.5 capitalize border-current ${classColor}`}
              >
                {sysClass}
              </Badge>
            )}
          </div>
          <div className="flex items-center gap-2">
            {lastUpdated && (
              <span className="text-[10px] text-muted-foreground font-mono">
                {lastUpdated.toLocaleTimeString()}
              </span>
            )}
            <Button size="sm" variant="ghost" className="h-7 gap-1.5 text-xs"
              onClick={() => void fetchQuantumState()} disabled={loading}>
              {loading ? <Loader2 className="size-3 animate-spin" /> : <RefreshCw className="size-3" />}
              {loading ? "Scanning…" : "Rescan"}
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px]">
          {/* 3D Lattice — quantum-entangled edges highlight correlated incidents */}
          <div className="bg-background/20 flex items-center justify-center p-2 min-h-[320px]">
            <NeuralLattice3D nodes={latticeNodes} edges={latticeEdges} width={500} height={320} className="w-full h-full" />
          </div>

          {/* Quantum intelligence sidebar */}
          <div className="border-l p-4 space-y-3 overflow-y-auto max-h-[320px]">
            {/* System anomaly score */}
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">System Anomaly</p>
              <div className="flex items-end gap-2">
                <span className={`text-3xl font-bold font-mono tabular-nums ${classColor}`}>{systemAnomPct}%</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded-full bg-muted/50 overflow-hidden">
                <motion.div className="h-full rounded-full"
                  style={{ background: sysClass === "critical" ? "var(--destructive)" : sysClass === "suspicious" ? "#f59e0b" : "#10b981" }}
                  initial={{ width: 0 }} animate={{ width: `${systemAnomPct}%` }}
                  transition={{ duration: 0.6, ease: "easeOut" }} />
              </div>
            </div>

            {/* von Neumann entropy */}
            <div>
              <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1">Quantum Entropy</p>
              <div className="flex items-center gap-2">
                <div className="flex-1 h-1 rounded-full bg-muted/50 overflow-hidden">
                  <motion.div className="h-full rounded-full bg-primary/60"
                    initial={{ width: 0 }} animate={{ width: `${Math.round((qState?.systemEntropy ?? 0) * 100)}%` }}
                    transition={{ duration: 0.5 }} />
                </div>
                <span className="text-[10px] font-mono text-muted-foreground tabular-nums">
                  S={(qState?.systemEntropy ?? 0).toFixed(3)}
                </span>
              </div>
              <p className="text-[9px] text-muted-foreground/60 mt-0.5 font-mono">von Neumann entropy</p>
            </div>

            {/* Top anomalous incidents */}
            {(qState?.cardScores ?? []).length > 0 && (
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1.5">Quantum-Ranked Incidents</p>
                <div className="space-y-1">
                  {qState!.cardScores.slice(0, 4).map(c => (
                    <div key={c.id} className="flex items-center gap-1.5 rounded border bg-muted/20 px-2 py-1">
                      <div className={`size-1.5 rounded-full shrink-0 ${c.quantumClass === "critical" ? "bg-destructive" : c.quantumClass === "suspicious" ? "bg-amber-400" : "bg-emerald-400"}`} />
                      <span className="text-[10px] font-mono truncate flex-1">{c.title.slice(0, 22)}</span>
                      <span className="text-[10px] font-mono tabular-nums text-muted-foreground shrink-0">{Math.round(c.quantumScore * 100)}%</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Entangled pairs */}
            {(qState?.entangledPairs ?? []).length > 0 && (
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground font-mono mb-1.5">
                  Entangled Pairs <span className="text-primary">({qState!.entangledPairCount})</span>
                </p>
                <div className="space-y-1">
                  {qState!.entangledPairs.slice(0, 3).map((p, i) => (
                    <div key={i} className="rounded border border-primary/20 bg-primary/5 px-2 py-1">
                      <p className="text-[9px] font-mono text-primary/80 truncate">
                        {p.titleA.slice(0, 14)} ⟷ {p.titleB.slice(0, 14)}
                      </p>
                      <p className="text-[9px] font-mono text-muted-foreground">F={p.strength.toFixed(3)}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Lattice stats */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              {[
                { label: "Nodes",    val: latticeNodes.length },
                { label: "Edges",    val: latticeEdges.length },
                { label: "Coherence", val: `${qState?.coherenceTimeSecs ?? 0}s` },
                { label: "Entangled", val: qState?.entangledPairCount ?? 0 },
              ].map(({ label, val }) => (
                <div key={label} className="rounded border bg-muted/20 px-2 py-1 text-center">
                  <p className="text-sm font-bold font-mono tabular-nums">{val}</p>
                  <p className="text-[9px] text-muted-foreground">{label}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
