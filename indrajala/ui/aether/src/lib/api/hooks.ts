"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type * as S from "./schemas";

/* ─────────────────────────────────────────────────────────────
   TanStack Query hooks — one per backend route.
   Provides cache, refetch, optimistic updates, real-time polling.
   ───────────────────────────────────────────────────────────── */

// Polling cadences. Kept conservative — every active page mounts ~5 of these
// queries, so aggressive intervals visibly slow the GUI down.
const RT = {
  fast: 8_000,
  normal: 20_000,
  slow: 60_000,
};

// ── Health ────────────────────────────────────────────────────
export const useHealth = () =>
  useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: RT.normal,
  });

// ── Cards ─────────────────────────────────────────────────────
export const useCards = () =>
  useQuery({
    queryKey: ["cards"],
    queryFn: api.listCards,
    refetchInterval: RT.normal,
  });

export const useCard = (id: string | undefined) =>
  useQuery({
    queryKey: ["card", id],
    queryFn: () => api.getCard(id!),
    enabled: !!id,
    refetchInterval: RT.normal,
  });

export const useCardTimeline = (id: string | undefined) =>
  useQuery({
    queryKey: ["card", id, "timeline"],
    queryFn: () => api.getCardTimeline(id!),
    enabled: !!id,
    refetchInterval: RT.fast,
  });

export const useCreateCard = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: S.CreateCardRequest) => api.createCard(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
};

export const useUpdateCard = (id: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: S.UpdateCardRequest) => api.updateCard(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cards"] });
      qc.invalidateQueries({ queryKey: ["card", id] });
    },
  });
};

// ── Workflow actions ──────────────────────────────────────────
export const useStartInvestigation = (cardId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.startInvestigation(cardId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["card", cardId] });
      qc.invalidateQueries({ queryKey: ["card", cardId, "timeline"] });
    },
  });
};

export const useGenerateFix = (cardId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.generateFix(cardId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["card", cardId] }),
  });
};

export const useTestFix = (cardId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.testFix(cardId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["card", cardId] }),
  });
};

export const useRequestApproval = (cardId: string) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.requestApproval(cardId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["card", cardId] }),
  });
};

// ── Approvals ─────────────────────────────────────────────────
export const useApproveAction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (approvalId: string) => api.approveAction(approvalId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
};

export const useRejectAction = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { approvalId: string; reason?: string }) =>
      api.rejectAction(args.approvalId, args.reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cards"] }),
  });
};

// ── Agents ────────────────────────────────────────────────────
export const useAgents = () =>
  useQuery({
    queryKey: ["agents", "active"],
    queryFn: api.listActiveAgents,
    refetchInterval: RT.fast,
  });

export const useAgentStatus = (id: string | undefined) =>
  useQuery({
    queryKey: ["agent", id],
    queryFn: () => api.getAgentStatus(id!),
    enabled: !!id,
    refetchInterval: RT.fast,
  });

// ── Sandbox ───────────────────────────────────────────────────
export const useSandboxJob = (jobId: string | undefined) =>
  useQuery({
    queryKey: ["sandbox", "job", jobId],
    queryFn: () => api.getSandboxJob(jobId!),
    enabled: !!jobId,
    refetchInterval: RT.fast,
  });

export const useCreateSandboxSession = () =>
  useMutation({
    mutationFn: (cardId?: string) => api.createSandboxSession(cardId),
  });

export const useCreateSandboxJob = () =>
  useMutation({
    mutationFn: (args: { sessionId: string; command: string }) =>
      api.createSandboxJob(args.sessionId, args.command),
  });

// ── Models ────────────────────────────────────────────────────
export const useModels = () =>
  useQuery({
    queryKey: ["models", "available"],
    queryFn: api.listAvailableModels,
    refetchInterval: RT.slow,
  });

export const useModelEndpoints = () =>
  useQuery({
    queryKey: ["models", "endpoints"],
    queryFn: api.listModelEndpoints,
    refetchInterval: RT.slow,
  });

export const useSetModelRoute = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.setModelRoute,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["models"] }),
  });
};

// ── Knowledge ─────────────────────────────────────────────────
export const useAddKnowledgeSource = () =>
  useMutation({ mutationFn: api.addKnowledgeSource });

export const useUploadDocument = () =>
  useMutation({ mutationFn: api.uploadDocument });

// ── Learning ──────────────────────────────────────────────────
export const useLearningPatterns = () =>
  useQuery({
    queryKey: ["learning", "patterns"],
    queryFn: api.listLearningPatterns,
    refetchInterval: RT.slow,
  });
