"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./client";
import type * as S from "./schemas";

/* ─────────────────────────────────────────────────────────────
   TanStack Query hooks — one per backend route.
   Provides cache, refetch, optimistic updates, real-time polling.
   ───────────────────────────────────────────────────────────── */

// Polling cadences (refetchInterval) and stale times.
// staleTime = how long cached data is considered fresh → navigation returns
// instantly from cache, no loading flash, network only happens in background.
const RT = {
  fast:   { refetchInterval: 8_000,  staleTime: 5_000  },
  normal: { refetchInterval: 20_000, staleTime: 15_000 },
  slow:   { refetchInterval: 60_000, staleTime: 50_000 },
};

// ── Health ────────────────────────────────────────────────────
export const useHealth = () =>
  useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    ...RT.normal,
  });

// ── Cards ─────────────────────────────────────────────────────
export const useCards = () =>
  useQuery({
    queryKey: ["cards"],
    queryFn: api.listCards,
    ...RT.normal,
  });

export const useCard = (id: string | undefined) =>
  useQuery({
    queryKey: ["card", id],
    queryFn: () => api.getCard(id!),
    enabled: !!id,
    ...RT.normal,
  });

export const useCardTimeline = (id: string | undefined) =>
  useQuery({
    queryKey: ["card", id, "timeline"],
    queryFn: () => api.getCardTimeline(id!),
    enabled: !!id,
    ...RT.fast,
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
    ...RT.fast,
  });

export const useAgentStatus = (id: string | undefined) =>
  useQuery({
    queryKey: ["agent", id],
    queryFn: () => api.getAgentStatus(id!),
    enabled: !!id,
    ...RT.fast,
  });

// ── Sandbox ───────────────────────────────────────────────────
export const useSandboxJob = (jobId: string | undefined) =>
  useQuery({
    queryKey: ["sandbox", "job", jobId],
    queryFn: () => api.getSandboxJob(jobId!),
    enabled: !!jobId,
    ...RT.fast,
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
    ...RT.slow,
  });

export const useModelEndpoints = () =>
  useQuery({
    queryKey: ["models", "endpoints"],
    queryFn: api.listModelEndpoints,
    ...RT.slow,
  });

export const useRoutingStatus = () =>
  useQuery({
    queryKey: ["models", "routing-status"],
    queryFn: api.getRoutingStatus,
    ...RT.normal,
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
    ...RT.slow,
  });

// ── Keys ──────────────────────────────────────────────────────
export const useKeys = () =>
  useQuery({
    queryKey: ["keys"],
    queryFn: api.listKeys,
    ...RT.slow,
  });

export const useCreateKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: S.CreateKeyRequest) => api.createKey(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["keys"] }),
  });
};

export const useRotateKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.rotateKey(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["keys"] }),
  });
};

export const useRevokeKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.revokeKey(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["keys"] }),
  });
};

// ── RBAC ──────────────────────────────────────────────────────
export const useRbacUsers = () =>
  useQuery({
    queryKey: ["rbac", "users"],
    queryFn: api.listRbacUsers,
    ...RT.slow,
  });

export const useCreateRbacUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: S.CreateRbacUserRequest) => api.createRbacUser(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rbac", "users"] }),
  });
};

export const useUpdateRbacUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { id: string; payload: S.UpdateRbacUserRequest }) =>
      api.updateRbacUser(args.id, args.payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rbac", "users"] }),
  });
};

export const useDeleteRbacUser = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteRbacUser(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["rbac", "users"] }),
  });
};

export const useRbacAudit = () =>
  useQuery({ queryKey: ["rbac", "audit"], queryFn: api.listRbacAudit, ...RT.slow });

export const useRbacRoles = () =>
  useQuery({ queryKey: ["rbac", "roles"], queryFn: api.listRbacRoles, ...RT.slow });

// ── AI Engine Providers ───────────────────────────────────────
export const useAiProviders = () =>
  useQuery({
    queryKey: ["ai", "providers"],
    queryFn: api.listAiProviders,
    ...RT.slow,
  });

export const useSetAiProviderKey = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (args: { provider: string; api_key: string; enabled?: boolean }) =>
      api.setAiProviderKey(args.provider, { api_key: args.api_key, enabled: args.enabled }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["ai", "providers"] }),
  });
};

export const useTestAiProvider = () =>
  useMutation({
    mutationFn: (args: { provider: string; phase?: "see" | "predict" | "heal" }) =>
      api.testAiProvider(args.provider, args.phase ?? "see"),
  });

// ── Notifications ─────────────────────────────────────────────
export const useNotifications = (limit?: number) =>
  useQuery({
    queryKey: ["notifications", limit ?? 50],
    queryFn: () => api.listNotifications(limit),
    ...RT.fast,
  });

export const useMarkAllNotificationsRead = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api.markAllNotificationsRead(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
};

// ── Config ────────────────────────────────────────────────────
export const useGrafanaConfig = () =>
  useQuery({
    queryKey: ["config", "grafana"],
    queryFn: api.getGrafanaConfig,
    ...RT.slow,
  });

export const useSetGrafanaConfig = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { url: string; enabled?: boolean }) => api.setGrafanaConfig(payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["config", "grafana"] }),
  });
};

// ── Sessions ──────────────────────────────────────────────────
export const useSessions = () =>
  useQuery({
    queryKey: ["sessions"],
    queryFn: api.listSessions,
    ...RT.normal,
  });

export const useRevokeSession = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.revokeSession(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["sessions"] }),
  });
};

// ── Platforms ─────────────────────────────────────────────────
export const usePlatforms = () =>
  useQuery({
    queryKey: ["platforms"],
    queryFn: api.listPlatforms,
    ...RT.normal,
  });

export const useConnectPlatform = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.connectPlatform,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["platforms"] }),
  });
};

export const useSyncPlatform = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.syncPlatform(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["platforms"] }),
  });
};

export const useDisconnectPlatform = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.disconnectPlatform(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["platforms"] }),
  });
};

// ── Kanban Stories ─────────────────────────────────────────────────────────
export const useKanbanStories = () =>
  useQuery({
    queryKey: ["kanban", "stories"],
    queryFn: api.listKanbanStories,
    ...RT.normal,
  });

export const useKanbanStory = (id: string) =>
  useQuery({
    queryKey: ["kanban", "story", id],
    queryFn: () => api.getKanbanStory(id),
    enabled: Boolean(id),
    ...RT.normal,
  });

export const useUpdateKanbanStory = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: Record<string, unknown> }) =>
      api.updateKanbanStory(id, patch),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kanban"] }),
  });
};

export const useDeleteKanbanStory = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.deleteKanbanStory(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["kanban"] }),
  });
};

// ── Autonomous Orchestrator ────────────────────────────────────────────────
export const useOrchestratorStatus = () =>
  useQuery({
    queryKey: ["orchestrator", "status"],
    queryFn: api.getOrchestratorStatus,
    refetchInterval: 5_000,
    staleTime: 3_000,
  });

export const usePauseOrchestrator = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.pauseOrchestrator,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orchestrator"] }),
  });
};

export const useResumeOrchestrator = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.resumeOrchestrator,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orchestrator"] }),
  });
};

export const useSetOrchestratorMode = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (mode: "full" | "supervised" | "manual") => api.setOrchestratorMode(mode),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["orchestrator"] }),
  });
};

export const useTriggerCard = () =>
  useMutation({ mutationFn: (card_id: string) => api.triggerCard(card_id) });

// ── DevOps Connectors ──────────────────────────────────────────────────────
export const useDevOpsConnectors = () =>
  useQuery({
    queryKey: ["devops", "connectors"],
    queryFn: api.listDevOpsConnectors,
    refetchInterval: 15_000,
    staleTime: 8_000,
  });

export const useRegisterDevOpsConnector = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.registerDevOpsConnector,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["devops"] }),
  });
};

export const useRemoveDevOpsConnector = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.removeDevOpsConnector(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["devops"] }),
  });
};

export const useDevOpsAction = () =>
  useMutation({
    mutationFn: ({ id, action, params }: { id: string; action: string; params?: Record<string, unknown> }) =>
      api.devopsAction(id, action, params),
  });

export const useArgoCDApps = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "argocd", id],
    queryFn: () => api.getArgoCDApps(id!),
    enabled: !!id,
    refetchInterval: 15_000,
    staleTime: 8_000,
  });

export const useJenkinsPipelines = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "jenkins", id],
    queryFn: () => api.getJenkinsPipelines(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    staleTime: 10_000,
  });

export const useSonarProjects = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "sonarqube", id],
    queryFn: () => api.getSonarProjects(id!),
    enabled: !!id,
    refetchInterval: 30_000,
    staleTime: 20_000,
  });

export const useVaultMounts = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "vault", id],
    queryFn: () => api.getVaultMounts(id!),
    enabled: !!id,
    refetchInterval: 60_000,
    staleTime: 45_000,
  });

export const useGitHubWorkflows = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "github", id],
    queryFn: () => api.getGitHubWorkflows(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    staleTime: 10_000,
  });

export const useGitLabPipelines = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "gitlab", id],
    queryFn: () => api.getGitLabPipelines(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    staleTime: 10_000,
  });

export const useCircleCIBuilds = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "circleci", id],
    queryFn: () => api.getCircleCIBuilds(id!),
    enabled: !!id,
    refetchInterval: 25_000,
    staleTime: 15_000,
  });

export const useAzureDevOpsBuilds = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "azure-devops", id],
    queryFn: () => api.getAzureDevOpsBuilds(id!),
    enabled: !!id,
    refetchInterval: 25_000,
    staleTime: 15_000,
  });

export const useGCPCloudBuildRuns = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "gcp-cloudbuild", id],
    queryFn: () => api.getGCPCloudBuildRuns(id!),
    enabled: !!id,
    refetchInterval: 30_000,
    staleTime: 20_000,
  });

export const useAWSCodePipelines = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "aws-codepipeline", id],
    queryFn: () => api.getAWSCodePipelines(id!),
    enabled: !!id,
    refetchInterval: 30_000,
    staleTime: 20_000,
  });

export const useTektonPipelineRuns = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "tekton", id],
    queryFn: () => api.getTektonPipelineRuns(id!),
    enabled: !!id,
    refetchInterval: 20_000,
    staleTime: 15_000,
  });

export const useSpinnakerPipelines = (id: string | null) =>
  useQuery({
    queryKey: ["devops", "spinnaker", id],
    queryFn: () => api.getSpinnakerPipelines(id!),
    enabled: !!id,
    refetchInterval: 30_000,
    staleTime: 20_000,
  });

export const useDevOpsOrchestratorStatus = () =>
  useQuery({
    queryKey: ["devops", "orchestrator"],
    queryFn: api.getDevOpsOrchestratorStatus,
    refetchInterval: 10_000,
    staleTime: 5_000,
  });


// ── BrainCore Python (:8000) ──────────────────────────────────
export const useBraincoreHealth = () =>
  useQuery({
    queryKey: ["braincore", "health"],
    queryFn: api.braincoreHealth,
    ...RT.normal,
  });

export const useBraincoreAvailable = () =>
  useQuery({
    queryKey: ["braincore", "available"],
    queryFn: api.braincoreAvailable,
    ...RT.normal,
  });

export const useBraincoreModelStatus = () =>
  useQuery({
    queryKey: ["braincore", "model-status"],
    queryFn: api.braincoreModelStatus,
    ...RT.normal,
  });

export const useBraincoreFinetuneStatus = () =>
  useQuery({
    queryKey: ["braincore", "finetune-status"],
    queryFn: api.braincoreFinetuneStatus,
    ...RT.slow,
  });

export const useBraincoreKnowledgeList = () =>
  useQuery({
    queryKey: ["braincore", "knowledge"],
    queryFn: api.braincoreKnowledgeList,
    ...RT.slow,
  });

export const useBraincoreAgentSessions = () =>
  useQuery({
    queryKey: ["braincore", "agent", "sessions"],
    queryFn: api.braincoreAgentSessions,
    ...RT.normal,
  });

export const useBraincoreAgentSession = (sessionId: string | undefined) =>
  useQuery({
    queryKey: ["braincore", "agent", "session", sessionId],
    queryFn: () => api.braincoreAgentSession(sessionId!),
    enabled: !!sessionId,
    ...RT.fast,
  });

export const useBraincoreMemorySearch = (query: string | undefined) =>
  useQuery({
    queryKey: ["braincore", "memory", "search", query],
    queryFn: () => api.braincoreMemorySearch(query!),
    enabled: !!query && query.length > 2,
    staleTime: 30_000,
  });

// Mutations
export const useBraincoreIngestDocument = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ title, content }: { title: string; content: string }) =>
      api.braincoreIngestDocument(title, content),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useBraincoreIngestUrl = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (url: string) => api.braincoreIngestUrl(url),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useBraincoreKnowledgeDelete = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => api.braincoreKnowledgeDelete(sourceId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useBraincoreKnowledgeRefresh = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (sourceId: string) => api.braincoreKnowledgeRefresh(sourceId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "knowledge"] }),
  });
};

export const useBraincoreMemoryStore = () =>
  useMutation({
    mutationFn: ({ content, tags }: { content: string; tags?: string[] }) =>
      api.braincoreMemoryStore(content, tags),
  });

export const useBraincoreFinetuneTrigger = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (dataset?: string) => api.braincoreFinetuneTrigger(dataset),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "finetune-status"] }),
  });
};

export const useBraincoreAgentStart = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (objective: string) => api.braincoreAgentStart(objective),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["braincore", "agent", "sessions"] }),
  });
};

export const useBraincoreResearch = () =>
  useMutation({
    mutationFn: (query: string) => api.braincoreResearch(query),
  });
