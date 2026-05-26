import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { fmtRelative } from "@/lib/utils";

export interface AuditLog {
  id: string;
  timestamp: string;
  agent: string;
  action: string;
  target: string;
  status: "permitted" | "blocked" | "rolled_back";
  signature: string;
  details: string;
}

const SAMPLE_LOGS: AuditLog[] = [
  {
    id: "tx-7491",
    timestamp: new Date(Date.now() - 5 * 60 * 1000).toISOString(),
    agent: "ExecutorAgent",
    action: "restart",
    target: "pod/auth-service-7fbd",
    status: "permitted",
    signature: "sha256::7e54f7623da9bb2f98cc",
    details: "Restarted auth-service replica due to heap allocation bottleneck. Pre-execution dry-run verified successfully.",
  },
  {
    id: "tx-7490",
    timestamp: new Date(Date.now() - 32 * 60 * 1000).toISOString(),
    agent: "PlannerAgent",
    action: "drain",
    target: "node/prod-k8s-03",
    status: "blocked",
    signature: "sha256::e3b0c44298fc1c149afb",
    details: "Drain command blocked by Cedar Policy (Rule ID: autonomy-cedar/2) — Principal success rate (91%) below the required 95% threshold for destructive actions.",
  },
  {
    id: "tx-7489",
    timestamp: new Date(Date.now() - 110 * 60 * 1000).toISOString(),
    agent: "VerifierAgent",
    action: "apply_fix",
    target: "deployment/payment-processor",
    status: "permitted",
    signature: "sha256::928caef01a938c11fdfb",
    details: "Patched deployment configuration limits. Attestation certificate valid.",
  },
  {
    id: "tx-7488",
    timestamp: new Date(Date.now() - 240 * 60 * 1000).toISOString(),
    agent: "ExecutorAgent",
    action: "restart",
    target: "pod/database-sync-0",
    status: "rolled_back",
    signature: "sha256::fc39ea4bc17cd1e86b2e",
    details: "Rolled back database-sync patch because liveness probe check failed within the designated 120-second cooldown window.",
  },
];

export function AuditTimeline() {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const toggleExpand = (id: string) => {
    setExpandedId(expandedId === id ? null : id);
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "var(--sov-space-3)", textAlign: "left" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "var(--sov-space-1)" }}>
        <span
          style={{
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 9,
            color: "var(--sov-text-muted)",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          SIGNED CHRONOLOGICAL LEDGER (CHRONOGUARD COMPLIANT)
        </span>
        <span
          style={{
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 10,
            color: "var(--sov-cyan-400)",
            display: "flex",
            alignItems: "center",
            gap: "var(--sov-space-1)",
          }}
        >
          <span
            style={{
              height: 6,
              width: 6,
              borderRadius: "50%",
              backgroundColor: "var(--sov-cyan-500)",
            }}
          />
          Ledger Sealed & Verified
        </span>
      </div>

      <div
        style={{
          position: "relative",
          borderLeft: "1px solid var(--sov-border-hairline)",
          paddingLeft: "var(--sov-space-5)",
          marginLeft: "var(--sov-space-2)",
          display: "flex",
          flexDirection: "column",
          gap: "var(--sov-space-4)",
        }}
      >
        {SAMPLE_LOGS.map((log) => {
          const isOpen = expandedId === log.id;
          const isPermitted = log.status === "permitted";
          const isBlocked = log.status === "blocked";
          const dotColor = isPermitted
            ? "var(--sov-cyan-500)"
            : isBlocked
            ? "#ef4444"
            : "var(--sov-amber-500)";

          return (
            <div key={log.id} style={{ position: "relative" }}>
              {/* Timeline marker */}
              <div
                style={{
                  position: "absolute",
                  left: -26,
                  top: 8,
                  width: 10,
                  height: 10,
                  borderRadius: "50%",
                  border: "2px solid var(--sov-d1)",
                  backgroundColor: dotColor,
                }}
              />

              <div
                onClick={() => toggleExpand(log.id)}
                style={{
                  background: "var(--sov-d2)",
                  border: "1px solid var(--sov-border-hairline)",
                  borderRadius: "var(--sov-radius)",
                  padding: "var(--sov-space-3)",
                  cursor: "pointer",
                  transition: "border 150ms ease",
                }}
              >
                <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "var(--sov-space-2)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-2)", flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontFamily: "var(--font-sovereign-mono)",
                        fontSize: 10,
                        fontWeight: 700,
                        color: "var(--sov-cyan-400)",
                      }}
                    >
                      {log.id}
                    </span>
                    <span style={{ fontSize: 13, fontWeight: 600, color: "var(--sov-text-primary)" }}>
                      {log.agent}
                    </span>
                    <span style={{ fontSize: 11, color: "var(--sov-text-muted)" }}>→</span>
                    <span
                      style={{
                        fontSize: 9,
                        fontFamily: "var(--font-sovereign-mono)",
                        fontWeight: 700,
                        color: "var(--sov-text-primary)",
                        textTransform: "uppercase",
                        background: "var(--sov-d1)",
                        border: "1px solid var(--sov-border-hairline)",
                        padding: "1px 5px",
                        borderRadius: 3,
                      }}
                    >
                      {log.action}
                    </span>
                    <span
                      style={{
                        fontSize: 11,
                        color: "var(--sov-text-muted)",
                        maxWidth: 150,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {log.target}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-3)" }}>
                    <span
                      style={{
                        fontSize: 9,
                        fontFamily: "var(--font-sovereign-mono)",
                        textTransform: "uppercase",
                        padding: "1px 4px",
                        borderRadius: 3,
                        backgroundColor: isPermitted
                          ? "rgba(78,205,196,0.15)"
                          : isBlocked
                          ? "rgba(239,68,68,0.15)"
                          : "rgba(245,158,11,0.15)",
                        color: dotColor,
                      }}
                    >
                      {log.status.replace("_", " ")}
                    </span>
                    <span
                      style={{
                        fontFamily: "var(--font-sovereign-mono)",
                        fontSize: 10,
                        color: "var(--sov-text-muted)",
                      }}
                    >
                      {fmtRelative(log.timestamp)}
                    </span>
                  </div>
                </div>

                {/* Collapsible Details */}
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      style={{
                        overflow: "hidden",
                        marginTop: "var(--sov-space-3)",
                        paddingTop: "var(--sov-space-3)",
                        borderTop: "1px solid var(--sov-border-hairline)",
                        display: "flex",
                        flexDirection: "column",
                        gap: "var(--sov-space-2)",
                      }}
                    >
                      <p style={{ fontSize: 12, lineHeight: 1.5, color: "var(--sov-text-muted)", margin: 0 }}>
                        {log.details}
                      </p>
                      <div
                        style={{
                          background: "var(--sov-d1)",
                          borderRadius: "var(--sov-radius)",
                          padding: "var(--sov-space-2)",
                          fontFamily: "var(--font-sovereign-mono)",
                          fontSize: 9,
                          color: "var(--sov-text-muted)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          marginTop: 4,
                        }}
                      >
                        <span>SIG: <span style={{ color: "var(--sov-text-primary)" }}>{log.signature}</span></span>
                        <span style={{ color: "var(--sov-cyan-400)", fontWeight: 600, display: "flex", alignItems: "center", gap: 2 }}>
                          ✓ Signed Cryptographically
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
