// AETHER v4 — AssistantMessage (Claude-style inline rendering).
//
// One assistant turn renders as a single column:
//   1. Optional inline execution block ("Worked for Ns · N steps") —
//      collapsible, mirrors Claude's tool-use accordion. Each tool is a
//      compact row with a status dot and the result preview.
//   2. The natural-language answer (markdown).
//   3. Inline artifact cards for any reusable YAML / shell / markdown the
//      tool calls produced — copy / download per card.
//   4. Footer: confidence ring, wisdom quote (if any), speak button.

import { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { I } from "@/lib/icons";
import { Ring } from "@/components/Ring";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { LivePlanTrail } from "@/components/LivePlanTrail";
import { springs } from "@/lib/springs";
import { useStreamedText } from "@/lib/useStreamedText";
import type { ConversationMessage, ReasoningEvent } from "@/lib/conversations";

interface Props {
  msg: ConversationMessage;
  speaking: boolean;
  onSpeak: (id: string, text: string) => void;
  onStop: () => void;
  personaName: string;
}

export function AssistantMessage({ msg, speaking, onSpeak, onStop, personaName }: Props) {
  const toolCalls = msg.tool_calls ?? [];
  const artifacts = useMemo(() => extractArtifacts(toolCalls), [toolCalls]);
  const [executionOpen, setExecutionOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(null);

  const parsedContent = useMemo(() => {
    let rawText = msg.text.replace(/\[EMOTION:\s*(warm|cheerful|empathetic|serious|urgent)\]/i, "").trim();
    let thoughts = "";
    let answer = rawText;
    let isThinkingComplete = false;

    const thinkStartIdx = rawText.indexOf("<think>");
    if (thinkStartIdx !== -1) {
      const thinkEndIdx = rawText.indexOf("</think>");
      if (thinkEndIdx !== -1) {
        thoughts = rawText.substring(thinkStartIdx + 7, thinkEndIdx).trim();
        answer = rawText.substring(thinkEndIdx + 8).trim();
        isThinkingComplete = true;
      } else {
        thoughts = rawText.substring(thinkStartIdx + 7).trim();
        answer = "";
        isThinkingComplete = false;
      }
    }
    return { thoughts, answer, isThinkingComplete };
  }, [msg.text]);

  const cleanText = parsedContent.answer;

  // Typewriter reveal for fresh messages (Claude pattern). Once a
  // message is older than 6s (loaded from history / sidebar switch) the
  // hook skips the stream and shows the full text immediately.
  const isStreaming = msg.is_thinking;
  const { visible, done } = useStreamedText(cleanText, isStreaming ? 0 : msg.ts);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Auto-scroll the closest scrollable ancestor while we're streaming
  // so the typewriter never disappears below the viewport. Bails the
  // moment the user manually scrolls up (≥ 80 px from the bottom).
  useEffect(() => {
    if (done && !isStreaming) return;
    const el = bodyRef.current;
    if (!el) return;
    const scroller = findScrollableParent(el);
    if (!scroller) return;
    const distFromBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    if (distFromBottom > 80) return; // operator scrolled up — don't fight them
    scroller.scrollTo({ top: scroller.scrollHeight, behavior: "instant" as ScrollBehavior });
  }, [visible, done, isStreaming]);

  const copyAll = async () => {
    try {
      await navigator.clipboard.writeText(cleanText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* ignore */ }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={springs.smooth}
      className="msg msg-assistant"
    >
      <div className="msg-avatar" aria-hidden>
        <motion.span
          className="msg-avatar-glow"
          animate={{ scale: [1, 1.06, 1], opacity: [0.55, 1, 0.55] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
        />
        <I.oracle width={16} height={16} />
      </div>

      <div ref={bodyRef} className="msg-body">
        <div className="msg-meta">
          <span className="msg-author">{personaName}</span>
          {msg.provider && <span className="chip text-[10px]">{msg.provider}</span>}
          {msg.confidence !== undefined && (
            <span className="msg-confidence">
              <Ring value={msg.confidence} stroke="var(--accent-primary)" size={14} thickness={2.5} label=" " glow={false} />
              <span>{(msg.confidence * 100).toFixed(0)}%</span>
            </span>
          )}
        </div>

        {/* Live agentic plan trail — hero card while streaming, collapses
            to a compact "Worked through N steps" summary after final. */}
        <LivePlanTrail
          events={msg.reasoning ?? legacyToReasoningEvents(msg.thoughts ?? [], msg.tool_calls ?? [])}
          phase={msg.phase}
          isThinking={Boolean(isStreaming)}
          agent={msg.agent}
          provider={msg.provider}
          permissionMode={msg.permission_mode}
          iterations={msg.iterations}
          activeTool={msg.active_tool}
          latencyMs={msg.latency_ms}
        />

        {/* Legacy inline execution block — still useful for re-opened
            threads whose stored tool_calls predate the structured
            reasoning trail. Hidden once LivePlanTrail has events. */}
        {toolCalls.length > 0 && !msg.reasoning && (
          <ExecutionBlock
            calls={toolCalls}
            open={executionOpen}
            onToggle={() => setExecutionOpen((v) => !v)}
          />
        )}

        {/* Deep Thinking Block (Dify-style) */}
        {parsedContent.thoughts && (
          <DifyThinkBlock
            thoughts={parsedContent.thoughts}
            isComplete={parsedContent.isThinkingComplete}
            startTimeMs={msg.ts}
          />
        )}

        {/* Answer text — premium markdown with typewriter reveal */}
        {cleanText && (
          <div className="msg-text" data-streaming={isStreaming || !done || undefined}>
            <MarkdownRenderer content={isStreaming ? cleanText : (visible || (done ? cleanText : ""))} />
            {(isStreaming || !done) && <span className="msg-caret" aria-hidden />}
          </div>
        )}

        {/* Inline artifact cards — held back until streaming finishes
            so they don't fight the typewriter for attention */}
        {done && artifacts.length > 0 && (
          <div className="msg-artifacts">
            {artifacts.map((a) => <InlineArtifact key={a.id} artifact={a} />)}
          </div>
        )}

        {/* The legacy `msg.command` field carried the serialised list of
            tool calls (kubectl_list({...}), etc.) used for debugging. The
            same information now lives inside the collapsible ExecutionBlock
            above, so we deliberately do NOT render `msg.command` here — it
            would just be a duplicate code dump in the visible chat. The
            data remains in storage for export / replay tooling. */}

        {/* Claude-style meta-footer — replaces the old yellow callout.
            Renders execution telemetry (tool-use loop summary) as a
            calm, mono caption underneath the answer. */}
        {done && msg.wisdom && (
          <div className="msg-meta-foot" role="note" aria-label="Run summary">
            <I.bolt width={10} height={10} />
            <span>{msg.wisdom}</span>
          </div>
        )}

        {/* Footer actions — hover-reveal, Claude / ChatGPT pattern */}
        {done && (
          <div className="msg-foot" aria-label="Message actions">
            <button type="button" onClick={copyAll} data-active={copied || undefined} title="Copy message">
              <I.copy width={11} height={11} />
              {copied ? "Copied" : "Copy"}
            </button>
            <button type="button" onClick={() => (speaking ? onStop() : onSpeak(msg.id, cleanText))} title={speaking ? "Stop speaking" : "Read aloud"}>
              {speaking ? <I.volumeOff width={11} height={11} /> : <I.volume width={11} height={11} />}
              {speaking ? "Stop" : "Speak"}
            </button>
            <button
              type="button"
              data-tone="ok"
              data-active={vote === "up" || undefined}
              onClick={() => setVote((v) => v === "up" ? null : "up")}
              title="Helpful"
              aria-label="Mark as helpful"
            >
              <I.bolt width={11} height={11} />
            </button>
            <button
              type="button"
              data-tone="err"
              data-active={vote === "down" || undefined}
              onClick={() => setVote((v) => v === "down" ? null : "down")}
              title="Not helpful"
              aria-label="Mark as not helpful"
            >
              <I.close width={11} height={11} />
            </button>
          </div>
        )}
      </div>
    </motion.div>
  );
}

// ─── Inline execution block (collapsible) ─────────────────────────────

function ExecutionBlock({
  calls, open, onToggle,
}: {
  calls: NonNullable<ConversationMessage["tool_calls"]>;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="exec-block">
      <button className="exec-head" onClick={onToggle} aria-expanded={open}>
        <span className="exec-icon" aria-hidden>
          <I.bolt width={11} height={11} />
        </span>
        <span className="exec-summary">
          <span className="exec-summary-strong">Worked through {calls.length} step{calls.length === 1 ? "" : "s"}</span>
          <span className="exec-summary-tools">{summarizeTools(calls)}</span>
        </span>
        <motion.span
          className="exec-chev"
          animate={{ rotate: open ? 90 : 0 }}
          transition={springs.snappy}
          aria-hidden
        >▸</motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol
            key="steps"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="exec-steps"
          >
            {calls.map((call, i) => {
              const status = statusFromPreview(call.result_preview);
              return (
                <li key={i} className="exec-step">
                  <div className="exec-step-head">
                    <span className={`exec-step-dot ${status}`} />
                    <span className="exec-step-name">{call.name}</span>
                    <span className="exec-step-args">{summarizeArgs(call.arguments)}</span>
                  </div>
                  <pre className={`exec-step-result ${status}`}>{call.result_preview || "(no output)"}</pre>
                </li>
              );
            })}
          </motion.ol>
        )}
      </AnimatePresence>
    </div>
  );
}

function summarizeTools(calls: NonNullable<ConversationMessage["tool_calls"]>): string {
  const names = calls.map((c) => c.name);
  const unique: string[] = [];
  for (const n of names) if (!unique.includes(n)) unique.push(n);
  return unique.slice(0, 4).join(" · ") + (unique.length > 4 ? ` · +${unique.length - 4}` : "");
}

function summarizeArgs(args: unknown): string {
  const a = (args ?? {}) as Record<string, unknown>;
  const bits: string[] = [];
  if (typeof a.kind === "string") bits.push(String(a.kind));
  if (typeof a.name === "string") bits.push(String(a.name));
  if (typeof a.namespace === "string") bits.push(`ns=${a.namespace}`);
  if (typeof a.replicas === "number") bits.push(`replicas=${a.replicas}`);
  if (a.dry_run === true) bits.push("dry-run");
  if (a.dry_run === false) bits.push("apply");
  return bits.join(" · ");
}

function statusFromPreview(preview: string): "ok" | "warn" | "err" {
  if (/^\s*\{\s*"error/i.test(preview)) return "err";
  if (/"ok"\s*:\s*false/i.test(preview)) return "err";
  if (/warning|truncated/i.test(preview)) return "warn";
  return "ok";
}

// ─── Inline artifact card ──────────────────────────────────────────────

interface InlineArtifactT {
  id: string;
  kind: "yaml" | "json" | "shell" | "markdown" | "text";
  title: string;
  body: string;
  language: string;
  source: string;
}

function InlineArtifact({ artifact }: { artifact: InlineArtifactT }) {
  const [copied, setCopied] = useState(false);
  const [open, setOpen] = useState(true);
  const onCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.body);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch { /* ignore */ }
  };
  const onDownload = () => {
    const ext = artifact.kind === "yaml" ? "yaml" : artifact.kind === "json" ? "json" : artifact.kind === "shell" ? "sh" : artifact.kind === "markdown" ? "md" : "txt";
    const blob = new Blob([artifact.body], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `${slug(artifact.title)}.${ext}`;
    document.body.appendChild(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
  };
  return (
    <motion.article
      initial={{ opacity: 0, y: 8, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={springs.smooth}
      className="artifact-card"
    >
      <header className="artifact-card-head">
        <button
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-2 min-w-0 text-left"
          style={{ background: "transparent", border: 0 }}
        >
          <span className={`artifact-kind ${artifact.kind}`}>{artifact.kind.toUpperCase()}</span>
          <div className="min-w-0">
            <div className="artifact-title">{artifact.title}</div>
            <div className="artifact-source">from {artifact.source}</div>
          </div>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          <button className="btn btn-sm btn-ghost" onClick={onCopy}>
            <I.copy width={11} height={11} /> {copied ? "Copied" : "Copy"}
          </button>
          <button className="btn btn-sm btn-ghost" onClick={onDownload}>
            <I.attach width={11} height={11} /> Save
          </button>
        </div>
      </header>
      <AnimatePresence initial={false}>
        {open && (
          <motion.pre
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="artifact-body"
          >
            <code data-lang={artifact.language}>{artifact.body}</code>
          </motion.pre>
        )}
      </AnimatePresence>
    </motion.article>
  );
}

function extractArtifacts(calls: NonNullable<ConversationMessage["tool_calls"]>): InlineArtifactT[] {
  const out: InlineArtifactT[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < calls.length; i++) {
    const call = calls[i]!;
    let parsed: unknown;
    try { parsed = JSON.parse(call.result_preview); } catch { continue; }
    const drained = drainArtifactsFromObject(parsed, call.name, i);
    for (const a of drained) {
      const key = `${a.kind}|${a.body.slice(0, 80)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(a);
    }
  }
  return out;
}

function drainArtifactsFromObject(obj: unknown, source: string, idx: number): InlineArtifactT[] {
  if (!obj || typeof obj !== "object") return [];
  const o = obj as Record<string, unknown>;
  const arts: InlineArtifactT[] = [];
  const yamlFields = ["manifest_yaml", "manifest", "yaml", "suggested_template", "patch_yaml", "spec_yaml"];
  for (const f of yamlFields) {
    if (typeof o[f] === "string" && (o[f] as string).trim().length > 16) {
      arts.push({
        id: `${source}-${idx}-${f}`,
        kind: "yaml",
        title: friendlyTitle(f, o),
        source,
        body: o[f] as string,
        language: "yaml",
      });
    }
  }
  if (typeof o.command === "string" && (o.command as string).trim()) {
    arts.push({
      id: `${source}-${idx}-cmd`,
      kind: "shell",
      title: "Suggested command",
      source,
      body: o.command as string,
      language: "shell",
    });
  }
  if (Array.isArray(o.commands)) {
    const body = (o.commands as unknown[]).filter((c) => typeof c === "string").join("\n");
    if (body.trim()) {
      arts.push({
        id: `${source}-${idx}-cmds`,
        kind: "shell",
        title: "Suggested commands",
        source,
        body,
        language: "shell",
      });
    }
  }
  const docFields: Array<[string, string]> = [["readme", "README"], ["runbook", "RUNBOOK"], ["rendered_markdown", "Rendered Markdown"], ["doc", "Document"]];
  for (const [f, title] of docFields) {
    if (typeof o[f] === "string" && (o[f] as string).trim().length > 24) {
      arts.push({
        id: `${source}-${idx}-${f}`,
        kind: "markdown",
        title,
        source,
        body: o[f] as string,
        language: "markdown",
      });
    }
  }
  if (typeof o.patch === "string" && (o.patch as string).trim().length > 16) {
    arts.push({
      id: `${source}-${idx}-patch`,
      kind: looksLikeYaml(o.patch as string) ? "yaml" : "text",
      title: "Strategic-merge patch",
      source,
      body: o.patch as string,
      language: "yaml",
    });
  }
  return arts;
}

function friendlyTitle(field: string, o: Record<string, unknown>): string {
  if (typeof o.kind === "string" && typeof o.apiVersion === "string") {
    return `${o.kind} (${o.apiVersion})`;
  }
  if (field === "suggested_template") return "SNE-compliant template";
  if (field === "manifest_yaml") return "Kubernetes manifest";
  return field.replace(/_/g, " ");
}

function looksLikeYaml(s: string): boolean {
  return /^\s*(apiVersion|kind|metadata)\s*:/m.test(s);
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "artifact";
}

/** Walk up the DOM until we find an element that scrolls. Returns null
 *  if we hit the body without finding one — caller should bail. */
function findScrollableParent(el: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null = el.parentElement;
  while (cur && cur !== document.body) {
    const style = window.getComputedStyle(cur);
    const overflowY = style.overflowY;
    const canScroll = (overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay") && cur.scrollHeight > cur.clientHeight + 1;
    if (canScroll) return cur;
    cur = cur.parentElement;
  }
  return null;
}

/** Synthesise structured reasoning events from a legacy persisted
 *  message that only has `thoughts: string[]` + `tool_calls`. Lets older
 *  threads still render through the new LivePlanTrail. */
function legacyToReasoningEvents(
  thoughts: string[],
  calls: NonNullable<ConversationMessage["tool_calls"]>,
): ReasoningEvent[] {
  if (thoughts.length === 0 && calls.length === 0) return [];
  const events: ReasoningEvent[] = thoughts.map((t, i) => ({
    ts: i,
    kind: /agent/i.test(t) ? "agent"
      : /iteration/i.test(t) ? "iteration"
        : /invoking/i.test(t) ? "tool_start"
          : /returned|completed|failed/i.test(t) ? "tool_end"
            : /approval/i.test(t) ? "approval"
              : "decision",
    label: t,
  }));
  for (const c of calls) {
    if (!events.some((e) => e.tool_name === c.name && e.kind === "tool_end")) {
      events.push({
        ts: events.length,
        kind: "tool_end",
        label: `${c.name} completed`,
        tool_name: c.name,
        tool_args: c.arguments,
        tool_result_preview: c.result_preview,
        ok: true,
      });
    }
  }
  return events;
}

function DifyThinkBlock({
  thoughts,
  isComplete,
  startTimeMs,
}: {
  thoughts: string;
  isComplete: boolean;
  startTimeMs: number;
}) {
  const [elapsedTime, setElapsedTime] = useState(0);
  const timerRef = useRef<any>(null);

  useEffect(() => {
    if (isComplete) {
      if (timerRef.current) clearInterval(timerRef.current);
      return;
    }

    const start = startTimeMs || Date.now();
    timerRef.current = setInterval(() => {
      setElapsedTime((Date.now() - start) / 1000);
    }, 100);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isComplete, startTimeMs]);

  useEffect(() => {
    if (isComplete && elapsedTime === 0) {
      setElapsedTime(Math.max(1.5, Math.min(30, thoughts.length / 90)));
    }
  }, [isComplete, thoughts]);

  const [open, setOpen] = useState(true);

  return (
    <details
      className="dify-think-block group"
      open={open}
      onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}
    >
      <summary>
        <svg
          className={`w-3.5 h-3.5 transition-transform duration-300 ${open ? "rotate-90" : ""}`}
          fill="none"
          stroke="currentColor"
          viewBox="0 0 24 24"
        >
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M9 5l7 7-7 7" />
        </svg>
        <span>
          {isComplete
            ? `Thought deeply (${elapsedTime.toFixed(1)}s)`
            : `Thinking... (${elapsedTime.toFixed(1)}s)`}
        </span>
      </summary>
      <div className="dify-think-block-content">
        {thoughts}
      </div>
    </details>
  );
}
