"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  GitMerge, RefreshCw, Plus, CheckCircle2, AlertTriangle,
  Clock, Loader2, ArrowRight, RotateCcw, Layers, Activity,
  Shield, CloudOff,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useDevOpsConnectors, useArgoCDApps, useDevOpsAction } from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface ArgoCDApp {
  metadata: { name: string; namespace: string; labels?: Record<string, string> };
  spec: { destination: { server: string; namespace: string }; project: string; source?: { repoURL?: string; path?: string; targetRevision?: string } };
  status: {
    sync: { status: string; revision?: string };
    health: { status: string; message?: string };
    operationState?: { phase: string; message?: string };
    conditions?: { type: string; message: string }[];
  };
}

interface ArgoCDData {
  items?: ArgoCDApp[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

const SYNC_CONFIG: Record<string, { color: string; label: string; badge: string }> = {
  Synced:     { color: "var(--success)",           label: "Synced",      badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  OutOfSync:  { color: "var(--chart-3)",            label: "OutOfSync",   badge: "bg-amber-500/10 text-amber-400 border-amber-500/20" },
  Unknown:    { color: "var(--muted-foreground)",   label: "Unknown",     badge: "bg-muted/60 text-muted-foreground border-border" },
};

const HEALTH_CONFIG: Record<string, { colorClass: string; icon: React.ComponentType<{ className?: string }> }> = {
  Healthy:     { colorClass: "text-emerald-400", icon: CheckCircle2 },
  Degraded:    { colorClass: "text-red-400",     icon: AlertTriangle },
  Progressing: { colorClass: "text-blue-400",    icon: Loader2 },
  Suspended:   { colorClass: "text-muted-foreground", icon: Clock },
  Unknown:     { colorClass: "text-muted-foreground", icon: CloudOff },
};

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <GitMerge className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No GitOps connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect ArgoCD or Flux from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to manage GitOps deployments here.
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

// ── App row ────────────────────────────────────────────────────────────────

function AppRow({ app, connectorId }: { app: ArgoCDApp; connectorId: string }) {
  const action = useDevOpsAction();
  const syncCfg = SYNC_CONFIG[app.status.sync.status] ?? SYNC_CONFIG.Unknown;
  const healthCfg = HEALTH_CONFIG[app.status.health.status] ?? HEALTH_CONFIG.Unknown;
  const HealthIcon = healthCfg.icon as React.ComponentType<{ className?: string }>;
  const isProgressing = app.status.health.status === "Progressing";

  const sync = async () => {
    const t = toast.loading(`Syncing ${app.metadata.name}…`);
    const r = await action.mutateAsync({ id: connectorId, action: "sync", params: { app: app.metadata.name } });
    toast.dismiss(t);
    if (r.ok) toast.success(`${app.metadata.name} sync triggered`);
    else toast.error(r.error ?? "Sync failed");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors group"
    >
      <HealthIcon
        className={`size-4 flex-shrink-0 ${isProgressing ? "animate-spin" : ""}`}
        style={{ color: healthCfg.color }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{app.metadata.name}</span>
          <Badge variant="outline" className={`text-[10px] font-mono px-1.5 h-4 ${syncCfg.badge}`}>
            {syncCfg.label}
          </Badge>
          <Badge variant="outline" className="text-[10px] font-mono px-1.5 h-4 bg-muted/40">
            {app.status.health.status}
          </Badge>
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
          <span className="truncate max-w-[180px]">{app.spec.destination.namespace}</span>
          <ArrowRight className="size-2.5 flex-shrink-0" />
          <span className="truncate max-w-[140px]">{app.spec.destination.server?.replace("https://kubernetes.default.svc", "in-cluster")}</span>
          {app.spec.source?.path && <span className="text-muted-foreground/60">{app.spec.source.path}</span>}
        </div>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
        {app.status.sync.status !== "Synced" && (
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px] gap-1" onClick={sync}>
            <RotateCcw className="size-3" />
            Sync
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

  const synced   = items.filter((a) => a.status.sync.status === "Synced").length;
  const outOfSync = items.filter((a) => a.status.sync.status === "OutOfSync").length;
  const degraded = items.filter((a) => a.status.health.status === "Degraded").length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" :
                          connector.status === "offline" ? "var(--destructive)" : "var(--warning)",
            }} />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            <span className="text-emerald-400">{synced} synced</span>
            {outOfSync > 0 && <span className="text-amber-400">{outOfSync} out-of-sync</span>}
            {degraded  > 0 && <span className="text-red-400">{degraded} degraded</span>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {apps.isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Fetching applications…</span>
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
            <AppRow key={app.metadata.name} app={app} connectorId={connector.id} />
          ))}
        </AnimatePresence>
        {!apps.isLoading && !apps.isError && items.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No applications found in this ArgoCD instance</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function GitOpsPage() {
  const connectors = useDevOpsConnectors();
  const gitopsConnectors = (connectors.data?.connectors ?? []).filter(
    (c: { kind: string }) => c.kind === "argocd" || c.kind === "flux"
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="GitOps Manager"
        description="Declarative deployments via ArgoCD — auto-sync drift, rollback on degraded health."
        icon={GitMerge}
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
        {/* Principle badges */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap gap-2">
          {[
            { icon: Shield,   text: "Security-gated syncs" },
            { icon: Layers,   text: "Drift auto-detection" },
            { icon: Activity, text: "Health monitoring" },
            { icon: RotateCcw, text: "One-click rollback" },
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
        ) : gitopsConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {gitopsConnectors.map((c: { id: string; name: string; kind: string; status: string }) => (
              <ConnectorPanel key={c.id} connector={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
