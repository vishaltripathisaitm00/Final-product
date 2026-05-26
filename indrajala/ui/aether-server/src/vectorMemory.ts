// ui/aether-server/src/vectorMemory.ts — pg-free stub
//
// Formerly pgvector-backed retrieval.
// Fully stubbed to eliminate external Postgres dependencies in the BFF,
// falling back gracefully to SpecStore Jaccard recall.

const EMBED_URL = process.env.INDRAJALA_EMBED_URL?.trim()
  || (process.env.INDRAJALA_LOCAL_LLM_URL?.replace(/\/chat\/completions$/, "/embeddings"))
  || "";
const EMBED_MODEL = process.env.INDRAJALA_EMBED_MODEL?.trim() || "nomic-embed-text";
const EMBED_DIM = Number(process.env.INDRAJALA_EMBED_DIM || "768");

export interface VectorMemoryStatus {
  pg_configured: boolean;
  embed_configured: boolean;
  embed_url: string;
  embed_model: string;
  embed_dim: number;
  schema_ready: boolean;
  last_error?: string;
  row_count?: number;
}

export interface MemoryEpisode {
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
}

export interface MemoryRecallResult {
  question: string;
  answer: string;
  similarity: number;
  agent?: string;
  success: boolean;
  created_at: string;
  metadata?: Record<string, unknown>;
}

export async function vectorMemoryStatus(): Promise<VectorMemoryStatus> {
  return {
    pg_configured: false,
    embed_configured: Boolean(EMBED_URL),
    embed_url: EMBED_URL,
    embed_model: EMBED_MODEL,
    embed_dim: EMBED_DIM,
    schema_ready: false,
    last_error: undefined,
    row_count: 0,
  };
}

export async function recordEpisode(ep: MemoryEpisode): Promise<{ stored: boolean; id?: string; reason?: string }> {
  return { stored: false, reason: "pg_not_configured" };
}

export async function recallEpisodes(question: string, topK = 3, minSimilarity = 0.35): Promise<MemoryRecallResult[]> {
  return [];
}

export function vectorMemoryEnabled(): boolean {
  return false;
}
