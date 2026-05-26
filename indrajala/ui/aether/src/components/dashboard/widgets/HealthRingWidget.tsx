import { motion } from "framer-motion";
import { Ring } from "@/components/Ring";

interface HealthRingWidgetProps {
  healthScore: number;
  platformId: string;
}

/**
 * HealthRingWidget displays platform overall health using a glowing SVG ring.
 */
export function HealthRingWidget({ healthScore }: HealthRingWidgetProps) {
  const score = healthScore ?? 100;
  const isHealthy = score >= 80;
  const color = isHealthy ? "var(--sov-cyan-500)" : score >= 50 ? "var(--sov-amber-500)" : "#ef4444";

  return (
    <div
      style={{
        background: "var(--sov-d1)",
        border: "1px solid var(--sov-border-hairline)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        height: "100%",
        minHeight: 180,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        className="text-micro"
        style={{
          color: "var(--sov-text-muted)",
          letterSpacing: "0.1em",
          marginBottom: "var(--sov-space-3)",
          textTransform: "uppercase",
        }}
      >
        SYSTEM HEALTH
      </div>
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <Ring value={score / 100} size={110} stroke={color} glow />
        <div style={{ position: "absolute", display: "flex", flexDirection: "column", alignItems: "center" }}>
          <motion.span
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            style={{
              fontFamily: "var(--font-sovereign-display)",
              fontSize: 26,
              fontWeight: 700,
              color: "var(--sov-text-primary)",
              lineHeight: 1,
            }}
          >
            {score}%
          </motion.span>
          <span
            style={{
              fontFamily: "var(--font-sovereign-mono)",
              fontSize: 9,
              color: "var(--sov-text-muted)",
              textTransform: "uppercase",
              letterSpacing: "0.05em",
              marginTop: 4,
            }}
          >
            {isHealthy ? "Operational" : score >= 50 ? "Degraded" : "Critical"}
          </span>
        </div>
      </div>
    </div>
  );
}
