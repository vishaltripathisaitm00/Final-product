import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";

export type ToolStatus = "pending" | "running" | "success" | "error";

export interface ToolCallCardProps {
  name: string;
  status: ToolStatus;
  args?: unknown;
  result?: string;
}

const STATUS_COLOR: Record<ToolStatus, string> = {
  pending: "var(--sov-amber-500)",
  running: "var(--sov-cyan-500)",
  success: "var(--sov-cyan-400)",
  error: "#ef4444",
};

const STATUS_LABEL: Record<ToolStatus, string> = {
  pending: "QUEUED",
  running: "RUNNING",
  success: "DONE",
  error: "ERROR",
};

export function ToolCallCard({ name, status, args, result }: ToolCallCardProps) {
  const [expanded, setExpanded] = useState(false);
  const accentColor = STATUS_COLOR[status];

  return (
    <div
      style={{
        background: "var(--sov-d2)",
        border: `1px solid ${accentColor}44`,
        borderLeft: `2px solid ${accentColor}`,
        borderRadius: "var(--sov-radius)",
        padding: "var(--sov-space-2) var(--sov-space-3)",
        margin: "var(--sov-space-1) 0",
        fontFamily: "var(--font-sovereign-code)",
      }}
    >
      {/* Header row */}
      <div style={{ display: "flex", alignItems: "center", gap: "var(--sov-space-2)" }}>
        {/* Pulsing status dot */}
        <motion.span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            background: accentColor,
            flexShrink: 0,
            boxShadow: status === "running" ? `0 0 8px ${accentColor}` : "none",
          }}
          animate={status === "running" ? { opacity: [1, 0.3, 1] } : { opacity: 1 }}
          transition={{ repeat: Infinity, duration: 0.9 }}
        />

        {/* Tool name */}
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: accentColor,
            letterSpacing: "0.05em",
          }}
        >
          {name}
        </span>

        {/* Status badge */}
        <span
          style={{
            marginLeft: "auto",
            fontFamily: "var(--font-sovereign-mono)",
            fontSize: 9,
            fontWeight: 700,
            letterSpacing: "0.12em",
            color: accentColor,
            background: `${accentColor}18`,
            border: `1px solid ${accentColor}44`,
            borderRadius: "var(--sov-radius)",
            padding: "1px 6px",
          }}
        >
          {STATUS_LABEL[status]}
        </span>

        {/* Expand toggle */}
        {(args !== undefined || result !== undefined) && (
          <button
            onClick={() => setExpanded((e) => !e)}
            aria-label={expanded ? "Collapse details" : "Expand details"}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              color: "var(--sov-text-muted)",
              padding: "0 2px",
              display: "flex",
              alignItems: "center",
            }}
          >
            <motion.span
              animate={{ rotate: expanded ? 180 : 0 }}
              transition={{ duration: 0.15 }}
              style={{ display: "inline-block", fontSize: 10 }}
            >
              ▾
            </motion.span>
          </button>
        )}
      </div>

      {/* Accordion details */}
      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            style={{ overflow: "hidden" }}
          >
            {args !== undefined && (
              <div style={{ marginTop: "var(--sov-space-2)" }}>
                <div
                  className="text-micro"
                  style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-1)", letterSpacing: "0.1em" }}
                >
                  ARGUMENTS
                </div>
                <pre
                  style={{
                    fontSize: 10,
                    color: "var(--sov-text-primary)",
                    background: "var(--sov-d0)",
                    borderRadius: "var(--sov-radius)",
                    padding: "var(--sov-space-2)",
                    overflowX: "auto",
                    maxHeight: 120,
                    margin: 0,
                    fontFamily: "var(--font-sovereign-code)",
                  }}
                >
                  {JSON.stringify(args, null, 2)}
                </pre>
              </div>
            )}
            {result !== undefined && (
              <div style={{ marginTop: "var(--sov-space-2)" }}>
                <div
                  className="text-micro"
                  style={{ color: "var(--sov-text-muted)", marginBottom: "var(--sov-space-1)", letterSpacing: "0.1em" }}
                >
                  RESULT
                </div>
                <pre
                  style={{
                    fontSize: 10,
                    color: "var(--sov-cyan-400)",
                    background: "var(--sov-d0)",
                    borderRadius: "var(--sov-radius)",
                    padding: "var(--sov-space-2)",
                    overflowX: "auto",
                    maxHeight: 160,
                    whiteSpace: "pre-wrap",
                    margin: 0,
                    fontFamily: "var(--font-sovereign-code)",
                  }}
                >
                  {result}
                </pre>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
