import { z } from "zod";
import * as S from "./schemas";

/* ─────────────────────────────────────────────────────────────
   Indrajāla V2 API client — typed, Zod-validated, error-safe.
   Tightly coupled to the api-server crate (25 routes).
   ───────────────────────────────────────────────────────────── */

export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:3000";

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

async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit & { token?: string }
): Promise<T> {
  const url = `${API_BASE}${path}`;
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (typeof window !== "undefined") {
    const stored = window.localStorage.getItem("aether.token");
    if (stored) headers.set("Authorization", `Bearer ${stored}`);
  }
  if (init?.token) headers.set("Authorization", `Bearer ${init.token}`);

  const res = await fetch(url, { ...init, headers, cache: "no-store" });
  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try { json = JSON.parse(text); } catch { /* not JSON */ }
  }

  if (!res.ok) {
    const errDetail =
      json && typeof json === "object" && "error" in json
        ? String((json as { error: unknown }).error)
        : res.statusText;
    throw new ApiError(`API ${res.status}`, res.status, errDetail);
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    // Allow loose parsing for unknown shapes — log but don't crash
    if (process.env.NODE_ENV !== "production") {
      console.warn(`[api] ${path} schema mismatch`, parsed.error.issues);
    }
    return json as T;
  }
  return parsed.data;
}

/* ── Health (public) ──────────────────────────────────────── */
export const api = {
  health: () => request("/health", S.HealthResponse),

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
};

export { ApiError };
