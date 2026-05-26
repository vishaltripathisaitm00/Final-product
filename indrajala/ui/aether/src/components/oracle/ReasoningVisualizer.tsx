/**
 * ReasoningVisualizer — Chain-of-thought display for Oracle streaming.
 *
 * Adapted from two oracle reference sources:
 *   • oracle/ai-elements/packages/elements/src/reasoning.tsx
 *     → auto-open/close logic, streaming duration timer, Shimmer effect
 *   • oracle/ai-elements/packages/elements/src/chain-of-thought.tsx
 *     → step-based timeline with status dots, vertical connector line
 *
 * Key adaptations for INDRAJĀLA:
 *   • Uses framer-motion AnimatePresence instead of Radix Collapsible
 *     (INDRAJĀLA doesn't ship @radix-ui/react-collapsible)
 *   • Uses existing MarkdownRenderer instead of Streamdown
 *   • Uses Oracle HoloNova theme tokens instead of shadcn-ui utilities
 *   • Integrates with the existing ReasoningEvent[] type from conversations.ts
 */

import { useCallback, useEffect, useMemo, useRef, useState, memo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import type { ReasoningEvent, ReasoningPhase } from "@/lib/conversations";

// ── Constants (from ai-elements reasoning.tsx) ─────────────────────────
const AUTO_CLOSE_DELAY = 1000;
const MS_IN_S = 1000;

// ── Step status visuals (from ai-elements chain-of-thought.tsx) ────────
type StepStatus = "complete" | "active" | "pending";

const STEP_STATUS_COLOR: Record<StepStatus, string> = {
  active: "var(--sov-cyan-500)",
  complete: "var(--sov-success)",
  pending: "var(--sov-text-muted)",
};

const KIND_ICON: Record<ReasoningEvent["kind"], string> = {
  routing: "🧭",
  agent: "🤖",
  iteration: "🔄",
  tool_start: "🔧",
  tool_end: "✅",
  model_text: "💭",
  approval: "🛡️",
  decision: "✓",
  error: "❌",
  memory: "🧠",
};

// ── Props ──────────────────────────────────────────────────────────────

interface ReasoningVisualizerProps {
  /** Chain-of-thought reasoning text being streamed. */
  content: string;
  /** Structured reasoning events from the SSE stream. */
  events?: ReasoningEvent[];
  /** Whether the AI is currently streaming. */
  isStreaming?: boolean;
  /** Current high-level phase. */
  phase?: ReasoningPhase;
  /** Active agent label (e.g. "infra", "security"). */
  agent?: string;
  /** Controlled open state. If omitted, auto-open/close is managed internally. */
  open?: boolean;
  /** Default open state. */
  defaultOpen?: boolean;
  /** Callback when open state changes (controlled mode). */
  onOpenChange?: (open: boolean) => void;
}

// ── Shimmer component (from ai-elements reasoning.tsx) ─────────────────
// Renders "Thinking..." with a shimmer gradient animation.

function Shimmer({ children }: { children: React.ReactNode }) {
  return (
    <span className="relative inline-block overflow-hidden">
      <span className="relative z-10">{children}</span>
      <motion.span
        className="absolute inset-0 z-0"
        style={{
          background: "linear-gradient(90deg, transparent 0%, rgba(0,245,255,0.15) 50%, transparent 100%)",
          backgroundSize: "200% 100%",
        }}
        animate={{ backgroundPosition: ["-200% 0", "200% 0"] }}
        transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
      />
    </span>
  );
}

// ── Main component ─────────────────────────────────────────────────────

export const ReasoningVisualizer = memo(function ReasoningVisualizer({
  content,
  events = [],
  isStreaming = false,
  phase,
  agent,
  open: controlledOpen,
  defaultOpen,
  onOpenChange,
}: ReasoningVisualizerProps) {
  // ── Auto-open/close logic (from ai-elements reasoning.tsx) ───────────
  // The original uses @radix-ui/react-use-controllable-state. We replicate
  // the same behavior with React state + useEffect.

  const resolvedDefault = defaultOpen ?? false;
  const isControlled = controlledOpen !== undefined;

  const [internalOpen, setInternalOpen] = useState(resolvedDefault);
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const setIsOpen = useCallback(
    (next: boolean) => {
      if (!isControlled) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [isControlled, onOpenChange],
  );

  // Track whether streaming ever happened (for auto-close).
  const hasEverStreamedRef = useRef(isStreaming);
  const [hasAutoClosed, setHasAutoClosed] = useState(false);

  // Duration timer (from ai-elements reasoning.tsx)
  const [duration, setDuration] = useState<number | undefined>(undefined);
  const startTimeRef = useRef<number | null>(null);

  useEffect(() => {
    if (isStreaming) {
      hasEverStreamedRef.current = true;
      if (startTimeRef.current === null) {
        startTimeRef.current = Date.now();
      }
    } else if (startTimeRef.current !== null) {
      setDuration(Math.ceil((Date.now() - startTimeRef.current) / MS_IN_S));
      startTimeRef.current = null;
    }
  }, [isStreaming]);

  // Auto-open when streaming starts (unless defaultOpen was explicitly false)
  useEffect(() => {
    if (isStreaming && !isOpen && defaultOpen !== false) {
      setIsOpen(true);
    }
  }, [isStreaming, isOpen, setIsOpen, defaultOpen]);

  // Auto-close after streaming ends (once only)
  useEffect(() => {
    if (hasEverStreamedRef.current && !isStreaming && isOpen && !hasAutoClosed) {
      const timer = setTimeout(() => {
        setIsOpen(false);
        setHasAutoClosed(true);
      }, AUTO_CLOSE_DELAY);
      return () => clearTimeout(timer);
    }
  }, [isStreaming, isOpen, setIsOpen, hasAutoClosed]);

  // Filter out model_text events (those go into `content`) for the step view
  const stepEvents = useMemo(
    () => events.filter((e) => e.kind !== "model_text"),
    [events],
  );

  // ── Trigger label (from ai-elements reasoning.tsx) ───────────────────

  const triggerLabel = useMemo(() => {
    if (isStreaming || duration === 0) {
      return <Shimmer>Thinking...</Shimmer>;
    }
    if (duration === undefined) {
      return <span>Thought for a few seconds</span>;
    }
    return <span>Thought for {duration} second{duration !== 1 ? "s" : ""}</span>;
  }, [isStreaming, duration]);

  // Don't render if there's no content and no events
  if (!content && stepEvents.length === 0 && !isStreaming) return null;

  return (
    <div className="mb-3">
      {/* ── Trigger (from ai-elements reasoning.tsx ReasoningTrigger) ──── */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex w-full items-center gap-2 text-sm transition-colors py-1"
        style={{ color: "var(--sov-text-muted)" }}
        aria-expanded={isOpen}
      >
        <I.insights width={14} height={14} style={{ color: "var(--sov-cyan-500)" }} />
        <span className="flex-1 text-left text-xs font-mono">
          {triggerLabel}
          {agent && (
            <span className="ml-2 text-[9px] uppercase tracking-wider" style={{ color: "var(--sov-amber-500)" }}>
              {agent}_agent
            </span>
          )}
          {phase && phase !== "done" && (
            <span className="ml-2 text-[9px] uppercase tracking-wider" style={{ color: "var(--sov-cyan-500)" }}>
              {phase}
            </span>
          )}
        </span>
        <motion.span
          animate={{ rotate: isOpen ? 180 : 0 }}
          transition={{ duration: 0.15 }}
          className="inline-block"
        >
          <I.chevronDown width={14} height={14} />
        </motion.span>
      </button>

      {/* ── Collapsible content ───────────────────────────────────────── */}
      {/* Uses framer-motion AnimatePresence instead of Radix Collapsible */}
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            key="reasoning-body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-2 space-y-2">
              {/* Step timeline (from ai-elements chain-of-thought.tsx ChainOfThoughtStep) */}
              {stepEvents.length > 0 && (
                <ol className="space-y-1 ml-1" role="list">
                  {stepEvents.map((ev, i) => {
                    const status: StepStatus =
                      ev.kind === "error" ? "active"
                      : isStreaming && i === stepEvents.length - 1 ? "active"
                      : "complete";

                    return (
                      <motion.li
                        key={`${ev.kind}-${i}-${ev.ts}`}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ duration: 0.18, delay: i * 0.03 }}
                        className="flex gap-2 text-xs"
                      >
                        {/* Dot + vertical connector (from chain-of-thought.tsx) */}
                        <div className="relative mt-0.5 flex-shrink-0">
                          <span className="text-xs">{KIND_ICON[ev.kind]}</span>
                          {i < stepEvents.length - 1 && (
                            <div
                              className="absolute top-5 bottom-0 left-1/2 -ml-px w-px"
                              style={{ background: "var(--sov-border-hairline)" }}
                            />
                          )}
                        </div>
                        {/* Body */}
                        <div className="flex-1 pb-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="text-[9px] font-bold uppercase tracking-wider px-1 py-0.5 rounded"
                              style={{
                                background: STEP_STATUS_COLOR[status] + "18",
                                color: STEP_STATUS_COLOR[status],
                                borderRadius: "var(--sov-radius)",
                              }}
                            >
                              {ev.kind.replace("_", " ")}
                            </span>
                            <span style={{ color: "var(--sov-text-secondary)" }}>
                              {ev.label}
                            </span>
                            {ev.duration_ms !== undefined && (
                              <span className="text-[9px]" style={{ color: "var(--sov-text-muted)" }}>
                                {ev.duration_ms}ms
                              </span>
                            )}
                            {status === "active" && isStreaming && (
                              <motion.span
                                className="w-1.5 h-1.5 rounded-full"
                                style={{ background: "var(--sov-cyan-500)" }}
                                animate={{ opacity: [1, 0.2, 1] }}
                                transition={{ repeat: Infinity, duration: 0.8 }}
                              />
                            )}
                          </div>
                        </div>
                      </motion.li>
                    );
                  })}
                </ol>
              )}

              {/* Reasoning text (from ai-elements reasoning.tsx ReasoningContent) */}
              {content && (
                <div
                  className="ml-4 pl-3 border-l-2 italic text-[11px] leading-relaxed whitespace-pre-wrap"
                  style={{
                    borderColor: "var(--sov-cyan-500)",
                    color: "var(--sov-text-muted)",
                  }}
                >
                  {content}
                  {isStreaming && (
                    <motion.span
                      animate={{ opacity: [1, 0, 1] }}
                      transition={{ repeat: Infinity, duration: 0.8 }}
                      className="ml-0.5 inline-block w-[6px] h-[12px] rounded-sm"
                      style={{ background: "var(--sov-amber-500)" }}
                    />
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});
