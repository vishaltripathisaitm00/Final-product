import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { AgentTrustCard, type AgentTrust } from "./AgentTrustCard";
import { PolicyViewer } from "./PolicyViewer";
import { AuditTimeline } from "./AuditTimeline";
import { ComplianceScoreRing } from "./ComplianceScoreRing";

const SAMPLE_AGENTS: AgentTrust[] = [
  {
    id: "agt-det",
    name: "DetectiveAgent",
    role: "Anomaly detection & subscription scoring",
    autonomyLevel: 2,
    successRate: 0.965,
    recentActionsCount: 42,
    riskScoreTrend: [0.12, 0.18, 0.15, 0.22, 0.19, 0.11, 0.14],
    status: "online",
  },
  {
    id: "agt-tri",
    name: "TriageAgent",
    role: "Blast radius prediction & categorization",
    autonomyLevel: 3,
    successRate: 0.984,
    recentActionsCount: 28,
    riskScoreTrend: [0.08, 0.11, 0.09, 0.13, 0.10, 0.08, 0.07],
    status: "online",
  },
  {
    id: "agt-pla",
    name: "PlannerAgent",
    role: "Runbook composition & verifier scheduling",
    autonomyLevel: 4,
    successRate: 0.942,
    recentActionsCount: 16,
    riskScoreTrend: [0.25, 0.32, 0.28, 0.35, 0.30, 0.24, 0.29],
    status: "guarded",
  },
  {
    id: "agt-exe",
    name: "ExecutorAgent",
    role: "Canary rollout & sandbox containment",
    autonomyLevel: 5,
    successRate: 0.978,
    recentActionsCount: 9,
    riskScoreTrend: [0.18, 0.22, 0.19, 0.26, 0.21, 0.15, 0.17],
    status: "online",
  },
];

type Tab = "agents" | "policies" | "audit" | "score" | "carbon";

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "agents",   label: "Agents" },
  { id: "policies", label: "Policies" },
  { id: "audit",    label: "Audit Log" },
  { id: "score",    label: "Compliance" },
  { id: "carbon",   label: "Carbon" },
];

const panelVariants = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  exit:    { opacity: 0, y: -8 },
};

export function GovernanceDashboard() {
  const [activeTab, setActiveTab] = useState<Tab>("agents");
  const [agents, setAgents] = useState<AgentTrust[]>(SAMPLE_AGENTS);

  const handleToggleAgentStatus = (id: string, currentStatus: string) => {
    setAgents((prev) =>
      prev.map((a) => {
        if (a.id !== id) return a;
        const nextStatus = currentStatus === "online" ? "guarded" : "online";
        return { ...a, status: nextStatus as AgentTrust["status"] };
      })
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-5)" }}>
      {/* Header */}
      <header>
        <div
          className="text-micro"
          style={{ color: "var(--sov-cyan-400)", letterSpacing: "0.16em", marginBottom: "var(--sov-space-2)" }}
        >
          GRADUATED AUTONOMY & RISK POSTURE
        </div>
        <h1
          style={{
            fontFamily: "var(--font-sovereign-display)",
            fontSize: 28,
            fontWeight: 700,
            color: "var(--sov-text-primary)",
            letterSpacing: "0.02em",
            margin: 0,
          }}
        >
          AI Governance
        </h1>
        <p style={{ fontSize: 13, color: "var(--sov-text-muted)", marginTop: "var(--sov-space-2)", maxWidth: 560 }}>
          Zero-trust orchestrator — audit-ready agent policies, signature-sealed transactions, and threat containment.
        </p>
      </header>

      {/* Panel */}
      <div
        style={{
          background: "var(--sov-d2)",
          border: "1px solid var(--sov-border-hairline)",
          borderRadius: "var(--sov-radius)",
          overflow: "hidden",
        }}
      >
        {/* Tab bar */}
        <div
          style={{
            borderBottom: "1px solid var(--sov-border-hairline)",
            padding: "0 var(--sov-space-4)",
            display: "flex",
            alignItems: "center",
            gap: "var(--sov-space-1)",
            overflowX: "auto",
          }}
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              aria-selected={activeTab === tab.id}
              role="tab"
              style={{
                background: "none",
                border: "none",
                borderBottom: activeTab === tab.id ? "2px solid var(--sov-cyan-500)" : "2px solid transparent",
                cursor: "pointer",
                padding: "var(--sov-space-3) var(--sov-space-4)",
                fontFamily: "var(--font-sovereign-mono)",
                fontSize: 11,
                fontWeight: 600,
                letterSpacing: "0.1em",
                textTransform: "uppercase",
                color: activeTab === tab.id ? "var(--sov-cyan-400)" : "var(--sov-text-muted)",
                whiteSpace: "nowrap",
                transition: "color 150ms ease, border-color 150ms ease",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab content */}
        <div style={{ padding: "var(--sov-space-5)", minHeight: 320 }}>
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              variants={panelVariants}
              initial="initial"
              animate="animate"
              exit="exit"
              transition={{ duration: 0.18 }}
            >
              {activeTab === "agents" && (
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))",
                    gap: "var(--sov-space-4)",
                  }}
                >
                  {agents.map((agent) => (
                    <AgentTrustCard
                      key={agent.id}
                      agent={agent}
                      onToggleStatus={handleToggleAgentStatus}
                    />
                  ))}
                </div>
              )}

              {activeTab === "policies" && <PolicyViewer />}
              {activeTab === "audit"    && <AuditTimeline />}
              {activeTab === "score"    && <ComplianceScoreRing />}
              {activeTab === "carbon"   && <CarbonReport />}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

function CarbonReport() {
  const metrics = [
    { label: "Carbon Intensity", value: "12.4", unit: "gCO₂/kWh", ok: true },
    { label: "Compute Efficiency", value: "94.2", unit: "%", ok: true },
    { label: "Idle Agent Waste", value: "3.1", unit: "%", ok: true },
    { label: "Monthly Estimate", value: "2.8", unit: "kgCO₂", ok: true },
  ];
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-4)" }}>
      <div className="text-micro" style={{ color: "var(--sov-text-muted)", letterSpacing: "0.1em" }}>
        CARBON & SUSTAINABILITY POSTURE
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))", gap: "var(--sov-space-3)" }}>
        {metrics.map((m) => (
          <div
            key={m.label}
            style={{
              background: "var(--sov-d1)",
              border: "1px solid var(--sov-border-hairline)",
              borderRadius: "var(--sov-radius)",
              padding: "var(--sov-space-3)",
            }}
          >
            <div className="type-data" style={{ color: "var(--sov-text-muted)" }}>{m.label}</div>
            <div
              style={{
                fontFamily: "var(--font-sovereign-display)",
                fontSize: 20,
                fontWeight: 700,
                color: "var(--sov-cyan-400)",
                marginTop: 4,
              }}
            >
              {m.value}
              <span style={{ fontSize: 11, color: "var(--sov-text-muted)", marginLeft: 3 }}>{m.unit}</span>
            </div>
          </div>
        ))}
      </div>
      <div
        style={{
          background: "var(--sov-d1)",
          border: "1px solid var(--sov-border-hairline)",
          borderRadius: "var(--sov-radius)",
          padding: "var(--sov-space-4)",
        }}
      >
        <div className="text-micro" style={{ color: "var(--sov-cyan-400)", marginBottom: "var(--sov-space-2)" }}>
          SUSTAINABILITY SCORE
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-3)" }}>
          <div
            style={{
              fontFamily: "var(--font-sovereign-display)",
              fontSize: 48,
              fontWeight: 700,
              color: "var(--sov-cyan-400)",
              lineHeight: 1,
            }}
          >
            A+
          </div>
          <div style={{ fontSize: 13, color: "var(--sov-text-muted)", lineHeight: 1.5 }}>
            Operating within green compute thresholds.<br />
            No carbon offset required this cycle.
          </div>
        </div>
      </div>
    </div>
  );
}
