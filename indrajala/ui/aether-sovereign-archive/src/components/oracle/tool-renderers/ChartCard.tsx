import { useMemo } from "react";
import { motion } from "framer-motion";

interface ChartCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

interface DataPoint {
  label: string;
  value: number;
}

/**
 * ChartCard — renders a simple bar chart from tool-call data.
 * Uses SVG (no chart library dependency). For complex charts,
 * the existing StreamChart component can be used.
 */
export function ChartCard({ name, result, status }: ChartCardProps) {
  const dataPoints = useMemo<DataPoint[]>(() => {
    if (!result) return [];
    try {
      const parsed = JSON.parse(result);
      if (Array.isArray(parsed)) {
        return parsed.slice(0, 20).map((item, i) => {
          if (typeof item === "number") return { label: String(i), value: item };
          if (typeof item === "object" && item !== null) {
            const obj = item as Record<string, unknown>;
            const label = String(obj.label ?? obj.name ?? obj.key ?? i);
            const value = Number(obj.value ?? obj.count ?? obj.score ?? 0);
            return { label, value };
          }
          return { label: String(i), value: Number(item) || 0 };
        });
      }
      if (typeof parsed === "object" && parsed !== null) {
        return Object.entries(parsed as Record<string, unknown>).slice(0, 20).map(([k, v]) => ({
          label: k,
          value: Number(v) || 0,
        }));
      }
    } catch {
      // Not parseable
    }
    return [];
  }, [result]);

  const maxVal = Math.max(...dataPoints.map((d) => d.value), 1);
  const chartHeight = 120;
  const barWidth = Math.max(8, Math.min(24, 280 / (dataPoints.length || 1)));

  if (dataPoints.length === 0) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-xl border p-3 my-2 text-xs font-mono"
        style={{ borderColor: "var(--oracle-cyan, #00f5ff)33", background: "var(--oracle-surface)" }}
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm">📉</span>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase" style={{ background: "var(--oracle-cyan)", color: "#000" }}>{name}</span>
        </div>
        {result && (
          <pre className="text-[10px] rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap" style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}>
            {result}
          </pre>
        )}
      </motion.div>
    );
  }

  const svgWidth = dataPoints.length * (barWidth + 4) + 20;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-xl border p-3 my-2 text-xs font-mono"
      style={{
        borderColor: status === "error" ? "var(--oracle-red)" : "var(--oracle-cyan, #00f5ff)33",
        background: "var(--oracle-surface, #141b2d)",
      }}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="text-sm">📉</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-green, #00ff88)", color: "#000" }}
        >
          {name}
        </span>
      </div>

      <div className="overflow-x-auto rounded p-2" style={{ background: "rgba(0,0,0,0.3)" }}>
        <svg width={svgWidth} height={chartHeight + 24} className="block">
          {dataPoints.map((point, i) => {
            const barH = (point.value / maxVal) * chartHeight;
            const x = i * (barWidth + 4) + 10;
            const y = chartHeight - barH;

            return (
              <g key={i}>
                <motion.rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barH}
                  rx={2}
                  fill="var(--oracle-cyan, #00f5ff)"
                  fillOpacity={0.7}
                  initial={{ height: 0, y: chartHeight }}
                  animate={{ height: barH, y }}
                  transition={{ delay: i * 0.03, duration: 0.3 }}
                />
                <text
                  x={x + barWidth / 2}
                  y={chartHeight + 12}
                  textAnchor="middle"
                  fill="var(--oracle-text-dim, #5a7a9a)"
                  fontSize="8"
                  fontFamily="var(--oracle-font-mono)"
                >
                  {point.label.slice(0, 6)}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={y - 3}
                  textAnchor="middle"
                  fill="var(--oracle-cyan, #00f5ff)"
                  fontSize="8"
                  fontFamily="var(--oracle-font-mono)"
                >
                  {point.value}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </motion.div>
  );
}
