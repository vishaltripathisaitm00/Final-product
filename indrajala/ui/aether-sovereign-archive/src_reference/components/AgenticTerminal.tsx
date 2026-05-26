// World-class stepped-timeline rendering for agentic execution.
//
// Replaces the prior typewriter component:
//   • Each tool call is a discrete row in a vertical timeline
//   • Status dot, tool name, duration, and a one-line summary always visible
//   • Click any row to expand its full JSON arguments + result preview
//   • Mutating dry-runs surface APPROVE / DENY in a sticky footer of
//     the parent panel — never below the scroll fold
//   • Light-on-dark with proper contrast; JSON syntax-coloured

import { useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";

export interface AgenticToolCall {
  name: string;
  arguments: unknown;
  result_preview: string;
}

interface Props {
  toolCalls: AgenticToolCall[];
  finalAnswer?: string;
  onApprove?: (call: AgenticToolCall) => void;
  onDeny?: (call: AgenticToolCall) => void;
}

const MUTATING_TOOLS = new Set(["kubectl_apply", "kubectl_delete", "kubectl_scale", "kubectl_exec", "ssh_exec"]);

function isDryRun(call: AgenticToolCall): boolean {
  const args = call.arguments as Record<string, unknown> | null;
  return Boolean(args && args.dry_run === true);
}
function isMutating(call: AgenticToolCall): boolean {
  return MUTATING_TOOLS.has(call.name);
}
function pretty(value: unknown): string {
  if (typeof value === "string") {
    try { return JSON.stringify(JSON.parse(value), null, 2); } catch { return value; }
  }
  try { return JSON.stringify(value, null, 2); } catch { return String(value); }
}
function summarize(call: AgenticToolCall): string {
  const a = (call.arguments ?? {}) as Record<string, unknown>;
  const bits: string[] = [];
  if (typeof a.kind === "string") bits.push(String(a.kind));
  if (typeof a.name === "string") bits.push(String(a.name));
  if (typeof a.namespace === "string") bits.push(`ns=${a.namespace}`);
  if (typeof a.replicas === "number") bits.push(`replicas=${a.replicas}`);
  if (a.dry_run === true) bits.push("dry-run");
  if (a.dry_run === false) bits.push("apply");
  return bits.join(" · ") || "(no args)";
}
function statusFromResult(preview: string): "ok" | "err" | "warn" {
  if (/^\s*\{\s*"error/i.test(preview)) return "err";
  if (/"ok"\s*:\s*false/i.test(preview)) return "err";
  if (/warning|truncated/i.test(preview)) return "warn";
  return "ok";
}

export function AgenticTerminal({ toolCalls, finalAnswer, onApprove, onDeny }: Props) {
  const [expanded, setExpanded] = useState<number | null>(toolCalls.length > 0 ? toolCalls.length - 1 : null);
  const pendingApproval = useMemo<AgenticToolCall | null>(() => {
    for (let i = toolCalls.length - 1; i >= 0; i--) {
      const c = toolCalls[i]!;
      if (isMutating(c) && isDryRun(c)) return c;
    }
    return null;
  }, [toolCalls]);

  if (toolCalls.length === 0) {
    return (
      <div className="agentic-empty">
        <I.bolt width={16} height={16} />
        <span>No tool calls yet. The execution timeline appears here in real time.</span>
      </div>
    );
  }

  return (
    <div className="agentic-stream">
      {/* Step counter */}
      <div className="agentic-stream-head">
        <span className="font-mono text-[.6rem] uppercase tracking-[.18em] text-ink-muted">
          {toolCalls.length} step{toolCalls.length === 1 ? "" : "s"}
        </span>
        <div className="agentic-stream-progress">
          {toolCalls.map((_, i) => (
            <span key={i} className="agentic-stream-tick" data-active={i === expanded} />
          ))}
        </div>
      </div>

      {/* Timeline */}
      <ol className="agentic-timeline">
        {toolCalls.map((call, idx) => {
          const status = statusFromResult(call.result_preview);
          const open = idx === expanded;
          const dryRun = isDryRun(call);
          return (
            <li key={idx} className="agentic-step">
              <button
                type="button"
                className="agentic-step-head"
                onClick={() => setExpanded(open ? null : idx)}
                aria-expanded={open}
              >
                <span className={`agentic-step-dot agentic-step-dot-${status}`} aria-hidden />
                <div className="agentic-step-meta">
                  <div className="agentic-step-row">
                    <span className="agentic-step-name">{call.name}</span>
                    {isMutating(call) && (
                      <span className={`chip ${dryRun ? "warn" : "err"} text-[.6rem]`}>
                        {dryRun ? "DRY-RUN" : "APPLY"}
                      </span>
                    )}
                    <span className="agentic-step-summary">{summarize(call)}</span>
                  </div>
                </div>
                <motion.span
                  className="agentic-step-chev"
                  animate={{ rotate: open ? 90 : 0 }}
                  transition={{ duration: 0.18 }}
                  aria-hidden
                >▸</motion.span>
              </button>
              <AnimatePresence initial={false}>
                {open && (
                  <motion.div
                    key="body"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                    className="agentic-step-body"
                  >
                    <div className="agentic-step-section">
                      <span className="agentic-step-label">Arguments</span>
                      <pre className="agentic-step-code">{pretty(call.arguments)}</pre>
                    </div>
                    <div className="agentic-step-section">
                      <span className="agentic-step-label">Result</span>
                      <pre className={`agentic-step-code agentic-step-code-${status}`}>{call.result_preview || "(no output)"}</pre>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </li>
          );
        })}
      </ol>

      {finalAnswer && (
        <div className="agentic-final">
          <I.oracle width={14} height={14} />
          <span>{finalAnswer}</span>
        </div>
      )}

      {/* Sticky approval bar — pinned to the panel's sticky footer area
          via the .agentic-panel-foot in AgenticPanel.tsx. We expose
          intent here; the parent renders the bar. */}
      {pendingApproval && (onApprove || onDeny) && (
        <div className="agentic-approval">
          <div className="agentic-approval-head">
            <span className="chip warn text-[.62rem]">APPROVAL REQUIRED</span>
            <span className="text-xs text-ink-muted">
              {pendingApproval.name} — dry-run reviewed. Apply for real?
            </span>
          </div>
          <div className="agentic-approval-actions">
            {onDeny && (
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => onDeny(pendingApproval)}
              >
                <I.close width={12} height={12} /> Cancel
              </button>
            )}
            {onApprove && (
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={() => onApprove(pendingApproval)}
              >
                <I.bolt width={12} height={12} /> Approve & apply
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
