// ui/aether-server/src/embeddedMemory.ts — autonomous, air-gapped pattern memory
//
// Zero external dependencies. Runs anywhere Node runs. Uses TF-IDF as a
// deterministic embedding scheme — no model file, no network call, no
// Postgres. Persists to a single JSON document under the data directory
// so a fresh install on a sealed network has working semantic recall
// from the very first interaction.
//
// Architectural priority (callers don't have to choose):
//   1. pgvector + neural embeddings  (when INDRAJALA_PG_URL is set)
//   2. local LLM embeddings          (when INDRAJALA_LOCAL_LLM_URL is set)
//   3. Embedded TF-IDF               (always — this module)
//
// TF-IDF is not as semantically rich as a neural embedding, but for
// infrastructure-operations vocabulary (kubernetes / namespace / pod /
// cluster names / kinds) it produces very good top-K recall — terms are
// concrete and rare-token discrimination is the dominant signal.

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";

const STORE_FILE = "vector_store.json";
const MAX_EPISODES = 5_000; // keep file size bounded; oldest evicted

export interface EmbeddedEpisode {
  id: string;
  question: string;
  answer: string;
  success: boolean;
  tool_call_count: number;
  platform_id?: string;
  platform_name?: string;
  agent?: string;
  provider?: string;
  latency_ms?: number;
  metadata?: Record<string, unknown>;
  /** Pre-tokenised so recall is O(N · vocab) without re-tokenising. */
  tokens: string[];
  /** Term frequencies normalised by document length. */
  tf: Record<string, number>;
  created_at: string;
}

export interface EmbeddedRecallResult {
  id: string;
  question: string;
  answer: string;
  similarity: number;
  agent?: string;
  success: boolean;
  created_at: string;
  metadata?: Record<string, unknown>;
}

interface StoreFile { version: 1; episodes: EmbeddedEpisode[] }

const STOPWORDS = new Set([
  "the", "and", "for", "with", "from", "into", "this", "that", "what", "how",
  "are", "was", "you", "your", "have", "has", "but", "not", "any", "can",
  "all", "its", "out", "use", "let", "did", "now", "will", "would", "could",
  "they", "them", "their", "there", "then", "than", "such", "also", "more",
]);

function tokenize(text: string): string[] {
  return (text || "")
    .toLowerCase()
    .split(/[^a-z0-9]+/g)
    .filter((t) => t.length >= 3 && !STOPWORDS.has(t));
}

function computeTf(tokens: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tokens) counts[t] = (counts[t] ?? 0) + 1;
  const denom = Math.max(1, tokens.length);
  for (const k of Object.keys(counts)) counts[k] = counts[k]! / denom;
  return counts;
}

export class EmbeddedVectorMemory {
  private readonly root: string;
  private readonly path: string;
  private cache: StoreFile = { version: 1, episodes: [] };
  private dirty = false;
  private loaded = false;

  constructor(root: string) {
    this.root = resolve(root);
    this.path = join(this.root, STORE_FILE);
  }

  private async load(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    if (!existsSync(this.path)) {
      try { await mkdir(dirname(this.path), { recursive: true }); } catch { /* ignore */ }
      return;
    }
    try {
      const raw = await readFile(this.path, "utf8");
      const parsed = JSON.parse(raw) as StoreFile;
      if (parsed && Array.isArray(parsed.episodes)) {
        this.cache = parsed;
      }
    } catch { /* corrupt → start fresh, don't crash the BFF */ }
  }

  private async persist(): Promise<void> {
    if (!this.dirty) return;
    this.dirty = false;
    try {
      await mkdir(dirname(this.path), { recursive: true });
      await writeFile(this.path, JSON.stringify(this.cache), { mode: 0o600 });
    } catch { /* best-effort */ }
  }

  /**
   * Inverse-document-frequency across the corpus. Computed on demand
   * rather than incrementally maintained — the corpus is bounded at
   * MAX_EPISODES so the cost is acceptable per call. We could memoise
   * with invalidation later if it shows up in a profile.
   */
  private idf(): Record<string, number> {
    const n = this.cache.episodes.length;
    if (n === 0) return {};
    const df: Record<string, number> = {};
    for (const ep of this.cache.episodes) {
      const seen = new Set<string>(ep.tokens);
      for (const t of seen) df[t] = (df[t] ?? 0) + 1;
    }
    const idf: Record<string, number> = {};
    for (const [t, count] of Object.entries(df)) {
      idf[t] = Math.log((1 + n) / (1 + count)) + 1; // smooth-idf
    }
    return idf;
  }

  private cosineTfidf(qTf: Record<string, number>, dTf: Record<string, number>, idf: Record<string, number>): number {
    let dot = 0;
    let qNorm = 0;
    let dNorm = 0;
    const all = new Set<string>([...Object.keys(qTf), ...Object.keys(dTf)]);
    for (const t of all) {
      const w = idf[t] ?? 1;
      const qv = (qTf[t] ?? 0) * w;
      const dv = (dTf[t] ?? 0) * w;
      dot += qv * dv;
      qNorm += qv * qv;
      dNorm += dv * dv;
    }
    if (qNorm === 0 || dNorm === 0) return 0;
    return dot / (Math.sqrt(qNorm) * Math.sqrt(dNorm));
  }

  async record(ep: Omit<EmbeddedEpisode, "tokens" | "tf" | "created_at" | "id">): Promise<{ id: string }> {
    await this.load();
    const tokens = tokenize(`${ep.question}\n${ep.answer}`);
    const tf = computeTf(tokens);
    const id = `ep_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const created_at = new Date().toISOString();
    this.cache.episodes.push({ ...ep, id, tokens, tf, created_at });
    if (this.cache.episodes.length > MAX_EPISODES) {
      this.cache.episodes.splice(0, this.cache.episodes.length - MAX_EPISODES);
    }
    this.dirty = true;
    await this.persist();
    return { id };
  }

  async recall(question: string, topK = 3, minSimilarity = 0.18): Promise<EmbeddedRecallResult[]> {
    await this.load();
    if (this.cache.episodes.length === 0) return [];
    const qTokens = tokenize(question);
    if (qTokens.length === 0) return [];
    const qTf = computeTf(qTokens);
    const idf = this.idf();
    const scored = this.cache.episodes
      .map((ep) => ({
        ep,
        similarity: this.cosineTfidf(qTf, ep.tf, idf),
      }))
      .filter((r) => r.similarity >= minSimilarity)
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
    return scored.map((r) => ({
      id: r.ep.id,
      question: r.ep.question,
      answer: r.ep.answer,
      similarity: Math.round(r.similarity * 1000) / 1000,
      agent: r.ep.agent,
      success: r.ep.success,
      created_at: r.ep.created_at,
      metadata: r.ep.metadata,
    }));
  }

  async status(): Promise<{ kind: "embedded-tfidf"; ready: true; row_count: number; path: string; promoted_patterns: number }> {
    await this.load();
    const promoted = this.promotedPatterns();
    return {
      kind: "embedded-tfidf",
      ready: true,
      row_count: this.cache.episodes.length,
      path: this.path,
      promoted_patterns: Object.keys(promoted).length,
    };
  }

  /**
   * SNE §5.5 — Pattern Promotion.
   *
   * Scan the corpus, group successful episodes by their first tool_call
   * signature, count occurrences. Any group with ≥3 hits becomes a
   * "promoted pattern" — a known-good blueprint the system surfaces to
   * the LLM as "you have a track record of solving this; reuse the
   * approach."
   */
  promotedPatterns(): Record<string, { count: number; example_question: string; agent?: string }> {
    const groups: Record<string, { count: number; example_question: string; agent?: string }> = {};
    for (const ep of this.cache.episodes) {
      if (!ep.success) continue;
      const sig = this.signature(ep);
      if (!sig) continue;
      if (!groups[sig]) groups[sig] = { count: 0, example_question: ep.question, agent: ep.agent };
      groups[sig].count++;
    }
    const out: Record<string, { count: number; example_question: string; agent?: string }> = {};
    for (const [k, v] of Object.entries(groups)) {
      if (v.count >= 3) out[k] = v;
    }
    return out;
  }

  private signature(ep: EmbeddedEpisode): string | null {
    const calls = (ep.metadata?.tool_calls as string[] | undefined) ?? [];
    if (calls.length === 0) return null;
    // Signature = ordered tool sequence + agent. Same sequence ran 3+
    // times across different cluster questions ⇒ trusted recipe.
    return `${ep.agent ?? "?"}::${calls.slice(0, 3).join("→")}`;
  }

  /** Render a prompt block listing promoted patterns. */
  async promotedPatternsPrompt(): Promise<string> {
    await this.load();
    const promoted = this.promotedPatterns();
    const entries = Object.entries(promoted);
    if (entries.length === 0) return "";
    const lines = entries
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5)
      .map(([sig, info]) => `  • [${info.count}×] ${sig}  e.g. "${info.example_question.slice(0, 80)}"`);
    return "Trusted patterns (≥3 successful uses — prefer these recipes when relevant):\n" + lines.join("\n");
  }
}

let _shared: EmbeddedVectorMemory | null = null;
export function getEmbeddedVectorMemory(): EmbeddedVectorMemory {
  if (_shared) return _shared;
  const dir = process.env.INDRAJALA_DATA_DIR
    ?? `${process.env.HOME ?? ""}/.local/share/indrajala`;
  _shared = new EmbeddedVectorMemory(dir);
  return _shared;
}
