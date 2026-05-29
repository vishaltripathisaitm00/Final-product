"use client";
export const dynamic = "force-dynamic";

import * as React from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  GitBranch, Play, RotateCcw, Clock, CheckCircle2, XCircle,
  AlertTriangle, Loader2, Zap, Plus, RefreshCw,
  Github, Gitlab, Circle, Cloud, Terminal,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useDevOpsConnectors,
  useJenkinsPipelines,
  useGitHubWorkflows,
  useGitLabPipelines,
  useCircleCIBuilds,
  useAzureDevOpsBuilds,
  useDevOpsAction,
  useAWSCodePipelines,
  useTektonPipelineRuns,
  useSpinnakerPipelines,
} from "@/lib/api";

// ── Types ──────────────────────────────────────────────────────────────────

interface PipelineRun {
  id: string | number;
  name: string;
  status: "success" | "running" | "failed" | "idle" | "pending" | "cancelled";
  duration?: string;
  timestamp?: string;
  url?: string;
  branch?: string;
  commit?: string;
  triggeredBy?: string;
}

// ── Status helpers ─────────────────────────────────────────────────────────

const STATUS_CONFIG: Record<string, {
  icon: React.ComponentType<{ className?: string }>;
  badge: string;
  label: string;
}> = {
  success:   { icon: CheckCircle2, badge: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20", label: "Passed" },
  running:   { icon: Loader2,      badge: "bg-blue-500/10 text-blue-400 border-blue-500/20",          label: "Running" },
  failed:    { icon: XCircle,      badge: "bg-red-500/10 text-red-400 border-red-500/20",             label: "Failed" },
  idle:      { icon: Clock,        badge: "bg-muted/60 text-muted-foreground border-border",           label: "Idle" },
  pending:   { icon: Clock,        badge: "bg-amber-500/10 text-amber-400 border-amber-500/20",       label: "Pending" },
  cancelled: { icon: XCircle,      badge: "bg-muted/60 text-muted-foreground border-border",           label: "Cancelled" },
};

const KIND_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  jenkins:          Terminal,
  github:           Github,
  gitlab:           Gitlab,
  circleci:         Circle,
  "azure-devops":   Cloud,
  "gcp-cloudbuild": Cloud,
  "aws-codepipeline": Cloud,
  tekton:           Zap,
  spinnaker:        Cloud,
};

const KIND_COLOR: Record<string, string> = {
  jenkins:            "text-red-400",
  github:             "text-purple-400",
  gitlab:             "text-orange-400",
  circleci:           "text-teal-400",
  "azure-devops":     "text-blue-400",
  "gcp-cloudbuild":   "text-yellow-400",
  "aws-codepipeline": "text-amber-400",
  tekton:             "text-blue-400",
  spinnaker:          "text-sky-400",
};

// ── Normalizers ────────────────────────────────────────────────────────────

function normalizeJenkins(data: unknown): PipelineRun[] {
  const d = data as { jobs?: { name: string; color: string; lastBuild?: { number: number; result: string | null; timestamp: number; duration: number; url: string } }[] };
  return (d?.jobs ?? []).map((job) => {
    const color = job.color ?? "";
    const result = job.lastBuild?.result;
    let status: PipelineRun["status"] = "idle";
    if (color.includes("anime")) status = "running";
    else if (result === "SUCCESS" || color === "blue") status = "success";
    else if (result === "FAILURE" || color.startsWith("red")) status = "failed";
    const ms = job.lastBuild?.duration;
    return {
      id: job.name,
      name: job.name,
      status,
      duration: ms ? formatDuration(ms) : undefined,
      timestamp: job.lastBuild?.timestamp ? new Date(job.lastBuild.timestamp).toISOString() : undefined,
      url: job.lastBuild?.url,
    };
  });
}

function normalizeGitHub(data: unknown): PipelineRun[] {
  const d = data as { workflow_runs?: Record<string, unknown>[] };
  return (d?.workflow_runs ?? []).slice(0, 20).map((run) => {
    const r = run as {
      id: number; name: string; status: string; conclusion: string | null;
      created_at: string; updated_at: string; run_started_at?: string;
      html_url: string; head_branch?: string; head_sha?: string;
      triggering_actor?: { login: string }; _repo?: string;
    };
    let status: PipelineRun["status"] = "idle";
    if (r.status === "in_progress" || r.status === "queued") status = "running";
    else if (r.conclusion === "success") status = "success";
    else if (r.conclusion === "failure") status = "failed";
    else if (r.conclusion === "cancelled") status = "cancelled";
    else if (r.status === "completed" && !r.conclusion) status = "idle";
    return {
      id: r.id,
      name: r._repo ? `${r._repo} · ${r.name}` : r.name,
      status,
      timestamp: r.created_at,
      url: r.html_url,
      branch: r.head_branch,
      commit: r.head_sha?.slice(0, 8),
      triggeredBy: r.triggering_actor?.login,
    };
  });
}

function normalizeGitLab(data: unknown): PipelineRun[] {
  const d = data as { pipelines?: Record<string, unknown>[] };
  return (d?.pipelines ?? []).slice(0, 20).map((p) => {
    const pl = p as {
      id: number; status: string; ref: string; sha: string;
      created_at: string; duration?: number; web_url?: string;
      _project?: string;
    };
    let status: PipelineRun["status"] = "idle";
    if (pl.status === "running" || pl.status === "pending") status = pl.status === "pending" ? "pending" : "running";
    else if (pl.status === "success") status = "success";
    else if (pl.status === "failed") status = "failed";
    else if (pl.status === "canceled") status = "cancelled";
    return {
      id: pl.id,
      name: pl._project ? `${pl._project} · #${pl.id}` : `Pipeline #${pl.id}`,
      status,
      duration: pl.duration ? formatDuration(pl.duration * 1000) : undefined,
      timestamp: pl.created_at,
      url: pl.web_url,
      branch: pl.ref,
      commit: pl.sha?.slice(0, 8),
    };
  });
}

function normalizeCircleCI(data: unknown): PipelineRun[] {
  const d = data as { items?: Record<string, unknown>[] };
  return (d?.items ?? []).slice(0, 20).map((p) => {
    const pl = p as {
      id: string; number: number; state: string; created_at: string;
      project_slug?: string; trigger?: { actor?: { login?: string } };
      vcs?: { branch?: string; revision?: string };
    };
    let status: PipelineRun["status"] = "idle";
    if (pl.state === "running") status = "running";
    else if (pl.state === "failed") status = "failed";
    else if (pl.state === "success" || pl.state === "created") status = "success";
    return {
      id: pl.id,
      name: `${pl.project_slug ?? "Pipeline"} · #${pl.number}`,
      status,
      timestamp: pl.created_at,
      branch: pl.vcs?.branch,
      commit: pl.vcs?.revision?.slice(0, 8),
      triggeredBy: pl.trigger?.actor?.login,
    };
  });
}

function normalizeAzureDevOps(data: unknown): PipelineRun[] {
  const d = data as { value?: Record<string, unknown>[] };
  return (d?.value ?? []).slice(0, 20).map((b) => {
    const build = b as {
      id: number; buildNumber: string; status: string; result?: string;
      startTime?: string; finishTime?: string; sourceBranch?: string;
      sourceVersion?: string; requestedFor?: { displayName?: string };
      _links?: { web?: { href?: string } };
    };
    let status: PipelineRun["status"] = "idle";
    if (build.status === "inProgress") status = "running";
    else if (build.status === "notStarted" || build.status === "postponed") status = "pending";
    else if (build.result === "succeeded") status = "success";
    else if (build.result === "failed" || build.result === "partiallySucceeded") status = "failed";
    else if (build.result === "canceled") status = "cancelled";
    const start = build.startTime ? new Date(build.startTime).getTime() : null;
    const end = build.finishTime ? new Date(build.finishTime).getTime() : null;
    return {
      id: build.id,
      name: `Build #${build.buildNumber}`,
      status,
      duration: start && end ? formatDuration(end - start) : undefined,
      timestamp: build.startTime,
      url: build._links?.web?.href,
      branch: build.sourceBranch?.replace("refs/heads/", ""),
      commit: build.sourceVersion?.slice(0, 8),
      triggeredBy: build.requestedFor?.displayName,
    };
  });
}

function normalizeAWSCodePipeline(data: unknown): PipelineRun[] {
  const d = data as { pipelines?: Record<string, unknown>[] };
  return (d?.pipelines ?? []).slice(0, 20).map((p) => {
    const pl = p as {
      name: string; status?: string; created?: string; updated?: string;
      latestExecution?: { pipelineExecutionId?: string; status?: string; startTime?: string; lastUpdateTime?: string };
    };
    const exec = pl.latestExecution;
    const st = (exec?.status ?? pl.status ?? "").toLowerCase();
    let status: PipelineRun["status"] = "idle";
    if (st === "inprogress" || st === "running") status = "running";
    else if (st === "succeeded" || st === "success") status = "success";
    else if (st === "failed") status = "failed";
    else if (st === "stopped" || st === "cancelled") status = "cancelled";
    const start = exec?.startTime ? new Date(exec.startTime).getTime() : null;
    const end = exec?.lastUpdateTime ? new Date(exec.lastUpdateTime).getTime() : null;
    return {
      id: pl.name,
      name: pl.name,
      status,
      duration: start && end && st !== "inprogress" ? formatDuration(end - start) : undefined,
      timestamp: exec?.startTime ?? pl.updated,
    };
  });
}

function normalizeTekton(data: unknown): PipelineRun[] {
  const d = data as { items?: Record<string, unknown>[] };
  return (d?.items ?? []).slice(0, 20).map((item) => {
    const run = item as {
      metadata?: { name?: string; creationTimestamp?: string };
      spec?: { pipelineRef?: { name?: string }; params?: Array<{ name: string; value?: unknown }> };
      status?: {
        conditions?: Array<{ type: string; status: string; reason?: string; lastTransitionTime?: string }>;
        startTime?: string; completionTime?: string;
      };
    };
    const cond = run.status?.conditions?.find((c) => c.type === "Succeeded");
    let status: PipelineRun["status"] = "idle";
    if (cond?.status === "True") status = "success";
    else if (cond?.status === "False") status = "failed";
    else if (cond?.status === "Unknown") status = cond.reason === "Running" ? "running" : "pending";
    const start = run.status?.startTime ? new Date(run.status.startTime).getTime() : null;
    const end = run.status?.completionTime ? new Date(run.status.completionTime).getTime() : null;
    return {
      id: run.metadata?.name ?? String(Math.random()),
      name: run.spec?.pipelineRef?.name ?? run.metadata?.name ?? "PipelineRun",
      status,
      duration: start && end ? formatDuration(end - start) : undefined,
      timestamp: run.status?.startTime ?? run.metadata?.creationTimestamp,
    };
  });
}

function normalizeSpinnaker(data: unknown): PipelineRun[] {
  const d = data as { executions?: Record<string, unknown>[] };
  return (d?.executions ?? []).slice(0, 20).map((exec) => {
    const e = exec as {
      id: string; name?: string; application?: string; pipelineConfigId?: string;
      status?: string; startTime?: number; endTime?: number; buildTime?: number;
      trigger?: { type?: string; user?: string };
    };
    const st = (e.status ?? "").toLowerCase();
    let status: PipelineRun["status"] = "idle";
    if (st === "running") status = "running";
    else if (st === "succeeded") status = "success";
    else if (st === "terminal" || st === "failed") status = "failed";
    else if (st === "paused") status = "pending";
    else if (st === "canceled") status = "cancelled";
    const start = e.startTime ?? null;
    const end = e.endTime ?? null;
    return {
      id: e.id,
      name: e.name ?? `${e.application ?? "app"} pipeline`,
      status,
      duration: start && end ? formatDuration(end - start) : undefined,
      timestamp: start ? new Date(start).toISOString() : undefined,
      triggeredBy: e.trigger?.user,
    };
  });
}

function formatDuration(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem ? `${m}m ${rem}s` : `${m}m`;
}

function ago(iso?: string): string {
  if (!iso) return "—";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

// ── Quantum failure-probability scoring ────────────────────────────────────
// Born-rule fidelity |⟨ψ_run|ψ_fail⟩|² in an 8-dim feature Hilbert space.
// Score → probability that this run is about to fail or has an anomalous pattern.

function _qRunEncode(vec: number[]): number[] {
  const n = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map(v => v / n);
}
function _qRunFidelity(a: number[], b: number[]): number {
  let d = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) d += a[i]! * b[i]!;
  return d * d;
}
function qPipelineRisk(run: PipelineRun): number {
  const S: Record<string, number> = { failed: 1, running: 0.5, pending: 0.4, cancelled: 0.3, idle: 0.2, success: 0 };
  const branch = (run.branch ?? "").toLowerCase();
  const isProdBranch = /^(main|master|prod|release|hotfix)/.test(branch) ? 1 : 0;
  const ageMs = run.timestamp ? Date.now() - new Date(run.timestamp).getTime() : 0;
  const isRecent = ageMs < 600_000 ? 1 : 0;  // <10 min ago
  const durationAnomaly = run.duration && /([2-9]\d|[1-9]\d{2,})m/.test(run.duration) ? 0.8 : 0;
  const vec = [
    S[run.status] ?? 0.2,
    isProdBranch,
    isRecent,
    durationAnomaly,
    run.status === "failed" ? 1 : 0,
    run.status === "running" && isProdBranch ? 0.7 : 0,
    /rollback|hotfix|revert|fix/i.test(run.name) ? 0.6 : 0,
    run.status === "cancelled" && isProdBranch ? 0.5 : 0,
  ];
  const psi = _qRunEncode(vec);
  const ref = _qRunEncode([1, 1, 1, 0.8, 1, 0.7, 0.6, 0.5]); // failure archetype
  return parseFloat(_qRunFidelity(psi, ref).toFixed(3));
}

// ── Pipeline run row ────────────────────────────────────────────────────────

function RunRow({ run, connectorId, connectorKind }: {
  run: PipelineRun;
  connectorId: string;
  connectorKind: string;
}) {
  const action = useDevOpsAction();
  const cfg = STATUS_CONFIG[run.status] ?? STATUS_CONFIG.idle;
  const StatusIcon = cfg.icon;
  const isRunning = run.status === "running";
  const qRisk = React.useMemo(() => qPipelineRisk(run), [run]);

  const trigger = async () => {
    const t = toast.loading(`Triggering ${run.name}…`);
    const r = await action.mutateAsync({
      id: connectorId,
      action: "trigger",
      params: connectorKind === "github"
        ? { repo: run.name.split(" · ")[0], workflow: run.id }
        : connectorKind === "gitlab"
        ? { project_id: run.id, ref: run.branch ?? "main" }
        : { job: run.name },
    });
    toast.dismiss(t);
    if (r.ok) toast.success(`Triggered ${run.name}`);
    else toast.error(r.error ?? "Trigger failed");
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex items-center gap-3 px-4 py-3 rounded-xl border bg-card/60 hover:bg-card transition-colors group"
    >
      <StatusIcon className={`size-4 flex-shrink-0 ${
        run.status === "success" ? "text-emerald-400" :
        run.status === "failed"  ? "text-red-400" :
        run.status === "running" ? "text-blue-400" :
        "text-muted-foreground"
      } ${isRunning ? "animate-spin" : ""}`} />

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium truncate max-w-[200px]">{run.name}</span>
          <Badge variant="outline" className={`text-[10px] font-mono px-1.5 h-4 ${cfg.badge}`}>
            {cfg.label}
          </Badge>
          {run.branch && (
            <Badge variant="outline" className="text-[10px] font-mono px-1.5 h-4 bg-muted/40">
              {run.branch}
            </Badge>
          )}
          {qRisk > 0.25 && (
            <Badge
              variant="outline"
              className={`text-[9px] font-mono px-1.5 h-4 border-current ${qRisk > 0.55 ? "text-red-400 border-red-400/40" : "text-amber-400 border-amber-400/40"}`}
              title={`Quantum failure risk: ${Math.round(qRisk * 100)}%`}
            >
              ψ {Math.round(qRisk * 100)}%
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2 mt-0.5 text-[11px] font-mono text-muted-foreground">
          {run.duration && <span>{run.duration}</span>}
          {run.duration && run.timestamp && <span>·</span>}
          {run.timestamp && <span>{ago(run.timestamp)}</span>}
          {run.commit && <><span>·</span><span className="opacity-70">{run.commit}</span></>}
          {run.triggeredBy && <><span>·</span><span>{run.triggeredBy}</span></>}
        </div>
      </div>

      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
        {run.url && (
          <Button variant="ghost" size="sm" className="h-7 w-7 p-0" asChild>
            <a href={run.url} target="_blank" rel="noopener noreferrer" title="Open in CI">
              <Zap className="size-3" />
            </a>
          </Button>
        )}
        {(run.status === "failed" || run.status === "idle") && (
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px] gap-1" onClick={trigger}>
            <RotateCcw className="size-3" />
            Retry
          </Button>
        )}
        {run.status === "idle" && (
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-[11px] gap-1" onClick={trigger}>
            <Play className="size-3" />
            Run
          </Button>
        )}
      </div>
    </motion.div>
  );
}

// ── Per-connector panels ────────────────────────────────────────────────────

function JenkinsPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useJenkinsPipelines(connector.id);
  const runs = normalizeJenkins(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function GitHubPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useGitHubWorkflows(connector.id);
  const runs = normalizeGitHub(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function GitLabPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useGitLabPipelines(connector.id);
  const runs = normalizeGitLab(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function CircleCIPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useCircleCIBuilds(connector.id);
  const runs = normalizeCircleCI(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function AzureDevOpsPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useAzureDevOpsBuilds(connector.id);
  const runs = normalizeAzureDevOps(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function AWSCodePipelinePanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useAWSCodePipelines(connector.id);
  const runs = normalizeAWSCodePipeline(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function TektonPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useTektonPipelineRuns(connector.id);
  const runs = normalizeTekton(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function SpinnakerPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  const q = useSpinnakerPipelines(connector.id);
  const runs = normalizeSpinnaker(q.data);
  return <ConnectorPanel connector={connector} runs={runs} loading={q.isLoading} error={q.isError} />;
}

function ConnectorPanel({
  connector, runs, loading, error,
}: {
  connector: { id: string; name: string; kind: string; status: string };
  runs: PipelineRun[];
  loading: boolean;
  error: boolean;
}) {
  const KindIcon = KIND_ICON[connector.kind] ?? GitBranch;
  const kindColor = KIND_COLOR[connector.kind] ?? "text-muted-foreground";
  const passed  = runs.filter((r) => r.status === "success").length;
  const failed  = runs.filter((r) => r.status === "failed").length;
  const running = runs.filter((r) => r.status === "running").length;

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3 pt-4 px-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <div className="size-2 rounded-full" style={{
              background: connector.status === "healthy" ? "var(--success)" :
                          connector.status === "offline" ? "var(--destructive)" : "var(--warning)",
            }} />
            <KindIcon className={`size-4 ${kindColor}`} />
            <CardTitle className="text-sm font-semibold">{connector.name}</CardTitle>
            <Badge variant="outline" className="text-[9px] font-mono px-1.5 h-4 uppercase">{connector.kind}</Badge>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-mono">
            {running > 0 && <span className="text-blue-400">{running} running</span>}
            <span className="text-emerald-400">{passed} passed</span>
            {failed  > 0 && <span className="text-red-400">{failed} failed</span>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="px-4 pb-4 space-y-1.5">
        {loading && (
          <div className="flex items-center gap-2 py-6 justify-center text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-xs">Fetching pipelines…</span>
          </div>
        )}
        {error && (
          <div className="flex items-center gap-2 py-4 text-xs text-destructive/80">
            <AlertTriangle className="size-3.5" />
            <span>Could not reach {connector.kind} — check connector credentials</span>
          </div>
        )}
        <AnimatePresence mode="popLayout">
          {runs.map((run) => (
            <RunRow key={run.id} run={run} connectorId={connector.id} connectorKind={connector.kind} />
          ))}
        </AnimatePresence>
        {!loading && !error && runs.length === 0 && (
          <p className="text-xs text-muted-foreground py-4 text-center">No pipeline runs found</p>
        )}
      </CardContent>
    </Card>
  );
}

// ── CI kind → panel map ────────────────────────────────────────────────────

const CI_KINDS = new Set(["jenkins", "github", "gitlab", "circleci", "azure-devops", "gcp-cloudbuild", "drone", "tekton", "spinnaker", "dagger"]);

function CIPanel({ connector }: { connector: { id: string; name: string; kind: string; status: string } }) {
  switch (connector.kind) {
    case "jenkins":       return <JenkinsPanel       connector={connector} />;
    case "github":        return <GitHubPanel        connector={connector} />;
    case "gitlab":        return <GitLabPanel        connector={connector} />;
    case "circleci":      return <CircleCIPanel      connector={connector} />;
    case "azure-devops":      return <AzureDevOpsPanel      connector={connector} />;
    case "aws-codepipeline":  return <AWSCodePipelinePanel  connector={connector} />;
    case "tekton":            return <TektonPanel            connector={connector} />;
    case "spinnaker":         return <SpinnakerPanel         connector={connector} />;
    default:
      return (
        <ConnectorPanel
          connector={connector}
          runs={[]}
          loading={false}
          error={false}
        />
      );
  }
}

// ── Empty state ─────────────────────────────────────────────────────────────

function EmptyConnectors() {
  return (
    <Card className="border-dashed">
      <CardContent className="py-16 text-center space-y-3">
        <div className="size-12 mx-auto rounded-full bg-muted/60 flex items-center justify-center">
          <GitBranch className="size-6 text-muted-foreground/50" />
        </div>
        <p className="text-sm font-medium">No CI/CD connectors</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto">
          Connect Jenkins, GitHub Actions, GitLab CI, CircleCI or Azure DevOps from{" "}
          <a href="/platforms" className="underline underline-offset-2 text-foreground/70">Platforms</a>{" "}
          to monitor pipelines here.
        </p>
        <Button variant="outline" size="sm" asChild className="mt-2">
          <a href="/platforms">
            <Plus className="size-3.5 mr-1.5" />
            Connect CI tool
          </a>
        </Button>
      </CardContent>
    </Card>
  );
}

// ── Page ────────────────────────────────────────────────────────────────────

export default function PipelinesPage() {
  const connectors = useDevOpsConnectors();
  const ciConnectors = ((connectors.data as { connectors?: { id: string; name: string; kind: string; status: string }[] })?.connectors ?? []).filter(
    (c) => CI_KINDS.has(c.kind)
  );

  return (
    <div className="space-y-4">
      <PageHeader
        title="Pipelines"
        description="Live CI/CD status — Jenkins, GitHub Actions, GitLab CI, CircleCI, Azure DevOps and more."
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
                <span className="ml-1.5 hidden sm:inline">Add CI tool</span>
              </a>
            </Button>
          </>
        }
      />

      <div className="px-4 lg:px-6 space-y-4">
        {/* Legend */}
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap gap-2">
          {[
            { icon: CheckCircle2, text: "Passed",    cls: "text-emerald-400" },
            { icon: Loader2,      text: "Running",   cls: "text-blue-400" },
            { icon: XCircle,      text: "Failed",    cls: "text-red-400" },
            { icon: Clock,        text: "Idle",      cls: "text-muted-foreground" },
          ].map(({ icon: Icon, text, cls }) => (
            <div key={text} className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border bg-muted/40 text-[11px] text-muted-foreground">
              <Icon className={`size-3 ${cls}`} />
              {text}
            </div>
          ))}
        </motion.div>

        {connectors.isLoading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            <span className="text-sm">Discovering CI connectors…</span>
          </div>
        ) : ciConnectors.length === 0 ? (
          <EmptyConnectors />
        ) : (
          <div className="space-y-4">
            {ciConnectors.map((c) => (
              <CIPanel key={c.id} connector={c} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
