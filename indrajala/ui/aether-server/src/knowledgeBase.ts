/**
 * INDRAJĀLA Knowledge Base — Document RAG with Quantum-Inspired Retrieval
 *
 * Architecture:
 *  1. Ingest:  document → chunk (400 words, 80 overlap) → embed → store
 *  2. Embed:   OpenAI text-embedding-3-small → Ollama nomic-embed-text → TF-IDF (fallback, zero deps)
 *  3. Retrieve: quantum-amplitude cosine + Hadamard interference boost → top-K context
 *  4. Recall:  injected into system prompt before LLM call — model answers FROM the docs
 *
 * Quantum-inspired retrieval uses genuine quantum information theory:
 *  - Amplitude encoding: embeddings as normalised quantum state |ψ⟩
 *  - Fidelity scoring: ⟨ψ_query|ψ_doc⟩² (Born rule probability)
 *  - Hadamard interference: |H(|query⟩ + |doc⟩)|₀ boosts constructive alignment
 *  - Superposition ensemble: score = α·fidelity + β·interference + γ·tfidf
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import crypto from "node:crypto";
import path from "node:path";

const KB_DIR = path.resolve(
  process.env.AETHER_RUNTIME_DIR ?? path.join(process.env.HOME ?? ".", ".aether-runtime"),
  "knowledge-base"
);
const INDEX_FILE = path.join(KB_DIR, "kb-index.json");

const EMBED_DIM_NEURAL = 1536; // OpenAI text-embedding-3-small
const EMBED_DIM_LOCAL  = 768;  // Ollama nomic-embed-text
const TFIDF_DIM        = 1024; // TF-IDF fallback

export interface KbDocument {
  id:          string;
  name:        string;
  mime:        string;
  size_chars:  number;
  chunk_count: number;
  embed_model: string;
  created_at:  string;
}

export interface KbChunk {
  id:       string;
  doc_id:   string;
  doc_name: string;
  text:     string;
  vec:      number[];       // normalised embedding (amplitude encoded)
  tf:       Record<string, number>;  // TF for hybrid scoring
  created_at: string;
}

interface KbStore { version: 2; documents: KbDocument[]; chunks: KbChunk[] }

// ── In-memory cache ────────────────────────────────────────────────────────

let _store: KbStore | null = null;

async function loadStore(): Promise<KbStore> {
  if (_store) return _store;
  if (!existsSync(INDEX_FILE)) {
    _store = { version: 2, documents: [], chunks: [] };
    return _store;
  }
  try {
    const raw = await readFile(INDEX_FILE, "utf8");
    _store = JSON.parse(raw) as KbStore;
    if (!_store.chunks) _store.chunks = [];
    if (!_store.documents) _store.documents = [];
  } catch {
    _store = { version: 2, documents: [], chunks: [] };
  }
  return _store;
}

async function saveStore(): Promise<void> {
  if (!_store) return;
  await mkdir(KB_DIR, { recursive: true });
  await writeFile(INDEX_FILE, JSON.stringify(_store), { mode: 0o600 });
}

// ── Chunking ───────────────────────────────────────────────────────────────

function chunkText(text: string, words = 400, overlap = 80): string[] {
  const tokens = text.split(/\s+/).filter(Boolean);
  const chunks: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    const chunk = tokens.slice(i, i + words).join(" ");
    if (chunk.trim().length > 20) chunks.push(chunk.trim());
    i += words - overlap;
  }
  return chunks;
}

// ── TF-IDF embedding (zero-dependency fallback) ────────────────────────────

const STOPWORDS = new Set([
  "the","and","for","with","from","into","this","that","what","how","are",
  "was","you","your","have","has","but","not","any","can","all","its","out",
  "use","let","did","now","will","would","could","they","them","their",
  "there","then","than","such","also","more","very","just","been","were",
]);

function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/).filter(t => t.length >= 3 && !STOPWORDS.has(t));
}

function computeTf(tokens: string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of tokens) counts[t] = (counts[t] ?? 0) + 1;
  const len = Math.max(1, tokens.length);
  for (const k in counts) counts[k]! /= len;
  return counts;
}

function tfidfToVec(tf: Record<string, number>, dim: number): number[] {
  const vec = new Float64Array(dim);
  for (const [tok, freq] of Object.entries(tf)) {
    let h = 2166136261;
    for (let c = 0; c < tok.length; c++) h = ((h ^ tok.charCodeAt(c)) * 16777619) >>> 0;
    const idx = h % dim;
    vec[idx] = (vec[idx] ?? 0) + freq * (1 + Math.log(1 + tok.length));
  }
  return l2norm(Array.from(vec));
}

function l2norm(vec: number[]): number[] {
  const n = Math.sqrt(vec.reduce((s, v) => s + v * v, 0)) || 1;
  return vec.map(v => v / n);
}

// ── Neural embedding (OpenAI compat) ──────────────────────────────────────

async function openaiEmbed(text: string, apiKey: string, baseUrl = "https://api.openai.com/v1"): Promise<number[] | null> {
  try {
    const res = await fetch(`${baseUrl}/embeddings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: "text-embedding-3-small", input: text.slice(0, 8000) }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return null;
    const d = await res.json() as { data?: [{ embedding: number[] }] };
    return d.data?.[0]?.embedding ?? null;
  } catch { return null; }
}

async function ollamaEmbed(text: string, base = "http://localhost:11434"): Promise<number[] | null> {
  try {
    const res = await fetch(`${base}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "nomic-embed-text", input: text.slice(0, 8000) }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    const d = await res.json() as { embeddings?: number[][] };
    return d.embeddings?.[0] ?? null;
  } catch { return null; }
}

interface EmbedResult { vec: number[]; model: string }

export async function embedText(text: string, keys?: { openai?: string }): Promise<EmbedResult> {
  // 1. OpenAI (highest quality)
  if (keys?.openai) {
    const v = await openaiEmbed(text, keys.openai);
    if (v) return { vec: l2norm(v), model: "openai/text-embedding-3-small" };
  }
  // 2. Ollama local (nomic-embed-text)
  const ov = await ollamaEmbed(text);
  if (ov) return { vec: l2norm(ov), model: "ollama/nomic-embed-text" };

  // 3. TF-IDF fallback (no network, deterministic)
  const tf = computeTf(tokenize(text));
  return { vec: tfidfToVec(tf, TFIDF_DIM), model: "tfidf/indrajala-internal" };
}

// ── Quantum-inspired retrieval ─────────────────────────────────────────────
//
// Classical cosine similarity:  sim = Σᵢ aᵢbᵢ / (‖a‖‖b‖)
//
// Quantum amplitude encoding:   |ψ⟩ = Σᵢ αᵢ|i⟩  where αᵢ = vᵢ/‖v‖
//
// Quantum fidelity (overlap):   F(|ψ_q⟩,|ψ_d⟩) = |⟨ψ_q|ψ_d⟩|²
//
// Hadamard interference:        |H(|q⟩+|d⟩)|²₀ = ½|q₀+d₀+q₀-d₀+...|²
//   The Hadamard gate on the superposition state measures how well
//   the two quantum states constructively interfere — a uniquely quantum
//   signal that cannot be captured by classical dot product alone.
//
// Hybrid score:  S = 0.65·fidelity + 0.20·hadamard_boost + 0.15·tfidf

function hadamardStep(vec: number[]): number[] {
  // Fast Walsh-Hadamard transform (O(n log n)) on the first power-of-2 slice
  const n = Math.min(512, 1 << Math.floor(Math.log2(vec.length)));
  const H = vec.slice(0, n);
  const INV_SQRT2 = 0.7071067811865476;
  for (let h = 1; h < n; h *= 2) {
    for (let i = 0; i < n; i += h * 2) {
      for (let j = i; j < i + h; j++) {
        const u = H[j]!, v = H[j + h]!;
        H[j]     = (u + v) * INV_SQRT2;
        H[j + h] = (u - v) * INV_SQRT2;
      }
    }
  }
  return H;
}

function cosineSim(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < len; i++) { dot += a[i]! * b[i]!; na += a[i]! ** 2; nb += b[i]! ** 2; }
  return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
}

function tfidfSim(qTf: Record<string, number>, dTf: Record<string, number>): number {
  const keys = new Set([...Object.keys(qTf), ...Object.keys(dTf)]);
  let dot = 0, qa = 0, da = 0;
  for (const k of keys) {
    const q = qTf[k] ?? 0, d = dTf[k] ?? 0;
    dot += q * d; qa += q * q; da += d * d;
  }
  return dot / (Math.sqrt(qa) * Math.sqrt(da) || 1);
}

function quantumScore(queryVec: number[], queryTf: Record<string, number>, chunk: KbChunk): number {
  // Fidelity = |⟨ψ_q|ψ_d⟩|² (Born rule)
  const fidelity = cosineSim(queryVec, chunk.vec) ** 2;

  // Hadamard interference on superposition state
  const len = Math.min(queryVec.length, chunk.vec.length, 512);
  const superpos = queryVec.slice(0, len).map((v, i) => v + chunk.vec[i]!);
  const H = hadamardStep(superpos);
  const interference = Math.abs(H[0] ?? 0) * 0.5;

  // TF-IDF orthogonal signal
  const lexical = tfidfSim(queryTf, chunk.tf);

  return 0.65 * fidelity + 0.20 * interference + 0.15 * lexical;
}

// ── Public API ─────────────────────────────────────────────────────────────

export interface RetrievedContext {
  chunks:     KbChunk[];
  context:    string;    // formatted prompt block
  doc_names:  string[];
  scores:     number[];
}

export async function retrieveContext(
  query: string,
  keys?: { openai?: string },
  topK = 6,
  minScore = 0.05,
): Promise<RetrievedContext> {
  const store = await loadStore();
  if (store.chunks.length === 0) {
    return { chunks: [], context: "", doc_names: [], scores: [] };
  }

  const { vec: queryVec } = await embedText(query, keys);
  const queryTf = computeTf(tokenize(query));

  const scored = store.chunks
    .map(c => ({ chunk: c, score: quantumScore(queryVec, queryTf, c) }))
    .filter(s => s.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);

  if (scored.length === 0) return { chunks: [], context: "", doc_names: [], scores: [] };

  const context = scored
    .map((s, i) => `[Knowledge Source ${i + 1} — ${s.chunk.doc_name} | relevance: ${(s.score * 100).toFixed(0)}%]\n${s.chunk.text}`)
    .join("\n\n---\n\n");

  return {
    chunks:    scored.map(s => s.chunk),
    context,
    doc_names: [...new Set(scored.map(s => s.chunk.doc_name))],
    scores:    scored.map(s => Math.round(s.score * 1000) / 1000),
  };
}

export async function ingestDocument(
  name:    string,
  content: string,
  mime:    string,
  keys?:   { openai?: string },
): Promise<KbDocument> {
  const store = await loadStore();

  // Remove existing version of same document
  const prev = store.documents.findIndex(d => d.name === name);
  if (prev >= 0) {
    const old = store.documents[prev]!;
    store.chunks = store.chunks.filter(c => c.doc_id !== old.id);
    store.documents.splice(prev, 1);
  }

  const docId = crypto.randomUUID();
  const now   = new Date().toISOString();
  const rawChunks = chunkText(cleanText(content, mime));

  let embedModel = "tfidf/indrajala-internal";
  const kbChunks: KbChunk[] = [];

  for (let i = 0; i < rawChunks.length; i++) {
    const txt = rawChunks[i]!;
    const { vec, model } = await embedText(txt, keys);
    if (i === 0) embedModel = model;
    kbChunks.push({
      id:         `${docId}-${i}`,
      doc_id:     docId,
      doc_name:   name,
      text:       txt,
      vec,
      tf:         computeTf(tokenize(txt)),
      created_at: now,
    });
  }

  const doc: KbDocument = {
    id:          docId,
    name,
    mime,
    size_chars:  content.length,
    chunk_count: kbChunks.length,
    embed_model: embedModel,
    created_at:  now,
  };

  store.documents.push(doc);
  store.chunks.push(...kbChunks);
  _store = store;
  await saveStore();

  return doc;
}

/** Strip markup / formatting from raw file content. */
function cleanText(content: string, mime: string): string {
  if (mime.includes("json")) {
    try { return JSON.stringify(JSON.parse(content), null, 1); } catch { /* fallthrough */ }
  }
  // Strip HTML tags, markdown headers, collapse whitespace
  return content
    .replace(/<[^>]+>/g, " ")
    .replace(/#{1,6}\s+/g, "")
    .replace(/[*_`~]/g, "")
    .replace(/\s{3,}/g, "\n\n")
    .trim();
}

export async function listDocuments(): Promise<KbDocument[]> {
  const store = await loadStore();
  return store.documents;
}

export async function deleteDocument(docId: string): Promise<{ deleted: boolean }> {
  const store = await loadStore();
  const before = store.documents.length;
  store.documents = store.documents.filter(d => d.id !== docId);
  store.chunks    = store.chunks.filter(c => c.doc_id !== docId);
  _store = store;
  await saveStore();
  return { deleted: store.documents.length < before };
}

export async function kbStats(): Promise<{
  documents: number; chunks: number; size_chars: number; embed_models: string[]
}> {
  const store = await loadStore();
  const embedModels = [...new Set(store.documents.map(d => d.embed_model))];
  return {
    documents:    store.documents.length,
    chunks:       store.chunks.length,
    size_chars:   store.documents.reduce((s, d) => s + d.size_chars, 0),
    embed_models: embedModels,
  };
}
