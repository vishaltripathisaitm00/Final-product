import { useMemo } from "react";
import { motion } from "framer-motion";

interface StatsDisplayCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

interface StatItem {
  label: string;
  value: string;
}

/**
 * StatsDisplayCard — renders key-value metric cards from tool results.
 * Pattern: ai-elements/task.tsx
 */
export function StatsDisplayCard({ name, result, status }: StatsDisplayCardProps) {
  const stats = useMemo<StatItem[]>(() => {
    if (!result) return [];
    try {
      const parsed = JSON.parse(result);
      if (typeof parsed === "object" && !Array.isArray(parsed) && parsed !== null) {
        return Object.entries(parsed as Record<string, unknown>).map(([k, v]) => ({
          label: k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
          value: typeof v === "object" ? JSON.stringify(v) : String(v ?? "—"),
        }));
      }
    } catch {
      // Not JSON
    }
    return [];
  }, [result]);

  if (stats.length === 0 && result) {
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className="rounded-xl border p-3 my-2 text-xs font-mono"
        style={{ borderColor: "var(--oracle-cyan, #00f5ff)33", background: "var(--oracle-surface)" }}
      >
        <div className="flex items-center gap-2 mb-2">
          <span className="text-sm">📈</span>
          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase" style={{ background: "var(--oracle-cyan)", color: "#000" }}>
            {name}
          </span>
        </div>
        <pre className="text-[10px] rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap" style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}>
          {result}
        </pre>
      </motion.div>
    );
  }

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
        <span className="text-sm">📈</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-cyan, #00f5ff)", color: "#000" }}
        >
          {name}
        </span>
      </div>

      <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(stats.length, 3)}, 1fr)` }}>
        {stats.map((stat, i) => (
          <motion.div
            key={stat.label}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            className="rounded-lg p-2.5 text-center"
            style={{ background: "rgba(0,0,0,0.3)", border: "1px solid var(--oracle-border)" }}
          >
            <div
              className="text-sm font-bold mb-0.5"
              style={{ color: "var(--oracle-cyan)", textShadow: "0 0 6px rgba(0,245,255,0.3)" }}
            >
              {stat.value}
            </div>
            <div className="text-[9px] uppercase tracking-wider" style={{ color: "var(--oracle-text-dim)" }}>
              {stat.label}
            </div>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
}
