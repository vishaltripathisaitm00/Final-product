"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Rocket, CheckCircle2, AlertTriangle, Clock,
  RotateCcw, RefreshCw, Plus, Loader2, Zap,
  Activity, Shield, GitMerge, ArrowRight,
  Gauge, ToggleLeft, ToggleRight, FlaskConical,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useArgoCDApps, useDevOpsAction, useDevOpsOrchestratorStatus } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface ArgoCDApp {
  metadata: { name: string; namespace: string; labels?: Record<string, string> };
  spec: {
    destination: { server: string; namespace: string };
    project: string;
    source?: { repoURL?: string; path?: string; targetRevision?: string };
  };
  status: {
    sync: { status: string; revision?: string };
    health: { status: string };
    operationState?: { phase: string; message?: string; startedAt?: string; finishedAt?: string };
    summary?: { images?: string[] };
  };
}

interface ArgoCDData { items?: ArgoCDApp[] }

// ── Helpers ────────────────────────────────────────────────────────────────

function deploymentStatus(app: ArgoCDApp): "deployed" | "deploying" | "failed" | "pending" {
  const op = app.status.operationState?.phase;
  if (op === "Running") return "deploying";
  if (op === "Error" || op === "Failed") return "failed";
  if (app.status.health.status === "Healthy" && app.status.sync.status === "Synced") return "deployed";
  return "pending";
}

const DEPLOY_CONFIG = {
  deployed:  { icon: CheckCircle2, colorClass: "text-emerald-400", label: "Live",      badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  deploying: { icon: Loader2,      colorClass: "text-blue-400",    label: "Deploying", badge: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  failed:    { icon: AlertTriangle, colorClass: "text-red-400",    label: "Failed",    badge: "bg-red-500/10 text-red-400 border-red-500/20" },
  pending:   { icon: Clock,        colorClass: "text-muted-foreground", label: "Pending", badge: "bg-muted/60 text-muted-foreground border-border" },
};

function shortRev(rev?: string) { return rev ? rev.slice(0, 8) : "—"; }

function detectStrategy(app: ArgoCDApp): "canary" | "bluegreen" | "rolling" {
  const labels = app.metadata.labels ?? {};
  const name = app.metadata.name.toLowerCase();
  if (labels["rollout.argoproj.io/strategy"] === "canary" || name.includes("canary")) return "canary";
  if (labels["rollout.argoproj.io/strategy"] === "blueGreen" || name.includes("blue") || name.includes("green")) return "bluegreen";
  return "rolling";
}

const STRATEGY_BADGE: Record<string, string> = {
  canary:    "bg-violet-500/10 text-violet-400 border-violet-500/20",
  bluegreen: "bg-sky-500/10 text-sky-400 border-sky-500/20",
  rolling:   "bg-muted/40 text-muted-foreground border-border",
};

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <Rocket className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No deployment connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect ArgoCD from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to see live deployments, canary controls and rollback.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms"><Plus className="size-3.5 mr-1.5" />Connect ArgoCD</a>
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Canary controls ────────────────────────────────────────────────────────

function CanaryControls({ app, connectorId }: { app: ArgoCDApp; connectorId: string }) {
  const action = useDevOpsAction();
  const [weight, setWeight] = React.useState(20);

  const promote = async () => {
    const t = toast.loading(`Promoting canary ${app.metadata.name} to ${weight}%…`);
    const r = await action.mutateAsync({
      id: connectorId,
      action: "sync",
      params: { app: app.metadata.name, canary_weight: weight },
    });
    toast.dismiss(t);
    if (r.ok) toast.success(`Canary promoted to ${weight}%`);
    else toast.error(r.error ?? "Promote failed");
  };

  const abort = async () => {
    const t = toast.loading(`Aborting canary ${app.metadata.name}…`);
    const r = await action.mutateAsync({ id: connectorId, action: "sync", params: { app: app.metadata.name, abort: true } });
    toast.dismiss(t);
    if (r.ok) toast.success("Canary aborted — traffic shifted back to stable");
    else toast.error(r.error ?? "Abort failed");
  };

  return (
    <div className="mt-3 pt-3 border-t border-border/60">
      <div className="flex items-center gap-2 flex-wrap">
        <FlaskConical className="size-3.5 text-violet-400 flex-shrink-0" />
        <span className="text-[11px] text-muted-foreground">Canary weight:</span>
        <div className="flex items-center gap-1">
          {[5, 10, 20, 50, 100].map((w) => (
            <button
              key={w}
              onClick={() => setWeight(w)}
              className={`px-2 py-0.5 rounded text-[10px] font-mono border transition-colors ${
                weight === w
                  ? "bg-violet-500/20 text-violet-400 border-violet-500/30"
                  : "bg-muted/40 text-muted-foreground border-border hover:border-violet-500/20"
              }`}
            >
              {w}%
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1 ml-auto">
          <Button variant="outline" size="sm" className="h-6 px-2.5 text-[10px] gap-1 border-violet-500/30 text-violet-400" onClick={promote}>
            <ArrowRight className="size-3" />
            Promote
          </Button>
          <Button variant="outline" size="sm" className="h-6 px-2.5 text-[10px] gap-1 border-destructive/30 text-destructive" onClick={abort}>
            <RotateCcw className="size-3" />
            Abort
          </Button>
        </div>
      </div>
    </div>
  );
}

// ── Blue/Green controls ────────────────────────────────────────────────────

function BlueGreenControls({ app, connectorId }: { app: ArgoCDApp; connectorId: string }) {
  const action = useDevOpsAction();
  const [active, setActive] = React.useState<"blue" | "green">("blue");

  const swap = async () => {
    const next = active === "blue" ? "green" : "blue";
    const t = toast.loading(`Switching traffic to ${next} environment…`);
    const r = await action.mutateAsync({
      id: connectorId,
      action: "sync",
      params: { app: app.metadata.name, bluegreen_switch: next },
    });
    toast.dismiss(t);
    if (r.ok) { setActive(next); toast.success(`Traffic switched to ${next}`); }
    else toast.error(r.error ?? "Switch failed");
  };

  return (
    <div className="mt-3 pt-3 border-t border-border/60">
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <div className={`size-2 rounded-full ${active === "blue" ? "bg-blue-400 shadow-[0_0_5px_var(--chart-3)]" : "bg-muted-foreground/40"}`} />
          <span className={`text-[11px] font-mono ${active === "blue" ? "text-blue-400" : "text-muted-foreground"}`}>Blue (stable)</span>
        </div>
        <ArrowRight className="size-3 text-muted-foreground" />
        <div className="flex items-center gap-2">
          <div className={`size-2 rounded-full ${active === "green" ? "bg-emerald-400 shadow-[0_0_5px_var(--success)]" : "bg-muted-foreground/40"}`} />
          <span className={`text-[11px] font-mono ${active === "green" ? "text-emerald-400" : "text-muted-foreground"}`}>Green (preview)</span>
        </div>
        <Button variant="outline" size="sm" className="ml-auto h-6 px-2.5 text-[10px] gap-1" onClick={swap}>
          {active === "blue" ? <ToggleRight className="size-3" /> : <ToggleLeft className="size-3" />}
          Switch to {active === "blue" ? "green" : "blue"}
        </Button>
      </div>
    </div>
  );
}

// ── Deployment row ─────────────────────────────────────────────────────────

function DeploymentRow({ app, connectorId }: { app: ArgoCDApp; connectorId: string }) {
  const action = useDevOpsAction();
  const status = deploymentStatus(app);
  const cfg = DEPLOY_CONFIG[status];
  const Icon = cfg.icon;
  const strategy = detectStrategy(app);
  const [expanded, setExpanded] = React.useState(false);

  const rollback = async () => {
    const t = toast.loading(`Rolling back ${app.metadata.name}…`);
    const r = await action.mutateAsync({ id: connectorId, action: "sync", params: { app: app.metadata.name } });
    toast.dismiss(t);
    if (r.ok) toast.success(`${app.metadata.name} rollback initiated`);
    else toast.error(r.error ?? "Rollback failed");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="rounded-xl border bg-card/60 hover:bg-card transition-colors overflow-hidden"
    >
      <div className="flex items-center gap-3 px-4 py-3.5 group cursor-pointer" onClick={() => setExpanded((v) => !v)}>
        <Icon className={`size-4 flex-shrink-0 ${cfg.colorClass} ${status === "deploying" ? "animate-spin" : ""}`} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium">{app.metadata.name}</span>
            <Badge variant="outline" className={`text-[10px] font-mono px-1.5 h-4 ${cfg.badge}`}>{cfg.label}</Badge>
            <Badge variant="outline" className={`text-[9px] font-mono px-1.5 h-4 ${STRATEGY_BADGE[strategy]}`}>
              {strategy}
            </Badge>
            {app.spec.project !== "default" && (
              <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 text-muted-foreground">{app.spec.project}</Badge>
            )}
          </div>
          <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
            <span>{app.spec.destination.namespace}</span>
            {app.status.sync.revision && (
              <><span>·</span><span className="opacity-60">{shortRev(app.status.sync.revision)}</span></>
            )}
            {app.spec.source?.targetRevision && (
              <><span>·</span><span>→ {app.spec.source.targetRevision}</span></>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0" onClick={(e) => e.stopPropagation()}>
          {status === "failed" && (
            <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px] gap-1 border-destructive/30 text-destructive" onClick={rollback}>
              <RotateCcw className="size-3" />
              Rollback
            </Button>
          )}
        </div>
      </div>

      {/* Expanded strategy controls */}
      <AnimatePresence>
        {expanded && (strategy === "canary" || strategy === "bluegreen") && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="px-4 pb-4"
          >
            {strategy === "canary" && <CanaryControls app={app} connectorId={connectorId} />}
            {strategy === "bluegreen" && <BlueGreenControls app={app} connectorId={connectorId} />}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

// ── Connector panel ────────────────────────────────────────────────────────

function ConnectorPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const apps = useArgoCDApps(connector.kind === "argocd" ? connector.id : null);
  const data = apps.data as ArgoCDData | undefined;
  const items = data?.items ?? [];

  const deployed  = items.filter((a) => deploymentStatus(a) === "deployed").length;
  const deploying = items.filter((a) => deploymentStatus(a) === "deploying").length;
  const failed    = items.filter((a) => deploymentStatus(a) === "failed").length;
  const canaries  = items.filter((a) => detectStrategy(a) === "canary").length;
  const blueGreen = items.filter((a) => detectStrategy(a) === "bluegreen").length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)",
            }} />
            <Gauge className="size-4 text-muted-foreground" />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">{deployed} live</span>
            {deploying  > 0 && <span className="text-blue-400">{deploying} deploying</span>}
            {failed     > 0 && <span className="text-red-400">{failed} failed</span>}
            {canaries   > 0 && <span className="text-violet-400">{canaries} canary</span>}
            {blueGreen  > 0 && <span className="text-sky-400">{blueGreen} B/G</span>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {apps.isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Fetching deployments…</span>
          </div>
        )}
        {apps.isError && (
          <div className="flex items-center gap-2 py-4 text-xs text-destructive/80">
            <AlertTriangle className="size-3.5" />
            <span>Could not reach ArgoCD — check connector credentials</span>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {items.map((app) => (
            <DeploymentRow key={app.metadata.name} app={app} connectorId={connector.id} />
          ))}
        </AnimatePresence>
        {!apps.isLoading && !apps.isError && items.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No deployments found in this ArgoCD instance</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Orchestrator card ──────────────────────────────────────────────────────

function OrchestratorCard() {
  const orch = useDevOpsOrchestratorStatus();
  const status = orch.data as { running?: boolean; connectorCount?: number } | undefined;

  return (
    <Card className="border-cyan-500/20 bg-cyan-500/5">
      <CardContent className="py-4 px-4">
        <div className="flex items-center gap-3">
          <div className={`size-2 rounded-full ${status?.running ? "bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.5)]" : "bg-muted-foreground"}`} />
          <div className="flex-1">
            <p className="text-xs font-semibold text-cyan-400">Autonomous DevOps Orchestrator</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {status?.running
                ? `Watching ${status.connectorCount ?? 0} connectors every 30s — auto-sync, auto-retry, canary gate enforcement`
                : "Orchestrator not running — start with ./start.sh"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            <Activity className={`size-3 ${status?.running ? "animate-pulse" : ""}`} />
            {status?.running ? "active" : "offline"}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

type Connector = { id: string; name: string; kind: string; status: string };

export default function DeploymentsPage() {
  const connectors = useDevOpsConnectors();
  const deployConnectors = ((connectors.data as { connectors?: Connector[] })?.connectors ?? []).filter(
    (c) => c.kind === "argocd" || c.kind === "flux" || c.kind === "spinnaker"
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deployment Control"
        description="Live deployment status, canary traffic splitting, blue/green switching, and one-click rollback."
        icon={Rocket}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => connectors.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href="/platforms">
                <Plus className="size-3.5" />
                <span className="ml-1.5 hidden sm:inline">Add ArgoCD</span>
              </a>
            </Button>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-4">
        <OrchestratorCard />

        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap gap-2">
          {[
            { icon: Zap,         text: "Zero-downtime deploys" },
            { icon: FlaskConical, text: "Canary traffic split" },
            { icon: Shield,      text: "Security-gated releases" },
            { icon: GitMerge,    text: "GitOps-only changes" },
            { icon: RotateCcw,   text: "Instant rollback" },
          ].map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-muted/40 text-[11px] text-muted-foreground">
              <Icon className="size-3" />
              {text}
            </div>
          ))}
        </motion.div>

        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering connectors…</span>
          </div>
        ) : deployConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {deployConnectors.map((c) => (
              <ConnectorPanel key={c.id} connector={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
