// AETHER v4 — AppShell (Premium Workspace Frame)
//
// The ultimate corporate container satisfying the gui-new.md appendix specs.
// Embellished with premium transitions, dynamic collapsible menus,
// live connection statuses, and interactive enclaves.

import { useState, type ReactNode } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

interface Props {
  children: ReactNode;
  className?: string;
  title?: string;
  subtitle?: string;
}

export function AppShell({ children, className = "", title = "AETHER", subtitle = "Sovereign AIOps Engine" }: Props) {
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [online, setOnline] = useState(true);

  // Mock workspace states
  const workspaces = ["Alpha Cluster (US-East)", "Staging Node (EU-West)", "Shadow Cluster (TEE)"];
  const [activeWorkspace, setActiveWorkspace] = useState(workspaces[0]);

  // Mock live notifications/alerts
  const [alerts, setAlerts] = useState([
    { id: "1", title: "Compliance Score Seal Verified", time: "Just Now", desc: "ChronoGuard ledger sealed. Hash verified.", kind: "ok" },
    { id: "2", title: "EbPF TC packet flow classifier engaged", time: "3m ago", desc: "Digital twin scheduled 14 pods safely.", kind: "info" },
    { id: "3", title: "Warden risk score check complete", time: "12m ago", desc: "17-dimensional analysis returned score 98%.", kind: "ok" },
    { id: "4", title: "Anomalous workload detected", time: "1h ago", desc: "Digital twin shadow pod restarted.", kind: "warn" },
  ]);

  const navItems = [
    { label: "Overview", icon: <I.dashboard width={16} height={16} />, path: "/overview" },
    { label: "Infrastructure", icon: <I.net width={16} height={16} />, path: "/infrastructure" },
    { label: "Intelligence", icon: <I.oracle width={16} height={16} />, path: "/intelligence" },
    { label: "Governance", icon: <I.governance width={16} height={16} />, path: "/governance" },
    { label: "Incidents & Healing", icon: <I.heal width={16} height={16} />, path: "/incidents" },
  ];

  return (
    <div className="shell min-h-screen flex flex-col bg-[#07090e] text-[#cbd5e1] font-sans selection:bg-indigo-500/30 selection:text-indigo-200">
      {/* ─── Premium Header Bar ──────────────────────────────────────── */}
      <header className="h-14 border-b border-slate-800/60 bg-[#0a0e16]/80 backdrop-blur-md flex items-center justify-between px-4 sm:px-6 sticky top-0 z-30">
        <div className="flex items-center gap-3">
          {/* Logo / Brand */}
          <div className="flex items-center gap-2">
            <span className="h-8 w-8 rounded-lg bg-gradient-to-tr from-indigo-600 to-purple-600 flex items-center justify-center font-mono font-bold text-white text-sm shadow-[0_0_15px_rgba(99,102,241,0.4)]">
              Æ
            </span>
            <div className="hidden sm:block">
              <span className="font-bold text-sm tracking-wide text-white uppercase">{title}</span>
              <span className="block text-[10px] text-indigo-400 font-mono tracking-wider -mt-1 uppercase">{subtitle}</span>
            </div>
          </div>

          <span className="h-4 w-[1px] bg-slate-800/80 hidden sm:block" />

          {/* Workspace Switcher dropdown */}
          <div className="relative">
            <button
              onClick={() => setSwitcherOpen(!switcherOpen)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md hover:bg-slate-800/40 text-xs font-medium text-slate-300 transition-colors"
            >
              <I.assets width={13} height={13} className="text-indigo-400" />
              <span className="truncate max-w-[130px] sm:max-w-none">{activeWorkspace}</span>
              <I.chevronDown width={12} height={12} className="text-slate-500" />
            </button>
            <AnimatePresence>
              {switcherOpen && (
                <>
                  <div className="fixed inset-0 z-30" onClick={() => setSwitcherOpen(false)} />
                  <motion.div
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 5 }}
                    className="absolute left-0 mt-1.5 w-56 rounded-lg bg-slate-900 border border-slate-800 shadow-xl py-1 z-40"
                  >
                    <div className="px-3 py-2 text-[10px] uppercase tracking-wider text-slate-500 font-bold border-b border-slate-800/60">
                      Workspaces
                    </div>
                    {workspaces.map((ws) => (
                      <button
                        key={ws}
                        onClick={() => {
                          setActiveWorkspace(ws);
                          setSwitcherOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 text-xs transition-colors hover:bg-slate-800/40 flex items-center justify-between ${
                          activeWorkspace === ws ? "text-indigo-400 font-medium bg-indigo-500/5" : "text-slate-300"
                        }`}
                      >
                        <span>{ws}</span>
                        {activeWorkspace === ws && <I.check width={12} height={12} />}
                      </button>
                    ))}
                  </motion.div>
                </>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Top bar Actions */}
        <div className="flex items-center gap-3">
          {/* Live indicator chip */}
          <button
            onClick={() => setOnline(!online)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/40 border border-slate-700/40 text-[10px] font-mono transition-colors"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${online ? "bg-emerald-500 animate-pulse" : "bg-rose-500"}`} />
            <span className={online ? "text-emerald-400" : "text-rose-400"}>
              {online ? "TELEM_ONLINE" : "TELEM_OFFLINE"}
            </span>
          </button>

          {/* Activity Alerts bell */}
          <button
            onClick={() => setDrawerOpen(true)}
            className="relative p-2 rounded-md hover:bg-slate-800/40 text-slate-400 hover:text-white transition-colors"
            aria-label="Activity alerts drawer"
          >
            <I.bell width={16} height={16} />
            {alerts.length > 0 && (
              <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-indigo-500 animate-ping" />
            )}
          </button>

          <span className="h-4 w-[1px] bg-slate-800/80" />

          {/* User profile */}
          <div className="flex items-center gap-2">
            <span className="h-7 w-7 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-[10px] font-bold text-slate-300">
              OP
            </span>
            <span className="hidden md:block text-xs font-medium text-slate-300">Operator</span>
          </div>
        </div>
      </header>

      {/* ─── Main Scaffold ────────────────────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* sidebar container */}
        <aside
          className={`border-r border-slate-800/50 bg-[#090b10]/95 flex flex-col transition-all duration-300 z-20 ${
            railCollapsed ? "w-14" : "w-56"
          }`}
        >
          {/* Navigation rail items */}
          <nav className="flex-1 py-4 px-2 space-y-1 overflow-y-auto">
            {navItems.map((item) => (
              <button
                key={item.label}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/30 transition-all duration-200"
              >
                <span className="flex-shrink-0">{item.icon}</span>
                {!railCollapsed && <span className="text-xs font-medium">{item.label}</span>}
              </button>
            ))}
          </nav>

          {/* Collapse sidebar trigger button */}
          <div className="p-2 border-t border-slate-800/50">
            <button
              onClick={() => setRailCollapsed(!railCollapsed)}
              className="w-full p-2 rounded-lg hover:bg-slate-800/30 text-slate-500 hover:text-slate-300 flex items-center justify-center transition-colors"
            >
              <I.chevronRight
                width={15}
                height={15}
                className={`transform transition-transform duration-200 ${railCollapsed ? "" : "rotate-180"}`}
              />
            </button>
          </div>
        </aside>

        {/* Central main page viewport */}
        <main className={`flex-1 overflow-y-auto ${className}`}>
          <div className="max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8">
            {children}
          </div>
        </main>

        {/* Collapsible alerts drawer */}
        <AnimatePresence>
          {drawerOpen && (
            <>
              {/* Backing shade */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.4 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawerOpen(false)}
                className="fixed inset-0 bg-black z-40"
              />
              {/* Drawer slide-in panel */}
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 25, stiffness: 220 }}
                className="fixed right-0 top-0 bottom-0 w-80 bg-slate-900 border-l border-slate-800 z-50 flex flex-col shadow-2xl"
              >
                <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
                  <div className="flex items-center gap-2">
                    <I.bell width={15} height={15} className="text-indigo-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                      Telemetry & Security Alerts
                    </span>
                  </div>
                  <button
                    onClick={() => setDrawerOpen(false)}
                    className="p-1.5 rounded-md hover:bg-slate-800 text-slate-400 hover:text-white transition-colors"
                  >
                    <I.close width={13} height={13} />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {alerts.map((al) => (
                    <div
                      key={al.id}
                      className="p-3 rounded-lg border bg-slate-950/60 border-slate-800/80 space-y-1 hover:border-slate-700/50 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded-full ${
                            al.kind === "ok"
                              ? "bg-emerald-500/10 text-emerald-400"
                              : al.kind === "warn"
                              ? "bg-amber-500/10 text-amber-400"
                              : "bg-indigo-500/10 text-indigo-400"
                          }`}
                        >
                          {al.kind.toUpperCase()}
                        </span>
                        <span className="text-[10px] text-slate-500 font-mono">{al.time}</span>
                      </div>
                      <h4 className="text-xs font-bold text-slate-200">{al.title}</h4>
                      <p className="text-[11px] text-slate-400 font-mono leading-relaxed">{al.desc}</p>
                    </div>
                  ))}
                </div>

                <div className="p-4 border-t border-slate-800 bg-slate-900/40">
                  <button
                    onClick={() => setAlerts([])}
                    className="w-full py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
                  >
                    Clear Ledger Logs
                  </button>
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
