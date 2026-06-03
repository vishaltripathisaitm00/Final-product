"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const BASE = "/api/v1";

/* ─── Prompt library types ───────────────────────────────────────────── */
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
  variables: string[];
  pinned: boolean;
  useCount: number;
  lastUsedAt?: string;
  createdAt: string;
  updatedAt: string;
}

/* ─── Multi-model comparison types ───────────────────────────────────── */
export interface CompareResult {
  provider: string;
  model?: string;
  modelDisplayName?: string;
  text?: string;
  elapsedMs?: number;
  error?: string;
  cost?: {
    inputTokens: number;
    outputTokens: number;
    inputUsd: number;
    outputUsd: number;
    totalUsd: number;
  };
}

export interface CostBreakdown {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  inputUsd: number;
  outputUsd: number;
  totalUsd: number;
  pricing?: { input: number; output: number };
}

/* ─── Fetch helpers ──────────────────────────────────────────────────── */
async function jget<T>(p: string): Promise<T> {
  const r = await fetch(`${BASE}${p}`);
  if (!r.ok) throw new Error(`${r.status}: ${await r.text().catch(() => "")}`);
  return (await r.json()) as T;
}
async function jpost<T>(p: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${p}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status}: ${await r.text().catch(() => "")}`);
  return (await r.json()) as T;
}
async function jpatch<T>(p: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${p}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`${r.status}`);
  return (await r.json()) as T;
}
async function jdelete(p: string): Promise<void> {
  const r = await fetch(`${BASE}${p}`, { method: "DELETE" });
  if (!r.ok) throw new Error(`${r.status}`);
}

/* ─── Prompt library hooks ───────────────────────────────────────────── */
export function usePrompts() {
  return useQuery({
    queryKey: ["prompts"],
    queryFn: () => jget<{ items: SavedPrompt[] }>("/ai/prompts"),
  });
}

export function useCreatePrompt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<SavedPrompt> & { title: string; prompt: string }) =>
      jpost<{ prompt: SavedPrompt }>("/ai/prompts", input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["prompts"] }),
  });
}

export function useUpdatePrompt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<SavedPrompt> }) =>
      jpatch<{ prompt: SavedPrompt }>(`/ai/prompts/${id}`, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["prompts"] }),
  });
}

export function useDeletePrompt() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => jdelete(`/ai/prompts/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["prompts"] }),
  });
}

export function useBumpPromptUsage() {
  return useMutation({
    mutationFn: (id: string) => jpost<{ ok: boolean }>(`/ai/prompts/${id}/use`, {}),
  });
}

/* ─── Multi-model comparison hook ─────────────────────────────────────── */
export function useCompareModels() {
  return useMutation({
    mutationFn: (input: { prompt: string; vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string>; providers?: string[] }) =>
      jpost<{ totalElapsedMs: number; results: CompareResult[] }>("/ai/compare", input),
  });
}

/* ─── Cost helpers ───────────────────────────────────────────────────── */
export function useEstimateCost() {
  return useMutation({
    mutationFn: (input: { provider: string; model: string; inputText: string; outputText: string }) =>
      jpost<CostBreakdown>("/ai/cost/estimate", input),
  });
}

/* ─── Image vision (uses best vision model from registry) ────────────── */
export function useVisionAnalyze() {
  return useMutation({
    mutationFn: (input: { prompt: string; imageDataUrl: string; vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string> }) =>
      jpost<{ text: string; provider: string; model: string; elapsedMs: number }>("/ai/vision", input),
  });
}

/* ─── @-mention resolver (server-side expansion of @card:abc, @diagram:xyz) ─ */
export function useResolveMentions() {
  return useMutation({
    mutationFn: (text: string) =>
      jpost<{ expanded: string; mentions: Array<{ kind: string; id: string; raw: string }>; resolved: number }>("/ai/mentions/resolve", { text }),
  });
}
