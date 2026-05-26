// ui/aether/src/components/terminal/TerminalChrome.tsx — INDRAJĀLA
//! Single glass strip across the top of the terminal workspace.
//! Combines (in one cohesive bar): tab strip, risk pill, latency, REC dot,
//! NĀRADA mode, and drawer toggles (SSH / Hardening / Reports).
//!
//! Designed to feel like the title bar of a focused tool — Cursor, Warp,
//! Linear — rather than a stack of separate widgets.

import { useEffect, useState } from "react";
import {
  RISK_THEME,
  useTerminalStore,
  type DrawerKind,
  type TerminalTab,
} from "@/lib/terminal-store";

interface Props {
  onOpenPalette: () => void;
}

export default function TerminalChrome({ onOpenPalette }: Props) {
  const tabs       = useTerminalStore((s) => s.tabs);
  const activeId   = useTerminalStore((s) => s.activeId);
  const setActive  = useTerminalStore((s) => s.setActive);
  const removeTab  = useTerminalStore((s) => s.removeTab);
  const renameTab  = useTerminalStore((s) => s.renameTab);
  const togglePicker = useTerminalStore((s) => s.togglePicker);
  const drawer    = useTerminalStore((s) => s.drawer);
  const setDrawer = useTerminalStore((s) => s.setDrawer);

  const [editing, setEditing] = useState<string | null>(null);
  const active = tabs.find((t) => t.id === activeId) ?? null;
  const theme = active ? RISK_THEME[active.risk] : RISK_THEME.unknown;

  async function close(t: TerminalTab) {
    try { await fetch(`/api/v1/terminal/sessions/${t.id}`, { method: "DELETE" }); } catch { /* ok */ }
    removeTab(t.id);
  }

  return (
    <div className="
      flex items-center gap-3 px-3 h-11
      bg-linear-to-b from-slate-900/95 to-slate-950/95
      backdrop-blur-sm border-b border-slate-800/80
      text-[12px]
    ">
      {/* ── Tabs ─────────────────────────────────────────────────── */}
      <div className="flex items-center gap-1 overflow-x-auto flex-1 min-w-0 scrollbar-thin">
        {tabs.length === 0 ? (
          <button
            onClick={() => togglePicker(true)}
            className="flex items-center gap-2 px-2.5 py-1 rounded-md text-slate-300 hover:bg-slate-800/60 hover:text-white text-[12px]"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
            <span>Start a session</span>
            <span className="opacity-50 font-mono text-[10px] ml-1">⌘T</span>
          </button>
        ) : (
          tabs.map((t) => {
            const tabTheme = RISK_THEME[t.risk];
            const isActive = t.id === activeId;
            return (
              <div
                key={t.id}
                role="tab"
                aria-selected={isActive}
                onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); close(t); } }}
                onClick={() => setActive(t.id)}
                onDoubleClick={() => setEditing(t.id)}
                className={[
                  "group flex items-center gap-2 px-2.5 py-1 rounded-md cursor-pointer select-none whitespace-nowrap",
                  "transition-colors duration-150",
                  isActive
                    ? "bg-slate-800/90 text-slate-100 shadow-inner shadow-black/30"
                    : "text-slate-400 hover:bg-slate-800/40 hover:text-slate-200",
                ].join(" ")}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${statusDot(t.status)}`} />
                {editing === t.id ? (
                  <input
                    autoFocus
                    defaultValue={t.label}
                    onBlur={(e) => { renameTab(t.id, e.target.value || t.label); setEditing(null); }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") { renameTab(t.id, e.currentTarget.value || t.label); setEditing(null); }
                      if (e.key === "Escape") setEditing(null);
                    }}
                    className="bg-transparent border-b border-slate-500 text-slate-100 w-28 outline-hidden"
                    onClick={(e) => e.stopPropagation()}
                  />
                ) : (
                  <span className="font-medium">{t.label}</span>
                )}
                <span className={`text-[9px] uppercase tracking-wider px-1 py-px rounded-sm ${tabTheme.chip}`}>
                  {tabTheme.label}
                </span>
                <button
                  aria-label={`Close ${t.label}`}
                  onClick={(e) => { e.stopPropagation(); close(t); }}
                  className="opacity-0 group-hover:opacity-60 hover:opacity-100 text-slate-300 hover:text-rose-300 text-[14px] leading-none"
                >
                  ×
                </button>
              </div>
            );
          })
        )}
        <button
          onClick={() => togglePicker(true)}
          title="New session (⌘T)"
          className="ml-1 w-7 h-7 flex items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-white text-base"
        >
          +
        </button>
      </div>

      {/* ── Active-session pills ─────────────────────────────────── */}
      {active && (
        <div className="flex items-center gap-2 text-[11px] text-slate-300 shrink-0">
          <span className={`uppercase tracking-wider px-1.5 py-0.5 rounded-sm ${theme.chip}`}>{theme.label}</span>
          <span className="text-slate-300 font-mono max-w-[180px] truncate" title={active.nodeId}>
            {active.nodeId}
          </span>
          <span className={`font-mono ${latencyTone(active.latencyMs)}`}>
            {active.latencyMs == null ? "—" : `${active.latencyMs}ms`}
          </span>
          <span className="flex items-center gap-1 text-rose-300/90" title="Session is being recorded for audit">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse" /> REC
          </span>
          <NaradaModePill />
        </div>
      )}

      {/* ── Action cluster ───────────────────────────────────────── */}
      <div className="flex items-center gap-1 shrink-0 border-l border-slate-800/80 pl-2 ml-1">
        <DrawerToggle current={drawer} kind="ssh"       label="SSH"        onClick={setDrawer} />
        <DrawerToggle current={drawer} kind="hardening" label="Harden"     onClick={setDrawer} />
        <DrawerToggle current={drawer} kind="reports"   label="Reports"    onClick={setDrawer} />
        <button
          onClick={onOpenPalette}
          title="Command palette (⌘K)"
          className="ml-1 px-2 h-7 rounded-md text-slate-300 hover:bg-slate-800 hover:text-white text-[11px] font-mono border border-slate-800"
        >
          ⌘K
        </button>
      </div>
    </div>
  );
}

function DrawerToggle({
  current, kind, label, onClick,
}: { current: DrawerKind; kind: NonNullable<DrawerKind>; label: string; onClick: (k: DrawerKind) => void }) {
  const active = current === kind;
  return (
    <button
      onClick={() => onClick(active ? null : kind)}
      aria-pressed={active}
      className={[
        "px-2 h-7 rounded-md text-[11px] transition-colors",
        active
          ? "bg-indigo-600/30 text-indigo-200 border border-indigo-500/40"
          : "text-slate-300 hover:bg-slate-800 hover:text-white border border-transparent",
      ].join(" ")}
    >
      {label}
    </button>
  );
}

function statusDot(s: TerminalTab["status"]): string {
  switch (s) {
    case "open":         return "bg-emerald-400";
    case "connecting":   return "bg-amber-400 animate-pulse";
    case "disconnected": return "bg-rose-500";
    case "error":        return "bg-rose-600";
    default:             return "bg-slate-500";
  }
}

function latencyTone(ms: number | null): string {
  if (ms == null) return "text-slate-500";
  if (ms < 80)  return "text-emerald-300";
  if (ms < 250) return "text-amber-300";
  return "text-rose-300";
}

function NaradaModePill() {
  const [mode, setMode] = useState<string>("local");
  useEffect(() => {
    let cancelled = false;
    fetch("/api/v1/narada/status")
      .then((r) => r.ok ? r.json() : null)
      .then((j: { mode?: string } | null) => { if (!cancelled && j?.mode) setMode(j.mode); })
      .catch(() => { /* keep default */ });
    return () => { cancelled = true; };
  }, []);
  return <span className="text-slate-400 font-mono">NĀRADA·<span className="text-indigo-300">{mode}</span></span>;
}
