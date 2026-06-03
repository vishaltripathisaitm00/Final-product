/* ───────────────────────────────────────────────────────────────────────────
 * Prompt Library — saved prompt templates with file-backed persistence.
 * Mirrors the Citra storage pattern: JSON files under ~/.indrajala/prompts/.
 * ─────────────────────────────────────────────────────────────────────────── */

import { promises as fs } from "node:fs";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { logger } from "./logger.js";

export type PromptCategory =
  | "general" | "coding" | "diagram" | "writing" | "analysis"
  | "research" | "devops" | "security" | "data" | "creative" | "custom";

export interface SavedPrompt {
  id: string;
  title: string;
  prompt: string;
  description?: string;
  category: PromptCategory;
  tags: string[];
  variables: string[];          // {{var}} placeholders found in the prompt
  pinned: boolean;
  useCount: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

const STORE_DIR = process.env.PROMPTS_STORAGE_DIR || join(homedir() || ".", ".indrajala", "prompts");

async function ensure() { await fs.mkdir(STORE_DIR, { recursive: true }); }
function pathFor(id: string) { return join(STORE_DIR, `${id.replace(/[^a-zA-Z0-9_-]/g, "")}.json`); }

function extractVars(text: string): string[] {
  const re = /\{\{\s*([\w-]+)\s*\}\}/g;
  const out = new Set<string>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) out.add(m[1]!);
  return Array.from(out);
}

export async function listPrompts(): Promise<SavedPrompt[]> {
  await ensure();
  try {
    const files = await fs.readdir(STORE_DIR);
    const out: SavedPrompt[] = [];
    for (const f of files) {
      if (!f.endsWith(".json")) continue;
      try {
        const raw = await fs.readFile(join(STORE_DIR, f), "utf-8");
        out.push(JSON.parse(raw) as SavedPrompt);
      } catch { /* skip */ }
    }
    return out.sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  } catch { return []; }
}

export async function getPrompt(id: string): Promise<SavedPrompt | null> {
  try { return JSON.parse(await fs.readFile(pathFor(id), "utf-8")); }
  catch { return null; }
}

export async function createPrompt(input: Omit<SavedPrompt, "id" | "createdAt" | "updatedAt" | "useCount" | "variables">): Promise<SavedPrompt> {
  await ensure();
  const now = new Date().toISOString();
  const p: SavedPrompt = {
    ...input,
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    useCount: 0,
    variables: extractVars(input.prompt),
  };
  await fs.writeFile(pathFor(p.id), JSON.stringify(p, null, 2));
  return p;
}

export async function updatePrompt(id: string, patch: Partial<SavedPrompt>): Promise<SavedPrompt | null> {
  const existing = await getPrompt(id);
  if (!existing) return null;
  const merged: SavedPrompt = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAt: existing.createdAt,
    updatedAt: new Date().toISOString(),
    variables: patch.prompt ? extractVars(patch.prompt) : existing.variables,
  };
  await fs.writeFile(pathFor(id), JSON.stringify(merged, null, 2));
  return merged;
}

export async function deletePrompt(id: string): Promise<boolean> {
  try { await fs.unlink(pathFor(id)); return true; }
  catch { return false; }
}

export async function bumpUsage(id: string): Promise<void> {
  const p = await getPrompt(id);
  if (!p) return;
  p.useCount++;
  p.lastUsedAt = new Date().toISOString();
  await fs.writeFile(pathFor(id), JSON.stringify(p, null, 2));
}

/* ─── Curated starter prompts (seeded on first list call if dir empty) ──── */
const STARTER_PROMPTS: Array<Omit<SavedPrompt, "id" | "createdAt" | "updatedAt" | "useCount" | "variables">> = [
  {
    title: "Code review — focused",
    prompt: "Review the following code for bugs, security issues, performance problems, and style. Be specific with line numbers and proposed fixes.\n\n```{{language}}\n{{code}}\n```",
    description: "Surgical code review with line-anchored findings",
    category: "coding",
    tags: ["review", "quality"],
    pinned: true,
  },
  {
    title: "Architecture from requirements",
    prompt: "Design an architecture for the following system. Produce an arch DSL block + a brief rationale.\n\nRequirements:\n{{requirements}}\n\nConstraints:\n{{constraints}}",
    description: "Generate Citra arch DSL from natural-language requirements",
    category: "diagram",
    tags: ["architecture", "citra"],
    pinned: true,
  },
  {
    title: "Incident root cause",
    prompt: "An incident occurred with these symptoms:\n{{symptoms}}\n\nLogs:\n```\n{{logs}}\n```\n\nIdentify the most likely root cause, evidence, and remediation steps.",
    description: "RCA workflow for SRE / incident response",
    category: "devops",
    tags: ["incident", "rca"],
    pinned: true,
  },
  {
    title: "Summarize a long doc",
    prompt: "Summarize the following document in 5 bullet points + 1 paragraph executive summary. Preserve key terms and numbers.\n\n{{document}}",
    description: "Condense long docs without losing fidelity",
    category: "analysis",
    tags: ["summary", "doc"],
    pinned: false,
  },
  {
    title: "Explain like a senior engineer",
    prompt: "Explain {{topic}} as a senior engineer would explain it to a competent junior engineer. Include a concrete example, common pitfalls, and a mental model.",
    description: "Pedagogical explanation pattern",
    category: "writing",
    tags: ["explain", "teaching"],
    pinned: false,
  },
  {
    title: "Threat model a feature",
    prompt: "Threat-model the following feature using STRIDE. For each threat: actor, asset, impact, likelihood, mitigation.\n\nFeature:\n{{feature}}",
    description: "STRIDE threat model template",
    category: "security",
    tags: ["security", "stride"],
    pinned: false,
  },
];

export async function seedIfEmpty(): Promise<void> {
  const existing = await listPrompts();
  if (existing.length > 0) return;
  for (const s of STARTER_PROMPTS) await createPrompt(s);
  logger.info?.(`Prompt library seeded with ${STARTER_PROMPTS.length} curated starters`);
}

// Run seed at module load (best-effort, non-blocking)
void seedIfEmpty();
