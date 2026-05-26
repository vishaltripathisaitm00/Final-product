import type {
  ApiKey,
  AgentControl,
  AuditEntry,
  AssetInventory,
  AuthSession,
  AuthUser,
  AutomationWorkflow,
  BackendAction,
  BackendSummary,
  Connector,
  ConnectPlatformInput,
  CustomRole,
  DevtoolsFlag,
  DocsItem,
  EventItem,
  GovernanceControl,
  Healing,
  HealingPlanInput,
  Incident,
  Level,
  Metrics,
  NotificationItem,
  ObservabilitySignal,
  OracleAttachment,
  OracleQuery,
  Platform,
  PlatformDashboard,
  PortalItem,
  RecoveryPlan,
  RbacRole,
  SecurityScan,
  Session,
  Webhook,
} from "./types";
import { authToken } from "./authStore";

export function getApiBase(): string {
  const envBase = (import.meta.env.VITE_API_BASE ?? "").replace(/\/$/, "");
  if (typeof window === "undefined") return envBase;
  try {
    const persisted = window.localStorage.getItem("aether.ui");
    const apiBase = persisted ? JSON.parse(persisted)?.state?.apiBase : "";
    return typeof apiBase === "string" && apiBase.trim() ? apiBase.replace(/\/$/, "") : envBase;
  } catch {
    return envBase;
  }
}

/** Default per-request hard timeout. Without this, hung proxies (e.g. when
 *  aether-server isn't running) leave UI spinners forever — login was the
 *  most visible victim. 12s is plenty for any healthy backend call. */
const DEFAULT_REQUEST_TIMEOUT_MS = 12_000;

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS): Promise<T> {
  const url = `${getApiBase()}/api/v1${path}`;
  const headers: HeadersInit = {
    ...(init.body ? { "content-type": "application/json" } : {}),
    ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}),
    ...(init.headers ?? {}),
  };
  // Always race against a hard timeout. AbortSignal.timeout throws DOMException
  // ('TimeoutError') after the deadline — caught below and turned into a
  // human-readable error so users see why the spinner stopped.
  let res: Response;
  try {
    res = await fetch(url, {
      headers,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
      ...init,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      throw new Error(`Backend unreachable on ${path}. Is aether-server running on :4317?`);
    }
    if (err instanceof TypeError) {
      throw new Error(`Network error on ${path}. Check VITE_API_PROXY + aether-server status.`);
    }
    throw err;
  }
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    let detail = body;
    try {
      const parsed = JSON.parse(body) as { message?: string; error?: string };
      detail = parsed.message ?? parsed.error ?? body;
    } catch {
    }
    throw new Error(`${res.status} ${res.statusText} on ${path}${detail ? ` · ${detail}` : ""}`);
  }
  return (await res.json()) as T;
}

/** A document produced by the documentation engine. */
export interface GeneratedDocRef {
  id: string | null;
  title: string;
  filename: string;
  format: string;
  mime: string;
  size_bytes: number;
  download_url: string | null;
}

/**
 * Upload a real file (multipart/form-data) and regenerate it per `instruction`.
 * Bypasses the JSON `request` helper because the body is `FormData` — the
 * browser must set the multipart `Content-Type` boundary itself.
 */
export async function uploadAndRegenerate(
  file: File,
  instruction: string,
  outputFormat: string,
): Promise<GeneratedDocRef> {
  const form = new FormData();
  form.append("file", file);
  form.append("instruction", instruction);
  form.append("output_format", outputFormat);
  const res = await fetch(`${getApiBase()}/api/v1/docs/upload-and-regenerate`, {
    method: "POST",
    headers: { ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}) },
    body: form,
    signal: AbortSignal.timeout(180_000),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`${res.status} ${res.statusText}${body ? ` · ${body}` : ""}`);
  }
  const json = (await res.json()) as { document: GeneratedDocRef };
  return json.document;
}

/** Fetch a stored document with auth and trigger a browser download. */
export async function downloadGeneratedDoc(ref: GeneratedDocRef): Promise<void> {
  if (!ref.download_url) throw new Error("document was not stored — nothing to download");
  const res = await fetch(`${getApiBase()}${ref.download_url}`, {
    headers: { ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}) },
  });
  if (!res.ok) throw new Error(`download failed: ${res.status} ${res.statusText}`);
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = ref.filename || `${ref.title}.${ref.format}`;
  window.document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

/** Document history rows from `GET /docs/history`. */
export interface DocHistoryRow {
  id: string;
  title: string;
  format: string;
  size_bytes: number;
  created_at?: string;
}

export const listGeneratedDocs = () => request<DocHistoryRow[]>("/docs/history");

/** Lightweight ping used by Login to surface a "backend offline" banner. */
export async function probeBackend(): Promise<{ ok: boolean; reason?: string }> {
  try {
    const r = await fetch(`${getApiBase()}/api/v1/health`, {
      signal: AbortSignal.timeout(3_000),
    });
    if (!r.ok) return { ok: false, reason: `backend returned ${r.status}` };
    return { ok: true };
  } catch (err) {
    if (err instanceof DOMException && err.name === "TimeoutError") {
      return { ok: false, reason: "aether-server unreachable (timeout). Start it with: cd ui && npm run dev:server" };
    }
    return { ok: false, reason: "aether-server unreachable. Start it with: cd ui && npm run dev:server" };
  }
}

export interface ConnectedAiProviderStatus {
  provider: "groq" | "cerebras" | "sambanova" | string;
  label: string;
  enabled: boolean;
  api_key_set: boolean;
  masked_key?: string | null;
  see_model: string;
  predict_model: string;
  heal_model: string;
  model_options?: {
    see?: string[];
    predict?: string[];
    heal?: string[];
  };
}

export interface ConnectedAiProviderTest {
  provider: string;
  label: string;
  phase: "see" | "predict" | "heal";
  model: string;
  ok: boolean;
  latency_ms: number;
  response_preview: string;
  attempted_models?: string[];
  selected_fallback?: boolean;
  warning?: string;
}

export interface OracleAiStatus {
  active: boolean;
  provider_name: string;
  tier: string;
  provider_count: number;
  available_providers: string[];
  hosted_providers?: ConnectedAiProviderStatus[];
  fallback_enabled: boolean;
}

export interface OperatorModeConfig {
  mode: "audited" | "autonomous";
  updated_at: string;
}

export const api = {
  login: (username: string, password: string) =>
    request<AuthSession>("/auth/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => request<{ ok: boolean }>("/auth/logout", { method: "POST" }),
  me: () =>
    request<{ authenticated: boolean; user: AuthUser | null; capabilities: Record<string, boolean>; source?: "rust" | "local" }>("/auth/me"),
  rbacUsers: () => request<{ items: AuthUser[] }>("/rbac/users").then((r) => r.items),
  createRbacUser: (data: Partial<AuthUser> & { password: string; username: string }) =>
    request<AuthUser>("/rbac/users", { method: "POST", body: JSON.stringify(data) }),
  updateRbacUser: (id: string, data: Partial<AuthUser> & { password?: string }) =>
    request<{ ok: boolean }>(`/rbac/users/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(data) }),
  deleteRbacUser: (id: string) =>
    request<{ ok: boolean }>(`/rbac/users/${encodeURIComponent(id)}`, { method: "DELETE" }),
  rbacAudit: () => request<{ items: AuditEntry[] }>("/rbac/audit").then((r) => r.items),
  rbacRoles: () => request<{ defaults: RbacRole[]; custom: CustomRole[] }>("/rbac/roles"),
  createCustomRole: (data: Pick<CustomRole, "name" | "description" | "permissions">) =>
    request<CustomRole>("/rbac/roles", { method: "POST", body: JSON.stringify(data) }),
  metrics: () => request<Metrics>("/metrics"),
  platforms: () => request<{ items: Platform[] }>("/platforms").then((r) => r.items),
  platformDashboard: (id: string) =>
    request<PlatformDashboard>(`/platforms/${encodeURIComponent(id)}/dashboard`),
  connectPlatform: (data: ConnectPlatformInput) =>
    request<Platform>("/platforms", { method: "POST", body: JSON.stringify(data) }),
  syncPlatform: (id: string) =>
    request<PlatformDashboard>(`/platforms/${encodeURIComponent(id)}/sync`, { method: "POST" }),
  disconnectPlatform: (id: string) =>
    request<{ ok: boolean }>(`/platforms/${encodeURIComponent(id)}`, { method: "DELETE" }),
  events: (q: { limit?: number; level?: Level } = {}) => {
    const sp = new URLSearchParams();
    if (q.limit) sp.set("limit", String(q.limit));
    if (q.level) sp.set("level", q.level);
    const qs = sp.toString();
    return request<{ items: EventItem[] }>(`/events${qs ? `?${qs}` : ""}`).then((r) => r.items);
  },
  notifications: (q: { limit?: number } = {}) => {
    const sp = new URLSearchParams();
    if (q.limit) sp.set("limit", String(q.limit));
    const qs = sp.toString();
    return request<{ items: NotificationItem[] }>(`/notifications${qs ? `?${qs}` : ""}`).then((r) => r.items);
  },
  operatorMode: () => request<OperatorModeConfig>("/config/mode"),
  setOperatorMode: (mode: OperatorModeConfig["mode"]) =>
    request<OperatorModeConfig>("/config/mode", {
      method: "POST",
      body: JSON.stringify({ mode }),
    }),
  healings: () => request<{ items: Healing[] }>("/healings").then((r) => r.items),
  createHealing: (data: HealingPlanInput) =>
    request<Healing>("/healings", { method: "POST", body: JSON.stringify(data) }),
  sessions: () => request<{ items: Session[] }>("/sessions").then((r) => r.items),
  keys: () => request<{ items: ApiKey[] }>("/keys").then((r) => r.items),
  oracle: () => request<{ items: OracleQuery[] }>("/oracle").then((r) => r.items),
  oracleStatus: () => request<OracleAiStatus>("/oracle/status"),
  oracleReset: () => request<{ ok: boolean }>("/oracle/reset", { method: "POST" }),

  // Spec folder — AI work captured per platform.
  specEntries: (platform?: string, limit?: number) => {
    const sp = new URLSearchParams();
    if (platform) sp.set("platform", platform);
    if (limit) sp.set("limit", String(limit));
    return request<{ items: Array<{ id: string; platform: string; platform_slug: string; title: string; created_at: string; tool_call_count: number; has_manifest: boolean; provider?: string; actor?: string; commit_sha: string | null }> }>(`/spec/entries${sp.toString() ? `?${sp}` : ""}`);
  },
  specEntry: (platform: string, folder: string) =>
    request<{ meta: { id: string; title: string; created_at: string }; files: Record<string, string> }>(`/spec/entries/${encodeURIComponent(platform)}/${encodeURIComponent(folder)}`),

  // Reports & email.
  emailStatus: () => request<{ configured: boolean; transport: string; dry_run_dir: string }>("/email/status"),
  emailConfig: () => request<{ host?: string; port?: number; secure?: boolean; user?: string; pass?: string; from?: string; enabled?: boolean; source: "env" | "stored" | "none" }>("/email/config"),
  emailConfigSet: (cfg: { host?: string; port?: number; secure?: boolean; user?: string; pass?: string; from?: string; enabled?: boolean }) =>
    request<{ ok: boolean; config: unknown }>("/email/config", { method: "POST", body: JSON.stringify(cfg) }),
  emailTest: (to: string) =>
    request<{ ok: boolean; transport: string; message_id?: string; dry_run_path?: string; error?: string }>("/email/test", { method: "POST", body: JSON.stringify({ to }) }),

  billingStatus: () => request<{ configured: boolean; spend: { provider: string | null; month: string; amount_usd: number | null; status: string; detail?: string } }>("/billing/status"),
  billingConfig: () => request<{ provider?: "aws" | "gcp" | "azure"; primary?: string; secondary?: string; scope?: string; monthly_ceiling_usd?: number; enabled?: boolean; source: "stored" | "none" }>("/billing/config"),
  billingConfigSet: (cfg: { provider?: "aws" | "gcp" | "azure"; primary?: string; secondary?: string; scope?: string; monthly_ceiling_usd?: number; enabled?: boolean }) =>
    request<{ ok: boolean; warning?: string; config: unknown }>("/billing/config", { method: "POST", body: JSON.stringify(cfg) }),

  lintStatus: () => request<{ installed: boolean; path: string; version: string }>("/sne/lint/status"),
  lintBootstrap: () => request<{ installed: boolean; path: string; version: string }>("/sne/lint/bootstrap", { method: "POST" }),
  listStacks: () => request<{ stacks: Array<{ id: string; label: string; description: string; default_namespace: string; parts: number }> }>("/sne/stacks"),
  getStack: (id: string) => request<{ id: string; label: string; manifest_yaml: string; default_namespace: string; description: string; parts: number }>(`/sne/stacks/${encodeURIComponent(id)}`),
  reportGenerateUrl: (format: "pdf" | "xlsx" | "html", title?: string) => `${getApiBase()}/api/v1/reports/generate?format=${format}${title ? `&title=${encodeURIComponent(title)}` : ""}`,
  reportGenerate: async (format: "pdf" | "xlsx" | "html", title?: string, subtitle?: string): Promise<Blob> => {
    const res = await fetch(`${getApiBase()}/api/v1/reports/generate`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(authToken() ? { authorization: `Bearer ${authToken()}` } : {}) },
      body: JSON.stringify({ format, title, subtitle }),
    });
    if (!res.ok) throw new Error(`Report generation failed: ${res.status}`);
    return res.blob();
  },
  reportSend: (data: { to: string | string[]; subject: string; title?: string; subtitle?: string; formats?: ("pdf" | "xlsx")[] }) =>
    request<{ ok: boolean; transport: string; message_id?: string; dry_run_path?: string; error?: string }>("/reports/send", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  emailIncidentAlert: (to: string | string[], attachReport = true) =>
    request<{ ok: boolean; transport: string }>("/email/incident-alert", {
      method: "POST",
      body: JSON.stringify({ to, attachReport }),
    }),
  emailApproval: (data: { to: string | string[]; actor: string; action: string; target: string; diff?: string; approveUrl?: string; denyUrl?: string }) =>
    request<{ ok: boolean; transport: string }>("/email/approval", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  // 90s — agentic tool loops (multi-iteration LLM round-trips, multi-agent
  // fan-out, optional kubectl calls) routinely exceed the 12s default.
  ask: (question: string, provider?: string, attachments?: OracleAttachment[], permissionMode?: "plan" | "auto" | "full_access") =>
    // 4-minute ceiling: a multi-step agentic task (deploy + watch + verify
    // readiness) legitimately runs well past 90s. The SSE `ask-stream`
    // path stays primary; this is the synchronous fallback budget.
    request<OracleQuery>("/oracle/ask", {
      method: "POST",
      body: JSON.stringify({ question, provider, attachments, permission_mode: permissionMode }),
    }, 240_000),
  securityScans: () => request<{ items: SecurityScan[] }>("/security/scans").then((r) => r.items),
  automationWorkflows: () => request<{ items: AutomationWorkflow[] }>("/automation/workflows").then((r) => r.items),
  connectors: () => request<{ items: Connector[] }>("/connectors").then((r) => r.items),
  webhooks: () => request<{ items: Webhook[] }>("/connectors/webhooks").then((r) => r.items),
  governanceControls: () => request<{ items: GovernanceControl[] }>("/governance/controls").then((r) => r.items),
  assetsInventory: () => request<{ items: AssetInventory[] }>("/assets/inventory").then((r) => r.items),
  observabilitySignals: () => request<{ items: ObservabilitySignal[] }>("/observability/signals").then((r) => r.items),
  docsItems: () => request<{ items: DocsItem[] }>("/docs/items").then((r) => r.items),
  devtoolsFlags: () => request<{ items: DevtoolsFlag[] }>("/devtools/flags").then((r) => r.items),
  incidents: () => request<{ items: Incident[] }>("/incidents").then((r) => r.items),
  recoveryPlans: () => request<{ items: RecoveryPlan[] }>("/recovery/plans").then((r) => r.items),
  agents: () => request<{ items: AgentControl[] }>("/agents").then((r) => r.items),
  portalItems: () => request<{ items: PortalItem[] }>("/portal/items").then((r) => r.items),
  backendSummary: () => request<BackendSummary>("/backend/summary"),
  backendActions: () => request<{ items: BackendAction[] }>("/backend/actions").then((r) => r.items),
  runBackendAction: (id: string, payload: Record<string, unknown>) =>
    request<Record<string, unknown>>(`/backend/actions/${encodeURIComponent(id)}`, {
      method: "POST",
      body: JSON.stringify({ payload }),
    }),
  createAgenticApproval: (data: Record<string, unknown>) =>
    request<{ approval: Record<string, unknown>; next_actions?: Record<string, unknown> }>("/agentic/approval", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  agenticOps: () => request<{
    sandbox_runner: Record<string, unknown>;
    evidence_worker: Record<string, unknown>;
    queued_knowledge: Record<string, unknown>[];
    executions: Record<string, unknown>[];
    timeline: Record<string, unknown>[];
  }>("/agentic/ops"),
  replayBrainCoreKnowledge: () =>
    request<{ attempted: number; results: Record<string, unknown>[] }>("/agentic/replay-knowledge", { method: "POST" }),
  convertAgenticPlan: (data: Record<string, unknown>) =>
    request<{ execution: Record<string, unknown>; healing?: Record<string, unknown>; next_actions: Record<string, unknown> }>("/agentic/convert", {
      method: "POST",
      body: JSON.stringify(data),
    }),
  rollbackAgenticExecution: (id: string) =>
    request<{ execution: Record<string, unknown> }>(`/agentic/executions/${encodeURIComponent(id)}/rollback`, { method: "POST" }),
  startLoraTraining: (data: Record<string, unknown> = {}) =>
    request<{ job: Record<string, unknown> }>("/agentic/training/lora", { method: "POST", body: JSON.stringify(data) }),
  runModelEvaluation: (data: Record<string, unknown> = {}) =>
    request<{ evaluation: Record<string, unknown> }>("/agentic/evaluations/run", { method: "POST", body: JSON.stringify(data) }),
  connectedAiProviders: () => request<ConnectedAiProviderStatus[]>("/ai-engine/providers"),
  setConnectedAiProviderKey: (provider: string, apiKey: string, enabled = true) =>
    request<ConnectedAiProviderStatus>(`/ai-engine/providers/${encodeURIComponent(provider)}/key`, {
      method: "POST",
      body: JSON.stringify({ api_key: apiKey, enabled }),
    }),
  testConnectedAiProvider: (provider: string, phase: "see" | "predict" | "heal" = "see") =>
    request<ConnectedAiProviderTest>(`/ai-engine/providers/${encodeURIComponent(provider)}/test`, {
      method: "POST",
      body: JSON.stringify({ phase }),
    }),
  setPlatformModel: (provider: string, phase: string, model: string) =>
    request<Record<string, unknown>>("/ai-engine/config/platform-model", {
      method: "POST",
      body: JSON.stringify({ provider, phase, model }),
    }),
  ansibleExecutions: () => request<{ items: Record<string, unknown>[] }>("/ansible/executions").then((r) => r.items),
  terraformRuns: () => request<{ items: Record<string, unknown>[] }>("/terraform/runs").then((r) => r.items),

  revokeSession: (id: string) =>
    request<{ ok: boolean }>(`/sessions/${id}/revoke`, { method: "POST" }),
  rotateKey: (id: string) =>
    request<{ ok: boolean }>(`/keys/${id}/rotate`, { method: "POST" }),
  revokeKey: (id: string) =>
    request<{ ok: boolean }>(`/keys/${id}/revoke`, { method: "POST" }),
  createKey: (scope: string[], owner: string) =>
    request<ApiKey>("/keys", { method: "POST", body: JSON.stringify({ scope, owner }) }),
  advanceHealing: (id: string) =>
    request<{ ok: boolean; execution?: Record<string, unknown>; evidence?: Record<string, unknown> }>(`/healings/${id}/advance`, { method: "POST" }),
  acknowledgeEvent: (id: string) =>
    request<{ ok: boolean }>(`/events/${id}/acknowledge`, { method: "POST" }),
  toggleFlag: (id: string, enabled: boolean) =>
    request<{ ok: boolean }>(`/devtools/flags/${id}`, { method: "PATCH", body: JSON.stringify({ enabled }) }),
  toggleWorkflow: (id: string, status: string) =>
    request<{ ok: boolean }>(`/automation/workflows/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  toggleAgent: (id: string, status: string) =>
    request<{ ok: boolean }>(`/agents/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }),
  declareIncident: (data: { title: string; severity: string; service: string }) =>
    request<Incident>("/incidents", { method: "POST", body: JSON.stringify(data) }),
  resolveIncident: (id: string) =>
    request<{ ok: boolean }>(`/incidents/${id}/resolve`, { method: "POST" }),
  sandboxHealth: () =>
    request<{ ok: boolean; kind: boolean; kubectl: boolean }>("/sandbox/health"),
  runSandboxPipeline: (data: {
    manifest_yaml: string;
    namespace?: string;
    auto_promote?: boolean;
    target_kubeconfig_b64?: string;
    target_platform?: string;
  }) =>
    request<{ ok: boolean; result: Record<string, unknown> }>("/sandbox/pipeline", {
      method: "POST",
      body: JSON.stringify(data),
    }),
};
