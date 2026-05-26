// ui/aether-server/src/specStore.ts — INDRAJĀLA
//
// Persists every AI work entry (question + answer + tool calls + any
// generated manifest) to a folder hierarchy that maps cleanly onto a
// future git/gitops workflow:
//
//   <root>/
//     spec/
//       platforms/
//         <platform-slug>/
//           <YYYYMMDD>-<HHMMSS>-<title-slug>/
//             meta.json        — index entry the API surfaces
//             question.md      — operator question
//             answer.md        — Nārada's reply
//             tool_calls.json  — full tool-loop trace
//             manifest.yaml    — only present when apply was used
//             diff.txt         — dry-run diff if captured
//
// When git is wired later, every `record()` invocation maps to one
// `git add . && git commit -m "<title-slug>"` — see writeCommitStub()
// for the placeholder marker we already drop.

import { mkdir, writeFile, readdir, readFile, stat } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { existsSync } from "node:fs";

export interface SpecRecordInput {
  /** Operator-visible platform name (e.g. "crc-local"). Slugified for filesystem. */
  platform: string;
  /** Short human title used for the folder name. */
  title: string;
  question: string;
  answer: string;
  /** Optional: the agentic tool-loop trace. */
  toolCalls?: Array<{ name: string; arguments: unknown; result_preview: string }>;
  /** Optional: a manifest applied (or previewed) during this run. */
  manifest?: string;
  /** Optional: dry-run diff captured before apply. */
  diff?: string;
  /** Optional: operator identifier for audit. */
  actor?: string;
  /** Optional: provider/model used. */
  provider?: string;
  /** SNE §2 — structured DAG nodes the run actually executed. */
  dag?: DagNode[];
}

export interface DagNode {
  step_id: number;
  step_type: "LLM" | "TOOL" | "GATE" | "HUMAN_GATE";
  tool_name?: string;
  description?: string;
  depends_on: number[];
  idempotency_key: string;
  status: "succeeded" | "failed" | "skipped";
  started_at: string;
  duration_ms: number;
  result_preview?: string;
}

export interface SpecRecordResult {
  id: string;
  dir: string;
  relativeDir: string;
  meta: SpecRecordMeta;
}

export interface SpecRecordMeta {
  id: string;
  platform: string;
  platform_slug: string;
  title: string;
  title_slug: string;
  created_at: string;
  actor?: string;
  provider?: string;
  tool_call_count: number;
  has_manifest: boolean;
  has_diff: boolean;
  /** Placeholder for the future git commit hash. Null until git is wired. */
  commit_sha: string | null;
}

const SLUG_MAX = 64;

function slugify(input: string, fallback: string): string {
  const s = (input || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, SLUG_MAX);
  return s || fallback;
}

function timestampForFolder(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

export class SpecStore {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  private specRoot(): string {
    return join(this.root, "spec", "platforms");
  }

  async record(input: SpecRecordInput): Promise<SpecRecordResult> {
    const platformSlug = slugify(input.platform, "unknown");
    const titleSlug = slugify(input.title, "entry");
    const now = new Date();
    const ts = timestampForFolder(now);
    const folderName = `${ts}-${titleSlug}`;
    const id = `${platformSlug}/${folderName}`;
    const dir = join(this.specRoot(), platformSlug, folderName);
    const relativeDir = join("spec", "platforms", platformSlug, folderName);

    await mkdir(dir, { recursive: true });

    const meta: SpecRecordMeta = {
      id,
      platform: input.platform,
      platform_slug: platformSlug,
      title: input.title,
      title_slug: titleSlug,
      created_at: now.toISOString(),
      actor: input.actor,
      provider: input.provider,
      tool_call_count: input.toolCalls?.length ?? 0,
      has_manifest: Boolean(input.manifest),
      has_diff: Boolean(input.diff),
      commit_sha: null,
    };

    const writes: Array<Promise<void>> = [
      writeFile(join(dir, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`, { mode: 0o600 }),
      writeFile(join(dir, "question.md"), input.question.trim() + "\n", { mode: 0o600 }),
      writeFile(join(dir, "answer.md"), input.answer.trim() + "\n", { mode: 0o600 }),
    ];
    if (input.toolCalls && input.toolCalls.length > 0) {
      writes.push(writeFile(join(dir, "tool_calls.json"), `${JSON.stringify(input.toolCalls, null, 2)}\n`, { mode: 0o600 }));
    }
    if (input.dag && input.dag.length > 0) {
      writes.push(writeFile(join(dir, "dag.json"), `${JSON.stringify(input.dag, null, 2)}\n`, { mode: 0o600 }));
    }
    if (input.manifest) {
      writes.push(writeFile(join(dir, "manifest.yaml"), input.manifest.trim() + "\n", { mode: 0o600 }));
    }
    if (input.diff) {
      writes.push(writeFile(join(dir, "diff.txt"), input.diff.trim() + "\n", { mode: 0o600 }));
    }
    // Git readiness: a placeholder file the gitops integration will rewrite.
    writes.push(writeFile(join(dir, ".commit.pending"), `pending\n${ts}\n`, { mode: 0o600 }));
    await Promise.all(writes);

    return { id, dir, relativeDir, meta };
  }

  /** O(P+E) where P=platform count, E=entries — flat scan, single pass. */
  async list(opts: { platform?: string; limit?: number } = {}): Promise<SpecRecordMeta[]> {
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 500);
    const root = this.specRoot();
    if (!existsSync(root)) return [];
    const platformDirs = await safeReaddir(root);
    const filtered = opts.platform
      ? platformDirs.filter((d) => d === slugify(opts.platform!, ""))
      : platformDirs;

    const results: SpecRecordMeta[] = [];
    for (const p of filtered) {
      const platformDir = join(root, p);
      const entries = await safeReaddir(platformDir);
      for (const e of entries) {
        const metaPath = join(platformDir, e, "meta.json");
        try {
          const raw = await readFile(metaPath, "utf8");
          results.push(JSON.parse(raw) as SpecRecordMeta);
        } catch {
          /* ignore unreadable / non-spec dirs */
        }
        if (results.length >= limit * 2) break;
      }
      if (results.length >= limit * 2) break;
    }
    // Newest first. O(n log n) on the bounded slice.
    results.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
    return results.slice(0, limit);
  }

  /**
   * SNE §1.2 (lite) — recall the top-K previously-recorded entries whose
   * questions best match the current query. Uses a deterministic
   * bag-of-tokens Jaccard score — no embedding service required, and
   * stable across BFF restarts since the spec folder is on disk.
   *
   * Complexity: O(N) over candidate entries, O(K log K) for the sort —
   * bounded since we cap entries at 200.
   */
  async recall(query: string, topK = 3): Promise<Array<SpecRecordMeta & { score: number }>> {
    const candidates = await this.list({ limit: 200 });
    if (candidates.length === 0) return [];
    const queryTokens = tokenize(query);
    if (queryTokens.size === 0) return [];
    const scored = candidates
      .map((meta) => ({ ...meta, score: jaccard(queryTokens, tokenize(`${meta.title} ${meta.platform}`)) }))
      .filter((m) => m.score > 0.15)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
    return scored;
  }

  async load(id: string): Promise<{ meta: SpecRecordMeta; files: Record<string, string> } | null> {
    // id = "<platform_slug>/<folder_name>" — validate to avoid path escape.
    if (!/^[a-z0-9-]+\/[0-9a-z-]+$/.test(id)) return null;
    const dir = join(this.specRoot(), id);
    if (!existsSync(dir)) return null;
    const metaRaw = await readFile(join(dir, "meta.json"), "utf8").catch(() => null);
    if (!metaRaw) return null;
    const meta = JSON.parse(metaRaw) as SpecRecordMeta;
    const fileNames = await safeReaddir(dir);
    const files: Record<string, string> = {};
    for (const name of fileNames) {
      if (name === "meta.json" || name.startsWith(".")) continue;
      const fp = join(dir, name);
      const stats = await stat(fp).catch(() => null);
      if (!stats || !stats.isFile() || stats.size > 256_000) continue;
      files[name] = await readFile(fp, "utf8").catch(() => "");
    }
    return { meta, files };
  }
}

/** Lowercase + split on non-alphanumerics, drop tokens < 3 chars. */
function tokenize(text: string): Set<string> {
  const stop = new Set(["the", "and", "for", "with", "from", "into", "this", "that", "what", "how", "are", "was", "you", "your", "have"]);
  return new Set(
    (text || "")
      .toLowerCase()
      .split(/[^a-z0-9]+/g)
      .filter((t) => t.length >= 3 && !stop.has(t)),
  );
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

async function safeReaddir(p: string): Promise<string[]> {
  try {
    return await readdir(p);
  } catch {
    return [];
  }
}

/** Singleton scoped to the configured data dir. */
let _shared: SpecStore | null = null;
export function getSpecStore(): SpecStore {
  if (_shared) return _shared;
  const dir = process.env.INDRAJALA_DATA_DIR
    ?? `${process.env.HOME ?? ""}/.local/share/indrajala`;
  // Ensure the parent exists so the first record() does not race.
  if (!existsSync(dir)) {
    try { require("node:fs").mkdirSync(dir, { recursive: true }); } catch { /* ignore */ }
  }
  _shared = new SpecStore(dir);
  return _shared;
}

// Silence unused-import warnings in environments where dirname is removed by tree-shake.
void dirname;
