import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

interface ApprovalToolCardProps {
  name: string;
  args?: Record<string, unknown>;
  result?: string;
  status: "pending" | "running" | "success" | "error";
}

/**
 * ApprovalToolCard — renders an approval request with Accept/Reject buttons.
 * Used when a tool like `kubectl_apply` needs HITL gating.
 * Pattern: ai-elements/confirmation.tsx + existing ApprovalPanel.
 */
export function ApprovalToolCard({ name, args, result, status }: ApprovalToolCardProps) {
  const [expanded, setExpanded] = useState(true);
  const manifest = typeof args === "object" && args !== null
    ? (args as Record<string, unknown>).manifest_yaml ?? (args as Record<string, unknown>).command ?? JSON.stringify(args, null, 2)
    : "";

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="rounded-xl border p-3 my-2 text-xs font-mono"
      style={{
        borderColor: status === "success" ? "var(--oracle-green, #00ff88)" : "var(--oracle-amber, #ff9500)",
        background: "var(--oracle-surface, #141b2d)",
      }}
    >
      <div className="flex items-center gap-2 mb-2">
        <I.shield width={14} height={14} style={{ color: "var(--oracle-amber)" }} />
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider"
          style={{ background: "var(--oracle-amber, #ff9500)", color: "#000" }}
        >
          {name}
        </span>
        <span className="ml-auto text-[10px] capitalize" style={{ color: "var(--oracle-text-dim)" }}>
          {status === "success" ? "✅ Approved" : status === "error" ? "❌ Rejected" : "⏳ Awaiting"}
        </span>
        <button
          onClick={() => setExpanded((e) => !e)}
          className="transition-colors ml-1"
          style={{ color: "var(--oracle-text-dim)" }}
          aria-label="Toggle details"
        >
          <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.15 }} className="inline-block">
            ▾
          </motion.span>
        </button>
      </div>

      <AnimatePresence initial={false}>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.18 }}
            className="overflow-hidden"
          >
            {manifest && (
              <div className="mt-1">
                <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--oracle-text-dim)" }}>
                  Payload
                </p>
                <pre
                  className="text-[10px] rounded p-2 overflow-x-auto max-h-40 whitespace-pre-wrap"
                  style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}
                >
                  {String(manifest)}
                </pre>
              </div>
            )}
            {result && (
              <div className="mt-2">
                <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--oracle-text-dim)" }}>
                  Result
                </p>
                <pre
                  className="text-[10px] rounded p-2 overflow-x-auto max-h-32 whitespace-pre-wrap"
                  style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-green, #00ff88)" }}
                >
                  {result}
                </pre>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
