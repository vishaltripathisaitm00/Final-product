import { motion } from "framer-motion";
import { I } from "@/lib/icons";

interface PredictionCardProps {
  platformId: string;
}

const METRICS = [
  { label: "Anomaly Score", value: "0.14 / 1.00", accent: "var(--sov-cyan-400)" },
  { label: "Predicted Outages", value: "None (next 24h)", accent: "var(--sov-text-primary)" },
  { label: "Reliability Trend", value: "+1.4% ▲", accent: "var(--sov-success)" },
];

export function PredictionCard({ platformId: _platformId }: PredictionCardProps) {
  return (
    <div
      style={{
        background: "var(--sov-d1)",
        border: "1px solid var(--sov-border-hairline)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        height: "100%",
        minHeight: 220,
        display: "flex",
        flexDirection: "column",
        gap: "var(--sov-space-3)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* Top accent stripe */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: 2,
          background: "var(--sov-amber-500)",
          borderRadius: "var(--sov-radius) var(--sov-radius) 0 0",
        }}
      />

      {/* Header */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-3)", paddingTop: "var(--sov-space-1)" }}>
        <div
          style={{
            padding: "var(--sov-space-2)",
            borderRadius: "var(--sov-radius)",
            background: "rgba(245,158,11,0.1)",
            border: "1px solid rgba(245,158,11,0.2)",
            color: "var(--sov-amber-500)",
            flexShrink: 0,
          }}
        >
          <motion.div
            animate={{ opacity: [1, 0.5, 1] }}
            transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
          >
            <I.bolt width={18} height={18} />
          </motion.div>
        </div>
        <div>
          <div
            className="type-data"
            style={{ color: "var(--sov-text-muted)", marginBottom: 2 }}
          >
            FAILURE ESTIMATION & PREDICTIONS
          </div>
          <div
            style={{
              fontFamily: "var(--font-sovereign-display)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--sov-text-primary)",
            }}
          >
            Minimal Operational Risk
          </div>
        </div>
      </div>

      {/* Metrics */}
      <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-2)", flex: 1 }}>
        {METRICS.map((m) => (
          <div
            key={m.label}
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              padding: "var(--sov-space-2) var(--sov-space-3)",
              background: "var(--sov-d2)",
              border: "1px solid var(--sov-border-hairline)",
              borderRadius: "var(--sov-radius)",
            }}
          >
            <span className="type-data" style={{ color: "var(--sov-text-muted)" }}>{m.label}</span>
            <span
              style={{
                fontFamily: "var(--font-sovereign-mono)",
                fontSize: 11,
                fontWeight: 700,
                color: m.accent,
              }}
            >
              {m.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
