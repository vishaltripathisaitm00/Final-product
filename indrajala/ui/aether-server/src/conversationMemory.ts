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

// ── Triple extraction → graphiti temporal KG ────────────────────────────────
// Pulls subject-predicate-object relations out of natural-language infra facts
// so they build a LIVING bitemporal graph of the operator's environment in
// BrainCore's TemporalKnowledgeGraph (the graphiti port). Future contradictions
// (e.g. "node-3 no longer runs X") can then be queried across time.
const TRIPLE_PATTERNS: Array<{ re: RegExp; map: (m: RegExpMatchArray) => [string, string, string] | null }> = [
  { re: /\b([\w][\w.\-/]*)\s+(runs?|hosts?|serves?|executes?)\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!, m[2]!.toLowerCase().replace(/s$/, ""), m[3]!] },
  { re: /\b([\w][\w.\-/]*)\s+depends?\s+on\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!, "depends_on", m[2]!] },
  { re: /\b(we|i|my\s+[\w-]+|[\w][\w.\-/]*)\s+uses?\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!.toLowerCase().replace(/\s+/g, "_"), "uses", m[2]!] },
  { re: /\bmy\s+([\w-]+)\s+(?:is\s+)?(?:named|called)\s+([\w][\w.\-/]*)/i, map: (m) => [`my_${m[1]!}`, "named", m[2]!] },
  { re: /\b([\w][\w.\-/]*)\s+(?:is\s+)?(?:in|on)\s+(?:the\s+)?namespace\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!, "in_namespace", m[2]!] },
  { re: /\b(we|i)\s+deploys?\s+(?:with|using|via)\s+([\w][\w.\-/]*)/i, map: (m) => ["we", "deploys_with", m[2]!] },
  { re: /\b([\w][\w.\-/]*)\s+connects?\s+to\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!, "connects_to", m[2]!] },
  { re: /\b([\w][\w.\-/]*)\s+(?:is\s+)?(?:our|the)\s+(primary|main|backup|standby)\s+([\w][\w.\-/]*)/i, map: (m) => [m[1]!, `is_${m[2]!.toLowerCase()}`, m[3]!] },
];
const TRIPLE_STOP = new Set(["the", "a", "an", "it", "is", "are", "was", "this", "that", "and", "or", "to", "of", "in", "on", "for", "with", "we", "i", "my", "our", "you"]);

export function extractTriples(message: string): Array<[string, string, string]> {
  const out: Array<[string, string, string]> = [];
  const seen = new Set<string>();
  for (const s of message.split(/(?<=[.!?])\s+|\n+|,\s+and\s+/)) {
    for (const p of TRIPLE_PATTERNS) {
      const m = s.match(p.re);
      if (!m) continue;
      const t = p.map(m);
      if (!t) continue;
      const strip = (x: string) => x.replace(/[.,;:!?)]+$/, "").replace(/^[("']+/, "");
      const [subj, pred, obj] = [strip(t[0]), t[1], strip(t[2])];
      // Reject pure stopword subjects/objects (avoids "the depends_on the").
      if (TRIPLE_STOP.has(subj.toLowerCase()) || TRIPLE_STOP.has(obj.toLowerCase()) || subj.length < 2 || obj.length < 2) continue;
      const key = `${subj}|${pred}|${obj}`.toLowerCase();
      if (!seen.has(key)) { seen.add(key); out.push([subj, pred, obj]); }
    }
  }
  return out.slice(0, 8);
}

/** Feed extracted triples into BrainCore's graphiti temporal KG (best-effort). */
async function feedGraphiti(triples: Array<[string, string, string]>, sessionId?: string): Promise<number> {
  if (triples.length === 0) return 0;
  const base = process.env.BRAINCORE_URL || "http://127.0.0.1:8000";
  let ok = 0;
  await Promise.all(triples.map(async ([subject, predicate, object]) => {
    try {
      const r = await fetch(`${base}/api/v1/v2/neural/facts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subject, predicate, object, confidence: 0.85, source: `chat${sessionId ? `:${sessionId}` : ""}` }),
        signal: AbortSignal.timeout(4000),
      });
      if (r.ok) ok++;
    } catch { /* BrainCore optional / offline */ }
  }));
  return ok;
}

// Candidate entities to recall facts about (hostnames, services, k8s names…).
function entitiesIn(prompt: string): string[] {
  const toks = (prompt.match(/\b[a-zA-Z][\w.\-/]{2,40}\b/g) || [])
    .filter((t) => !TRIPLE_STOP.has(t.toLowerCase()) && /[a-z]/i.test(t) && /[-_0-9.]|[A-Z].*[A-Z]/.test(t) === false ? false : true);
  // Prefer tokens that look like identifiers (have a digit, dash, dot, or are 4+ chars).
  return [...new Set((prompt.match(/\b[a-zA-Z][\w.\-/]{2,40}\b/g) || [])
    .filter((t) => !TRIPLE_STOP.has(t.toLowerCase()))
    .filter((t) => /[-_.0-9/]/.test(t) || t.length >= 5))].slice(0, 6);
}

/** RECALL the operator's living infra graph (graphiti) for entities in the
 *  prompt — completes the learn↔recall loop. Returns a compact context string. */
export async function recallGraphiti(prompt: string): Promise<string> {
  const base = process.env.BRAINCORE_URL || "http://127.0.0.1:8000";
  const ents = entitiesIn(prompt);
  if (ents.length === 0) return "";
  const lines: string[] = [];
  await Promise.all(ents.map(async (subj) => {
    try {
      const r = await fetch(`${base}/api/v1/v2/neural/facts?subject=${encodeURIComponent(subj)}&depth=2`, { signal: AbortSignal.timeout(3500) });
      if (!r.ok) return;
      const j = await r.json() as { facts?: Array<{ subject: string; predicate: string; object: string }>; related?: Array<{ path: string[]; predicate: string; object: string }> };
      for (const f of (j.facts ?? []).slice(0, 3)) lines.push(`${f.subject} ${f.predicate} ${f.object}`);
      for (const rel of (j.related ?? []).slice(0, 2)) lines.push(`${rel.path.join(" → ")} → ${rel.object}`);
    } catch { /* offline / no facts */ }
  }));
  return [...new Set(lines)].slice(0, 8).join("; ");
}

/** Learn from a user turn — store durable facts into long-term memory AND build
 *  the bitemporal infra graph. Best-effort + async; never blocks the response. */
export async function learnFromUserTurn(message: string, sessionId?: string): Promise<number> {
  // Fire-and-forget: extract S-P-O triples → graphiti temporal KG.
  void feedGraphiti(extractTriples(message), sessionId);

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
