// AETHER — LivePlanTrail
//
// Claude-style "Worked through N steps" component, scaled up. While the
// Oracle is streaming an agentic turn this renders as a hero card that
// makes the engine's reasoning, agent routing, tool invocations, and
// approvals visible in real time. Once the stream is done it shrinks to
// a compact one-line summary that expands on click.
//
// The data contract is `ReasoningEvent[]` produced by the Oracle SSE
// handler in `views/Oracle.tsx`. Each event is typed (routing / agent /
// iteration / tool_start / tool_end / approval / decision / error /
// model_text) so this component can pick the right icon, colour, and
// layout per row — no string sniffing.

import { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import type { ReasoningEvent, ReasoningPhase } from "@/lib/conversations";

const GeminiSparkle = ({ className, size = 16, style }: { className?: string; size?: number; style?: React.CSSProperties }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    width={size}
    height={size}
    className={className}
    style={style}
  >
    <path d="M12 2c0 4.42-3.58 8-8 8 4.42 0 8 3.58 8 8 0-4.42 3.58-8 8-8-4.42 0-8-3.58-8-8z" />
    <path d="M19 17c0 2.21-1.79 4-4 4 2.21 0 4 1.79 4 4 0-2.21 1.79-4 4-4-2.21 0-4-1.79-4-4z" />
  </svg>
);

interface Props {
  events: ReasoningEvent[];
  phase?: ReasoningPhase;
  isThinking?: boolean;
  agent?: string;
  provider?: string;
  permissionMode?: "plan" | "auto" | "full_access";
  iterations?: number;
  activeTool?: string | null;
  latencyMs?: number;
  thoughts?: string;
}

const PHASE_LABEL: Record<ReasoningPhase, string> = {
  routing: "Routing",
  reading: "Reading",
  calling: "Calling",
  synthesizing: "Synthesising",
  done: "Done",
};

const PHASE_ORDER: ReasoningPhase[] = ["routing", "reading", "calling", "synthesizing"];

const EVENT_COPY: Record<ReasoningEvent["kind"], { dot: string; label: string }> = {
  routing:    { dot: "var(--status-info)",    label: "Routing"    },
  agent:      { dot: "var(--status-purple)",  label: "Agent"      },
  iteration:  { dot: "var(--status-info)",    label: "Iteration"  },
  tool_start: { dot: "var(--status-warning)", label: "Tool"       },
  tool_end:   { dot: "var(--status-success)", label: "Tool"       },
  model_text: { dot: "var(--text-tertiary)",  label: "Thought"    },
  approval:   { dot: "var(--status-warning)", label: "Approval"   },
  decision:   { dot: "var(--status-success)", label: "Decision"   },
  error:      { dot: "var(--status-error)",   label: "Error"      },
  memory:     { dot: "var(--sov-amber-500)",   label: "Memory"     },
};

export function LivePlanTrail({
  events,
  phase,
  isThinking,
  agent,
  provider,
  permissionMode,
  activeTool,
  latencyMs,
  thoughts,
}: Props) {
  const filteredEvents = useMemo(() => events.filter((e) => e.kind !== "model_text"), [events]);
  const toolCount = useMemo(() => events.filter((e) => e.kind === "tool_end").length, [events]);

  const [elapsedTime, setElapsedTime] = useState(0);
  useEffect(() => {
    if (!isThinking) return;
    const start = Date.now();
    const timer = setInterval(() => {
      setElapsedTime((Date.now() - start) / 1000);
    }, 100);
    return () => clearInterval(timer);
  }, [isThinking]);

  const [open, setOpen] = useState(Boolean(isThinking));
  const displayTime = isThinking ? elapsedTime : (latencyMs ? latencyMs / 1000 : Math.max(0.6, filteredEvents.length * 0.45));
  const titleText = isThinking ? `Thinking process… (${displayTime.toFixed(1)}s)` : `Thought process (${displayTime.toFixed(1)}s)`;

  if (!isThinking && filteredEvents.length === 0 && !thoughts) return null;

  const currentPhase = phase ?? (isThinking ? "routing" : "done");

  return (
    <div className={`live-plan ${isThinking ? "is-streaming" : "is-complete"}`}>
      <button
        type="button"
        className="live-plan-head"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="live-plan-icon flex items-center gap-1.5" aria-hidden>
          <svg
            className={`w-3.5 h-3.5 transition-transform duration-300 ${open ? "rotate-90" : ""}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
          </svg>
          <GeminiSparkle className={`gemini-sparkle-icon ${isThinking ? "gemini-sparkle-active" : ""}`} size={15} />
        </span>
        <span className="live-plan-summary">
          <span className="live-plan-title">
            {titleText}
          </span>
          <span className="live-plan-sub">
            {summarise({ provider, agent, toolCount, latencyMs, isThinking, activeTool })}
          </span>
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="live-plan-body"
          >
            {/* Phase strip — only relevant while streaming */}
            {isThinking && (
              <PhaseStrip phase={currentPhase} />
            )}

            {/* Context chips */}
            <div className="live-plan-chips">
              {agent && (
                <span className="live-plan-chip" data-tone="violet">
                  <I.agents width={10} height={10} />
                  {agent.toUpperCase()}_AGENT
                </span>
              )}
              {provider && (
                <span className="live-plan-chip" data-tone="sky">
                  <I.bolt width={10} height={10} />
                  {provider}
                </span>
              )}
              {permissionMode && (
                <span className="live-plan-chip" data-tone={permissionMode === "plan" ? "warn" : permissionMode === "full_access" ? "danger" : "ink"}>
                  <I.shield width={10} height={10} />
                  {permissionMode}
                </span>
              )}

              {!isThinking && latencyMs !== undefined && latencyMs > 0 && (
                <span className="live-plan-chip" data-tone="ink">
                  {latencyMs} ms
                </span>
              )}
              {!isThinking && toolCount > 0 && (
                <span className="live-plan-chip" data-tone="ink">
                  {toolCount} tool call{toolCount === 1 ? "" : "s"}
                </span>
              )}
            </div>

            {thoughts && (
              <div className="live-plan-thoughts mt-3 mb-4 text-[13px] leading-relaxed text-secondary border-l-2 border-[var(--accent-primary)] pl-3 italic">
                {thoughts}
              </div>
            )}

            {/* Reasoning trail */}
            <ol className="live-plan-trail" role="list">
              {filteredEvents.map((ev, i) => (
                <TrailRow key={`${ev.kind}-${i}-${ev.ts}`} ev={ev} index={i} />
              ))}
              {isThinking && (
                <li className="live-plan-row is-pending">
                  <span className="live-plan-row-dot" style={{ background: "var(--status-info)" }}>
                    <span className="live-plan-row-ping" />
                  </span>
                  <div className="live-plan-row-body">
                    <div className="live-plan-row-label">
                      {activeTool ? <>Executing <code>{activeTool}</code>…</> : "Thinking…"}
                    </div>
                  </div>
                </li>
              )}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ─── Phase strip ──────────────────────────────────────────────────────

function PhaseStrip({ phase }: { phase: ReasoningPhase }) {
  const activeIdx = PHASE_ORDER.indexOf(phase);
  return (
    <div className="live-plan-phases" role="status" aria-live="polite">
      {PHASE_ORDER.map((p, i) => {
        const state: "done" | "active" | "pending" =
          activeIdx < 0 ? "pending"
            : i < activeIdx ? "done"
              : i === activeIdx ? "active"
                : "pending";
        return (
          <div key={p} className={`live-plan-phase ${state}`}>
            <span className="live-plan-phase-dot" />
            <span className="live-plan-phase-label">{PHASE_LABEL[p]}</span>
            {i < PHASE_ORDER.length - 1 && <span className="live-plan-phase-bar" />}
          </div>
        );
      })}
    </div>
  );
}

// ─── Trail row ────────────────────────────────────────────────────────

function TrailRow({ ev, index: _index }: { ev: ReasoningEvent; index: number }) {
  const copy = EVENT_COPY[ev.kind];
  const args = useMemo(() => summariseArgs(ev.tool_args), [ev.tool_args]);
  const preview = useMemo(() => trimPreview(ev.tool_result_preview ?? ""), [ev.tool_result_preview]);
  const isToolEvent = ev.kind === "tool_start" || ev.kind === "tool_end";
  const [showResult, setShowResult] = useState(false);
  return (
    <motion.li
      initial={{ opacity: 0, x: -6 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      className={`live-plan-row kind-${ev.kind}`}
    >
      <span
        className="live-plan-row-dot"
        style={{ background: ev.kind === "tool_end" && ev.ok === false ? "var(--status-error)" : copy.dot }}
      />
      <div className="live-plan-row-body">
        <div className="live-plan-row-head">
          <span className="live-plan-row-tag">{copy.label}</span>
          <span className="live-plan-row-label">{ev.label}</span>
          {ev.duration_ms !== undefined && (
            <span className="live-plan-row-dur">{ev.duration_ms} ms</span>
          )}
        </div>
        {isToolEvent && (args || preview) && (
          <div className="live-plan-row-meta">
            {args && <code className="live-plan-row-args">{args}</code>}
            {preview && (
              <button
                type="button"
                className="live-plan-row-toggle"
                onClick={() => setShowResult((v) => !v)}
                aria-expanded={showResult}
              >
                {showResult ? "hide output" : "show output"}
              </button>
            )}
          </div>
        )}
        <AnimatePresence initial={false}>
          {showResult && preview && (
            <motion.pre
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="live-plan-row-result"
            >
              {preview}
            </motion.pre>
          )}
        </AnimatePresence>
      </div>
    </motion.li>
  );
}

// ─── helpers ──────────────────────────────────────────────────────────

function summarise({
  provider, agent, toolCount, latencyMs, isThinking, activeTool,
}: {
  provider?: string;
  agent?: string;
  toolCount: number;
  latencyMs?: number;
  isThinking?: boolean;
  activeTool?: string | null;
}): string {
  const bits: string[] = [];
  if (isThinking) {
    if (activeTool) bits.push(`executing ${activeTool}`);
    if (agent) bits.push(`${agent}_agent`);
    if (provider) bits.push(provider);
    if (toolCount > 0) bits.push(`${toolCount} tool${toolCount === 1 ? "" : "s"}`);
    return bits.join(" · ") || "engaging the sovereign neural engine";
  }
  if (provider) bits.push(provider);
  if (agent) bits.push(`${agent}_agent`);
  if (toolCount > 0) bits.push(`${toolCount} tool${toolCount === 1 ? "" : "s"}`);
  if (latencyMs) bits.push(`${latencyMs} ms`);
  return bits.join(" · ") || "single-shot answer";
}

function summariseArgs(args: unknown): string {
  if (!args || typeof args !== "object") return "";
  const a = args as Record<string, unknown>;
  const bits: string[] = [];
  for (const key of ["kind", "name", "namespace", "url", "query", "path", "verb", "cmd", "host"]) {
    const v = a[key];
    if (typeof v === "string" && v) bits.push(`${key}=${v.length > 48 ? `${v.slice(0, 45)}…` : v}`);
    else if (typeof v === "number") bits.push(`${key}=${v}`);
  }
  if (a.dry_run === true)  bits.push("dry-run");
  if (a.dry_run === false) bits.push("apply");
  if (typeof a.replicas === "number") bits.push(`replicas=${a.replicas}`);
  if (typeof a.limit    === "number") bits.push(`limit=${a.limit}`);
  return bits.slice(0, 6).join(" · ");
}

function trimPreview(raw: string): string {
  if (!raw) return "";
  const trimmed = raw.length > 800 ? `${raw.slice(0, 800)}\n…(truncated)` : raw;
  return trimmed;
}
