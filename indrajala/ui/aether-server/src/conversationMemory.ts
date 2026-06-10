/* ───────────────────────────────────────────────────────────────────────────
 * Conversation Memory — the learning loop (ChatGPT/Claude-memory class).
 * ───────────────────────────────────────────────────────────────────────────
 * The orchestrator already RECALLS memory (nm.recall / recallReflexions) before
 * responding, but nothing FED conversation turns INTO memory — so it could
 * never remember what you told it. This closes that loop: it extracts salient,
 * durable facts from each user turn (preferences, infra details, explicit
 * "remember this") and writes them to the MemCube so future sessions recall them.
 *
 * Deliberately conservative: only DURABLE facts are stored, not transient
 * questions ("how many pods right now?"), so the memory stays high-signal.
 * ─────────────────────────────────────────────────────────────────────────── */

import { getNeuralMemory } from "./neuralMemory.js";

// Signals that a sentence states a durable fact/preference worth remembering.
const FACT_SIGNALS = [
  /\b(remember|note that|keep in mind|for future|always|never|by default|going forward)\b/i,
  /\b(i|we|my|our)\s+(prefer|like|want|use|run|deploy|have|own|manage|need|require|don'?t)\b/i,
  /\bmy\s+(cluster|app|service|stack|team|company|project|environment|namespace|registry|domain|setup)\b/i,
  /\b(is|are|=)\s+(named|called|configured|located|set to)\b/i,
  /\b(we're|i'm|we are|i am)\s+(on|using|running|building|migrating)\b/i,
];

// Transient question forms we should NOT memorize.
const TRANSIENT = /^\s*(how many|what is the current|right now|list|show|get|status of|is the|are there|what time|today)\b/i;

/** Extract durable fact sentences from a user message (0..N). */
export function extractDurableFacts(message: string): Array<{ text: string; importance: number }> {
  const out: Array<{ text: string; importance: number }> = [];
  if (!message || message.length < 8) return out;
  // Split into sentences/clauses.
  const sentences = message.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length >= 8 && s.length <= 280);
  for (const s of sentences) {
    if (TRANSIENT.test(s)) continue;
    let importance = 0;
    for (const re of FACT_SIGNALS) if (re.test(s)) importance += 0.25;
    // Explicit "remember" is the strongest signal.
    if (/\bremember\b/i.test(s)) importance += 0.4;
    if (importance >= 0.25) out.push({ text: s, importance: Math.min(0.95, 0.5 + importance) });
  }
  return out;
}

/** Learn from a user turn — store durable facts into long-term memory.
 *  Best-effort + async; never blocks the response. */
export async function learnFromUserTurn(message: string, sessionId?: string): Promise<number> {
  try {
    const facts = extractDurableFacts(message);
    if (facts.length === 0) return 0;
    const nm = getNeuralMemory();
    for (const f of facts) {
      await nm.write({
        content: f.text,
        tier: "plaintext",
        provenance: `conversation${sessionId ? `:${sessionId}` : ""}`,
        importance: f.importance,
        tags: ["user-fact", "conversation"],
        metadata: { source: "chat", ts: Date.now() },
      });
    }
    return facts.length;
  } catch {
    return 0; // memory is best-effort
  }
}
