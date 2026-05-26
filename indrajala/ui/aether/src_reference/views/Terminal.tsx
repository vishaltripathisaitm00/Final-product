// ui/aether/src/views/Terminal.tsx — INDRAJĀLA
//! Premium terminal route.
//!
//! Layout:
//!   ┌──────────────────────────────────────────────────────────┐
//!   │ chrome  ▸ tabs · risk pill · latency · REC · drawer btns │
//!   ├──────────────────────────────────────────────────────────┤
//!   │                                                          │
//!   │              full-bleed xterm session                    │
//!   │              (search, paste-guard, reconnect)            │
//!   │                                                          │
//!   ├──────────────────────────────────────────────────────────┤
//!   │            NĀRADA composer (attachments)                 │
//!   └──────────────────────────────────────────────────────────┘
//!   Drawers slide in from the right when a chrome button is clicked.

import { lazy, Suspense, useState } from "react";
import NaradaComposer from "@/components/terminal/NaradaComposer";
import DangerWarningModal from "@/components/terminal/DangerWarningModal";
import TerminalDrawer from "@/components/terminal/TerminalDrawer";
import HardeningProgress from "@/components/hardening/HardeningProgress";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useTerminalStore } from "@/lib/terminal-store";

const TerminalWorkspace = lazy(() => import("@/components/terminal/TerminalWorkspace"));

interface DangerState { open: boolean; level: string; reason: string; approvalId: string; }

export function Terminal() {
  const [runId, setRunId]           = useState<string | null>(null);
  const [suggestions, setSugg]      = useState<string[]>([]);
  const [danger, setDanger]         = useState<DangerState>({ open: false, level: "", reason: "", approvalId: "" });
  const activeId = useTerminalStore((s) => s.activeId);
  const setDrawer = useTerminalStore((s) => s.setDrawer);

  async function launchHardening(profileId: string, nodeIds: string[]) {
    const r = await fetch("/api/v1/hardening/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ profile_id: profileId, node_ids: nodeIds, session_id: activeId }),
    });
    if (!r.ok) { alert(`Failed to launch hardening: ${await r.text()}`); return; }
    const { run_id } = await r.json();
    setRunId(run_id);
    setDrawer(null);
  }

  return (
    // 100vh − app-shell top (~64px) − padding around <main> (~56px). The
    // calc is the cleanest way to claim the route's full vertical budget
    // without depending on the parent being flex-rooted.
    <div className="flex flex-col gap-3 h-[calc(100vh-128px)] min-h-[560px]">
      {/* Workspace fills every remaining pixel above the composer */}
      <div className="flex-1 min-h-0">
        <ErrorBoundary resetKey={activeId ?? "none"}>
          <Suspense fallback={<WorkspaceSkeleton />}>
            <TerminalWorkspace
              onSuggestion={setSugg}
              onDanger={(level, reason, approvalId) =>
                setDanger({ open: true, level, reason, approvalId })
              }
              onGenerateReport={() => setDrawer("reports")}
            />
          </Suspense>
        </ErrorBoundary>
      </div>

      {/* Suggestion chips — collapse cleanly when empty */}
      {suggestions.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 w-full">
          <span className="text-[11px] text-slate-500 uppercase tracking-wider">suggested</span>
          {suggestions.slice(0, 4).map((s, i) => (
            <button
              key={i}
              onClick={() => navigator.clipboard.writeText(s).catch(() => {})}
              className="px-2.5 py-1 rounded-md bg-slate-900/70 hover:bg-slate-800 border border-slate-800 text-slate-200 text-[12px] font-mono"
              title="Copy"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {/* Composer — full-width, anchored to the bottom of the workspace */}
      <div className="w-full shrink-0">
        <NaradaComposer
          onSuggestion={setSugg}
          onIntent={(_intent, dg) => {
            if (dg?.requires_approval) {
              setDanger({ open: true, level: dg.level, reason: dg.reason, approvalId: "" });
            }
          }}
        />
      </div>

      {/* Hardening progress slides in below the composer when a run is live */}
      {runId && (
        <div className="w-full shrink-0">
          <HardeningProgress runId={runId} />
        </div>
      )}

      <TerminalDrawer onLaunchHardening={launchHardening} />

      <DangerWarningModal
        open={danger.open}
        level={danger.level}
        reason={danger.reason}
        approvalId={danger.approvalId}
        onApprove={() => setDanger((d) => ({ ...d, open: false }))}
        onReject={() => setDanger((d) => ({ ...d, open: false }))}
      />
    </div>
  );
}

function WorkspaceSkeleton() {
  return (
    <div className="h-full w-full rounded-2xl bg-slate-950/40 border border-slate-800/70 flex items-center justify-center">
      <p className="text-slate-400 text-sm animate-pulse">Loading terminal engine…</p>
    </div>
  );
}

export default Terminal;
