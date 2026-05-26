import { motion } from "framer-motion";
import { Sparkline } from "@/components/Sparkline";

export interface AgentTrust {
  id: string;
  name: string;
  role: string;
  autonomyLevel: number;
  successRate: number;
  recentActionsCount: number;
  riskScoreTrend: number[];
  status: "online" | "guarded" | "offline";
}

interface AgentTrustCardProps {
  agent: AgentTrust;
  onToggleStatus?: (id: string, currentStatus: string) => void;
}

const AUTONOMY_LABELS = ["Advisory", "Assisted", "Supervised", "Trusted", "Full Auto"];

const STATUS_COLOR: Record<AgentTrust["status"], string> = {
  online:  "var(--sov-cyan-500)",
  guarded: "var(--sov-amber-500)",
  offline: "#ef4444",
};

export function AgentTrustCard({ agent, onToggleStatus }: AgentTrustCardProps) {
  const levelLabel = AUTONOMY_LABELS[agent.autonomyLevel - 1] ?? "Unknown";

  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ type: "spring", stiffness: 300, damping: 25 }}
      style={{
        background: "var(--sov-d1)",
        border: "1px solid var(--sov-border-hairline)",
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-4)",
        display: "flex",
        flexDirection: "column",
        gap: "var(--sov-space-3)",
      }}
    >
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "var(--sov-text-primary)",
              display: "flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span aria-hidden style={{ fontSize: 11, color: "var(--sov-cyan-400)" }}>◈</span>
            {agent.name}
          </div>
          <div
            className="type-data"
            style={{
              color: "var(--sov-text-muted)",
              marginTop: 2,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {agent.role}
          </div>
        </div>
        <button
          onClick={() => onToggleStatus?.(agent.id, agent.status)}
          aria-label={`Toggle ${agent.name} status (currently ${agent.status})`}
          style={{
            background: `${STATUS_COLOR[agent.status]}18`,
            border: `1px solid ${STATUS_COLOR[agent.status]}`,
            borderRadius: "var(--sov-radius)",
            color: STATUS_COLOR[agent.status],
            cursor: "pointer",
            padding: "2px 8px",
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.12em",
            textTransform: "uppercase",
            flexShrink: 0,
          }}
        >
          {agent.status}
        </button>
      </div>

      {/* Metrics grid */}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "var(--sov-space-2)" }}>
        <div
          style={{
            background: "var(--sov-d2)",
            border: "1px solid var(--sov-border-hairline)",
            borderRadius: "var(--sov-radius)",
            padding: "var(--sov-space-2)",
          }}
        >
          <div className="type-data" style={{ color: "var(--sov-text-muted)" }}>Autonomy</div>
          <div
            style={{
              fontFamily: "var(--font-sovereign-mono)",
              fontSize: 11,
              color: "var(--sov-cyan-400)",
              fontWeight: 700,
              marginTop: 2,
            }}
          >
            L{agent.autonomyLevel} — {levelLabel}
          </div>
        </div>
        <div
          style={{
            background: "var(--sov-d2)",
            border: "1px solid var(--sov-border-hairline)",
            borderRadius: "var(--sov-radius)",
            padding: "var(--sov-space-2)",
          }}
        >
          <div className="type-data" style={{ color: "var(--sov-text-muted)" }}>30D Success</div>
          <div
            style={{
              fontFamily: "var(--font-sovereign-mono)",
              fontSize: 11,
              color: "var(--sov-cyan-500)",
              fontWeight: 700,
              marginTop: 2,
            }}
          >
            {(agent.successRate * 100).toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Sparkline */}
      <div>
        <div className="type-data" style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-1)" }}>
          RISK TREND (7D)
        </div>
        <Sparkline
          data={agent.riskScoreTrend}
          height={28}
          stroke="var(--sov-amber-500)"
          fill="rgba(245,158,11,0.12)"
        />
      </div>

      {/* Footer */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid var(--sov-border-hairline)",
          paddingTop: "var(--sov-space-2)",
        }}
      >
        <span className="type-data" style={{ color: "var(--sov-text-muted)" }}>
          Recent actions
        </span>
        <span
          style={{
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 12,
            fontWeight: 700,
            color: "var(--sov-text-primary)",
          }}
        >
          {agent.recentActionsCount}
        </span>
      </div>
    </motion.div>
  );
}
