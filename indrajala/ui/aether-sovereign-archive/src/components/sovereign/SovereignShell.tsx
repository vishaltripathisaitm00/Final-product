import React, { lazy, Suspense, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useLocation, useNavigate } from "react-router-dom";
import { useModeStore, type AppMode } from "@/stores/mode";
import { useAuth } from "@/lib/authStore";
import { api } from "@/lib/api";
import { Sidebar } from "./Sidebar";
import { NotificationCenter } from "./NotificationCenter";
import { I } from "@/lib/icons";
import { useUI } from "@/lib/store";
import { Sigil } from "@/components/Sigil";
import { useAetherTheme } from "@/components/theme/ThemeProvider";

// Lazy-load heavy views so the shell renders instantly
const OracleCommandCenter = lazy(() =>
  import("@/components/oracle/OracleCommandCenter").then((m) => ({ default: m.OracleCommandCenter })),
);
const Dashboard = lazy(() =>
  import("@/views/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const Terminal = lazy(() =>
  import("@/views/Terminal").then((m) => ({ default: m.Terminal })),
);
const SentinelMode = lazy(() =>
  import("./SentinelMode").then((m) => ({ default: m.SentinelMode })),
);
const GovernanceDashboard = lazy(() =>
  import("@/components/governance/GovernanceDashboard").then((m) => ({ default: m.GovernanceDashboard })),
);
const AutomationPanel = lazy(() =>
  import("@/components/automation/AutomationPanel").then((m) => ({ default: m.AutomationPanel })),
);
const ApprovalPanel = lazy(() =>
  import("@/components/oracle/ApprovalPanel").then((m) => ({ default: m.ApprovalPanel })),
);

const spring = { type: "spring" as const, stiffness: 280, damping: 30 };

const modeVariants = {
  initial: { opacity: 0, scale: 0.992, filter: "blur(4px)" },
  animate: { opacity: 1, scale: 1, filter: "blur(0px)" },
  exit:    { opacity: 0, scale: 0.992, filter: "blur(4px)" },
};

const panelVariants = {
  initial: { x: "100%", opacity: 0 },
  animate: { x: 0, opacity: 1 },
  exit:    { x: "100%", opacity: 0 },
};

function CanvasSkeleton() {
  return (
    <div className="flex-1 flex items-center justify-center" style={{ color: "var(--sov-text-muted)" }}>
      <div className="sov-skeleton" style={{ width: 120, height: 8 }} />
    </div>
  );
}

/* ── HEAL mode — plan trail vertical timeline center ─────────────────── */

const SAMPLE_STEPS = [
  { id: "1", title: "Diagnose anomaly in relay-alpha", status: "done" as const },
  { id: "2", title: "Map blast radius across cluster", status: "done" as const },
  { id: "3", title: "Compose recovery runbook", status: "running" as const, detail: "Analysing pod restart policy..." },
  { id: "4", title: "Execute canary rollback", status: "pending" as const },
  { id: "5", title: "Verify consensus health", status: "pending" as const },
];

const STATUS_DOT: Record<string, string> = {
  done: "var(--sov-cyan-500)",
  running: "var(--sov-amber-500)",
  pending: "var(--sov-text-muted)",
  error: "#ef4444",
};

function HealMode() {
  return (
    <div style={{ display: "flex", height: "100%", minHeight: 0, width: "100%" }}>
      {/* Plan trail — center */}
      <div style={{ flex: 1, overflowY: "auto", padding: "var(--sov-space-6)" }}>
        <div className="text-micro" style={{ color: "var(--sov-amber-500)", letterSpacing: "0.12em", marginBottom: "var(--sov-space-4)" }}>
          ACTIVE HEALING PLAN
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}>
          {SAMPLE_STEPS.map((step, i) => (
            <motion.div
              key={step.id}
              initial={{ opacity: 0, x: -8 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: i * 0.07 }}
              className="sov-plan-step-card"
              data-status={step.status}
              style={{
                background: "var(--sov-d2)",
                border: `1px solid ${step.status === "running" ? "var(--sov-amber-500)" : "var(--sov-border-hairline)"}`,
                borderRadius: "var(--sov-radius)",
                padding: "var(--sov-space-3) var(--sov-space-4)",
                display: "flex",
                alignItems: "flex-start",
                gap: "var(--sov-space-3)",
              }}
            >
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: STATUS_DOT[step.status] ?? "var(--sov-text-muted)",
                  flexShrink: 0,
                  marginTop: 5,
                  boxShadow: step.status === "running" ? `0 0 8px var(--sov-amber-500)` : "none",
                }}
              />
              <div>
                <div style={{ fontSize: 13, color: "var(--sov-text-primary)", fontWeight: 500 }}>
                  {step.title}
                </div>
                {step.detail && (
                  <div className="sov-reasoning-cursor" style={{ fontSize: 11, color: "var(--sov-text-muted)", marginTop: 2 }}>
                    {step.detail}
                  </div>
                )}
              </div>
              <span
                className="text-micro"
                style={{
                  marginLeft: "auto",
                  color: STATUS_DOT[step.status] ?? "var(--sov-text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.1em",
                }}
              >
                {step.status}
              </span>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ── Unified Context Slide-In Right Panel with dynamic accents ───────────────────────── */

function RightSlidePanel({
  mode,
  onClose,
  onApprove,
}: {
  mode: AppMode;
  onClose: () => void;
  onApprove?: (decision: string) => void;
}) {
  const { accent } = useAetherTheme();

  return (
    <motion.aside
      key="right-slide-panel"
      className="sov-right-panel"
      variants={panelVariants}
      initial="initial"
      animate="animate"
      exit="exit"
      transition={{ type: "spring", stiffness: 300, damping: 30, mass: 0.8, duration: 0.25 }}
      style={{
        width: 360,
        flexShrink: 0,
        borderLeft: "1px solid var(--sov-border-hairline)",
        background: "var(--sov-d2)",
        overflowY: "auto",
        padding: "var(--sov-space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--sov-space-4)",
        zIndex: "var(--z-right-panel)",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span
          className="text-micro"
          style={{
            color:
              accent === "terracotta"
                ? "var(--sov-terra-500)"
                : accent === "amber"
                ? "var(--sov-amber-500)"
                : "var(--sov-cyan-400)",
            letterSpacing: "0.12em",
          }}
        >
          {mode === "INVESTIGATE"
            ? "INVESTIGATION CONTEXT"
            : mode === "OBSERVE"
            ? "OBSERVATIONAL TELEMETRY"
            : "HEALING APPROVAL GATE"}
        </span>
        <button
          onClick={onClose}
          aria-label="Close context panel"
          style={{
            background: "none",
            border: "none",
            cursor: "pointer",
            color: "var(--sov-text-muted)",
            padding: 4,
            borderRadius: "var(--sov-radius)",
            display: "flex",
            alignItems: "center",
          }}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden>
            <line x1="18" y1="6" x2="6" y2="18" /><line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      </div>

      {mode === "INVESTIGATE" && <InvestigateContext />}
      {mode === "OBSERVE" && <ObserveContext />}
      {mode === "HEAL" && (
        <Suspense fallback={<CanvasSkeleton />}>
          <ApprovalPanel
            question="Agent proposes to recycle relay-alpha-0 and reroute ingress traffic. This will cause a ~3s failover window. Approve?"
            onSubmit={onApprove || (() => {})}
          />
        </Suspense>
      )}
    </motion.aside>
  );
}

function InvestigateContext() {
  const { accent } = useAetherTheme();
  const items = [
    { label: "Cluster", value: "crc-local" },
    { label: "Session", value: "#oracle-4821" },
    { label: "Agent", value: "Nārada v3.2" },
    { label: "Confidence", value: "98.4% (Belief Vector)" },
    { label: "Breaker Status", value: "CLOSED (Healthy)" },
  ];
  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)" }}>
        {items.map((item) => (
          <div
            key={item.label}
            style={{
              background: "var(--sov-d1)",
              border: "1px solid var(--sov-border-hairline)",
              borderRadius: "var(--sov-radius)",
              padding: "var(--sov-space-2) var(--sov-space-3)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span className="type-data" style={{ color: "var(--sov-text-muted)" }}>{item.label}</span>
            <span className="type-data" style={{ color: accent === "terracotta" ? "var(--sov-terra-400)" : "var(--sov-cyan-400)" }}>{item.value}</span>
          </div>
        ))}
      </div>
      <div
        style={{
          background: "var(--sov-d1)",
          border: "1px solid var(--sov-border-hairline)",
          borderRadius: "var(--sov-radius)",
          padding: "var(--sov-space-3)",
        }}
      >
        <div className="text-micro" style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-2)" }}>RECENT TOOL CALLS</div>
        {["fetch_metrics (0.12s)", "inspect_pods (0.24s)", "analyze_logs (0.45s)"].map((tool) => (
          <div
            key={tool}
            style={{
              fontFamily: "var(--font-sovereign-code)",
              fontSize: 11,
              color: accent === "terracotta" ? "var(--sov-terra-400)" : "var(--sov-cyan-400)",
              padding: "4px 0",
              borderBottom: "1px solid var(--sov-border-hairline)",
            }}
          >
            /{tool}
          </div>
        ))}
      </div>
    </>
  );
}

function ObserveContext() {
  const { accent } = useAetherTheme();
  return (
    <>
      <div
        style={{
          background: "var(--sov-d1)",
          border: "1px solid rgba(239,68,68,0.3)",
          borderLeft: "2px solid #ef4444",
          borderRadius: "var(--sov-radius)",
          padding: "var(--sov-space-3)",
        }}
      >
        <div className="text-micro" style={{ color: "#ef4444", marginBottom: 4 }}>CRITICAL ALERT</div>
        <div style={{ fontSize: 13, color: "var(--sov-text-primary)", fontWeight: 500 }}>
          Memory pressure on relay-alpha-0
        </div>
        <div style={{ fontSize: 11, color: "var(--sov-text-muted)", marginTop: 4 }}>
          RSS 94% of limit — OOMKill risk in ~8 min
        </div>
      </div>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: "var(--sov-space-2)",
        }}
      >
        {[
          { l: "CPU", v: "14%", ok: true },
          { l: "Memory", v: "94%", ok: false },
          { l: "Pods", v: "3/3", ok: true },
          { l: "Errors/5m", v: "12", ok: false },
        ].map((m) => (
          <div
            key={m.l}
            style={{
              background: "var(--sov-d1)",
              border: `1px solid ${m.ok ? "var(--sov-border-hairline)" : "rgba(239,68,68,0.25)"}`,
              borderRadius: "var(--sov-radius)",
              padding: "var(--sov-space-2)",
              textAlign: "center",
            }}
          >
            <div className="type-data" style={{ color: "var(--sov-text-muted)" }}>{m.l}</div>
            <div className="type-data-lg" style={{ color: m.ok ? (accent === "cyan" ? "var(--sov-cyan-400)" : `var(--sov-${accent}-500)`) : "#ef4444" }}>{m.v}</div>
          </div>
        ))}
      </div>
    </>
  );
}

/* ── Mode canvas ────────────────────────────────────────────────────── */

function ModeCanvas({ mode, commandSubMode }: {
  mode: AppMode;
  commandSubMode: string;
}) {
  return (
    <AnimatePresence mode="wait">
      <motion.div
        key={mode + (mode === "COMMAND" ? commandSubMode : "")}
        variants={modeVariants}
        initial="initial"
        animate="animate"
        exit="exit"
        transition={{ ...spring, duration: 0.35 }}
        style={{ flex: 1, overflow: "hidden", display: "flex", minHeight: 0 }}
      >
        <Suspense fallback={<CanvasSkeleton />}>
          {mode === "SENTINEL"    && <SentinelMode />}
          {mode === "INVESTIGATE" && <OracleCommandCenter />}
          {mode === "OBSERVE"     && <Dashboard />}
          {mode === "HEAL"        && <HealMode />}
          {mode === "COMMAND"     && <CommandMode subMode={commandSubMode} />}
        </Suspense>
      </motion.div>
    </AnimatePresence>
  );
}

function CommandMode({ subMode }: { subMode: string }) {

  if (subMode === "terminal") {
    return <Suspense fallback={<CanvasSkeleton />}><Terminal /></Suspense>;
  }
  if (subMode === "governance") {
    return (
      <div style={{ flex: 1, overflowY: "auto", padding: "var(--sov-space-6)" }}>
        <Suspense fallback={<CanvasSkeleton />}><GovernanceDashboard /></Suspense>
      </div>
    );
  }
  if (subMode === "automation") {
    return <Suspense fallback={<CanvasSkeleton />}><AutomationPanel /></Suspense>;
  }
  return <Suspense fallback={<CanvasSkeleton />}><Terminal /></Suspense>;
}

/* ── Top strip ──────────────────────────────────────────────────────── */

const MODE_ACCENT: Record<AppMode, string> = {
  SENTINEL:    "var(--sov-cyan-500)",
  INVESTIGATE: "var(--sov-terracotta-400)",
  OBSERVE:     "var(--sov-cyan-500)",
  HEAL:        "var(--sov-amber-500)",
  COMMAND:     "var(--sov-cyan-500)",
};

function TopStrip({ onToggleRightPanel, rightPanelAvailable, rightPanelOpen }: {
  onToggleRightPanel: () => void;
  rightPanelAvailable: boolean;
  rightPanelOpen: boolean;
}) {
  const mode = useModeStore((s) => s.mode);
  const theme = useUI((s) => s.theme);
  const toggleTheme = useUI((s) => s.toggleTheme);
  const user = useAuth((s) => s.user);
  const role = useAuth((s) => s.role);
  const clearSession = useAuth((s) => s.clearSession);
  const navigate = useNavigate();

  return (
    <div
      style={{
        height: 44,
        borderBottom: "1px solid var(--sov-border-hairline)",
        background: "var(--glass-bg)",
        backdropFilter: "blur(12px)",
        WebkitBackdropFilter: "blur(12px)",
        zIndex: "var(--z-topstrip)",
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 var(--sov-space-4)",
        flexShrink: 0,
      }}
    >
      {/* Mode indicator with animated premium Sigil logo */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-2)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 20, height: 20 }}>
          <Sigil size={16} />
        </div>
        <span
          className="text-micro"
          style={{ color: MODE_ACCENT[mode], letterSpacing: "0.12em", fontWeight: 700 }}
        >
          {mode}
        </span>
      </div>

      {/* Right: theme toggle, panel toggle + notifications */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-3)" }}>
        {/* Premium Sun/Moon Theme Switcher */}
        <button
          className="relative inline-flex items-center w-12 h-6 rounded-full border transition-colors"
          style={{
            borderColor: "var(--sov-border-hairline)",
            background: "linear-gradient(135deg, rgba(78,205,196,0.15), rgba(139,109,255,0.15))",
            cursor: "pointer",
            position: "relative",
            padding: 0,
            overflow: "hidden",
            width: 44,
            height: 22,
            borderStyle: "solid",
          }}
          role="switch"
          aria-checked={theme === "light"}
          aria-label="Toggle theme"
          onClick={(e) => toggleTheme({ x: e.clientX, y: e.clientY })}
        >
          <I.moon width={10} height={10} className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[#cbd5ff]" style={{ opacity: theme === "dark" ? 1 : 0.4 }} />
          <I.sun width={10} height={10} className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#ffe8a8]" style={{ opacity: theme === "light" ? 1 : 0.4 }} />
          <span
            className="absolute top-0.5 w-4.5 h-4.5 rounded-full transition-[left] duration-300"
            style={{
              left: theme === "light" ? 23 : 2,
              background: theme === "light" ? "linear-gradient(135deg, #ffe8a8, #eab308)" : "linear-gradient(135deg, #fff, #cbd5ff)",
              boxShadow: "0 2px 4px rgba(0,0,0,0.3)",
              width: 18,
              height: 18,
              borderRadius: "50%",
            }}
          />
        </button>

        {/* User Profile Badge + Logout */}
        {user && (
          <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-2)" }}>
            <button
              onClick={() => navigate(role === "super_admin" || role === "admin" ? "/security/access" : "/system/settings")}
              title="User Profile & Access"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                background: "rgba(255, 255, 255, 0.03)",
                border: "1px solid var(--sov-border-hairline)",
                padding: "2px 8px",
                borderRadius: "var(--sov-radius-pill, 9999px)",
                cursor: "pointer",
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(255, 255, 255, 0.08)";
                e.currentTarget.style.borderColor = "var(--sov-cyan-500)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(255, 255, 255, 0.03)";
                e.currentTarget.style.borderColor = "var(--sov-border-hairline)";
              }}
            >
              <span
                style={{
                  display: "grid",
                  placeItems: "center",
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  fontSize: 10,
                  fontWeight: "bold",
                  color: "#FFFFFF",
                  background: "linear-gradient(135deg, #06b6d4, #6366f1)",
                  boxShadow: "0 0 10px rgba(6, 182, 212, 0.4)",
                  textShadow: "0 1px 1px rgba(0, 0, 0, 0.2)",
                }}
              >
                {(user.display_name ?? user.username ?? "U").slice(0, 2).toUpperCase()}
              </span>
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 500,
                  color: "var(--sov-text-primary)",
                  maxWidth: 100,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {user.display_name ?? user.username}
              </span>
            </button>

            <button
              onClick={() => {
                api.logout().catch(() => undefined);
                clearSession();
                navigate("/login", { replace: true });
              }}
              title="Sign Out"
              style={{
                background: "rgba(239, 68, 68, 0.05)",
                border: "1px solid rgba(239, 68, 68, 0.2)",
                color: "#f87171",
                padding: "4px 8px",
                borderRadius: "var(--sov-radius)",
                fontSize: 11,
                cursor: "pointer",
                transition: "all 0.2s ease",
                display: "flex",
                alignItems: "center",
                gap: 4,
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = "rgba(239, 68, 68, 0.15)";
                e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.4)";
                e.currentTarget.style.color = "#fca5a5";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = "rgba(239, 68, 68, 0.05)";
                e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.2)";
                e.currentTarget.style.color = "#f87171";
              }}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={12} height={12} aria-hidden>
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
              <span>Sign Out</span>
            </button>
          </div>
        )}

        {rightPanelAvailable && (
          <button
            onClick={onToggleRightPanel}
            aria-label={rightPanelOpen ? "Close context panel" : "Open context panel"}
            aria-pressed={rightPanelOpen}
            style={{
              background: rightPanelOpen ? "rgba(78,205,196,0.1)" : "transparent",
              border: `1px solid ${rightPanelOpen ? "var(--sov-cyan-500)" : "var(--sov-border-hairline)"}`,
              borderRadius: "var(--sov-radius)",
              color: rightPanelOpen ? "var(--sov-cyan-400)" : "var(--sov-text-muted)",
              cursor: "pointer",
              padding: "3px 8px",
              display: "flex",
              alignItems: "center",
              gap: 4,
              transition: "all 150ms ease",
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden>
              <rect x="3" y="3" width="18" height="18" rx="2"/><line x1="15" y1="3" x2="15" y2="21"/>
            </svg>
            <span className="text-micro" style={{ letterSpacing: "0.08em" }}>
              {mode === "HEAL" ? "APPROVAL" : "CONTEXT"}
            </span>
          </button>
        )}
        <NotificationCenter />
      </div>
    </div>
  );
}

/* ── SovereignShell ─────────────────────────────────────────────────── */

export function SovereignShell({ children }: { children?: React.ReactNode }) {
  const mode           = useModeStore((s) => s.mode);
  const commandSubMode = useModeStore((s) => s.commandSubMode);
  const expanded       = useUI((s) => s.railPinned);
  const setMode        = useModeStore((s) => s.setMode);
  const location       = useLocation();
  const { setAccent }  = useAetherTheme();

  // Right panel: auto-open for HEAL, toggle for INVESTIGATE/OBSERVE (coordinated in UI Zustand store)
  const rightPanelOpen = useUI((s) => s.rightPanelOpen);
  const setRightPanelOpen = useUI((s) => s.setRightPanelOpen);
  const drawer = useUI((s) => s.drawer);
  const setDrawer = useUI((s) => s.setDrawer);

  // Auto-open right panel when entering HEAL mode, and close global drawer to avoid conflict
  useEffect(() => {
    if (mode === "HEAL") {
      setRightPanelOpen(true);
      setDrawer("closed");
    } else if (mode === "SENTINEL" || mode === "COMMAND") {
      setRightPanelOpen(false);
    }
  }, [mode, setRightPanelOpen, setDrawer]);

  // When global detailed inspector drawer is opened, auto-close the mode-specific context panel
  useEffect(() => {
    if (drawer === "open") {
      setRightPanelOpen(false);
    }
  }, [drawer, setRightPanelOpen]);

  // Sync mode to theme accent dynamically
  useEffect(() => {
    if (mode === "INVESTIGATE") {
      setAccent("terracotta");
    } else if (mode === "HEAL") {
      setAccent("amber");
    } else {
      setAccent("cyan");
    }
  }, [mode, setAccent]);

  // Right panel available in INVESTIGATE, OBSERVE, HEAL
  const rightPanelAvailable = mode === "INVESTIGATE" || mode === "OBSERVE" || mode === "HEAL";

  // Sync URL path → mode
  useEffect(() => {
    const p = location.pathname;
    if (p.startsWith("/intelligence/oracle") || p.startsWith("/oracle")) {
      if (mode !== "INVESTIGATE") setMode("INVESTIGATE");
    } else if (p.startsWith("/system/terminal") || p.startsWith("/terminal")) {
      if (mode !== "COMMAND") setMode("COMMAND");
    } else if (p.startsWith("/overview") || p.startsWith("/platforms") || p.startsWith("/infrastructure")) {
      if (mode !== "OBSERVE") setMode("OBSERVE");
    } else if (p.startsWith("/healings") || p.startsWith("/incidents")) {
      if (mode !== "HEAL") setMode("HEAL");
    }
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Escape → SENTINEL
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement).tagName)) return;
      if (e.key === "Escape") setMode("SENTINEL");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setMode]);

  const handleApprove = (decision: string) => {
    console.info("[HEAL] Approval decision:", decision);
    if (decision === "reject") setRightPanelOpen(false);
  };

  return (
    <div
      className="sovereign-shell"
      data-app-mode={mode}
      data-system-state="healthy"
    >
      {/* D0 ambient background */}
      <div className="sov-d0-layer" aria-hidden />

      {/* Main layout: sidebar + canvas */}
      <div
        className="sov-body"
        data-sidebar={expanded ? "expanded" : "collapsed"}
        data-right-panel={rightPanelOpen && rightPanelAvailable ? "open" : "closed"}
        style={{ flex: 1, display: "grid", minHeight: 0 }}
      >
        <Sidebar />

        {/* Canvas area */}
        <div className="sov-canvas">
          <TopStrip
            onToggleRightPanel={() => {
              const next = !rightPanelOpen;
              setRightPanelOpen(next);
              if (next) setDrawer("closed");
            }}
            rightPanelAvailable={rightPanelAvailable}
            rightPanelOpen={rightPanelOpen}
          />
          <div style={{ flex: 1, overflow: "hidden", display: "flex", minHeight: 0 }}>
            {children ? (
              /* App routes mode */
              <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
                <div style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>{children}</div>
                <AnimatePresence>
                  {rightPanelOpen && rightPanelAvailable && (
                    <RightSlidePanel
                      mode={mode}
                      onClose={() => setRightPanelOpen(false)}
                      onApprove={handleApprove}
                    />
                  )}
                </AnimatePresence>
              </div>
            ) : (
              /* Mode-based canvas */
              <div style={{ flex: 1, display: "flex", minHeight: 0, overflow: "hidden", position: "relative" }}>
                <ModeCanvas
                  mode={mode}
                  commandSubMode={commandSubMode}
                />
                {/* Unified Context slide-in right panel */}
                <AnimatePresence>
                  {rightPanelOpen && rightPanelAvailable && (
                    <RightSlidePanel
                      mode={mode}
                      onClose={() => setRightPanelOpen(false)}
                      onApprove={handleApprove}
                    />
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile bottom tab bar */}
      <MobileTabBar />
    </div>
  );
}

/* ── Mobile bottom tab bar (≤899px) ────────────────────────────────── */

const TABS: Array<{ mode: AppMode; label: string; icon: React.ReactNode }> = [
  { mode: "OBSERVE",     label: "Observe",  icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} width={18} height={18}><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg> },
  { mode: "INVESTIGATE", label: "Oracle",   icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} width={18} height={18}><circle cx="12" cy="12" r="3"/><path d="M12 1v4M12 19v4M4.22 4.22l2.83 2.83M16.95 16.95l2.83 2.83M1 12h4M19 12h4M4.22 19.78l2.83-2.83M16.95 7.05l2.83-2.83"/></svg> },
  { mode: "SENTINEL",    label: "Home",     icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} width={18} height={18}><path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg> },
  { mode: "HEAL",        label: "Heal",     icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} width={18} height={18}><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg> },
  { mode: "COMMAND",     label: "Terminal", icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} width={18} height={18}><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg> },
];

function MobileTabBar() {
  const mode    = useModeStore((s) => s.mode);
  const setMode = useModeStore((s) => s.setMode);

  return (
    <nav className="sov-bottom-tabbar" aria-label="Mobile navigation">
      {TABS.map((tab) => (
        <button
          key={tab.mode}
          className="sov-bottom-tab"
          aria-current={mode === tab.mode ? "true" : undefined}
          aria-label={tab.label}
          onClick={() => setMode(tab.mode)}
          data-active={mode === tab.mode ? "true" : undefined}
        >
          <span aria-hidden style={{ color: mode === tab.mode ? "var(--sov-cyan-400)" : "var(--sov-text-muted)" }}>
            {tab.icon}
          </span>
          <span style={{ fontSize: 10, color: mode === tab.mode ? "var(--sov-cyan-400)" : "var(--sov-text-muted)" }}>
            {tab.label}
          </span>
        </button>
      ))}
    </nav>
  );
}
