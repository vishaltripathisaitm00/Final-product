import { env } from "./env.js";
import { logger } from "./logger.js";
import type {
  EventDoc,
  HealingDoc,
  MetricsSnapshot,
  PlatformDashboardDoc,
  PlatformDoc,
  PlatformStatus,
} from "./types.js";

type JsonObject = Record<string, unknown>;
type BackendMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface BackendActionDescriptor {
  id: string;
  label: string;
  resource: string;
  method: BackendMethod;
  path: string;
  description: string;
  pathParams?: string[];
  payloadExample: JsonObject;
}

interface BackendActionDefinition extends BackendActionDescriptor {
  auth?: boolean;
}

export class BackendHttpError extends Error {
  readonly status: number;
  constructor(message: string, status = 502) {
    super(message);
    this.name = "BackendHttpError";
    this.status = status;
  }
}

/** A BFF-issued local fallback token (prefix `local_`) is unknown to the
 *  Rust backend, so forwarding it is guaranteed to 401. We intercept early
 *  to (a) avoid a wasted round-trip + rate-limit burn, and (b) surface a
 *  clear, actionable 401 to the operator instead of a laundered 500. */
function isLocalFallbackToken(t?: string): boolean {
  return typeof t === "string" && t.startsWith("local_");
}

let disabledUntil = 0;
let lastError = "";

export function backendBridgeInfo() {
  return {
    configured: Boolean(env.indrajalaBackendUrl),
    url: env.indrajalaBackendUrl,
    disabledUntil,
    lastError,
    hasToken: Boolean(env.indrajalaBackendToken),
  };
}

async function backendJson<T>(
  path: string,
  init: RequestInit = {},
  auth = true,
  opts: { throwHttp?: boolean; userToken?: string; timeoutMs?: number } = {},
): Promise<T | null> {
  if (!env.indrajalaBackendUrl) return null;
  if (Date.now() < disabledUntil && init.method === undefined) return null;

  const timeoutMs = opts.timeoutMs ?? env.backendTimeoutMs;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (init.body && !headers.has("content-type")) headers.set("content-type", "application/json");
  // Per-request user token wins over the optional static service token.
  // This is what makes session-scoped routes (e.g. /platforms which require
  // Admin) succeed when the BFF acts on behalf of an authenticated operator.
  if (!headers.has("authorization")) {
    if (opts.userToken) {
      if (isLocalFallbackToken(opts.userToken)) {
        const msg =
          "Backend session not established (local fallback token in use). Log out and log back in while the Rust backend is reachable.";
        lastError = `401 Unauthorized on ${path} · ${msg}`;
        clearTimeout(timeout);
        if (opts.throwHttp) throw new BackendHttpError(lastError, 401);
        return null;
      }
      headers.set("authorization", `Bearer ${opts.userToken}`);
    } else if (auth && env.indrajalaBackendToken) {
      headers.set("authorization", `Bearer ${env.indrajalaBackendToken}`);
    }
  }

  try {
    const response = await fetch(`${env.indrajalaBackendUrl}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      lastError = `${response.status} ${response.statusText} on ${path}${detail ? ` · ${detail.slice(0, 240)}` : ""}`;
      if (response.status >= 500 || response.status === 404) disabledUntil = Date.now() + 2500;
      if (opts.throwHttp) throw new BackendHttpError(lastError, response.status);
      return null;
    }
    lastError = "";
    if (response.status === 204) return {} as T;
    const text = await response.text();
    if (!text.trim()) return {} as T;
    return JSON.parse(text) as T;
  } catch (err) {
    if (err instanceof BackendHttpError) throw err;
    const aborted = err instanceof Error && err.name === "AbortError";
    lastError = aborted
      ? `Backend timed out after ${timeoutMs}ms on ${path}`
      : (err instanceof Error ? err.message : String(err));
    disabledUntil = Date.now() + 5000;
    logger.debug({ err: lastError, path }, "Rust backend bridge unavailable");
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/** The most recent backend transport failure (timeout / network), for
 *  callers that need to surface a real reason instead of a bare null. */
export function lastBackendError(): string {
  return lastError;
}

export async function fetchBackendHealth() {
  return backendJson<JsonObject>("/health", {}, false);
}

export async function forwardBackendJson(
  path: string,
  method: BackendMethod,
  payload?: JsonObject,
  token?: string,
  auth = true,
  timeoutMs?: number,
): Promise<JsonObject> {
  const headers = new Headers();
  if (token) headers.set("authorization", `Bearer ${token}`);
  const result = await backendJson<JsonObject>(path, {
    method,
    headers,
    ...(payload === undefined ? {} : { body: JSON.stringify(payload) }),
  }, auth, { throwHttp: true, timeoutMs });
  if (result === null) {
    // backendJson returns null ONLY for a transport failure (timeout /
    // connection) — HTTP errors throw. Surface the real reason so the
    // caller never has to fall back to a meaningless "no_response".
    return {
      error: "backend_unreachable",
      detail: lastBackendError() || "The Rust backend did not respond (timeout or connection failure).",
      path,
      hint: "The operation may still be running on the cluster. Run a read-only query (kubectl_list / kubectl_get) to confirm the actual state before retrying any mutation.",
    };
  }
  return result;
}

export async function fetchBackendRuntimeMetrics(): Promise<JsonObject | null> {
  return backendJson<JsonObject>("/api/v1/metrics/runtime", {}, false);
}

export async function fetchBackendPlatforms(userToken?: string): Promise<PlatformDoc[] | null> {
  const payload = await backendJson<JsonObject>("/api/v1/platforms", {}, true, { userToken });
  const items = Array.isArray(payload?.platforms) ? payload.platforms : null;
  return items ? items.map(normalizePlatform) : null;
}

export async function fetchBackendPlatformDashboard(id: string, userToken?: string): Promise<PlatformDashboardDoc | null> {
  const payload = await backendJson<JsonObject>(`/api/v1/platforms/${encodeURIComponent(id)}/dashboard`, {}, true, { userToken });
  return payload ? normalizePlatformDashboard(payload) : null;
}

export async function connectBackendPlatform(
  input: {
    name: string;
    platform_type: string;
    api_url?: string;
    token?: string;
    username?: string;
    password?: string;
    kubeconfig?: string;
  },
  userToken?: string,
): Promise<PlatformDoc | null> {
  const payload = await backendJson<JsonObject>("/api/v1/platforms", {
    method: "POST",
    body: JSON.stringify(input),
  }, true, { throwHttp: true, userToken });
  return payload ? normalizePlatform(payload) : null;
}

export async function deleteBackendPlatform(id: string, userToken?: string): Promise<JsonObject | null> {
  return backendJson<JsonObject>(`/api/v1/platforms/${encodeURIComponent(id)}`, {
    method: "DELETE",
  }, true, { throwHttp: true, userToken });
}

export async function syncBackendPlatform(id: string, userToken?: string): Promise<PlatformDashboardDoc | null> {
  const payload = await backendJson<JsonObject>(`/api/v1/platforms/${encodeURIComponent(id)}/sync`, {
    method: "POST",
  }, true, { throwHttp: true, userToken });
  return payload ? normalizePlatformDashboard(payload) : null;
}

export async function fetchBackendEvents(): Promise<EventDoc[] | null> {
  const payload = await backendJson<unknown>("/api/v1/events", {}, false);
  const list = Array.isArray(payload) ? payload : Array.isArray((payload as JsonObject | null)?.events) ? ((payload as JsonObject).events as unknown[]) : null;
  return list ? list.map(normalizeEvent) : null;
}

export async function askBackendOracle(question: string, provider?: string) {
  return backendJson<JsonObject>("/api/v1/oracle/ask", {
    method: "POST",
    body: JSON.stringify({ question, provider }),
  }, false);
}

export async function fetchBackendHealingPlans(): Promise<HealingDoc[] | null> {
  const payload = await backendJson<JsonObject>("/api/v1/healing/plans");
  const plans = Array.isArray(payload?.plans) ? payload.plans : null;
  return plans ? plans.map(normalizeHealingPlan) : null;
}

export async function createBackendHealingPlan(input: {
  target: string;
  action: string;
  dry_run?: boolean;
  reason?: string;
}): Promise<JsonObject | null> {
  return backendJson<JsonObject>("/api/v1/healing/plans", {
    method: "POST",
    body: JSON.stringify(input),
  }, true, { throwHttp: true });
}

export async function approveBackendHealingPlan(id: string, decision = "approve", note?: string): Promise<JsonObject | null> {
  return backendJson<JsonObject>(`/api/v1/healing/plans/${encodeURIComponent(id)}/approve`, {
    method: "POST",
    body: JSON.stringify({ decision, note }),
  }, true, { throwHttp: true });
}

export async function executeBackendHealingPlan(id: string): Promise<JsonObject | null> {
  return backendJson<JsonObject>(`/api/v1/healing/plans/${encodeURIComponent(id)}/execute`, {
    method: "POST",
  }, true, { throwHttp: true });
}

export async function fetchBackendHealingExecutions(): Promise<JsonObject[] | null> {
  const payload = await backendJson<JsonObject>("/api/v1/healing/executions");
  return extractItems(payload, "executions");
}

export async function fetchBackendOracleStatus(): Promise<JsonObject | null> {
  return backendJson<JsonObject>("/api/v1/oracle/status", {}, false);
}

export async function fetchBackendSandboxHealth(userToken?: string): Promise<JsonObject | null> {
  return backendJson<JsonObject>("/api/v1/sandbox/health", {}, false, { userToken });
}

export interface SandboxPipelineInput {
  manifest_yaml: string;
  namespace?: string;
  auto_promote?: boolean;
  target_kubeconfig_b64?: string;
  target_platform?: string;
}

export async function runBackendSandboxPipeline(
  input: SandboxPipelineInput,
  userToken?: string,
): Promise<JsonObject | null> {
  return backendJson<JsonObject>(
    "/api/v1/sandbox/pipeline",
    { method: "POST", body: JSON.stringify(input) },
    true,
    { throwHttp: true, userToken },
  );
}

export async function setBackendOracleKey(input: { api_key: string; provider?: string; mode?: string }): Promise<JsonObject | null> {
  return backendJson<JsonObject>("/api/v1/oracle/set-key", {
    method: "POST",
    body: JSON.stringify(input),
  }, true, { throwHttp: true });
}

const RESOURCE_ENDPOINTS = [
  ["oracle-status", "Oracle status", "/api/v1/oracle/status", "providers"],
  ["capabilities", "Capabilities", "/api/v1/backend/capabilities", "capabilities"],
  ["admin-users", "Admin users", "/api/v1/admin/users", "users"],
  ["admin-security", "Admin security", "/api/v1/admin/security", "settings"],
  ["admin-audit", "Admin audit", "/api/v1/admin/audit", "audit"],
  ["admin-ai-providers", "AI providers", "/api/v1/admin/ai/providers", "providers"],
  ["workspaces", "Workspaces", "/api/v1/workspaces", "workspaces"],
  ["approvals", "Approvals", "/api/v1/approvals", "approvals"],
  ["jobs", "Jobs", "/api/v1/jobs", "jobs"],
  ["dead-letter", "Dead letters", "/api/v1/jobs/dead-letter", "jobs"],
  ["backups", "Backups", "/api/v1/backups", "backups"],
  ["scans", "Scans", "/api/v1/scans", "scans"],
  ["vulnerabilities", "Vulnerabilities", "/api/v1/vulnerabilities", "vulnerabilities"],
  ["knowledge", "Knowledge", "/api/v1/knowledge/nodes", "nodes"],
  ["webhooks", "Webhooks", "/api/v1/webhooks", "webhooks"],
  ["plugins", "Plugins", "/api/v1/plugins", "plugins"],
  ["secret-rotations", "Secret rotations", "/api/v1/secrets/rotations", "rotations"],
  ["prerequisites", "Prerequisites", "/api/v1/prerequisites", "catalog"],
  ["runtime-prerequisites", "Runtime prerequisites", "/api/v1/prerequisites/runtime", "catalog"],
  ["stack-updates", "Stack updates", "/api/v1/stack/updates", "records"],
  ["plans", "Execution plans", "/api/v1/plans", "plans"],
  ["exports", "Exports", "/api/v1/exports", "exports"],
  ["terraform", "Terraform runs", "/api/v1/terraform/runs", "terraform_runs"],
  ["ansible", "Ansible executions", "/api/v1/ansible/executions", "ansible_executions"],
  ["gitops", "GitOps syncs", "/api/v1/gitops/syncs", "gitops_syncs"],
  ["plugin-executions", "Plugin executions", "/api/v1/plugins/executions", "plugin_executions"],
  ["scim-reconciliations", "SCIM reconciliations", "/api/v1/scim/reconciliations", "scim_reconciliations"],
  ["scim-users", "SCIM users", "/api/v1/scim/v2/Users", "Resources"],
  ["scim-groups", "SCIM groups", "/api/v1/scim/v2/Groups", "Resources"],
  ["discoveries", "Platform discoveries", "/api/v1/platform-discoveries", "platform_discoveries"],
  ["notification-channels", "Notification channels", "/api/v1/notifications/channels", "channels"],
  ["approval-notifications", "Approval notifications", "/api/v1/notifications/approvals", "notifications"],
  ["rollback", "Rollback revisions", "/api/v1/rollback/revisions", "rollback_revisions"],
  ["restarts", "Workload restarts", "/api/v1/workloads/restarts", "workload_restarts"],
  ["sla", "SLA", "/api/v1/sla", "sla_records"],
  ["costs", "Costs", "/api/v1/costs", "cost_records"],
  ["healing-executions", "Healing executions", "/api/v1/healing/executions", "executions"],
] as const;

const BACKEND_ACTIONS: readonly BackendActionDefinition[] = [
  {
    id: "platform.delete",
    label: "Disconnect platform",
    resource: "platforms",
    method: "DELETE",
    path: "/api/v1/platforms/{id}",
    pathParams: ["id"],
    description: "Remove a connected platform from the Rust backend.",
    payloadExample: { id: "platform-id" },
  },
  {
    id: "healing.create",
    label: "Create healing plan",
    resource: "healings",
    method: "POST",
    path: "/api/v1/healing/plans",
    description: "Plan a dry-run or guarded remediation.",
    payloadExample: { target: "prod/api-gateway", action: "restart", dry_run: true, reason: "Operator requested from AETHER" },
  },
  {
    id: "healing.approve",
    label: "Approve healing plan",
    resource: "healings",
    method: "POST",
    path: "/api/v1/healing/plans/{id}/approve",
    pathParams: ["id"],
    description: "Approve or reject a pending healing plan.",
    payloadExample: { id: "plan-id", decision: "approve", note: "Approved from AETHER" },
  },
  {
    id: "healing.execute",
    label: "Execute healing plan",
    resource: "healings",
    method: "POST",
    path: "/api/v1/healing/plans/{id}/execute",
    pathParams: ["id"],
    description: "Execute an approved healing plan.",
    payloadExample: { id: "plan-id" },
  },
  {
    id: "agentic.approval",
    label: "Create agentic approval",
    resource: "approvals",
    method: "POST",
    path: "/api/v1/agentic/approval",
    description: "Create a five-layer approval ticket from a planner/critic agentic workflow.",
    payloadExample: {
      objective: "Create guarded Ansible hardening workflow",
      target_platform: "kubernetes",
      environment: "production",
      planner_output: { artifact_type: "ansible" },
      critic_report: { approval_required: true, sandbox_required: true },
    },
  },
  {
    id: "oracle.set-key",
    label: "Confirm BrainCore local AI",
    resource: "oracle-status",
    method: "POST",
    path: "/api/v1/oracle/set-key",
    description: "Clear external provider state and keep NARADA routed to BrainCore.",
    payloadExample: { provider: "braincore" },
  },
  {
    id: "approval.create",
    label: "Create approval",
    resource: "approvals",
    method: "POST",
    path: "/api/v1/approvals",
    description: "Create a five-layer approval envelope for a guarded action.",
    payloadExample: { workspace_id: "ws-prod", action: "restart", target: "prod/api-gateway" },
  },
  {
    id: "approval.respond",
    label: "Respond to approval",
    resource: "approvals",
    method: "POST",
    path: "/api/v1/approvals/{id}/respond",
    pathParams: ["id"],
    description: "Approve, deny, modify, or defer an approval.",
    payloadExample: { id: "approval-id", response: "approve", evidence: "Checked blast radius" },
  },
  {
    id: "job.create",
    label: "Queue job",
    resource: "jobs",
    method: "POST",
    path: "/api/v1/jobs",
    description: "Queue a backend background job.",
    payloadExample: { workspace_id: "ws-prod", job_type: "diagnostic", payload: { mutating: false }, priority: 100 },
  },
  {
    id: "job.start",
    label: "Start job",
    resource: "jobs",
    method: "POST",
    path: "/api/v1/jobs/{id}/start",
    pathParams: ["id"],
    description: "Move a queued job to running.",
    payloadExample: { id: "job-id" },
  },
  {
    id: "job.complete",
    label: "Complete job",
    resource: "jobs",
    method: "POST",
    path: "/api/v1/jobs/{id}/complete",
    pathParams: ["id"],
    description: "Mark a running job completed.",
    payloadExample: { id: "job-id" },
  },
  {
    id: "job.fail",
    label: "Fail job",
    resource: "jobs",
    method: "POST",
    path: "/api/v1/jobs/{id}/fail",
    pathParams: ["id"],
    description: "Move a job to retry/dead-letter with an error.",
    payloadExample: { id: "job-id", error: "Manual failure from AETHER", retry: false },
  },
  {
    id: "backup.create",
    label: "Create backup",
    resource: "backups",
    method: "POST",
    path: "/api/v1/backups",
    description: "Create a platform backup after approval.",
    payloadExample: { workspace_id: "ws-prod", platform_id: "platform-id", approval_id: "approval-id", namespaces: ["default"] },
  },
  {
    id: "restore.create",
    label: "Create restore",
    resource: "backups",
    method: "POST",
    path: "/api/v1/restores",
    description: "Start a restore from a backup.",
    payloadExample: { backup_id: "backup-id", platform_id: "platform-id", approval_id: "approval-id" },
  },
  {
    id: "scan.create",
    label: "Create scan",
    resource: "scans",
    method: "POST",
    path: "/api/v1/scans",
    description: "Launch a security or infra scan.",
    payloadExample: { workspace_id: "ws-prod", platform_id: "platform-id", scan_type: "container", scanner_name: "trivy" },
  },
  {
    id: "knowledge.create",
    label: "Create knowledge node",
    resource: "knowledge",
    method: "POST",
    path: "/api/v1/knowledge/nodes",
    description: "Store operator knowledge for search and RCA.",
    payloadExample: { workspace_id: "ws-prod", category: "runbook", title: "Restart gateway safely", body: "Steps...", tags: ["gateway", "restart"], related: [] },
  },
  {
    id: "webhook.create",
    label: "Create webhook",
    resource: "webhooks",
    method: "POST",
    path: "/api/v1/webhooks",
    description: "Register an outgoing webhook integration.",
    payloadExample: { workspace_id: "ws-prod", name: "Slack alerts", url: "https://hooks.example", events: ["approval.created"] },
  },
  {
    id: "webhook.test",
    label: "Test webhook",
    resource: "webhooks",
    method: "POST",
    path: "/api/v1/webhooks/{id}/test",
    pathParams: ["id"],
    description: "Send a test delivery through a webhook.",
    payloadExample: { id: "webhook-id" },
  },
  {
    id: "plugin.create",
    label: "Create plugin",
    resource: "plugins",
    method: "POST",
    path: "/api/v1/plugins",
    description: "Register a backend automation plugin.",
    payloadExample: { name: "diagnostic-plugin", version: "0.1.0", platform_types: ["kubernetes"], checksum: "sha256-placeholder", enabled: false },
  },
  {
    id: "plugin.invoke",
    label: "Invoke plugin",
    resource: "plugins",
    method: "POST",
    path: "/api/v1/plugins/{id}/invoke",
    pathParams: ["id"],
    description: "Invoke a registered backend plugin.",
    payloadExample: { id: "plugin-id", execution_type: "diagnostic", input: { target: "platform-id" } },
  },
  {
    id: "secret.rotate",
    label: "Rotate secret",
    resource: "secret-rotations",
    method: "POST",
    path: "/api/v1/secrets/rotations",
    description: "Create a zero-downtime secret rotation task.",
    payloadExample: { workspace_id: "ws-prod", platform_id: "platform-id", secret_kind: "api-token", approval_id: "approval-id", zero_downtime: true },
  },
  {
    id: "prerequisite.ensure",
    label: "Ensure prerequisite",
    resource: "prerequisites",
    method: "POST",
    path: "/api/v1/prerequisites/ensure",
    description: "Install or verify one managed prerequisite.",
    payloadExample: { spec: { name: "kubectl", kind: "binary", version: "latest" } },
  },
  {
    id: "prerequisite.runtime-install",
    label: "Install runtime prerequisites",
    resource: "runtime-prerequisites",
    method: "POST",
    path: "/api/v1/prerequisites/runtime",
    description: "Install or verify hardware, multimodal, and local model runtime tools from online or air-gap bundles.",
    payloadExample: { ids: ["tpm2-tools", "yubikey-manager", "brainflow", "whisper", "tesseract", "piper", "ollama"], mode: "auto", dry_run: false, allow_sudo: true, bundle_dirs: ["./deploy/airgap/prerequisites"] },
  },
  {
    id: "prerequisite.bundle-plan",
    label: "Build bundle plan",
    resource: "runtime-prerequisites",
    method: "POST",
    path: "/api/v1/prerequisites/runtime/bundle-plan",
    description: "Return the required air-gap artifact names and bundle directories for selected runtime prerequisites.",
    payloadExample: { ids: [] },
  },
  {
    id: "stack.check",
    label: "Check stack updates",
    resource: "stack-updates",
    method: "POST",
    path: "/api/v1/stack/updates",
    description: "Check managed targets for available updates.",
    payloadExample: { workspace_id: "ws-prod", targets: [], auto_queue_jobs: false },
  },
  {
    id: "plan.create",
    label: "Create execution plan",
    resource: "plans",
    method: "POST",
    path: "/api/v1/plans",
    description: "Create a backend execution plan.",
    payloadExample: { workspace_id: "ws-prod", title: "Gateway maintenance", goal: "Restart safely", platform_id: "platform-id", steps: [] },
  },
  {
    id: "export.create",
    label: "Create export",
    resource: "exports",
    method: "POST",
    path: "/api/v1/exports",
    description: "Create a runtime export.",
    payloadExample: { workspace_id: "ws-prod", format: "json", destination: "local", payload: {} },
  },
  {
    id: "terraform.run",
    label: "Run Terraform",
    resource: "terraform",
    method: "POST",
    path: "/api/v1/terraform/runs",
    description: "Run a Terraform plan/apply request.",
    payloadExample: { workspace_id: "ws-prod", workspace_name: "indrajala", run_type: "plan", files: {}, variables: {}, approval_id: "approval-id" },
  },
  {
    id: "ansible.run",
    label: "Run Ansible",
    resource: "ansible",
    method: "POST",
    path: "/api/v1/ansible/executions",
    description: "Run an Ansible playbook in check or apply mode.",
    payloadExample: { workspace_id: "ws-prod", platform_id: "platform-id", playbook_name: "diagnostic.yml", playbook_content: "---\n- hosts: all\n  tasks: []\n", check_mode: true },
  },
  {
    id: "gitops.sync",
    label: "Run GitOps sync",
    resource: "gitops",
    method: "POST",
    path: "/api/v1/gitops/syncs",
    description: "Run a GitOps repository sync.",
    payloadExample: { workspace_id: "ws-prod", platform_id: "platform-id", repository_url: "https://github.com/example/repo", branch: "main", path: "clusters/prod", dry_run: true },
  },
  {
    id: "scim.reconcile",
    label: "Reconcile SCIM",
    resource: "scim-reconciliations",
    method: "POST",
    path: "/api/v1/scim/reconciliations",
    description: "Run identity reconciliation.",
    payloadExample: { workspace_id: "ws-prod", reconciliation_type: "full", apply_group_roles: true },
  },
  {
    id: "discovery.create",
    label: "Discover platform",
    resource: "discoveries",
    method: "POST",
    path: "/api/v1/platform-discoveries",
    description: "Discover platform resources from an endpoint/config.",
    payloadExample: { workspace_id: "ws-prod", platform_type: "kubernetes", endpoint: "https://cluster.example", config: {} },
  },
  {
    id: "notification.create",
    label: "Create notification channel",
    resource: "notification-channels",
    method: "POST",
    path: "/api/v1/notifications/channels",
    description: "Create an approval/operations notification channel.",
    payloadExample: { workspace_id: "ws-prod", channel_type: "webhook", name: "Ops", target: "https://hooks.example", enabled: true },
  },
  {
    id: "config.generate",
    label: "Generate config",
    resource: "configs",
    method: "POST",
    path: "/api/v1/configs/generate",
    description: "Generate a platform configuration artifact.",
    payloadExample: { workspace_id: "ws-prod", platform_type: "kubernetes", format: "yaml", requirements: ["read-only defaults"] },
  },
  {
    id: "dashboard.generate",
    label: "Generate dashboard",
    resource: "dashboards",
    method: "POST",
    path: "/api/v1/dashboards/generate",
    description: "Generate an observability dashboard definition.",
    payloadExample: { workspace_id: "ws-prod", name: "Platform overview", platform_id: "platform-id", format: "grafana" },
  },
  {
    id: "rollback.create",
    label: "Create rollback revision",
    resource: "rollback",
    method: "POST",
    path: "/api/v1/rollback/revisions",
    description: "Register a workload rollback revision.",
    payloadExample: { workspace_id: "ws-prod", workload_id: "deployment/api", revision: 1, manifest: {}, rollback_plan: ["verify", "rollback", "probe"] },
  },
  {
    id: "workload.restart",
    label: "Restart workload",
    resource: "restarts",
    method: "POST",
    path: "/api/v1/workloads/restarts",
    description: "Record and trigger a workload restart.",
    payloadExample: { workspace_id: "ws-prod", workload_id: "deployment/api", namespace: "default", restart_count: 1, reason: "Operator requested from AETHER" },
  },
  {
    id: "admin.user.create",
    label: "Create admin user",
    resource: "admin-users",
    method: "POST",
    path: "/api/v1/admin/users",
    description: "Create a runtime user.",
    payloadExample: { username: "operator", password: "ChangeMe!2026", role: "admin", email: "operator@example.com", display_name: "Operator" },
  },
  {
    id: "admin.user.update",
    label: "Update admin user",
    resource: "admin-users",
    method: "PUT",
    path: "/api/v1/admin/users/{id}",
    pathParams: ["id"],
    description: "Update runtime user properties.",
    payloadExample: { id: "user-id", role: "admin", active: true },
  },
  {
    id: "admin.user.delete",
    label: "Delete admin user",
    resource: "admin-users",
    method: "DELETE",
    path: "/api/v1/admin/users/{id}",
    pathParams: ["id"],
    description: "Delete a runtime user.",
    payloadExample: { id: "user-id" },
  },
  {
    id: "admin.terminal.exec",
    label: "Run terminal command",
    resource: "admin-audit",
    method: "POST",
    path: "/api/v1/admin/terminal/exec",
    description: "Execute a guarded backend terminal command.",
    payloadExample: { command: "indrajala --version", cwd: "." },
  },
  {
    id: "scim.user.create",
    label: "Create SCIM user",
    resource: "scim-users",
    method: "POST",
    path: "/api/v1/scim/v2/Users",
    description: "Create a SCIM user.",
    payloadExample: { userName: "operator@example.com", active: true, role: "viewer", emails: [{ value: "operator@example.com", primary: true }] },
  },
  {
    id: "scim.group.create",
    label: "Create SCIM group",
    resource: "scim-groups",
    method: "POST",
    path: "/api/v1/scim/v2/Groups",
    description: "Create a SCIM group.",
    payloadExample: { displayName: "AETHER Operators", members: [], role: "operator", active: true },
  },
] as const;

export function listBackendActions(): BackendActionDescriptor[] {
  return BACKEND_ACTIONS.map(({ auth: _auth, ...action }) => action);
}

export async function runBackendAction(actionId: string, payload: JsonObject = {}): Promise<JsonObject | null> {
  const action = BACKEND_ACTIONS.find((item) => item.id === actionId);
  if (!action) throw new BackendHttpError(`Unknown backend action: ${actionId}`);

  const pathParams = action.pathParams ?? [];
  let path = action.path;
  for (const param of pathParams) {
    const value = payload[param];
    if (typeof value !== "string" || !value.trim()) {
      throw new BackendHttpError(`Missing path parameter "${param}" for ${action.label}`);
    }
    path = path.replace(`{${param}}`, encodeURIComponent(value.trim()));
  }

  const body = Object.fromEntries(Object.entries(payload).filter(([key]) => !pathParams.includes(key)));
  const hasBody = !["GET", "DELETE"].includes(action.method) && Object.keys(body).length > 0;
  return backendJson<JsonObject>(path, {
    method: action.method,
    ...(hasBody ? { body: JSON.stringify(body) } : {}),
  }, action.auth ?? true, { throwHttp: true });
}

export async function fetchBackendResources() {
  const health = await fetchBackendHealth();
  const groups = await Promise.all(
    RESOURCE_ENDPOINTS.map(async ([id, label, path, key]) => {
      const payload = await backendJson<JsonObject>(path);
      const items = extractItems(payload, key);
      return {
        id,
        label,
        path,
        status: payload ? "ok" : "unavailable",
        count: items.length,
        items,
        error: payload ? undefined : lastError || "not available",
      };
    }),
  );
  return {
    bridge: backendBridgeInfo(),
    health,
    groups,
    actions: listBackendActions(),
  };
}

export function normalizePlatform(raw: unknown): PlatformDoc {
  const value = raw as JsonObject;
  const resources = isObject(value.resources) ? value.resources : {};
  const id = stringValue(value.id, `platform_${stableHash(JSON.stringify(value))}`);
  const status = normalizePlatformStatus(stringValue(value.status, "connected"));
  const type = stringValue(value.platform_type ?? value.type, "platform");
  const nodeCount = numberValue(value.node_count ?? resources.nodes, 0);
  const workloadCount = numberValue(value.workload_count ?? resources.workloads, 0);
  const signalStrength = status === "healthy" ? 96 : status === "degraded" || status === "syncing" ? 68 : 24;
  const nodeDetails = Array.isArray(value.node_details) ? value.node_details as JsonObject[] : [];
  const discovery = isObject(value.discovery) ? value.discovery : {};
  const liveMetrics = isObject(value.live_metrics) ? value.live_metrics : isObject(value.liveMetrics) ? value.liveMetrics : {};
  const impact = isObject(value.impact) ? value.impact : {};
  const history = Array.isArray(value.history) ? value.history.filter(isObject) : [];
  return {
    id,
    name: stringValue(value.name, id),
    type,
    status,
    region: stringValue(value.region ?? nodeDetails[0]?.region ?? value.api_url, "runtime"),
    latencyMs: Math.max(8, 18 + nodeCount * 2 + workloadCount),
    signalStrength,
    ownedBy: stringValue(value.ownedBy ?? value.owner, "runtime"),
    tags: [type, stringValue(value.status, status), `${nodeCount} nodes`, `${workloadCount} workloads`].filter(Boolean),
    updatedAt: stringValue(value.updatedAt ?? value.updated_at ?? value.connected_at, new Date().toISOString()),
    nodeCount,
    workloadCount,
    nodeDetails,
    discovery,
    liveMetrics,
    history,
    impact,
    connectedAt: typeof value.connected_at === "string" ? value.connected_at : undefined,
    lastSyncAt: typeof value.last_sync_at === "string" ? value.last_sync_at : typeof value.lastSyncAt === "string" ? value.lastSyncAt : undefined,
    nextSyncAt: typeof value.next_sync_at === "string" ? value.next_sync_at : typeof value.nextSyncAt === "string" ? value.nextSyncAt : undefined,
    syncIntervalSeconds: numberValue(value.sync_interval_seconds ?? value.syncIntervalSeconds, 0),
    syncDurationMs: numberValue(value.sync_duration_ms ?? value.syncDurationMs, 0),
    errorMsg: typeof value.error_msg === "string" ? value.error_msg : typeof value.errorMsg === "string" ? value.errorMsg : undefined,
  };
}

export function normalizePlatformDashboard(raw: unknown): PlatformDashboardDoc {
  const value = raw as JsonObject;
  const platform = normalizePlatform(value.platform ?? value);
  const discovery = isObject(value.discovery) ? value.discovery : platform.discovery ?? {};
  const liveMetrics = isObject(value.live_metrics)
    ? value.live_metrics
    : isObject(value.liveMetrics)
    ? value.liveMetrics
    : platform.liveMetrics ?? {};
  const impact = isObject(value.impact) ? value.impact : platform.impact ?? {};
  const history = Array.isArray(value.history) ? value.history.filter(isObject) : platform.history ?? [];
  const summary = isObject(value.summary)
    ? value.summary
    : {
        id: platform.id,
        name: platform.name,
        type: platform.type,
        status: platform.status,
        node_count: platform.nodeCount ?? 0,
        workload_count: platform.workloadCount ?? 0,
        last_sync_at: platform.lastSyncAt,
      };
  const editableFields = isObject(value.editable_fields)
    ? value.editable_fields
    : isObject(value.editableFields)
    ? value.editableFields
    : undefined;
  return {
    platform,
    summary,
    discovery,
    liveMetrics,
    history,
    impact,
    editableFields,
  };
}

export function normalizeEvent(raw: unknown, index = 0): EventDoc {
  const value = raw as JsonObject;
  const ts = stringValue(value.ts ?? value.timestamp, new Date().toISOString());
  return {
    id: stringValue(value.id, `rt_${stableHash(`${ts}:${index}:${value.message ?? ""}`)}`),
    ts,
    level: normalizeLevel(stringValue(value.level, "INFO")),
    source: stringValue(value.source, "backend"),
    message: stringValue(value.message, "Runtime event"),
    platform: typeof value.platform === "string" ? value.platform : undefined,
    meta: typeof value.meta === "object" && value.meta !== null ? value.meta as Record<string, unknown> : undefined,
  };
}

export function normalizeHealingPlan(raw: unknown): HealingDoc {
  const value = raw as JsonObject;
  const intent = value.intent as JsonObject | undefined;
  const approval = value.approval as JsonObject | undefined;
  const status = stringValue(value.status ?? approval?.status, "planned").toLowerCase();
  return {
    id: stringValue(value.id, `plan_${stableHash(JSON.stringify(value))}`),
    title: `${stringValue(intent?.action ?? value.action, "healing")} · ${stringValue(intent?.target ?? value.target, "target")}`,
    status: status.includes("execut") ? "executing" : status.includes("approv") ? "verified" : "planned",
    platform: stringValue(intent?.target ?? value.target, "runtime"),
    severity: "high",
    createdAt: stringValue(value.created_at ?? value.createdAt, new Date().toISOString()),
    updatedAt: stringValue(value.updated_at ?? value.updatedAt, new Date().toISOString()),
    steps: [
      { name: "Plan", ok: true },
      { name: "Approve", ok: status.includes("approv") || status.includes("execut") },
      { name: "Execute", ok: status.includes("execut") },
      { name: "Verify", ok: false },
    ],
  };
}

export function mergeRuntimeMetrics(base: MetricsSnapshot, runtime: JsonObject | null): MetricsSnapshot {
  if (!runtime) return base;
  const apiRequests = numberValue(runtime.api_requests_total, base.reqPerSec);
  const events = numberValue(runtime.events_ingested_total, base.totals.events24h);
  const planned = numberValue(runtime.healings_planned_total, base.totals.healings24h);
  const executed = numberValue(runtime.healings_executed_total, 0);
  return {
    ...base,
    reqPerSec: Math.max(1, Math.round(apiRequests / 60)),
    errorRate: base.errorRate,
    totals: {
      platforms: numberValue(runtime.connected_platforms, base.totals.platforms),
      sessions: numberValue(runtime.active_sessions, base.totals.sessions),
      events24h: events,
      healings24h: planned + executed,
    },
  };
}

function extractItems(payload: JsonObject | null, preferredKey: string): JsonObject[] {
  if (!payload) return [];
  const candidate = payload[preferredKey];
  if (Array.isArray(candidate)) return candidate.filter(isObject);
  const firstArray = Object.values(payload).find(Array.isArray);
  if (Array.isArray(firstArray)) return firstArray.filter(isObject);
  return [payload];
}

function normalizePlatformStatus(status: string): PlatformStatus {
  const lower = status.toLowerCase();
  if (lower.includes("connect") || lower.includes("healthy") || lower === "ok") return "healthy";
  if (lower.includes("sync") || lower.includes("pending")) return "syncing";
  if (lower.includes("degrad") || lower.includes("warn")) return "degraded";
  return "unreachable";
}

function normalizeLevel(level: string): EventDoc["level"] {
  const upper = level.toUpperCase();
  if (upper.includes("ERR") || upper.includes("CRIT") || upper.includes("HIGH")) return "ERROR";
  if (upper.includes("WARN") || upper.includes("MED")) return "WARN";
  if (upper.includes("DEBUG")) return "DEBUG";
  return "INFO";
}

function stringValue(value: unknown, fallback: string): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function numberValue(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}
