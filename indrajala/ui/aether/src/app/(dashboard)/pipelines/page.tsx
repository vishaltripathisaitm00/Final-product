"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  GitBranch, Play, RotateCcw, Clock, CheckCircle2, XCircle,
  AlertTriangle, Loader2, Zap, Link2, Plus, RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useDevOpsConnectors, useJenkinsPipelines, useDevOpsAction,
} from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface JenkinsJob {
  name: string;
  color: string;
  lastBuild?: {
    number: number;
    result: string | null;
    timestamp: number;
    duration: number;
    url: string;
  };
}

interface JenkinsData {
  jobs?: JenkinsJob[];
}

// ── Helpers ────────────────────────────────────────────────────────────────

function jobStatus(color: string, result: string | null | undefined): "success" | "running" | "failed" | "idle" {
  if (color?.includes("anime")) return "running";
  if (result === "SUCCESS" || color === "blue") return "success";
  if (result === "FAILURE" || color?.startsWith("red")) return "failed";
  return "idle";
}

const STATUS_CONFIG = {
  success: { icon: CheckCircle2, color: "var(--success)", label: "Passed", badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20" },
  running: { icon: Loader2, color: "var(--chart-3)", label: "Running", badge: "bg-blue-500/10 text-blue-400 border-blue-500/20" },
  failed:  { icon: XCircle,  color: "var(--destructive)", label: "Failed", badge: "bg-red-500/10 text-red-400 border-red-500/20" },
  idle:    { icon: Clock,    color: "var(--muted-foreground)", label: "Idle",    badge: "bg-muted/60 text-muted-foreground border-border" },
};

function dur(ms: number): string {
  if (!ms) return "—";
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}m ${s % 60}s`;
}

function ago(ts: number): string {
  if (!ts) return "—";
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

// ── Empty state ────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <GitBranch className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No CI/CD connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect a Jenkins or GitLab CI instance from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to see live pipeline status here.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms">
            <Plus className="size-3.5 mr-1.5" />
            Connect platform
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Pipeline row ───────────────────────────────────────────────────────────

function PipelineRow({
  job,
  connectorId,
  connectorName,
}: {
  job: JenkinsJob;
  connectorId: string;
  connectorName: string;
}) {
  const action = useDevOpsAction();
  const status = jobStatus(job.color, job.lastBuild?.result ?? null);
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;

  const trigger = async () => {
    const t = toast.loading(`Triggering ${job.name}…`);
    const r = await action.mutateAsync({ id: connectorId, action: "trigger", params: { job: job.name } });
    toast.dismiss(t);
    if (r.ok) toast.success(`${job.name} queued`);
    else toast.error(r.error ?? "Trigger failed");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors group"
    >
      <Icon
        className={`size-4 flex-shrink-0 ${status === "running" ? "animate-spin" : ""}`}
        style={{ color: cfg.color }}
      />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium truncate">{job.name}</span>
          <Badge variant="outline" className={`text-[10px] font-mono px-1.5 h-4 ${cfg.badge}`}>
            {cfg.label}
          </Badge>
        </div>
        <div className="flex items-center gap-3 mt-0.5 text-[11px] text-muted-foreground font-mono">
          {job.lastBuild && (
            <>
              <span>#{job.lastBuild.number}</span>
              <span>{ago(job.lastBuild.timestamp)}</span>
              <span>{dur(job.lastBuild.duration)}</span>
              <span className="text-[10px]">{connectorName}</span>
            </>
          )}
        </div>
      </div>
      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
        {job.lastBuild?.url && (
          <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" asChild>
            <a href={job.lastBuild.url} target="_blank" rel="noreferrer">
              <Link2 className="size-3 mr-1" />
              Open
            </a>
          </Button>
        )}
        <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px]" onClick={trigger}>
          {status === "failed" ? <RotateCcw className="size-3 mr-1" /> : <Play className="size-3 mr-1" />}
          {status === "failed" ? "Retry" : "Run"}
        </Button>
      </div>
    </motion.div>
  );
}

// ── Connector panel ────────────────────────────────────────────────────────

function ConnectorPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const pipelines = useJenkinsPipelines(connector.kind === "jenkins" ? connector.id : null);
  const data = pipelines.data as JenkinsData | undefined;
  const jobs = data?.jobs ?? [];

  const failed  = jobs.filter((j) => jobStatus(j.color, j.lastBuild?.result ?? null) === "failed").length;
  const running = jobs.filter((j) => jobStatus(j.color, j.lastBuild?.result ?? null) === "running").length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" :
                          connector.status === "offline" ? "var(--destructive)" : "var(--warning)",
            }} />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">
              {connector.kind}
            </Badge>
          </div>
          <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
            {running > 0 && <span className="text-blue-400">{running} running</span>}
            {failed > 0  && <span className="text-red-400">{failed} failed</span>}
            <span>{jobs.length} jobs</span>
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {pipelines.isLoading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Loading pipelines…</span>
          </div>
        )}
        {pipelines.isError && (
          <div className="flex items-center gap-2 py-4 text-xs text-destructive/80">
            <AlertTriangle className="size-3.5" />
            <span>Could not reach Jenkins — check connector credentials</span>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {jobs.map((job) => (
            <PipelineRow key={job.name} job={job} connectorId={connector.id} connectorName={connector.name} />
          ))}
        </AnimatePresence>
        {!pipelines.isLoading && !pipelines.isError && jobs.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No jobs found in this Jenkins instance</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── Page ───────────────────────────────────────────────────────────────────

export default function PipelinesPage() {
  const connectors = useDevOpsConnectors();
  const ciConnectors = (connectors.data?.connectors ?? []).filter(
    (c: { kind: string }) => c.kind === "jenkins" || c.kind === "gitlab"
  );

  const allJobs = ciConnectors.length;
  const failing = ciConnectors.filter((c: { status: string }) => c.status === "degraded" || c.status === "offline").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pipeline Monitor"
        description="Real-time CI/CD pipeline status — auto-retry failed builds, zero human intervention."
        icon={GitBranch}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => connectors.refetch()}>
              <RefreshCw className="size-3.5" />
              <span className="ml-1.5 hidden sm:inline">Refresh</span>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <a href="/platforms">
                <Plus className="size-3.5" />
                <span className="ml-1.5 hidden sm:inline">Add CI/CD</span>
              </a>
            </Button>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-4">
        {/* Summary strip */}
        {ciConnectors.length > 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid grid-cols-3 gap-3">
            {[
              { label: "Connectors", value: allJobs, icon: Zap, color: "var(--foreground)" },
              { label: "Healthy",    value: allJobs - failing,  icon: CheckCircle2, color: "var(--success)" },
              { label: "Degraded",  value: failing,  icon: AlertTriangle, color: failing ? "var(--destructive)" : "var(--muted-foreground)" },
            ].map((s) => (
              <Card key={s.label} className="p-4">
                <div className="flex items-center gap-2">
                  <s.icon className="size-4" style={{ color: s.color }} />
                  <div>
                    <p className="text-[10px] uppercase tracking-wider font-mono text-muted-foreground">{s.label}</p>
                    <p className="text-xl font-semibold tabular-nums" style={{ color: s.color }}>{s.value}</p>
                  </div>
                </div>
              </Card>
            ))}
          </motion.div>
        )}

        {/* Connector panels */}
        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering connectors…</span>
          </div>
        ) : ciConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {ciConnectors.map((c: { id: string; name: string; kind: string; status: string }) => (
              <ConnectorPanel key={c.id} connector={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
