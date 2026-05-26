import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import type { FC } from "react";

// ── Tool renderer sub-components ───────────────────────────────────────
// Ported from oracle/tool-ui + oracle/ai-elements patterns, adapted to
// INDRAJĀLA's existing framer-motion + Oracle theme token environment.

import { ApprovalToolCard } from "./tool-renderers/ApprovalToolCard";
import { DataTableCard } from "./tool-renderers/DataTableCard";
import { CodeBlockCard } from "./tool-renderers/CodeBlockCard";
import { StatsDisplayCard } from "./tool-renderers/StatsDisplayCard";
import { PlanTrackerCard } from "./tool-renderers/PlanTrackerCard";
import { ChartCard } from "./tool-renderers/ChartCard";

// ── Shared props interface ─────────────────────────────────────────────

export type ToolStatus = "pending" | "running" | "success" | "error";

export interface ToolRendererProps {
  name: string;
  status: ToolStatus;
  args?: Record<string, unknown>;
  result?: string;
}

// ── Tool registry ──────────────────────────────────────────────────────
// Maps tool names to specialized renderers. When an AG-UI tool-call event
// arrives, ToolCallRenderer looks up the tool name here, validates the
// payload, and renders the matching component. Unknown tools fall back
// to the generic card (the old ToolCallCard behavior).
//
// Reference: oracle.md §3.4 — ToolCallRenderer.tsx registry pattern.

const toolRegistry: Record<string, FC<ToolRendererProps>> = {
  // Mutation tools → approval card with diff
  kubectl_apply: ApprovalToolCard,
  kubectl_patch: ApprovalToolCard,
  kubectl_delete: ApprovalToolCard,
  apply_fix: ApprovalToolCard,

  // Query tools → data table
  kubectl_get: DataTableCard,
  kubectl_describe: DataTableCard,
  list_resources: DataTableCard,
  fetch_metrics: DataTableCard,

  // Log/code tools → syntax-highlighted block
  kubectl_logs: CodeBlockCard,
  fetch_logs: CodeBlockCard,
  read_file: CodeBlockCard,
  execute_command: CodeBlockCard,

  // Stats/search tools → key-value display
  web_search: StatsDisplayCard,
  cluster_health: StatsDisplayCard,
  node_status: StatsDisplayCard,

  // Diagnosis tools → plan tracker
  diagnose: PlanTrackerCard,
  create_plan: PlanTrackerCard,
  healing_plan: PlanTrackerCard,

  // Prediction tools → chart
  predict: ChartCard,
  forecast: ChartCard,
  anomaly_detect: ChartCard,
};

// ── Status visuals ─────────────────────────────────────────────────────
// Ported from oracle/ai-elements/src/tool.tsx statusLabels + statusIcons

const STATUS_ICON: Record<ToolStatus, string> = {
  pending: "⏳",
  running: "🔧",
  success: "✅",
  error: "❌",
};

const STATUS_COLOR: Record<ToolStatus, string> = {
  pending: "var(--oracle-amber, #ff9500)",
  running: "var(--oracle-cyan, #00f5ff)",
  success: "var(--oracle-green, #00ff88)",
  error: "var(--oracle-red, #ff3b30)",
};

const STATUS_LABEL: Record<ToolStatus, string> = {
  pending: "Pending",
  running: "Running",
  success: "Completed",
  error: "Error",
};

// ── Generic fallback card ──────────────────────────────────────────────
// Used when no specialized renderer is registered for a tool name.
// This is the existing ToolCallCard behavior preserved as a fallback.

function GenericToolCard({ name, status, args, result }: ToolRendererProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className="rounded-xl border p-3 my-1.5 text-xs font-mono"
      style={{
        borderColor: STATUS_COLOR[status] + "55",
        background: "var(--oracle-surface, var(--bg-glass, rgba(20,27,45,0.7)))",
      }}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm">{STATUS_ICON[status]}</span>
        <span
          className="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider text-black"
          style={{ backgroundColor: STATUS_COLOR[status] }}
        >
          {name}
        </span>
        {status === "running" && (
          <motion.div
            className="w-1.5 h-1.5 rounded-full flex-shrink-0"
            style={{ backgroundColor: STATUS_COLOR.running }}
            animate={{ opacity: [1, 0.2, 1] }}
            transition={{ repeat: Infinity, duration: 0.8 }}
          />
        )}
        {/* Status badge — from ai-elements tool.tsx getStatusBadge */}
        <span
          className="ml-auto text-[9px] px-1.5 py-0.5 rounded-full flex items-center gap-1"
          style={{
            background: STATUS_COLOR[status] + "18",
            color: STATUS_COLOR[status],
          }}
        >
          {STATUS_LABEL[status]}
        </span>

        {(args !== undefined || result !== undefined) && (
          <button
            onClick={() => setExpanded((e) => !e)}
            className="transition-colors ml-1"
            style={{ color: "var(--oracle-text-dim, var(--text-secondary))" }}
            aria-label="Toggle details"
          >
            <motion.span animate={{ rotate: expanded ? 180 : 0 }} transition={{ duration: 0.15 }} className="inline-block">
              ▾
            </motion.span>
          </button>
        )}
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
            {args !== undefined && (
              <div className="mt-2">
                <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--oracle-text-dim)" }}>Arguments</p>
                <pre className="text-[10px] rounded p-2 overflow-x-auto max-h-32" style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}>
                  {JSON.stringify(args, null, 2)}
                </pre>
              </div>
            )}
            {result !== undefined && (
              <div className="mt-2">
                <p className="text-[9px] uppercase tracking-widest mb-1" style={{ color: "var(--oracle-text-dim)" }}>Result</p>
                <pre className="text-[10px] rounded p-2 overflow-x-auto max-h-40 whitespace-pre-wrap" style={{ background: "rgba(0,0,0,0.3)", color: "var(--oracle-text)" }}>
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

// ── Main ToolCallRenderer ──────────────────────────────────────────────

export interface ToolCallRendererProps {
  name: string;
  status: ToolStatus;
  arguments?: unknown;
  result_preview?: string;
}

/**
 * ToolCallRenderer — registry-based tool call UI.
 *
 * Looks up the tool name in the registry and renders the matching
 * specialized component. Falls back to GenericToolCard for unknown tools.
 *
 * Reference: oracle.md §3.4
 */
export function ToolCallRenderer({ name, status, arguments: rawArgs, result_preview }: ToolCallRendererProps) {
  const Renderer = toolRegistry[name] ?? GenericToolCard;
  const args = (typeof rawArgs === "object" && rawArgs !== null ? rawArgs : undefined) as Record<string, unknown> | undefined;

  return (
    <motion.div
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <Renderer
        name={name}
        status={status}
        args={args}
        result={result_preview}
      />
    </motion.div>
  );
}
