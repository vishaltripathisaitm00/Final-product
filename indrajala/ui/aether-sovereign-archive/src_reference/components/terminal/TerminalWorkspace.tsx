// ui/aether/src/components/terminal/TerminalWorkspace.tsx — INDRAJĀLA
//! Premium workspace layout: single glass chrome strip → full-bleed terminal
//! pane → floating command palette. The composer lives in the parent route.

import { useEffect, useRef } from "react";
import TerminalChrome from "./TerminalChrome";
import TerminalCommandPalette from "./TerminalCommandPalette";
import SessionPicker from "./SessionPicker";
import TerminalPanel, { type TerminalPanelHandle } from "./TerminalPanel";
import { RISK_THEME, useTerminalStore } from "@/lib/terminal-store";

interface Props {
  onSuggestion?: (cmds: string[]) => void;
  onDanger?:     (level: string, reason: string, approvalId: string) => void;
  onGenerateReport?: (sessionId: string) => void;
}

export default function TerminalWorkspace({ onSuggestion, onDanger, onGenerateReport }: Props) {
  const tabs       = useTerminalStore((s) => s.tabs);
  const activeId   = useTerminalStore((s) => s.activeId);
  const togglePalette = useTerminalStore((s) => s.togglePalette);
  const togglePicker  = useTerminalStore((s) => s.togglePicker);
  const removeTab     = useTerminalStore((s) => s.removeTab);
  const setDrawer     = useTerminalStore((s) => s.setDrawer);

  const panelRef = useRef<TerminalPanelHandle>(null);
  const active = tabs.find((t) => t.id === activeId) ?? null;
  const theme = active ? RISK_THEME[active.risk] : RISK_THEME.unknown;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const meta = e.metaKey || e.ctrlKey;
      if (!meta) return;
      const k = e.key.toLowerCase();
      if (k === "k") { e.preventDefault(); togglePalette(true); return; }
      if (k === "t") { e.preventDefault(); togglePicker(true);  return; }
      if (k === "f") { e.preventDefault(); panelRef.current?.openSearch(); return; }
      if (k === "w" && active) { e.preventDefault(); closeActive(); return; }
      if (k === "b") { e.preventDefault(); setDrawer(null); return; }
      if (e.shiftKey && k === "c" && active) {
        e.preventDefault();
        navigator.clipboard.writeText(active.nodeId).catch(() => {});
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id]);

  async function closeActive() {
    if (!active) return;
    try { await fetch(`/api/v1/terminal/sessions/${active.id}`, { method: "DELETE" }); } catch { /* ok */ }
    removeTab(active.id);
  }

  return (
    <section className={[
      "flex flex-col h-full overflow-hidden rounded-2xl",
      "bg-slate-950/60 backdrop-blur-xl border border-slate-800/70",
      "ring-1", theme.ring,
      "shadow-[0_30px_80px_-40px_rgba(0,0,0,0.8)]",
    ].join(" ")}>
      <TerminalChrome onOpenPalette={() => togglePalette(true)} />

      <div className="flex-1 min-h-0 bg-[#0a0e14]">
        {active ? (
          <TerminalPanel
            key={active.id}
            ref={panelRef}
            sessionId={active.id}
            onSuggestion={onSuggestion}
            onDanger={onDanger}
          />
        ) : (
          <EmptyState onNew={() => togglePicker(true)} />
        )}
      </div>

      <TerminalCommandPalette
        onFindInScrollback={() => panelRef.current?.openSearch()}
        onCopyNodeId={() => active && navigator.clipboard.writeText(active.nodeId).catch(() => {})}
        onCloseActive={closeActive}
        onGenerateReport={() => active && onGenerateReport?.(active.id)}
      />
      <SessionPicker />
    </section>
  );
}

function EmptyState({ onNew }: { onNew: () => void }) {
  return (
    <div className="h-full flex flex-col items-center justify-center gap-4 text-center px-6">
      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-fuchsia-500/30 border border-indigo-500/30 flex items-center justify-center text-indigo-200 text-2xl">
        ⎈
      </div>
      <div>
        <p className="text-slate-200 text-base">No active session</p>
        <p className="text-slate-500 text-xs mt-1 max-w-sm">
          Open one to start operating — NĀRADA gates every dangerous action and the
          chrome bar tints by environment so prod is never mistaken for dev.
        </p>
      </div>
      <button
        onClick={onNew}
        className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-sm shadow-lg shadow-indigo-900/50"
      >
        Open SSH session   <span className="opacity-60 ml-1 font-mono text-[11px]">⌘T</span>
      </button>
    </div>
  );
}
