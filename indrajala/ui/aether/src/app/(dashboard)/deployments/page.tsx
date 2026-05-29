"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Rocket, CheckCircle2, AlertTriangle, Clock,
  RotateCcw, ArrowUpRight, RefreshCw, Plus,
  Loader2, Zap, Activity, Shield, GitMerge,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useArgoCDApps, useDevOpsAction, useDevOpsOrchestratorStatus } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface ArgoCDApp {
  metadata: { name: string; namespace: string };
  spec: {
    destination: { server: string; namespace: string };
    project: string;
    source?: { repoURL?: string; path?: string; targetRevision?: string };
  };
  status: {
    sync: { status: string; revision?: string };
    health: { status: string };
    operationState?: { phase: string; message?: string; startedAt?: string; finishedAt?: string };
  };
}

interface ArgoCDData {
  items?: ArgoCDApp[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

function deploymentStatus(app: ArgoCDApp): "deployed" | "deploying" | "failed" | "pending" {
  const op = app.status.operationState?.phase;
  if (op === "Running") return "deploying";
  if (op === "Error" || op === "Failed") return "failed";
  if (app.status.health.status === "Healthy" && app.status.sync.status === "Synced") return "deployed";
  return "pending";
}

const DEPLOY_CONFIG = {
  deployed:  { icon: CheckCircle2, color: "var(--success)",           label: "Deployed",  badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  deploying: { icon: Loader2,      color: "var(--chart-3)",            label: "Deploying", badge: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  failed:    { icon: AlertTriangle, color: "var(--destructive)",       label: "Failed",    badge: "bg-red-500/10 text-red-400 border-red-500/20" },
  pending:   { icon: Clock,        color: "var(--muted-foreground)",   label: "Pending",   badge: "bg-muted/60 text-muted-foreground border-border" },
};

function shortRev(rev?: string): string {
  if (!rev) return "—";
  return rev.length > 8 ? rev.slice(0, 8) : rev;
}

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
          to see deployment history and rollback controls.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms">
            <Plus className="size-3.5 mr-1.5" />
            Connect ArgoCD
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Deployment row ─────────────────────────────────────────────────────────

function DeploymentRow({ app, connectorId }: { app: ArgoCDApp; connectorId: string }) {
  const action = useDevOpsAction();
  const status = deploymentStatus(app);
  const cfg = DEPLOY_CONFIG[status];
  const Icon = cfg.icon;
  const isDeploying = status === "deploying";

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
      className="flex items-center gap-3 px-4 py-3.5 rounded-xl border bg-card/60 hover:bg-card transition-colors group"
    >
      <Icon className={`size-4 flex-shrink-0 ${isDeploying ? "animate-spin" : ""}`} style={{ color: cfg.color }} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{app.metadata.name}</span>
          <Badge variant="outline" className={`text-[10px] font-mono px-1.5 h-4 ${cfg.badge}`}>{cfg.label}</Badge>
          {app.spec.project !== "default" && (
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 text-muted-foreground">{app.spec.project}</Badge>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
          <span>{app.spec.destination.namespace}</span>
          {app.status.sync.revision && (
            <>
              <span>·</span>
              <span className="font-mono text-foreground/50">{shortRev(app.status.sync.revision)}</span>
            </>
          )}
          {app.spec.source?.targetRevision && (
            <>
              <span>·</span>
              <span>target: {app.spec.source.targetRevision}</span>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
        {status === "failed" && (
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px] gap-1 border-destructive/30 text-destructive" onClick={rollback}>
            <RotateCcw className="size-3" />
            Rollback
          </Button>
        )}
      </div>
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

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{ background: connector.status === "healthy" ? "var(--success)" : "var(--destructive)" }} />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">{deployed} live</span>
            {deploying > 0 && <span className="text-blue-400">{deploying} deploying</span>}
            {failed > 0    && <span className="text-red-400">{failed} failed</span>}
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
          <p className="text-xs text-muted-foreground py-4 text-center">No deployments found</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Orchestrator status card ───────────────────────────────────────────────

function OrchestratorCard() {
  const orch = useDevOpsOrchestratorStatus();
  const status = orch.data as { running?: boolean; connectorCount?: number } | undefined;

  return (
    <Card className="border-cyan-500/20 bg-cyan-500/5">
      <CardContent className="py-4 px-4">
        <div className="flex items-center gap-3">
          <div className={`size-2 rounded-full ${status?.running ? "bg-cyan-400 shadow-[0_0_6px_var(--chart-3)]" : "bg-muted-foreground"}`} />
          <div className="flex-1">
            <p className="text-xs font-semibold text-cyan-400">Autonomous DevOps Orchestrator</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {status?.running
                ? `Watching ${status.connectorCount ?? 0} connectors every 30s — auto-sync, auto-retry, self-healing`
                : "Orchestrator not running"}
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-cyan-400">
            <Activity className="size-3 animate-pulse" />
            {status?.running ? "active" : "offline"}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function DeploymentsPage() {
  const connectors = useDevOpsConnectors();
  const deployConnectors = (connectors.data?.connectors ?? []).filter(
    (c: { kind: string }) => c.kind === "argocd"
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Deployment Control"
        description="Release history, live deployment status, and one-click rollback — fully autonomous."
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
        {/* Orchestrator status */}
        <OrchestratorCard />

        {/* Principles */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap gap-2">
          {[
            { icon: Zap,       text: "Zero-downtime deploys" },
            { icon: Shield,    text: "Security-gated releases" },
            { icon: RotateCcw, text: "Instant rollback" },
            { icon: GitMerge,  text: "GitOps-only changes" },
          ].map(({ icon: Icon, text }) => (
            <div key={text} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-muted/40 text-[11px] text-muted-foreground">
              <Icon className="size-3" />
              {text}
            </div>
          ))}
        </motion.div>

        {/* Connector panels */}
        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering connectors…</span>
          </div>
        ) : deployConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {deployConnectors.map((c: { id: string; name: string; kind: string; status: string }) => (
              <ConnectorPanel key={c.id} connector={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
