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
import { motion } from "framer-motion";
import { I } from "@/lib/icons";
import { Ring } from "@/components/Ring";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";
import { springs } from "@/lib/springs";
import { useStreamedText } from "@/lib/useStreamedText";
import { useConversations } from "@/lib/conversations";
import type { ConversationMessage, InlineArtifact } from "@/lib/conversations";
import { LivePlanTrail } from "@/components/LivePlanTrail";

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
  const [copied, setCopied] = useState(false);
  const [vote, setVote] = useState<"up" | "down" | null>(null);

  const activeArtifact = useConversations((s) => s.activeArtifact);
  const setActiveArtifact = useConversations((s) => s.setActiveArtifact);

  // Auto-open new artifacts when the ReAct agent finishes execution
  useEffect(() => {
    if (!msg.is_thinking && artifacts.length > 0 && !activeArtifact) {
      // Find the last completed artifact
      setActiveArtifact(artifacts[0] ?? null);
    }
  }, [msg.is_thinking, artifacts, activeArtifact, setActiveArtifact]);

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
    // Strip any backend tool-execution artifacts the model may have echoed
    // back into its answer text. These belong inside the collapsible
    // LivePlanTrail, never in the user-facing prose.
    answer = sanitizeAnswerText(answer);
    thoughts = sanitizeAnswerText(thoughts);
    return { thoughts, answer, isThinkingComplete };
  }, [msg.text]);

  const cleanText = parsedContent.answer;

  // Typewriter reveal for fresh messages (Claude pattern). Once a
  // message is older than 6s (loaded from history / sidebar switch) the
  // hook skips the stream and shows the full text immediately.
  const isStreaming = msg.is_thinking;
  const { visible, done } = useStreamedText(cleanText, isStreaming ? 0 : msg.ts, { rate: 16 });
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
          <span
            className="msg-author"
            style={{ color: "var(--sov-terracotta-500)", fontFamily: "var(--font-sovereign-mono)", fontSize: 9, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" }}
          >
            {personaName}
          </span>
          {msg.provider && <span className="chip text-[10px]">{msg.provider}</span>}
          {msg.confidence !== undefined && (
            <span className="msg-confidence">
              <Ring value={msg.confidence} stroke="var(--accent-primary)" size={14} thickness={2.5} label=" " glow={false} />
              <span>{(msg.confidence * 100).toFixed(0)}%</span>
            </span>
          )}
        </div>

        {/* Collapsible Gemini-style deep-thinking and live operational step-by-step progress trail */}
        <LivePlanTrail
          events={msg.reasoning ?? []}
          phase={msg.phase}
          isThinking={msg.is_thinking}
          agent={msg.agent}
          provider={msg.provider}
          permissionMode={msg.permission_mode}
          iterations={msg.iterations}
          activeTool={msg.active_tool}
          latencyMs={msg.latency_ms}
          thoughts={parsedContent.thoughts}
        />

        {/* Answer text — premium markdown with typewriter reveal */}
        {cleanText && (
          <div className="msg-text" data-streaming={isStreaming || !done || undefined} aria-live={isStreaming ? "polite" : undefined} aria-atomic={isStreaming ? "false" : undefined}>
            <MarkdownRenderer content={isStreaming ? cleanText : (visible || (done ? cleanText : ""))} />
            {(isStreaming || !done) && <span className="msg-caret" aria-hidden />}
          </div>
        )}

        {/* Inline artifact cards — held back until streaming finishes
            so they don't fight the typewriter for attention */}
        {done && artifacts.length > 0 && (
          <div className="msg-artifacts">
            {artifacts.map((a) => <InlineArtifactCard key={a.id} artifact={a} />)}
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
        {/* Telemetry wisdom footer removed for pure Gemini style */}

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

// ─── Inline artifact card ──────────────────────────────────────────────

function InlineArtifactCard({ artifact }: { artifact: InlineArtifact }) {
  const setActiveArtifact = useConversations((s) => s.setActiveArtifact);

  const langBadge = artifact.kind === "yaml" ? "YAML"
    : artifact.kind === "json" ? "JSON"
    : artifact.kind === "shell" ? "SH"
    : artifact.kind === "markdown" ? "MD"
    : "TXT";

  const onDownload = (e: React.MouseEvent) => {
    e.stopPropagation();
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
      className="claude-inline-artifact"
      onClick={() => setActiveArtifact(artifact)}
    >
      {/* File icon */}
      <div className="claude-inline-artifact-icon">
        <I.docs width={18} height={18} />
      </div>

      {/* Title + language badge */}
      <div className="claude-inline-artifact-info">
        <span className="claude-inline-artifact-name">{artifact.title}</span>
        <span className="claude-inline-artifact-lang">{langBadge}</span>
      </div>

      {/* Download button */}
      <button className="claude-inline-artifact-dl" onClick={onDownload}>
        Download
      </button>
    </motion.article>
  );
}

// ─── Backend-leak sanitizer ────────────────────────────────────────────
//
// Defensive cleanup: when a small / local model echoes the tool-call ledger,
// the FRESH_WEB_CONTEXT block, or raw web_search JSON back into its answer,
// we strip those out so the user only ever sees the synthesized answer.
// Tool execution is shown ONLY inside the collapsible LivePlanTrail.

function sanitizeAnswerText(text: string): string {
  if (!text) return text;
  let out = text;

  // 1. Drop any [FRESH_WEB_CONTEXT ...] / [WEB_CONTEXT ...] block the
  //    model may have repeated. The block extends until a blank line or
  //    end-of-text.
  out = out.replace(
    /\[\s*(FRESH_WEB_CONTEXT|WEB_CONTEXT|TOOL_LEDGER|TOOL_RESULTS?|EVIDENCE)\b[^\]]*\][\s\S]*?(?=\n\s*\n|$)/gi,
    "",
  );

  // 2. Drop standalone tool-call call-form lines like:
  //      WEB_SEARCH(provider="ddg", query="...", count=5, results=[...])
  //      tool_call: web_search { ... }
  //      tool_result: { ... }
  out = out.replace(
    /^\s*(WEB_SEARCH|FETCH_URL|TOOL_CALL|TOOL_RESULT|tool_call|tool_result)\b[^\n]{0,4000}/gim,
    "",
  );

  // 3. Drop fenced ```json / ```tool / ```yaml blocks that ARE just a
  //    web_search / fetch_url / generic tool dump (have provider+query or
  //    tool+arguments+result keys). Real code blocks the user asked for
  //    are preserved.
  out = out.replace(/```(?:json|tool|yaml|toolcall|tool_call)?\s*([\s\S]*?)```/gi, (match, body) => {
    const b = String(body);
    const looksLikeToolDump =
      /\b(provider|query|results|tool|arguments|result_preview)\s*[:=]/i.test(b) &&
      (/\bweb_search\b|\bfetch_url\b|\bplatform_query\b|\bddg\b|\btavily\b|\bduckduckgo\b/i.test(b) ||
       /^\s*[{\[]/m.test(b));
    return looksLikeToolDump ? "" : match;
  });

  // 4. Drop bare JSON tool blobs at the start of a line:
  //      {"tool":"web_search","arguments":{...},"result":"..."}
  //      {"provider":"ddg","query":"...","count":5,"results":[...]}
  out = out.replace(
    /^\s*\{\s*"(?:tool|provider|tool_name|tool_call|name|ok)"\s*:[^\n]{0,8000}\}\s*$/gim,
    "",
  );

  // 5. Drop "Step N: tool=web_search args=... -> ..." ledger lines from
  //    the SmartMemoryManager.build_tool_ledger output if echoed.
  out = out.replace(/^\s*-?\s*Step\s+\d+:\s*tool=\S+[^\n]*$/gim, "");
  out = out.replace(/^\s*Tool Execution History:\s*$/gim, "");

  // 6. Collapse runs of blank lines created by the deletions.
  out = out.replace(/\n{3,}/g, "\n\n").trim();

  return out;
}

function extractArtifacts(calls: NonNullable<ConversationMessage["tool_calls"]>): InlineArtifact[] {
  const out: InlineArtifact[] = [];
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

function drainArtifactsFromObject(obj: unknown, source: string, idx: number): InlineArtifact[] {
  if (!obj || typeof obj !== "object") return [];
  const o = obj as Record<string, unknown>;
  const arts: InlineArtifact[] = [];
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




