import { useMemo } from "react";
import { motion } from "framer-motion";
import { I } from "@/lib/icons";

export interface KPICardProps {
  label: string;
  value: string | number;
  delta?: number;
  unit?: string;
  sparkline?: number[];
  color?: string;
  loading?: boolean;
}

function MiniSparkline({ values, color }: { values: number[]; color: string }) {
  const w = 64, h = 24;
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * w;
      const y = h - ((v - min) / range) * (h - 2) - 1;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} fill="none" style={{ flexShrink: 0 }}>
      <polyline points={pts} stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

export function KPICard({
  label,
  value,
  delta,
  unit = "",
  sparkline,
  color = "var(--sov-cyan-500)",
  loading = false,
}: KPICardProps) {
  const deltaPositive = (delta ?? 0) >= 0;
  const deltaColor = useMemo(() => {
    if (delta === undefined) return "";
    return deltaPositive ? "var(--sov-cyan-500)" : "#ef4444";
  }, [delta, deltaPositive]);

  if (loading) {
    return (
      <div
        className="sov-skeleton"
        style={{
          borderRadius: "var(--sov-radius)",
          height: 88,
        }}
      />
    );
  }

  return (
    <motion.div
      style={{
        borderRadius: "var(--sov-radius)",
        border: "1px solid var(--sov-border-hairline)",
        background: "var(--sov-d2)",
        padding: "var(--sov-space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--sov-space-2)",
        position: "relative",
        overflow: "hidden",
      }}
      whileHover={{ scale: 1.01 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
    >
      {/* Accent stripe top */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: color,
          opacity: 0.7,
        }}
      />

      {/* Label */}
      <p
        className="text-micro"
        style={{ color: "var(--sov-text-muted)", letterSpacing: "0.1em", marginTop: 4 }}
      >
        {label}
      </p>

      {/* Value row */}
      <div style={{ display: "flex", alignItems: "flex-end", gap: "var(--sov-space-3)" }}>
        <span
          style={{
            fontFamily: "var(--font-sovereign-display)",
            fontSize: 24,
            fontWeight: 700,
            color: "var(--sov-text-primary)",
            lineHeight: 1,
          }}
        >
          {value}
          {unit && (
            <span style={{ fontSize: 13, color: "var(--sov-text-muted)", marginLeft: 2 }}>
              {unit}
            </span>
          )}
        </span>
        {sparkline && sparkline.length > 1 && (
          <MiniSparkline values={sparkline} color={color} />
        )}
      </div>

      {/* Delta badge */}
      {delta !== undefined && (
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span
            style={{
              color: deltaColor,
              fontSize: 11,
              fontFamily: "var(--font-sovereign-mono)",
              display: "flex",
              alignItems: "center",
              gap: 3,
              fontWeight: 600,
            }}
          >
            {deltaPositive ? <I.trendUp width={11} height={11} /> : <I.trendDown width={11} height={11} />}
            {Math.abs(delta).toFixed(1)}%
          </span>
          <span className="type-data" style={{ color: "var(--sov-text-muted)" }}>
            vs prior
          </span>
        </div>
      )}
    </motion.div>
  );
}
