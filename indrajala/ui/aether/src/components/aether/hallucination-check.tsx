"use client";

import * as React from "react";
import { ShieldAlert, Loader2, X, AlertCircle, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface Flag {
  kind: string;
  evidence: string;
  severity: "info" | "warn" | "high";
}

interface CheckResponse {
  flags: Flag[];
  score: number;
  confidence: number;
}

interface Props {
  content: string;
}

const SEVERITY_LABELS: Record<Flag["severity"], string> = {
  info: "Info",
  warn: "Warning",
  high: "High",
};
const SEVERITY_COLORS: Record<Flag["severity"], string> = {
  info: "text-cyan-400 bg-cyan-500/10 border-cyan-500/30",
  warn: "text-amber-400 bg-amber-500/10 border-amber-500/30",
  high: "text-rose-400 bg-rose-500/10 border-rose-500/30",
};
const KIND_LABELS: Record<string, string> = {
  placeholder_url: "Placeholder URL",
  suspicious_url: "Suspicious URL",
  hedging_language: "Hedging language",
  suspicious_version: "Suspicious version",
  future_year: "Future year",
  unsourced_citation: "Unsourced citation",
};

export function HallucinationCheck({ content }: Props) {
  const [open, setOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(false);
  const [data, setData] = React.useState<CheckResponse | null>(null);

  const run = async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/v1/ai/hallucination-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: content }),
      });
      if (r.ok) {
        const json = (await r.json()) as CheckResponse;
        setData(json);
        setOpen(true);
      }
    } catch { /* ignore */ }
    finally { setLoading(false); }
  };

  return (
    <>
      <Button variant="ghost" size="icon" className="size-7" onClick={run} title="Run hallucination check" disabled={loading}>
        {loading ? <Loader2 className="size-3 animate-spin" /> : <ShieldAlert className="size-3" />}
      </Button>

      {open && data && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4" onClick={() => setOpen(false)}>
          <div className="w-[640px] max-w-[95vw] max-h-[85vh] rounded-xl border border-border/40 shadow-2xl flex flex-col overflow-hidden bg-popover text-popover-foreground" onClick={(e) => e.stopPropagation()}>
            <header className="flex items-center justify-between px-4 py-3 border-b border-border/40">
              <div className="flex items-center gap-2">
                <ShieldAlert className="size-4 text-amber-400" />
                <h2 className="text-sm font-mono font-semibold tracking-wider uppercase">Hallucination Check</h2>
              </div>
              <button onClick={() => setOpen(false)} className="p-1.5 rounded text-muted-foreground/60 hover:text-foreground hover:bg-muted/40"><X className="size-4" /></button>
            </header>

            <div className="p-4 space-y-3 overflow-y-auto">
              {/* Confidence gauge */}
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <div className="flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-muted-foreground/70 mb-1">
                    <span>Confidence</span>
                    <span className={cn("font-bold", data.confidence >= 80 ? "text-emerald-400" : data.confidence >= 50 ? "text-amber-400" : "text-rose-400")}>{data.confidence}%</span>
                  </div>
                  <div className="h-2 bg-muted/30 rounded-full overflow-hidden">
                    <div
                      className={cn("h-full transition-all", data.confidence >= 80 ? "bg-emerald-500" : data.confidence >= 50 ? "bg-amber-500" : "bg-rose-500")}
                      style={{ width: `${data.confidence}%` }}
                    />
                  </div>
                </div>
                <div className="text-right">
                  <p className="text-[10px] font-mono text-muted-foreground/60">Risk Score</p>
                  <p className="text-lg font-bold font-mono">{data.score}</p>
                </div>
              </div>

              {/* Flags */}
              {data.flags.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-6 text-emerald-400">
                  <Info className="size-4" />
                  <p className="text-xs font-mono">No suspicious patterns detected.</p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground/70">{data.flags.length} flag{data.flags.length !== 1 ? "s" : ""}</p>
                  {data.flags.map((f, i) => (
                    <div key={i} className={cn("rounded-md border px-3 py-2", SEVERITY_COLORS[f.severity])}>
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] font-mono font-semibold uppercase tracking-wider">{KIND_LABELS[f.kind] || f.kind}</span>
                        <span className="text-[9px] font-mono uppercase">{SEVERITY_LABELS[f.severity]}</span>
                      </div>
                      <code className="text-[11px] font-mono break-all">{f.evidence}</code>
                    </div>
                  ))}
                </div>
              )}

              <p className="text-[10px] font-mono text-muted-foreground/50">
                Heuristic-based; not authoritative. Flags help you scrutinize claims and citations in the response.
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
