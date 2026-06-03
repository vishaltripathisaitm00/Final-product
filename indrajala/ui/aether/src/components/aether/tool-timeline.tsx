"use client";

import * as React from "react";
import {
  Wrench, Check, X, Loader2, ChevronDown, ChevronRight, Clock,
  Terminal, Database, Globe, Brain, FileText, Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface ToolCallEvent {
  name: string;
  args: string;
  result?: string;
  status?: "running" | "success" | "error";
  startedAt?: number;
  finishedAt?: number;
}

interface Props {
  toolCalls: ToolCallEvent[];
  defaultOpen?: boolean;
}

/* Icon by tool name — matches by family */
function iconFor(name: string): React.ReactNode {
  const n = name.toLowerCase();
  if (/exec|shell|bash|command|kubectl|helm|docker|terraform/.test(n)) return <Terminal className="size-3" />;
  if (/sql|database|db|query/.test(n)) return <Database className="size-3" />;
  if (/web|search|fetch|http|api|crawl/.test(n)) return <Globe className="size-3" />;
  if (/think|reason|plan|llm|chat|generate/.test(n)) return <Brain className="size-3" />;
  if (/read|file|cat|load/.test(n)) return <FileText className="size-3" />;
  if (/image|svg|paint|draw|nano/.test(n)) return <Zap className="size-3" />;
  return <Wrench className="size-3" />;
}

function fmtDuration(ms?: number): string {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return "";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(2)}s`;
}

function truncate(s: string, n: number): string {
  if (!s) return "";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

export function ToolTimeline({ toolCalls, defaultOpen }: Props) {
  const [open, setOpen] = React.useState(defaultOpen ?? false);
  const [expandedIdx, setExpandedIdx] = React.useState<number | null>(null);
  if (!toolCalls || toolCalls.length === 0) return null;

  const stats = toolCalls.reduce(
    (acc, t) => {
      const s = t.status || (t.result ? "success" : "running");
      acc[s] = (acc[s] || 0) + 1;
      acc.totalMs += (t.finishedAt && t.startedAt) ? Math.max(0, t.finishedAt - t.startedAt) : 0;
      return acc;
    },
    { running: 0, success: 0, error: 0, totalMs: 0 } as Record<string, number>,
  );

  return (
    <div className="my-2 rounded-lg border border-violet-500/20 overflow-hidden" style={{ background: "rgba(139,92,246,0.05)" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2 hover:bg-violet-500/8 transition-colors"
      >
        <div className="flex items-center gap-2 text-xs">
          {open ? <ChevronDown className="size-3 text-violet-400" /> : <ChevronRight className="size-3 text-violet-400" />}
          <Wrench className="size-3.5 text-violet-400" />
          <span className="text-foreground/85 font-mono font-semibold">Tool Execution Timeline</span>
          <span className="text-muted-foreground/70 font-mono">
            · {toolCalls.length} step{toolCalls.length !== 1 ? "s" : ""}
            {stats.success ? <span className="text-emerald-400 ml-1">✓ {stats.success}</span> : null}
            {stats.error ? <span className="text-rose-400 ml-1">✗ {stats.error}</span> : null}
            {stats.running ? <span className="text-amber-400 ml-1">⟳ {stats.running}</span> : null}
          </span>
        </div>
        {stats.totalMs > 0 && (
          <span className="flex items-center gap-1 text-[10px] font-mono text-muted-foreground/60">
            <Clock className="size-3" />
            {fmtDuration(stats.totalMs)}
          </span>
        )}
      </button>

      {open && (
        <div className="px-2 pb-2 space-y-1 border-t border-violet-500/15">
          {toolCalls.map((t, i) => {
            const status = t.status || (t.result ? "success" : "running");
            const dur = t.finishedAt && t.startedAt ? Math.max(0, t.finishedAt - t.startedAt) : undefined;
            const isExpanded = expandedIdx === i;
            return (
              <div key={i} className="relative pl-7">
                {/* Vertical timeline rail */}
                {i < toolCalls.length - 1 && (
                  <div className="absolute left-3 top-7 bottom-0 w-px bg-violet-500/20" />
                )}
                {/* Step number / status dot */}
                <div className="absolute left-1 top-2 size-4 rounded-full flex items-center justify-center"
                  style={{
                    background: status === "success" ? "rgba(16,185,129,0.18)" : status === "error" ? "rgba(244,63,94,0.18)" : "rgba(245,158,11,0.18)",
                  }}>
                  {status === "running" ? <Loader2 className="size-2.5 text-amber-400 animate-spin" />
                   : status === "error" ? <X className="size-2.5 text-rose-400" />
                   : <Check className="size-2.5 text-emerald-400" />}
                </div>
                {/* Row */}
                <button
                  onClick={() => setExpandedIdx(isExpanded ? null : i)}
                  className="w-full text-left rounded px-2 py-1.5 hover:bg-violet-500/8 transition-colors"
                >
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="text-violet-300/80 font-mono">[{i + 1}]</span>
                    {iconFor(t.name)}
                    <span className="text-foreground/85 font-mono font-medium">{t.name}</span>
                    <span className="text-muted-foreground/60 font-mono truncate flex-1">{truncate(t.args, 70)}</span>
                    {dur !== undefined && <span className="text-[10px] font-mono text-muted-foreground/60 shrink-0">{fmtDuration(dur)}</span>}
                  </div>
                  {isExpanded && (
                    <div className="mt-1.5 ml-5 space-y-1.5">
                      {t.args && (
                        <div>
                          <span className="text-[9px] font-mono uppercase tracking-wider text-muted-foreground/50">Args</span>
                          <pre className="mt-0.5 px-2 py-1.5 rounded bg-muted/10 border border-border/30 text-[10px] font-mono text-foreground/80 overflow-x-auto whitespace-pre-wrap max-h-32 overflow-y-auto">{t.args}</pre>
                        </div>
                      )}
                      {t.result && (
                        <div>
                          <span className={cn("text-[9px] font-mono uppercase tracking-wider", status === "error" ? "text-rose-300" : "text-emerald-300")}>
                            {status === "error" ? "Error" : "Result"}
                          </span>
                          <pre className={cn("mt-0.5 px-2 py-1.5 rounded border text-[10px] font-mono overflow-x-auto whitespace-pre-wrap max-h-48 overflow-y-auto",
                            status === "error" ? "bg-rose-500/5 border-rose-500/20 text-rose-200" : "bg-emerald-500/5 border-emerald-500/20 text-foreground/85"
                          )}>{t.result}</pre>
                        </div>
                      )}
                    </div>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
