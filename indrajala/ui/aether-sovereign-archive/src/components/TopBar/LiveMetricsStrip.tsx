import { motion } from "framer-motion";
import { Sparkline } from "@/components/Sparkline";
import { TremorMetricBar } from "@/components/TopBar/TremorMetricBar";
import { useLiveMetricSnapshot, type MetricKey } from "@/stores/metrics";
import { fmtNumber } from "@/lib/utils";

interface MetricSpec {
  key: MetricKey;
  label: string;
  unit: string;
  threshold: number;
  format: (value: number) => string;
}

const METRICS: MetricSpec[] = [
  { key: "cpuPct", label: "CPU", unit: "%", threshold: 82, format: (value) => `${Math.round(value)}%` },
  { key: "memPct", label: "MEM", unit: "%", threshold: 84, format: (value) => `${Math.round(value)}%` },
  { key: "diskPct", label: "DSK", unit: "%", threshold: 88, format: (value) => `${Math.round(value)}%` },
  { key: "p95Ms", label: "P95", unit: "ms", threshold: 500, format: (value) => `${Math.round(value)}ms` },
  { key: "errorRate", label: "ERR", unit: "%", threshold: 0.04, format: (value) => `${(value * 100).toFixed(1)}%` },
];

function metricStroke(key: MetricKey, breached: boolean): string {
  if (breached) return "var(--holo-cyan)";
  if (key === "errorRate") return "var(--status-error)";
  if (key === "p95Ms") return "var(--holo-amber)";
  return "var(--accent-primary)";
}

/**
 * Adapted from `gui-repo/tremor/src/components/SparkChart/SparkChart.tsx`
 * and `gui-repo/tremor/src/components/CategoryBar/CategoryBar.tsx`.
 * Compact sparkline/category strip for live platform health.
 * Values are backed by Legend-State buffers so streaming updates stay cheap.
 */
export function LiveMetricsStrip() {
  const snapshot = useLiveMetricSnapshot();

  return (
    <div className="hidden 2xl:flex items-center gap-2" aria-label="Live resource metrics">
      {METRICS.map((metric) => {
        const value = snapshot.current[metric.key];
        const breached = value >= metric.threshold;
        const data = snapshot.spark[metric.key];
        const stroke = metricStroke(metric.key, breached);
        return (
          <motion.div
            key={metric.key}
            className="group grid min-w-[86px] grid-cols-[1fr_44px] items-center gap-2 rounded-2xl border px-2.5 py-1.5"
            style={{
              borderColor: breached ? "rgba(0,245,255,.42)" : "var(--border)",
              background: breached ? "rgba(0,245,255,.08)" : "var(--bg-glass)",
              boxShadow: breached ? "0 0 20px rgba(0,245,255,.18)" : "none",
            }}
            animate={breached ? { boxShadow: ["0 0 12px rgba(0,245,255,.10)", "0 0 24px rgba(0,245,255,.30)", "0 0 12px rgba(0,245,255,.10)"] } : undefined}
            transition={breached ? { duration: 1.6, repeat: Infinity, ease: "easeInOut" } : undefined}
            title={`${metric.label}: ${metric.format(value)}${snapshot.connected ? "" : " · last known"}`}
          >
            <span className="min-w-0">
              <span className="block font-mono text-[9px] uppercase tracking-[0.18em] text-ink-faint">{metric.label}</span>
              <span className="block font-mono text-[11px] font-semibold tabular-nums text-ink-hi">
                {Number.isFinite(value) ? metric.format(value) : "—"}
              </span>
            </span>
            <span className="h-7 overflow-hidden rounded-lg opacity-90">
              <Sparkline data={data.length > 1 ? data : [0, value || 0]} stroke={stroke} height={28} animate={false} />
              <TremorMetricBar
                className="-mt-1 opacity-75"
                values={metric.key === "errorRate" ? [0.96, 0.025, 0.01, 0.005] : [60, 20, 12, 8]}
                marker={metric.key === "errorRate" ? value : Math.min(100, value)}
              />
            </span>
          </motion.div>
        );
      })}
      <span className="hidden 3xl:flex items-center gap-1 rounded-pill border border-line px-2 py-1 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-muted">
        {snapshot.connected ? "SSE live" : `Fallback ${fmtNumber(snapshot.current.reqPerSec, 0)} rps`}
      </span>
    </div>
  );
}
