"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";

const BASE = "/api/v1";

export type DiagramCategory =
  | "kubernetes" | "openshift" | "aws" | "gcp" | "azure"
  | "microservices" | "event-driven" | "serverless"
  | "data-platform" | "ai-ml" | "custom";

export interface Diagram {
  id: string;
  title: string;
  description: string;
  dsl: string;
  category: DiagramCategory;
  tags: string[];
  status: "draft" | "published";
  source: "user" | "ai" | "catalog";
  version: number;
  createdAt: string;
  updatedAt: string;
  catalogTemplateId?: string;
}

export interface DiagramTemplate {
  templateId: string;
  title: string;
  description: string;
  category: DiagramCategory;
  tags: string[];
  paramsSchema: Array<{ name: string; type: "number" | "string" | "boolean"; default: unknown; label: string }>;
}

export interface ValidationResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  correctedDsl: string;
  stats: { nodes: number; subnodes: number; edges: number; groups: number };
}

async function jget<T>(path: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`);
  if (!r.ok) throw new Error(`${r.status}: ${await r.text().catch(() => "")}`);
  return (await r.json()) as T;
}

async function jpost<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status}: ${await r.text().catch(() => "")}`);
  return (await r.json()) as T;
}

async function jpatch<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${r.status}: ${await r.text().catch(() => "")}`);
  return (await r.json()) as T;
}

async function jdelete(path: string): Promise<void> {
  const r = await fetch(`${BASE}${path}`, { method: "DELETE" });
  if (!r.ok) throw new Error(`${r.status}`);
}

export function useDiagrams() {
  return useQuery({
    queryKey: ["diagrams"],
    queryFn: () => jget<{ items: Diagram[] }>("/diagrams"),
    refetchInterval: 0,
  });
}

export function useDiagram(id: string | null) {
  return useQuery({
    queryKey: ["diagrams", id],
    queryFn: () => jget<{ diagram: Diagram; validation: ValidationResult }>(`/diagrams/${id}`),
    enabled: !!id,
  });
}

export function useCatalog() {
  return useQuery({
    queryKey: ["diagrams", "catalog"],
    queryFn: () => jget<{ templates: DiagramTemplate[] }>("/diagrams/catalog"),
    staleTime: 1000 * 60 * 60,
  });
}

export function useCreateDiagram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<Diagram> & { dsl: string; title: string }) =>
      jpost<{ diagram: Diagram; validation: ValidationResult }>("/diagrams", input),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["diagrams"] }); },
  });
}

export function useUpdateDiagram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Partial<Diagram> }) =>
      jpatch<{ diagram: Diagram; validation: ValidationResult }>(`/diagrams/${id}`, patch),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["diagrams"] });
      qc.invalidateQueries({ queryKey: ["diagrams", vars.id] });
    },
  });
}

export function useDeleteDiagram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => jdelete(`/diagrams/${id}`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["diagrams"] }); },
  });
}

export function useValidateDsl() {
  return useMutation({
    mutationFn: (dsl: string) => jpost<ValidationResult>("/diagrams/validate", { dsl }),
  });
}

export function useGenerateDiagram() {
  return useMutation({
    mutationFn: (input: {
      prompt: string;
      vaultKeys?: Record<string, string>;
      vaultUrls?: Record<string, string>;
      preferredProvider?: string;
      attachedText?: string;
      generateLld?: boolean;
    }) =>
      jpost<{
        source: "ai" | "catalog" | "heuristic";
        dsl: string;
        title: string;
        validation: ValidationResult;
        templateId?: string;
        lldDsl?: string;
        providerUsed?: string;
        note?: string;
      }>("/diagrams/generate", input),
  });
}

export function useDuplicateDiagram() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => jpost<{ diagram: Diagram }>(`/diagrams/${id}/duplicate`, {}),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["diagrams"] }); },
  });
}

export function useStylizeDiagram() {
  return useMutation({
    mutationFn: (input: { dsl: string; title: string; style?: string; vaultKeys?: Record<string, string> }) =>
      jpost<{ dataUrl: string; mime: string; prompt: string; style: string }>("/diagrams/stylize", input),
  });
}

export function useExportMermaid() {
  return useMutation({
    mutationFn: (dsl: string) => jpost<{ mermaid: string }>("/diagrams/export/mermaid", { dsl }),
  });
}

/* ─── Model registry hooks ───────────────────────────────────────────────── */

export interface ModelInfo {
  provider: string;
  id: string;
  displayName?: string;
  capabilities: string[];
  contextWindow?: number;
  score: number;
}

export function useAvailableModels(vaultKeys: Record<string, string>, vaultUrls: Record<string, string> = {}) {
  return useQuery({
    queryKey: ["models", "available", Object.keys(vaultKeys).sort().join(",")],
    queryFn: () => jpost<{ registry: Record<string, ModelInfo[]>; providerCount: number; totalModels: number }>("/ai/models/available", { vaultKeys, vaultUrls }),
    staleTime: 60 * 60 * 1000, // server caches 1h
    enabled: Object.keys(vaultKeys).length > 0,
  });
}

export function useSelectModelForTask() {
  return useMutation({
    mutationFn: (input: { task?: string; prompt?: string; vaultKeys?: Record<string, string>; vaultUrls?: Record<string, string> }) =>
      jpost<{ task: string; choice: { provider: string; model: ModelInfo; reason: string } | null; available: Record<string, string[]> }>("/ai/models/select", input),
  });
}

export function useInstantiateTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ templateId, params, save }: { templateId: string; params?: Record<string, unknown>; save?: boolean }) =>
      jpost<{ dsl: string; diagram?: Diagram; template?: DiagramTemplate }>(
        `/diagrams/catalog/${templateId}/instantiate`,
        { params: params ?? {}, save: !!save },
      ),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["diagrams"] }); },
  });
}
