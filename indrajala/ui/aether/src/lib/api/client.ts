import { z } from "zod";
import * as S from "./schemas";

/* ─────────────────────────────────────────────────────────────
   Indrajāla V2 API client — typed, Zod-validated, error-safe.
   • 8s default timeout (AbortController)
   • Automatic retry on network/5xx (exponential backoff, 2 tries)
   • In-flight request dedup so 5 mounted hooks don't make 5 calls
   • Loose Zod parsing (logs in dev, never crashes the UI)
   ───────────────────────────────────────────────────────────── */

// Always route through the Next.js proxy (/api/v1 rewrites to BFF).
// Never embed the BFF host in client code — that would break CORS and HTTPS.
export const API_BASE = "/api/v1";

const DEFAULT_TIMEOUT_MS = 8_000;
const MAX_RETRIES = 2;

class ApiError extends Error {
  status: number;
  detail?: string;
  constructor(message: string, status: number, detail?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

/* In-flight dedup: identical GET requests share the same promise.
   Keyed by method+url+body. Cleared as soon as the promise settles. */
const inflight = new Map<string, Promise<unknown>>();

function backoff(attempt: number): number {
  // 0 → 0ms, 1 → 250ms, 2 → 750ms (jittered)
  return attempt === 0 ? 0 : attempt * 250 + Math.random() * 200;
}

async function rawFetch(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: ac.signal });
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit & { token?: string; timeoutMs?: number; retry?: boolean }
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const method = init?.method ?? "GET";
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem("aether.token");
    if (stored) headers.set("Authorization", `Bearer ${stored}`);
  }
  if (init?.token) headers.set("Authorization", `Bearer ${init.token}`);

  const timeoutMs = init?.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const allowRetry = init?.retry !== false && (method === "GET" || method === "HEAD");

  // Dedup key — only meaningful for GETs (no body); ignore for mutations
  const dedupKey = method === "GET" ? `${method} ${url}` : null;
  if (dedupKey && inflight.has(dedupKey)) {
    return inflight.get(dedupKey)! as Promise<T>;
  }

  const exec = async (): Promise<T> => {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt <= (allowRetry ? MAX_RETRIES : 0); attempt++) {
      if (attempt > 0) await new Promise((r) => setTimeout(r, backoff(attempt)));
      try {
        const res = await rawFetch(url, { ...init, headers, cache: "no-store" }, timeoutMs);
        const text = await res.text();
        let json: unknown = null;
        if (text) {
          try { json = JSON.parse(text); } catch { /* non-JSON response */ }
        }

        if (!res.ok) {
          // Retry only on transient errors (5xx, 408, 429)
          const retriable = res.status >= 500 || res.status === 408 || res.status === 429;
          const errDetail =
            json && typeof json === "object" && "error" in json
              ? String((json as { error: unknown }).error)
              : res.statusText;
          const err = new ApiError(`API ${res.status}`, res.status, errDetail);
          if (allowRetry && retriable && attempt < MAX_RETRIES) {
            lastErr = err;
            continue;
          }
          throw err;
        }

        const parsed = schema.safeParse(json);
        if (!parsed.success) {
          if (process.env.NODE_ENV !== "production") {
            console.warn(`[api] ${path} schema mismatch`, parsed.error.issues);
          }
          return json as T;
        }
        return parsed.data;
      } catch (e) {
        lastErr = e;
        // AbortError from timeout — retry if allowed
        const isAbort = e instanceof DOMException && e.name === "AbortError";
        const isNet = e instanceof TypeError; // network errors throw TypeError in fetch
        if (allowRetry && (isAbort || isNet) && attempt < MAX_RETRIES) continue;
        throw e;
      }
    }
    throw lastErr ?? new Error("request failed");
  };

  const promise = exec().finally(() => {
    if (dedupKey) inflight.delete(dedupKey);
  });
  if (dedupKey) inflight.set(dedupKey, promise);
  return promise;
}

/* ── Health (public) ──────────────────────────────────────── */
export const api = {
  health: () => request("/health", S.HealthResponse, { timeoutMs: 3000 }),

  /* ── Signals (public) ─────────────────────────────────── */
  ingestSignal: (payload: S.SignalIngestRequest) =>
    request("/signals/ingest", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  /* ── Cards ────────────────────────────────────────────── */
  listCards: () => request("/cards", S.CardListResponse),

  getCard: (id: string) =>
    request(`/cards/${id}`, S.CardDetail),

  createCard: (payload: S.CreateCardRequest) =>
    request("/cards", S.CreateCardResponse, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  updateCard: (id: string, payload: S.UpdateCardRequest) =>
    request(`/cards/${id}`, z.any(), {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),

  getCardTimeline: (id: string) =>
    request(`/cards/${id}/timeline`, S.CardTimelineResponse),

  /* ── Workflows (per-card actions) ─────────────────────── */
  startInvestigation: (cardId: string) =>
    request(`/cards/${cardId}/start-investigation`, S.WorkflowResponse, {
      method: "POST",
      body: "{}",
    }),
  generateFix: (cardId: string) =>
    request(`/cards/${cardId}/generate-fix`, S.WorkflowResponse, {
      method: "POST",
      body: "{}",
    }),
  testFix: (cardId: string) =>
    request(`/cards/${cardId}/test-fix`, S.WorkflowResponse, {
      method: "POST",
      body: "{}",
    }),
  requestApproval: (cardId: string) =>
    request(`/cards/${cardId}/request-approval`, S.WorkflowResponse, {
      method: "POST",
      body: "{}",
    }),

  /* ── Approvals (HITL) ─────────────────────────────────── */
  approveAction: (approvalId: string) =>
    request(`/approvals/${approvalId}/approve`, S.ApprovalDecisionResponse, {
      method: "POST",
      body: "{}",
    }),
  rejectAction: (approvalId: string, reason?: string) =>
    request(`/approvals/${approvalId}/reject`, S.ApprovalDecisionResponse, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  /* ── Agents ───────────────────────────────────────────── */
  listActiveAgents: () => request("/agents/active", S.AgentListResponse),
  getAgentStatus: (id: string) =>
    request(`/agents/${id}/status`, S.AgentStatusResponse),
  updateAgentControl: (id: string, patch: { status?: string; mode?: string }) =>
    request(`/agents/${id}`, z.any(), {
      method: "PATCH",
      body: JSON.stringify(patch),
    }),

  /* ── Sandbox ──────────────────────────────────────────── */
  createSandboxSession: (cardId?: string) =>
    request("/sandbox/sessions", S.SandboxSessionResponse, {
      method: "POST",
      body: JSON.stringify({ card_id: cardId }),
    }),
  createSandboxJob: (sessionId: string, command: string) =>
    request("/sandbox/jobs", z.any(), {
      method: "POST",
      body: JSON.stringify({ session_id: sessionId, command }),
    }),
  getSandboxJob: (jobId: string) =>
    request(`/sandbox/jobs/${jobId}`, S.SandboxJob),

  /* ── Models ───────────────────────────────────────────── */
  listAvailableModels: () => request("/models/available", S.ModelListResponse),
  listModelEndpoints: () => request("/models/endpoints", S.ModelEndpointListResponse),
  setModelRoute: (payload: z.infer<typeof S.SetModelRouteRequest>) =>
    request("/models/routes", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getRoutingStatus: () => request("/models/routing-status", S.RoutingStatusResponse),

  /* ── Knowledge ────────────────────────────────────────── */
  addKnowledgeSource: (payload: z.infer<typeof S.AddKnowledgeSourceRequest>) =>
    request("/knowledge/sources", S.KnowledgeSourceResponse, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  uploadDocument: (payload: z.infer<typeof S.UploadDocumentRequest>) =>
    request("/knowledge/documents/upload", S.UploadDocumentResponse, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  /* ── Learning ─────────────────────────────────────────── */
  listLearningPatterns: () =>
    request("/learning/patterns", S.LearningPatternListResponse),

  /* ── Keys ─────────────────────────────────────────────── */
  listKeys: () => request("/keys", S.KeyListResponse),
  createKey: (payload: S.CreateKeyRequest) =>
    request("/keys", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  rotateKey: (id: string) =>
    request(`/keys/${id}/rotate`, z.any(), { method: "POST", body: "{}" }),
  revokeKey: (id: string) =>
    request(`/keys/${id}/revoke`, z.any(), { method: "POST", body: "{}" }),

  /* ── RBAC ─────────────────────────────────────────────── */
  listRbacUsers: () => request("/rbac/users", S.RbacUserListResponse),
  createRbacUser: (payload: S.CreateRbacUserRequest) =>
    request("/rbac/users", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  updateRbacUser: (id: string, payload: S.UpdateRbacUserRequest) =>
    request(`/rbac/users/${id}`, z.any(), {
      method: "PATCH",
      body: JSON.stringify(payload),
    }),
  deleteRbacUser: (id: string) =>
    request(`/rbac/users/${id}`, z.any(), { method: "DELETE" }),
  listRbacAudit: () => request("/rbac/audit", z.any()),
  listRbacRoles: () => request("/rbac/roles", z.any()),

  /* ── AI Engine Providers ──────────────────────────────── */
  listAiProviders: () => request("/ai-engine/providers", S.ConnectedAiProvidersResponse),
  setAiProviderKey: (provider: string, payload: z.infer<typeof S.SetAiProviderKeyRequest>) =>
    request(`/ai-engine/providers/${provider}/key`, z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  testAiProvider: (provider: string, phase: "see" | "predict" | "heal" = "see") =>
    request(`/ai-engine/providers/${provider}/test`, z.any(), {
      method: "POST",
      body: JSON.stringify({ phase }),
    }),
  setAiProviderModel: (provider: string, phase: "see" | "predict" | "heal", model: string) =>
    request(`/ai-engine/config/platform-model`, z.any(), {
      method: "POST",
      body: JSON.stringify({ provider, phase, model }),
    }),
  /* ── Custom AI Providers ─────────────────────────────── */
  listCustomAiProviders: () => request("/ai-engine/custom-providers", z.any()),
  upsertCustomAiProvider: (data: { id: string; label: string; endpoint: string; apiKey?: string; model: string }) =>
    request("/ai-engine/custom-providers", z.any(), { method: "POST", body: JSON.stringify(data) }),
  setCustomAiProviderEnabled: (id: string, enabled: boolean) =>
    request(`/ai-engine/custom-providers/${id}/enabled`, z.any(), { method: "PATCH", body: JSON.stringify({ enabled }) }),
  deleteCustomAiProvider: (id: string) =>
    request(`/ai-engine/custom-providers/${id}`, z.any(), { method: "DELETE" }),
  testCustomAiProvider: (id: string, phase: "see" | "predict" | "heal" = "see") =>
    request(`/ai-engine/custom-providers/${id}/test`, z.any(), { method: "POST", body: JSON.stringify({ phase }) }),

  /* ── Notifications ────────────────────────────────────── */
  listNotifications: (limit?: number) =>
    request(`/notifications${limit ? `?limit=${limit}` : ""}`, S.NotificationListResponse),
  markAllNotificationsRead: () =>
    request("/notifications/read-all", z.any(), { method: "POST", body: "{}" }),
  markNotificationRead: (id: string) =>
    request(`/notifications/${id}/read`, z.any(), { method: "POST", body: "{}" }),

  /* ── Config (Grafana, operator mode) ──────────────────── */
  getGrafanaConfig: () => request("/config/grafana", S.GrafanaConfig),
  setGrafanaConfig: (payload: { url: string; enabled?: boolean }) =>
    request("/config/grafana", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getOperatorMode: () => request("/config/mode", z.any()),
  setOperatorMode: (mode: "audited" | "autonomous") =>
    request("/config/mode", z.any(), {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),

  /* ── Sessions ─────────────────────────────────────────── */
  listSessions: () => request("/sessions", S.SessionListResponse),
  revokeSession: (id: string) =>
    request(`/sessions/${id}/revoke`, z.any(), { method: "POST", body: "{}" }),

  /* ── Platforms ────────────────────────────────────────── */
  listPlatforms: () => request("/platforms", z.any()),
  connectPlatform: (payload: {
    name: string;
    platform_type: string;
    api_url?: string;
    token?: string;
    username?: string;
    password?: string;
    kubeconfig?: string;
  }) =>
    request("/platforms", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  syncPlatform: (id: string) =>
    request(`/platforms/${id}/sync`, z.any(), { method: "POST", body: "{}" }),
  disconnectPlatform: (id: string) =>
    request(`/platforms/${id}`, z.any(), { method: "DELETE" }),
  getPlatformDashboard: (id: string) =>
    request(`/platforms/${id}/dashboard`, z.any()),

  /* ── Kanban Stories ─────────────────────────────────── */
  listKanbanStories: () => request("/kanban/stories", z.any()),
  getKanbanStory: (id: string) => request(`/kanban/stories/${id}`, z.any()),
  updateKanbanStory: (id: string, patch: Record<string, unknown>) =>
    request(`/kanban/stories/${id}`, z.any(), { method: "PATCH", body: JSON.stringify(patch) }),
  deleteKanbanStory: (id: string) =>
    request(`/kanban/stories/${id}`, z.any(), { method: "DELETE" }),

  /* ── Autonomous Orchestrator ─────────────────────────── */
  getOrchestratorStatus: () => request("/ai/orchestrator/status", z.any()),
  pauseOrchestrator: () =>
    request("/ai/orchestrator/pause", z.any(), { method: "POST", body: "{}" }),
  resumeOrchestrator: () =>
    request("/ai/orchestrator/resume", z.any(), { method: "POST", body: "{}" }),
  setOrchestratorMode: (mode: "full" | "supervised" | "manual") =>
    request("/ai/orchestrator/mode", z.any(), {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  triggerCard: (card_id: string) =>
    request("/ai/orchestrator/trigger", z.any(), {
      method: "POST",
      body: JSON.stringify({ card_id }),
    }),

  /* ── DevOps Connectors ───────────────────────────────── */
  listDevOpsConnectors: () => request("/devops/connectors", z.any()),
  registerDevOpsConnector: (payload: {
    kind: string;
    name: string;
    url: string;
    token?: string;
    username?: string;
    password?: string;
  }) =>
    request("/devops/connectors", z.any(), {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  removeDevOpsConnector: (id: string) =>
    request(`/devops/connectors/${id}`, z.any(), { method: "DELETE" }),
  healthCheckDevOpsConnector: (id: string) =>
    request(`/devops/connectors/${id}/health`, z.any(), { method: "POST", body: "{}" }),
  devopsAction: (id: string, action: string, params?: Record<string, unknown>) =>
    request(`/devops/connectors/${id}/action`, z.any(), {
      method: "POST",
      body: JSON.stringify({ action, params }),
    }),
  getArgoCDApps: (id: string) => request(`/devops/argocd/${id}/apps`, z.any()),
  getJenkinsPipelines: (id: string) => request(`/devops/jenkins/${id}/pipelines`, z.any()),
  getSonarProjects: (id: string) => request(`/devops/sonarqube/${id}/projects`, z.any()),
  getVaultMounts: (id: string) => request(`/devops/vault/${id}/mounts`, z.any()),
  getGitHubWorkflows: (id: string) => request(`/devops/github/${id}/workflows`, z.any()),
  getGitLabPipelines: (id: string) => request(`/devops/gitlab/${id}/pipelines`, z.any()),
  getCircleCIBuilds: (id: string) => request(`/devops/circleci/${id}/builds`, z.any()),
  getAzureDevOpsBuilds: (id: string) => request(`/devops/azure-devops/${id}/builds`, z.any()),
  getGCPCloudBuildRuns: (id: string) => request(`/devops/gcp-cloudbuild/${id}/builds`, z.any()),
  getAWSCodePipelines: (id: string) => request(`/devops/aws-codepipeline/${id}/pipelines`, z.any()),
  getTektonPipelineRuns: (id: string) => request(`/devops/tekton/${id}/pipelineruns`, z.any()),
  getSpinnakerPipelines: (id: string) => request(`/devops/spinnaker/${id}/pipelines`, z.any()),
  getDevOpsOrchestratorStatus: () => request("/devops/orchestrator/status", z.any()),

  /* ── Grafana Provisioning ────────────────────────────── */
  grafanaProvisionInit: () =>
    request("/grafana/provision/init", z.any(), { method: "POST", body: "{}" }),

  /* ── BrainCore Python (:8000) ────────────────────────── */
  braincoreHealth:       () => request("/braincore/health",        S.BraincoreHealth),
  braincoreAvailable:    () => request("/braincore/available",     S.BraincoreAvailable),
  braincoreModelStatus:  () => request("/braincore/model/status",  S.BraincoreModelStatus),
  braincoreFinetuneStatus: () => request("/braincore/finetune/status", S.BraincoreFinetuneStatus),
  braincoreKnowledgeList: () => request("/braincore/knowledge",    S.BraincoreKnowledgeList),
  braincoreMemorySearch: (query: string, limit = 10) =>
    request("/braincore/memory/search", S.BraincoreMemorySearchResult, {
      method: "POST",
      body: JSON.stringify({ query, limit }),
    }),
  braincoreMemoryStore: (content: string, tags?: string[]) =>
    request("/braincore/memory/store", z.any(), {
      method: "POST",
      body: JSON.stringify({ content, tags }),
    }),
  braincoreIngestDocument: (title: string, content: string) =>
    request("/braincore/ingest/document", z.any(), {
      method: "POST",
      body: JSON.stringify({ title, content }),
    }),
  braincoreIngestUrl: (url: string) =>
    request("/braincore/ingest/url", z.any(), {
      method: "POST",
      body: JSON.stringify({ url }),
    }),
  braincoreKnowledgeDelete: (sourceId: string) =>
    request(`/braincore/knowledge/${sourceId}`, z.any(), { method: "DELETE" }),
  braincoreKnowledgeRefresh: (sourceId: string) =>
    request(`/braincore/knowledge/refresh/${sourceId}`, z.any(), { method: "POST", body: "{}" }),
  braincoreResearch: (query: string) =>
    request("/braincore/research/run", z.any(), {
      method: "POST",
      body: JSON.stringify({ query }),
    }),
  braincoreEmbed: (text: string) =>
    request("/braincore/embed", z.any(), {
      method: "POST",
      body: JSON.stringify({ text }),
    }),
  braincoreFinetuneTrigger: (dataset?: string) =>
    request("/braincore/finetune/trigger", z.any(), {
      method: "POST",
      body: JSON.stringify({ dataset }),
    }),
  braincoreAgentSessions: () =>
    request("/braincore/agent/sessions", S.BraincoreAgentSessionList),
  braincoreAgentSession: (sessionId: string) =>
    request(`/braincore/agent/session/${sessionId}`, S.BraincoreAgentSession),
  braincoreAgentStart: (objective: string) =>
    request("/braincore/agent/start", z.any(), {
      method: "POST",
      body: JSON.stringify({ objective }),
    }),
};

export { ApiError };
