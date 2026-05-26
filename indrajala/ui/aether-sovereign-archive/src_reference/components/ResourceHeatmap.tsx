// AETHER v4 — ResourceHeatmap
//
// Dense info-visualisation that replaces 4-6 separate gauges: rows are
// platforms, columns are resource categories. Each cell is a color-tinted
// pressure indicator; cells that breach their threshold pulse. Hover any
// cell to see the precise value + threshold + history.
//
// The colour ramp encodes pressure (0–100):
//   0–40   → cool indigo (low utilisation, plenty of headroom)
//   40–70  → warm violet (steady use)
//   70–85  → amber  (watch this)
//   85–100 → red    (saturated / breach)

import { useMemo } from "react";
import { motion } from "framer-motion";
import { HoverTip } from "./HoverTip";
import { fmtInt } from "@/lib/utils";
import type { Platform, Metrics } from "@/lib/types";

interface Props {
  platforms: Platform[];
  /** Global metrics fallback when a platform doesn't ship per-resource
   *  numbers — keeps the grid useful even with thin telemetry. */
  metrics?: Metrics;
}

interface Column {
  key: "cpu" | "memory" | "latency" | "signal" | "nodes" | "workloads";
  label: string;
  /** Map raw → 0..100 pressure. */
  pressureFor: (p: Platform, m?: Metrics) => number | null;
  /** Format the raw value for display in the tooltip. */
  displayFor: (p: Platform, m?: Metrics) => string;
  threshold: number;
}

const COLUMNS: Column[] = [
  {
    key: "cpu",
    label: "CPU",
    pressureFor: (_p, m) => (m?.cpuPct ?? null),
    displayFor:  (_p, m) => `${Math.round(m?.cpuPct ?? 0)}%`,
    threshold: 85,
  },
  {
    key: "memory",
    label: "Memory",
    pressureFor: (_p, m) => (m?.memPct ?? null),
    displayFor:  (_p, m) => `${Math.round(m?.memPct ?? 0)}%`,
    threshold: 85,
  },
  {
    key: "latency",
    label: "Latency",
    // 0ms → 0, 500ms → 100. Anything above is saturated.
    pressureFor: (p) => Math.min(100, (p.latencyMs / 500) * 100),
    displayFor:  (p) => `${Math.round(p.latencyMs)} ms`,
    threshold: 60,  // 300ms latency starts to feel slow
  },
  {
    key: "signal",
    label: "Signal",
    // Higher signal is good — invert so a low signal is the high-pressure cell
    pressureFor: (p) => 100 - Math.min(100, Math.max(0, p.signalStrength ?? 0)),
    displayFor:  (p) => `${Math.round(p.signalStrength ?? 0)}%`,
    threshold: 50,
  },
  {
    key: "nodes",
    label: "Nodes",
    // No threshold pressure — show purely informational ramp from 0..50 nodes
    pressureFor: (p) => Math.min(100, ((p.nodeCount ?? 0) / 50) * 100),
    displayFor:  (p) => fmtInt(p.nodeCount ?? 0),
    threshold: 100,
  },
  {
    key: "workloads",
    label: "Workloads",
    pressureFor: (p) => Math.min(100, ((p.workloadCount ?? 0) / 200) * 100),
    displayFor:  (p) => fmtInt(p.workloadCount ?? 0),
    threshold: 100,
  },
];

function colorFor(pressure: number): { fill: string; ring: string; tone: "ok" | "info" | "violet" | "warn" | "err" } {
  if (pressure < 40)  return { fill: "var(--glow-info)",    ring: "var(--status-info)",    tone: "info" };
  if (pressure < 70)  return { fill: "var(--glow-purple)",  ring: "var(--status-purple)",  tone: "violet" };
  if (pressure < 85)  return { fill: "var(--glow-warning)", ring: "var(--status-warning)", tone: "warn" };
  return                       { fill: "var(--glow-error)",  ring: "var(--status-error)",   tone: "err" };
}

export function ResourceHeatmap({ platforms, metrics }: Props) {
  // Sort: unhealthy first, then by latency descending.
  const rows = useMemo(() => {
    const rank = (s: string) => s === "unreachable" ? 0 : s === "degraded" ? 1 : s === "syncing" ? 2 : 3;
    return [...platforms]
      .sort((a, b) => rank(a.status) - rank(b.status) || (b.latencyMs - a.latencyMs))
      .slice(0, 8);
  }, [platforms]);

  if (rows.length === 0) {
    return (
      <div className="heatmap-empty">
        <div className="text-eyebrow">No telemetry</div>
        <div className="text-sm" style={{ color: "var(--text-secondary)" }}>
          Connect a platform to populate the pressure grid.
        </div>
      </div>
    );
  }

  return (
    <div className="heatmap">
      <div className="heatmap-grid" style={{ gridTemplateColumns: `minmax(0, 1.3fr) repeat(${COLUMNS.length}, minmax(0, 1fr))` }}>
        {/* Header row */}
        <div className="heatmap-corner text-eyebrow">Platform</div>
        {COLUMNS.map((c) => (
          <div key={c.key} className="heatmap-col-head text-eyebrow">{c.label}</div>
        ))}

        {/* Data rows */}
        {rows.map((p, ri) => (
          <RowCells key={p.id} p={p} metrics={metrics} rowIndex={ri} />
        ))}
      </div>

      <footer className="heatmap-foot">
        <span className="text-eyebrow">Pressure scale</span>
        <span className="heatmap-scale">
          <i style={{ background: "var(--status-info)" }} />
          <i style={{ background: "var(--status-purple)" }} />
          <i style={{ background: "var(--status-warning)" }} />
          <i style={{ background: "var(--status-error)" }} />
        </span>
        <span className="text-eyebrow">low → saturated</span>
      </footer>
    </div>
  );
}

function RowCells({ p, metrics, rowIndex }: { p: Platform; metrics?: Metrics; rowIndex: number }) {
  const tone = p.status === "healthy" ? "ok" : p.status === "degraded" || p.status === "syncing" ? "warn" : "err";
  return (
    <>
      <motion.div
        className="heatmap-row-head"
        data-tone={tone}
        initial={{ opacity: 0, x: -12 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.34, delay: rowIndex * 0.05, ease: [0.16, 1, 0.3, 1] }}
      >
        <span className="heatmap-row-dot" data-tone={tone} />
        <div className="min-w-0">
          <div className="heatmap-row-name">{p.name}</div>
          <div className="heatmap-row-meta">{p.type} · {p.region}</div>
        </div>
      </motion.div>
      {COLUMNS.map((col, ci) => {
        const pressure = col.pressureFor(p, metrics);
        const display  = col.displayFor(p, metrics);
        const breached = pressure !== null && pressure >= col.threshold;
        const { fill, ring, tone: cellTone } = colorFor(pressure ?? 0);
        return (
          <HoverTip
            key={col.key}
            title={`${p.name} · ${col.label}`}
            rows={[
              ["Value",     display],
              ["Pressure",  pressure === null ? "—" : `${Math.round(pressure)}/100`],
              ["Threshold", col.threshold < 100 ? `${col.threshold}/100` : "informational"],
              ["State",     breached ? "Saturated" : pressure! >= 70 ? "Warm" : pressure! >= 40 ? "Active" : "Idle"],
            ]}
            hint={breached ? "Above threshold — investigate." : "Within safe range."}
          >
            <motion.div
              className={`heatmap-cell heatmap-cell-${cellTone}`}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.36, delay: rowIndex * 0.05 + ci * 0.04, ease: [0.16, 1, 0.3, 1] }}
              data-breached={breached}
            >
              <div className="heatmap-cell-bg" style={{ background: fill, boxShadow: breached ? `inset 0 0 0 1px ${ring}, 0 0 12px ${ring}` : `inset 0 0 0 1px ${ring}33` }} />
              <motion.div
                className="heatmap-cell-fill"
                style={{ background: ring }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: Math.min(1, Math.max(0, (pressure ?? 0) / 100)) }}
                transition={{ duration: 0.9, delay: rowIndex * 0.05 + ci * 0.04, ease: [0.16, 1, 0.3, 1] }}
              />
              <span className="heatmap-cell-text">{display}</span>
              {breached && (
                <motion.span
                  className="heatmap-cell-pulse"
                  style={{ background: ring }}
                  animate={{ opacity: [0.3, 0.8, 0.3], scale: [1, 1.06, 1] }}
                  transition={{ duration: 1.4, repeat: Infinity, ease: "easeInOut" }}
                />
              )}
            </motion.div>
          </HoverTip>
        );
      })}
    </>
  );
}

