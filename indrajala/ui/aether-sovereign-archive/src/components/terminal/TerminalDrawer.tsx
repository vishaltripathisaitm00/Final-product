// ui/aether/src/components/terminal/TerminalDrawer.tsx — INDRAJĀLA
//! Right-side slide-out drawer that hosts whatever support panel the operator
//! toggled from the chrome bar: SSH connections, hardening wizard, or reports.
//! Drawer state lives in the terminal store so it survives navigation away.

import { useEffect } from "react";
import SSHConnectionManager from "@/components/ssh/SSHConnectionManager";
import HardeningWizard from "@/components/hardening/HardeningWizard";
import ReportDialog from "@/components/reports/ReportDialog";
import ReportsDashboard from "@/components/reports/ReportsDashboard";
import { useTerminalStore } from "@/lib/terminal-store";

interface Props {
  onLaunchHardening: (profileId: string, nodeIds: string[]) => void;
}

const TITLE: Record<string, string> = {
  ssh:       "SSH Connections",
  hardening: "Hardening",
  reports:   "Reports & Evidence",
};

export default function TerminalDrawer({ onLaunchHardening }: Props) {
  const drawer    = useTerminalStore((s) => s.drawer);
  const setDrawer = useTerminalStore((s) => s.setDrawer);
  const activeId  = useTerminalStore((s) => s.activeId);

  // Esc closes the drawer
  useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawer, setDrawer]);

  return (
    <>
      {/* Click-outside overlay */}
      {drawer && (
        <div
          className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs"
          onClick={() => setDrawer(null)}
          aria-hidden
        />
      )}

      <aside
        className={[
          "fixed top-0 right-0 h-screen w-[440px] max-w-[92vw] z-40",
          "bg-slate-950/95 backdrop-blur-xl border-l border-slate-800/80",
          "shadow-2xl shadow-black/60 flex flex-col",
          "transition-transform duration-300 ease-out",
          drawer ? "translate-x-0" : "translate-x-full",
        ].join(" ")}
        aria-hidden={!drawer}
      >
        <header className="flex items-center justify-between px-4 h-12 border-b border-slate-800/70">
          <h2 className="text-sm font-semibold text-slate-100 tracking-wide">
            {drawer ? TITLE[drawer] : ""}
          </h2>
          <button
            onClick={() => setDrawer(null)}
            aria-label="Close drawer"
            className="text-slate-400 hover:text-white text-lg leading-none"
          >×</button>
        </header>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {drawer === "ssh"       && <SSHConnectionManager />}
          {drawer === "hardening" && <HardeningWizard onLaunch={onLaunchHardening} />}
          {drawer === "reports"   && (
            <>
              {activeId && <ReportDialog sessionId={activeId} onGenerated={() => { /* refresh */ }} />}
              <ReportsDashboard />
            </>
          )}
        </div>
      </aside>
    </>
  );
}
