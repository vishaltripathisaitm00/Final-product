import { useState, lazy, Suspense, useEffect } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { useModeStore } from "@/stores/mode";
import { api } from "@/lib/api";
import { REFRESH_MS } from "@/lib/qc";
import { updateSystemHealth } from "@/stores/systemHealth";
import { Sigil } from "@/components/Sigil";

// Inline SVG icons — project does not install lucide-react
function IconActivity()  { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>; }
function IconServer()    { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden><rect x="2" y="2" width="20" height="8" rx="2"/><rect x="2" y="14" width="20" height="8" rx="2"/><circle cx="6" cy="6" r="1"/><circle cx="6" cy="18" r="1"/></svg>; }
function IconZap()       { return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>; }
function IconArrowRight(){ return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" width={14} height={14} aria-hidden><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>; }

const NeuralLattice = lazy(() =>
  import("@/components/NeuralLattice").then((m) => ({ default: m.NeuralLattice })),
);

const spring = { type: "spring" as const, stiffness: 300, damping: 28 };

export function SentinelMode() {
  const setMode     = useModeStore((s) => s.setMode);
  const [query, setQuery] = useState("");

  const metrics = useQuery({
    queryKey: ["metrics"],
    queryFn: api.metrics,
    refetchInterval: REFRESH_MS,
  });
  const platforms = useQuery({
    queryKey: ["platforms"],
    queryFn: api.platforms,
    refetchInterval: REFRESH_MS * 2,
  });

  const hub = metrics.data
    ? {
        healthy:  metrics.data.health.healthy      ?? 0,
        degraded: metrics.data.health.degraded     ?? 0,
        down:     metrics.data.health.unreachable  ?? 0,
        total:    metrics.data.totals.platforms    ?? 0,
      }
    : { healthy: 0, degraded: 0, down: 0, total: 0 };

  const healthState = (() => {
    if (!metrics.data || hub.total === 0) return "unknown" as const;
    if (hub.down > 0) return "critical" as const;
    if (hub.degraded > 0) return "warning" as const;
    return "healthy" as const;
  })();

  // Drive CSS ambient glows and NeuralLattice via the systemHealth$ observable
  useEffect(() => {
    if (!metrics.data) return;
    updateSystemHealth({
      healthy:  hub.healthy,
      degraded: hub.degraded,
      down:     hub.down,
      total:    hub.total,
      alerts:   0,
    });
  }, [metrics.data, hub.healthy, hub.degraded, hub.down, hub.total]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMode("INVESTIGATE");
  }

  return (
    <div
      className="relative flex flex-col"
      style={{
        height: "100%",
        background: "var(--sov-d0)",
        overflow: "hidden",
      }}
    >
      {/* NeuralLattice fills the viewport as D0 background */}
      <div
        className="absolute inset-0"
        style={{ opacity: 0.9 }}
        aria-hidden
      >
        <Suspense fallback={null}>
          <NeuralLattice
            platforms={platforms.data ?? []}
            hub={hub}
            healthState={healthState}
          />
        </Suspense>
      </div>

      {/* ── Hero Sigil + brand ── */}
      <motion.div
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ ...spring, delay: 0.1 }}
        className="relative z-10 flex flex-col items-center justify-center"
        style={{ flex: 1, paddingBottom: "20vh" }}
      >
        <Sigil size={100} className="mb-6" />
        <h1
          style={{
            fontFamily: "var(--font-sovereign-display)",
            fontSize: "2.5rem",
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            color: "var(--sov-cyan-400)",
            textShadow: "0 0 40px rgba(6,182,212,0.6)",
            marginBottom: 8,
          }}
        >
          INDRAJĀLA
        </h1>
        <p
          className="text-micro"
          style={{ color: "var(--sov-text-secondary)", letterSpacing: "0.2em" }}
        >
          AETHER SOVEREIGN
        </p>
      </motion.div>

      {/* ── Bottom overlay: status + oracle input ── */}
      <div
        className="relative z-10 flex items-end justify-between gap-4 p-6"
        style={{ pointerEvents: "auto" }}
      >
        {/* System status strip (bottom-left) */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...spring, delay: 0.25 }}
          className="flex flex-col gap-2 p-4"
          style={{
            background: "rgba(10,14,23,0.75)",
            border: "1px solid var(--sov-border-hairline)",
            borderRadius: "var(--sov-radius-modal)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            minWidth: 200,
          }}
        >
          <span className="text-micro" style={{ color: "var(--sov-text-muted)" }}>System Status</span>
          <StatusRow icon={<IconActivity />} label="Active sessions"  value={metrics.data?.totals?.sessions ?? "—"} ok />
          <StatusRow icon={<IconServer   />} label="Platforms online"  value={hub.healthy}                           ok={hub.healthy > 0 && hub.down === 0} />
          <StatusRow icon={<IconZap      />} label="Healings (24h)"    value={metrics.data?.totals?.healings24h ?? 0} ok />
        </motion.div>

        {/* Oracle input (bottom-right) */}
        <motion.form
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ ...spring, delay: 0.3 }}
          onSubmit={handleSubmit}
          className="flex items-center gap-2"
          style={{
            background: "rgba(10,14,23,0.75)",
            border: "1px solid var(--sov-border-active)",
            borderRadius: "var(--sov-radius-modal)",
            backdropFilter: "blur(20px)",
            WebkitBackdropFilter: "blur(20px)",
            padding: "10px 14px",
            minWidth: 280,
          }}
        >
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask NĀRADA…"
            onFocus={() => setMode("INVESTIGATE")}
            aria-label="Ask NĀRADA — open Oracle Chat"
            style={{
              background: "transparent",
              border: "none",
              outline: "none",
              color: "var(--sov-text-primary)",
              fontFamily: "var(--font-sovereign-body)",
              fontSize: 14,
              flex: 1,
            }}
          />
          <button
            type="submit"
            aria-label="Open Oracle"
            style={{
              background: "var(--sov-cyan-500)",
              color: "var(--sov-text-inverse)",
              border: "none",
              borderRadius: "var(--sov-radius)",
              width: 28,
              height: 28,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              flexShrink: 0,
            }}
          >
            <IconArrowRight />
          </button>
        </motion.form>
      </div>
    </div>
  );
}

function StatusRow({
  icon,
  label,
  value,
  ok,
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  ok?: boolean;
}) {
  return (
    <div className="flex items-center gap-2">
      <span style={{ color: ok ? "var(--sov-cyan-500)" : "var(--sov-amber-500)" }} aria-hidden>
        {icon}
      </span>
      <span style={{ color: "var(--sov-text-secondary)", fontFamily: "var(--font-sovereign-body)", fontSize: 12, flex: 1 }}>
        {label}
      </span>
      <span
        style={{
          fontFamily: "var(--font-sovereign-data)",
          fontSize: 12,
          fontWeight: 500,
          color: ok ? "var(--sov-success)" : "var(--sov-amber-400)",
        }}
      >
        {value}
      </span>
    </div>
  );
}
