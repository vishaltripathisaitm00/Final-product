// ui/aether/src/components/terminal/TerminalStatusBar.tsx — INDRAJĀLA
//! Bottom strip — fixed-height. Always shows: env risk badge, host info,
//! live latency (ms), recording dot, NĀRADA mode. Acts as a compliance cue
//! so operators can never miss that they're on a prod box being recorded.

import { useEffect, useState } from "react";
import { RISK_THEME, type TerminalTab } from "@/lib/terminal-store";

interface Props { tab: TerminalTab | null; }

export default function TerminalStatusBar({ tab }: Props) {
  const [naradaMode, setNaradaMode] = useState<string>("…");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/narada/status")
      .then((r) => r.ok ? r.json() : null)
      .then((j: { mode?: string } | null) => {
        if (!cancelled && j?.mode) setNaradaMode(j.mode);
        else if (!cancelled) setNaradaMode("local");
      })
      .catch(() => !cancelled && setNaradaMode("local"));
    return () => { cancelled = true; };
  }, []);

  if (!tab) {
    return (
      <div className="flex items-center gap-3 px-3 py-1 border-t border-slate-800 bg-slate-950/70 text-[11px] text-slate-500">
        <span className="font-mono">no active session</span>
      </div>
    );
  }

  const theme = RISK_THEME[tab.risk];
  const latency = tab.latencyMs != null ? `${tab.latencyMs} ms` : "—";
  const latencyTone =
    tab.latencyMs == null ? "text-slate-500" :
    tab.latencyMs < 80    ? "text-emerald-300" :
    tab.latencyMs < 250   ? "text-amber-300"  : "text-rose-300";

  return (
    <div className="flex items-center gap-3 px-3 py-1 border-t border-slate-800 bg-slate-950/70 text-[11px]">
      <span className={`uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${theme.chip}`}>
        {theme.label}
      </span>
      <span className="text-slate-300 font-mono">{tab.nodeId}</span>
      <span className="text-slate-500">·</span>
      <span className="text-slate-400 font-mono uppercase">{tab.platform}</span>
      <span className="text-slate-500">·</span>
      <span className={`font-mono ${latencyTone}`}>{latency}</span>
      <span className="flex-1" />
      <span className="flex items-center gap-1 text-rose-300" title="Session is being recorded for audit">
        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" /> REC
      </span>
      <span className="text-slate-500">·</span>
      <span className="text-slate-300 font-mono">NĀRADA: <span className="text-indigo-300">{naradaMode}</span></span>
    </div>
  );
}
