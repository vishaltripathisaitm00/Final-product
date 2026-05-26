// ui/aether/src/components/terminal/TerminalTabs.tsx — INDRAJĀLA
//! Tab strip across the top of the terminal workspace.
//!
//! Each tab is an open SSH session. Closing a tab posts DELETE /terminal/sessions/:id
//! so server-side recording is flushed and the SSH channel is torn down.
//! Double-click to rename. Middle-click to close (browser convention).

import { useState } from "react";
import { useTerminalStore, type TerminalTab, RISK_THEME } from "@/lib/terminal-store";

interface Props {
  onNew: () => void;
}

export default function TerminalTabs({ onNew }: Props) {
  const tabs = useTerminalStore((s) => s.tabs);
  const activeId = useTerminalStore((s) => s.activeId);
  const setActive = useTerminalStore((s) => s.setActive);
  const removeTab = useTerminalStore((s) => s.removeTab);
  const renameTab = useTerminalStore((s) => s.renameTab);
  const [editing, setEditing] = useState<string | null>(null);

  async function close(t: TerminalTab) {
    try {
      await fetch(`/api/v1/terminal/sessions/${t.id}`, { method: "DELETE" });
    } catch { /* server may already be down — still remove locally */ }
    removeTab(t.id);
  }

  return (
    <div className="flex items-center gap-1 px-2 py-1.5 border-b border-slate-800 bg-slate-950/60 overflow-x-auto">
      {tabs.length === 0 ? (
        <span className="text-xs text-slate-500 px-2">No active sessions</span>
      ) : (
        tabs.map((t) => {
          const theme = RISK_THEME[t.risk];
          const active = t.id === activeId;
          return (
            <div
              key={t.id}
              role="tab"
              aria-selected={active}
              onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); close(t); } }}
              onClick={() => setActive(t.id)}
              onDoubleClick={() => setEditing(t.id)}
              className={[
                "group flex items-center gap-2 px-3 py-1 rounded-md cursor-pointer select-none border text-xs whitespace-nowrap",
                active
                  ? `bg-slate-800/80 border-slate-600 text-slate-100 ${theme.ring} ring-1`
                  : "border-transparent text-slate-400 hover:bg-slate-900/60 hover:text-slate-200",
              ].join(" ")}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${statusDot(t.status)}`} />
              {editing === t.id ? (
                <input
                  autoFocus
                  defaultValue={t.label}
                  onBlur={(e) => { renameTab(t.id, e.target.value || t.label); setEditing(null); }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter")  { renameTab(t.id, e.currentTarget.value || t.label); setEditing(null); }
                    if (e.key === "Escape") setEditing(null);
                  }}
                  className="bg-transparent border-b border-slate-500 text-slate-100 w-32 outline-hidden"
                  onClick={(e) => e.stopPropagation()}
                />
              ) : (
                <span className="font-medium">{t.label}</span>
              )}
              <span className={`text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded-sm border ${theme.chip}`}>
                {theme.label}
              </span>
              <button
                aria-label={`Close ${t.label}`}
                onClick={(e) => { e.stopPropagation(); close(t); }}
                className="opacity-50 hover:opacity-100 text-slate-300 hover:text-rose-300"
              >
                ✕
              </button>
            </div>
          );
        })
      )}
      <button
        onClick={onNew}
        title="New session (Ctrl+T)"
        className="ml-1 px-2 py-1 rounded-md text-slate-300 hover:bg-slate-800/80 hover:text-white text-xs"
      >
        + New
      </button>
    </div>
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
