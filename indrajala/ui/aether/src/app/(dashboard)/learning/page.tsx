"use client";

import * as React from "react";
import { motion } from "framer-motion";
import {
  Brain, TrendingUp, Sparkles, Shield, Activity, Cpu,
  CheckCircle2, Clock, AlertTriangle, Zap, BarChart2,
  RefreshCw, GitBranch, Server, Bot,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";

import { PageHeader } from "@/components/aether/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";

function authHeaders(): Record<string, string> {
  const t = typeof window !== "undefined" ? (localStorage.getItem("aether.token") ?? "") : "";
  return t ? { Authorization: `Bearer ${t}` } : {};
}

interface LearningPattern {
  pattern_name: string;
  confidence: number;
  source: string;
  service: string;
  resolved_at?: string;
}

interface AutopilotRun {
  tool: string;
  ok: boolean;
  ran_at: string;
  findings?: number;
}

interface AutopilotStatus {
  last_runs?: AutopilotRun[];
  next_run_at?: string;
}

interface SynthesisData {
  patterns: LearningPattern[];
  total_patterns: number;
  resolved_healings: number;
  total_healings: number;
  total_incidents: number;
  severity_breakdown: Record<string, number>;
  top_services: { service: string; count: number }[];
  agent_health: { id: string; name: string; mode: string; status: string }[];
  provider_matrix: { id: string; active: boolean; see_capable: boolean; predict_capable: boolean; heal_capable: boolean }[];
  autopilot: AutopilotStatus;
  avg_confidence: number;
}

function useLearning() {
  return useQuery<SynthesisData>({
    queryKey: ["learning-synthesis"],
    queryFn: async () => {
      const res = await fetch("/api/v1/learning/synthesis", { headers: authHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<SynthesisData>;
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
}

const SEVERITY_COLOR: Record<string, string> = {
  critical: "#FF3B30",
  high: "#FF9500",
  medium: "#FFB81C",
  med: "#FFB81C",
  low: "#34C759",
};

const PHASE_LABELS: Record<string, string> = {
  see: "Observe",
  predict: "Reason",
  heal: "Remediate",
};

export default function LearningPage() {
  const { data, isLoading, refetch, isFetching } = useLearning();

  const resolutionRate = data
    ? data.total_healings > 0
      ? Math.round((data.resolved_healings / data.total_healings) * 100)
      : 0
    : 0;

  const activeAgents = (data?.agent_health ?? []).filter((a) => a.status === "running" || a.status === "active").length;
  const activeProviders = (data?.provider_matrix ?? []).filter((p) => p.active).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Engine"
        description="Institutional memory — every healing run becomes a pattern, every pattern raises the floor."
        icon={Brain}
        actions={
          <button
            onClick={() => void refetch()}
            disabled={isFetching}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <RefreshCw className={`size-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
        }
      />

      <div className="px-4 lg:px-6 space-y-6">

        {/* KPI row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            {
              label: "Patterns learned",
              value: isLoading ? "…" : String(data?.total_patterns ?? 0),
              icon: <Sparkles className="size-5 text-primary/40" />,
              color: "from-primary/5 to-primary/0",
              border: "border-primary/10",
            },
            {
              label: "Auto-resolution rate",
              value: isLoading ? "…" : `${resolutionRate}%`,
              icon: <TrendingUp className="size-5 text-emerald-500/40" />,
              color: "from-emerald-500/5 to-emerald-500/0",
              border: "border-emerald-500/10",
              sub: `${data?.resolved_healings ?? 0} / ${data?.total_healings ?? 0} heals`,
            },
            {
              label: "Avg confidence",
              value: isLoading ? "…" : `${Math.round((data?.avg_confidence ?? 0) * 100)}%`,
              icon: <Brain className="size-5 text-violet-500/40" />,
              color: "from-violet-500/5 to-violet-500/0",
              border: "border-violet-500/10",
            },
            {
              label: "Active agents",
              value: isLoading ? "…" : String(activeAgents),
              icon: <Bot className="size-5 text-sky-500/40" />,
              color: "from-sky-500/5 to-sky-500/0",
              border: "border-sky-500/10",
              sub: `${activeProviders} AI providers`,
            },
          ].map((kpi) => (
            <Card key={kpi.label} className={`bg-gradient-to-br ${kpi.color} ${kpi.border}`}>
              <CardContent className="pt-5 pb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs text-muted-foreground">{kpi.label}</p>
                    <p className="text-2xl font-bold mt-0.5 tabular-nums">{kpi.value}</p>
                    {kpi.sub && <p className="text-[10px] text-muted-foreground mt-0.5">{kpi.sub}</p>}
                  </div>
                  {kpi.icon}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="grid gap-6 lg:grid-cols-3">

          {/* Learned patterns */}
          <div className="lg:col-span-2 space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Sparkles className="size-4 text-primary" />
                    Learned Patterns
                  </CardTitle>
                  <Badge variant="outline" className="text-[10px]">{data?.total_patterns ?? 0} total</Badge>
                </div>
                <CardDescription className="text-xs">Auto-healing events that have been converted into reusable resolution patterns.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-3">
                    {[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14" />)}
                  </div>
                ) : (data?.patterns ?? []).length === 0 ? (
                  <div className="py-10 text-center text-muted-foreground text-sm">
                    <Brain className="size-8 mx-auto mb-2 opacity-20" />
                    <p>No patterns yet — patterns form as healing runs resolve.</p>
                    <p className="text-xs mt-1">Connect a platform and let the auto-healing loop run.</p>
                  </div>
                ) : (
                  <ul className="space-y-2.5">
                    {(data?.patterns ?? []).map((p, i) => {
                      const conf = p.confidence;
                      const confPct = Math.round(conf * 100);
                      const confColor = conf > 0.9 ? "text-emerald-500" : conf > 0.7 ? "text-sky-500" : "text-amber-500";
                      return (
                        <motion.li
                          key={p.pattern_name + i}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: i * 0.04, duration: 0.2 }}
                          className="rounded-xl border bg-card/40 p-3.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2 mb-1.5">
                                <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                                <p className="text-xs font-medium truncate">{p.pattern_name}</p>
                              </div>
                              <Progress value={confPct} className="h-1.5" />
                              <div className="flex items-center gap-3 mt-1.5">
                                <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                                  <Server className="size-2.5" />{p.service}
                                </span>
                                {p.resolved_at && (
                                  <span className="text-[10px] text-muted-foreground flex items-center gap-1">
                                    <Clock className="size-2.5" />
                                    {new Date(p.resolved_at).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                            </div>
                            <span className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${confColor}`}>
                              {confPct}%
                            </span>
                          </div>
                        </motion.li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Incident severity breakdown */}
            {!isLoading && Object.keys(data?.severity_breakdown ?? {}).length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <BarChart2 className="size-4 text-amber-500" />
                    Incident Severity Distribution
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2.5">
                    {Object.entries(data?.severity_breakdown ?? {})
                      .sort((a, b) => b[1] - a[1])
                      .map(([sev, count]) => {
                        const total = data?.total_incidents ?? 1;
                        const pct = Math.round((count / total) * 100);
                        const color = SEVERITY_COLOR[sev] ?? "#888";
                        return (
                          <div key={sev} className="flex items-center gap-3">
                            <span className="text-[10px] uppercase tracking-wider font-mono w-16 shrink-0" style={{ color }}>{sev}</span>
                            <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                              <motion.div
                                initial={{ width: 0 }}
                                animate={{ width: `${pct}%` }}
                                transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                                className="h-full rounded-full"
                                style={{ background: color }}
                              />
                            </div>
                            <span className="text-[10px] text-muted-foreground tabular-nums w-12 text-right">{count} ({pct}%)</span>
                          </div>
                        );
                      })}
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* Right column */}
          <div className="space-y-4">

            {/* Autopilot runs */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Zap className="size-4 text-yellow-500" />
                  Autopilot Audit Log
                </CardTitle>
                <CardDescription className="text-xs">Daily read-only security and drift audits.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-10" />)}</div>
                ) : (data?.autopilot?.last_runs ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground py-4 text-center">No autopilot runs yet.<br />First run occurs 90s after BFF boot.</p>
                ) : (
                  <ul className="space-y-2">
                    {(data?.autopilot?.last_runs ?? []).map((run, i) => (
                      <li key={i} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-border/30 last:border-0">
                        <div className="flex items-center gap-2">
                          {run.ok
                            ? <CheckCircle2 className="size-3.5 text-emerald-500 shrink-0" />
                            : <AlertTriangle className="size-3.5 text-amber-500 shrink-0" />}
                          <span className="font-mono text-[11px] text-foreground">{run.tool}</span>
                        </div>
                        <div className="flex items-center gap-2 text-muted-foreground">
                          {run.findings !== undefined && (
                            <span className="text-[10px]">{run.findings} findings</span>
                          )}
                          <span className="text-[10px]">{new Date(run.ran_at).toLocaleDateString()}</span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            {/* Top platforms by healing activity */}
            {!isLoading && (data?.top_services ?? []).length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Activity className="size-4 text-sky-500" />
                    Platform Healing Activity
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {(data?.top_services ?? []).map((s, i) => (
                      <li key={s.service} className="flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground w-4 text-[10px] font-mono">{i + 1}.</span>
                          <Server className="size-3 text-muted-foreground" />
                          <span className="font-medium truncate max-w-[120px]">{s.service}</span>
                        </div>
                        <Badge variant="outline" className="text-[10px] font-mono">{s.count} heals</Badge>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            )}

            {/* AI Provider capability matrix */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Cpu className="size-4 text-violet-500" />
                  Intelligence Capability Matrix
                </CardTitle>
                <CardDescription className="text-xs">Which AI providers cover each reasoning phase.</CardDescription>
              </CardHeader>
              <CardContent>
                {isLoading ? (
                  <div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-8" />)}</div>
                ) : (data?.provider_matrix ?? []).length === 0 ? (
                  <p className="text-xs text-muted-foreground text-center py-3">No providers configured. Add API keys in Settings.</p>
                ) : (
                  <div className="space-y-1">
                    <div className="grid grid-cols-4 gap-1 text-[9px] text-muted-foreground font-mono uppercase tracking-wider mb-2">
                      <span>Provider</span>
                      {(["see", "predict", "heal"] as const).map((ph) => (
                        <span key={ph} className="text-center">{PHASE_LABELS[ph]}</span>
                      ))}
                    </div>
                    {(data?.provider_matrix ?? []).map((p) => (
                      <div key={p.id} className={`grid grid-cols-4 gap-1 items-center py-1.5 rounded-lg px-1 ${p.active ? "" : "opacity-40"}`}>
                        <div className="flex items-center gap-1.5">
                          <span className={`size-1.5 rounded-full ${p.active ? "bg-emerald-500" : "bg-muted-foreground"}`} />
                          <span className="text-[10px] font-mono truncate">{p.id}</span>
                        </div>
                        {([p.see_capable, p.predict_capable, p.heal_capable]).map((cap, ci) => (
                          <div key={ci} className="flex justify-center">
                            {cap
                              ? <CheckCircle2 className="size-3 text-emerald-500" />
                              : <span className="size-3 flex items-center justify-center text-muted-foreground/40 text-[8px]">—</span>}
                          </div>
                        ))}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Agent health */}
            {!isLoading && (data?.agent_health ?? []).length > 0 && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm flex items-center gap-2">
                    <Bot className="size-4 text-teal-500" />
                    Agent Health
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="space-y-1.5">
                    {(data?.agent_health ?? []).map((a) => {
                      const ok = a.status === "running" || a.status === "active";
                      return (
                        <li key={a.id} className="flex items-center justify-between text-xs">
                          <div className="flex items-center gap-2">
                            <span className={`size-1.5 rounded-full ${ok ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground"}`} />
                            <span className="font-medium truncate max-w-[120px]">{a.name}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[9px] px-1.5">{a.mode}</Badge>
                            <span className={`text-[10px] ${ok ? "text-emerald-500" : "text-muted-foreground"}`}>{a.status}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>
            )}
          </div>
        </div>

        {/* Next autopilot run */}
        {!isLoading && data?.autopilot?.next_run_at && (
          <Card className="border-dashed">
            <CardContent className="py-3 flex items-center gap-3">
              <Clock className="size-4 text-muted-foreground shrink-0" />
              <p className="text-xs text-muted-foreground">
                Next scheduled autopilot audit: <span className="font-mono font-medium text-foreground">{new Date(data.autopilot.next_run_at).toLocaleString()}</span>
              </p>
              <div className="flex-1" />
              <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                <Shield className="size-3" />
                Read-only · never mutates without approval
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
