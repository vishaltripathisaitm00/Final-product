export type Level = "INFO" | "WARN" | "ERROR" | "DEBUG";
export type HealingStatus = "detected" | "planned" | "executing" | "verified" | "restored";
export type PlatformStatus = "healthy" | "degraded" | "unreachable" | "syncing";
export type RiskSeverity = "low" | "medium" | "high" | "critical";
export type AuthRole = "super_admin" | "admin" | "security_admin" | "infra_admin" | "devops_admin" | "operator" | "viewer" | "auditor" | "custom";

export interface AuthUser {
  id: string;
  username: string;
  role: AuthRole;
  role_key?: AuthRole;
  email?: string;
  display_name?: string;
  active: boolean;
  created_at: string;
  last_login?: string | null;
  force_password_change?: boolean;
}

export interface AuthSession {
  token: string;
  user: AuthUser;
  capabilities: Record<string, boolean>;
  source: "rust" | "local";
}

export interface PermissionDef {
  id: string;
  name: string;
  description: string;
  category: string;
  actions: string[];
}

export interface CustomRole {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
  userCount: number;
}

export interface RbacRole {
  id: AuthRole | string;
  name: string;
  description: string;
}

export interface AuditEntry {
  id?: string;
  ts?: string;
  timestamp?: string;
  actor?: string;
  username?: string;
  role?: string;
  action?: string;
  target?: string;
  success?: boolean;
  details?: string;
}

export interface Platform {
  id: string;
  name: string;
  type: string;
  status: PlatformStatus;
  region: string;
  latencyMs: number;
  signalStrength: number;
  ownedBy: string;
  tags: string[];
  updatedAt: string;
  nodeCount?: number;
  workloadCount?: number;
  nodeDetails?: Record<string, unknown>[];
  discovery?: Record<string, unknown>;
  liveMetrics?: Record<string, unknown>;
  history?: Record<string, unknown>[];
  impact?: Record<string, unknown>;
  connectedAt?: string;
  lastSyncAt?: string;
  nextSyncAt?: string;
  syncIntervalSeconds?: number;
  syncDurationMs?: number;
  errorMsg?: string;
}

export interface PlatformDashboard {
  platform: Platform;
  summary: Record<string, unknown>;
  discovery: Record<string, unknown>;
  liveMetrics: Record<string, unknown>;
  history: Record<string, unknown>[];
  impact: Record<string, unknown>;
  editableFields?: Record<string, unknown>;
}

export interface EventItem {
  id: string;
  ts: string;
  level: Level;
  source: string;
  message: string;
  platform?: string;
  meta?: Record<string, unknown>;
}

export interface NotificationItem {
  id: string;
  ts: string;
  level: Level;
  title: string;
  body: string;
  source: string;
  category: string;
  action: string;
  eventId?: string;
  platform?: string;
  read?: boolean;
}

export interface Healing {
  id: string;
  title: string;
  status: HealingStatus;
  platform: string;
  severity: "low" | "med" | "high" | "critical";
  createdAt: string;
  updatedAt: string;
  steps: { name: string; ok: boolean }[];
}

export interface Session {
  id: string;
  user: string;
  persona: "operator" | "viewer" | "oracle" | "automation";
  startedAt: string;
  lastEventAt: string;
  events: number;
  ip: string;
}

export interface ApiKey {
  id: string;
  fingerprint: string;
  scope: string[];
  status: "active" | "revoked" | "rotating";
  createdAt: string;
  lastUsedAt: string;
  ownedBy: string;
}

export interface OracleAttachment {
  id?: string;
  name: string;
  type: string;
  size: number;
  kind: "text" | "image" | "binary";
  content?: string;
  truncated?: boolean;
}

export interface OracleQuery {
  id: string;
  question: string;
  answer: string;
  wisdom?: string;
  command?: string;
  provider: string;
  confidence: number;
  ts: string;
  attachments?: OracleAttachment[];
  tool_calls?: Array<{ name: string; arguments: unknown; result_preview: string }>;
}

export interface Metrics {
  ts: string;
  uptimePct: number;
  reqPerSec: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  errorRate: number;
  cpuPct: number;
  memPct: number;
  netInMbps: number;
  netOutMbps: number;
  spark: { reqPerSec: number[]; p95Ms: number[]; errorRate: number[]; cpuPct: number[] };
  totals: { platforms: number; sessions: number; events24h: number; healings24h: number };
  health: { healthy: number; degraded: number; unreachable: number };
}

export interface SecurityScan {
  id: string;
  name: string;
  type: "sast" | "dast" | "sca" | "secrets" | "container" | "infra";
  status: "queued" | "running" | "passed" | "failed" | "blocked";
  target: string;
  owner: string;
  startedAt: string;
  finishedAt?: string;
  durationSec: number;
  findings: { critical: number; high: number; medium: number; low: number };
  coveragePct: number;
  lastFinding?: string;
}

export interface AutomationWorkflow {
  id: string;
  name: string;
  trigger: "schedule" | "event" | "manual" | "webhook" | "approval";
  status: "enabled" | "paused" | "draft" | "failing";
  owner: string;
  lastRunAt?: string;
  nextRunAt?: string;
  successRatePct: number;
  runCount24h: number;
  steps: { name: string; type: "detect" | "approve" | "execute" | "verify" | "notify"; enabled: boolean }[];
}

export interface Connector {
  id: string;
  name: string;
  kind: "cluster" | "cloud" | "git" | "observability" | "security" | "identity" | "data";
  provider: string;
  status: "connected" | "degraded" | "disabled" | "pending";
  owner: string;
  scopes: string[];
  lastSyncAt?: string;
  latencyMs: number;
  errorRatePct: number;
}

export interface Webhook {
  id: string;
  name: string;
  url: string;
  events: string[];
  status: "active" | "paused" | "failing";
  secretRotatedAt: string;
  lastDeliveryAt?: string;
  successRatePct: number;
}

export interface GovernanceControl {
  id: string;
  framework: "SOC2" | "ISO27001" | "NIST" | "CIS" | "GDPR";
  control: string;
  title: string;
  status: "compliant" | "partial" | "non_compliant" | "waived";
  owner: string;
  evidenceCount: number;
  dueAt: string;
  risk: RiskSeverity;
}

export interface AssetInventory {
  id: string;
  name: string;
  category: "service" | "database" | "queue" | "cluster" | "bucket" | "secret" | "model";
  environment: "prod" | "stage" | "dev" | "shared";
  owner: string;
  region: string;
  criticality: "tier-0" | "tier-1" | "tier-2" | "tier-3";
  lifecycle: "active" | "deprecated" | "planned" | "retired";
  dependencies: string[];
  costMonthlyUsd: number;
  updatedAt: string;
}

export interface ObservabilitySignal {
  id: string;
  source: string;
  kind: "metric" | "log" | "trace" | "slo" | "alert";
  name: string;
  status: "nominal" | "warning" | "critical" | "muted";
  value: number;
  unit: string;
  window: string;
  trend: "up" | "down" | "flat";
  updatedAt: string;
}

export interface DocsItem {
  id: string;
  title: string;
  kind: "hld" | "lld" | "runbook" | "diagram" | "yaml" | "adr";
  status: "draft" | "review" | "published" | "stale";
  owner: string;
  path: string;
  tags: string[];
  updatedAt: string;
}

export interface DevtoolsFlag {
  id: string;
  key: string;
  description: string;
  enabled: boolean;
  rolloutPct: number;
  environment: "prod" | "stage" | "dev";
  owner: string;
  updatedAt: string;
}

export interface Incident {
  id: string;
  title: string;
  status: "active" | "watching" | "resolved";
  severity: RiskSeverity;
  owner: string;
  service: string;
  startedAt: string;
  responders: number;
}

export interface RecoveryPlan {
  id: string;
  title: string;
  status: "verified" | "running" | "ready" | "failed";
  target: string;
  rpo: string;
  rto: string;
  owner: string;
  updatedAt: string;
}

export interface AgentControl {
  id: string;
  name: string;
  status: "online" | "guarded" | "offline";
  mode: "observe" | "plan" | "execute" | "tool-router";
  model: string;
  policy: string;
  updatedAt: string;
}

export interface PortalItem {
  id: string;
  title: string;
  status: "available" | "review" | "deprecated";
  owner: string;
  score: number;
  requests: number;
  updatedAt: string;
}

export interface ConnectPlatformInput {
  name: string;
  platform_type: string;
  api_url?: string;
  token?: string;
  username?: string;
  password?: string;
  kubeconfig?: string;
}

export interface HealingPlanInput {
  target: string;
  action: string;
  dry_run?: boolean;
  reason?: string;
}

export interface BackendResourceGroup {
  id: string;
  label: string;
  path: string;
  status: "ok" | "unavailable";
  count: number;
  items: Record<string, unknown>[];
  error?: string;
}

export interface BackendAction {
  id: string;
  label: string;
  resource: string;
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  description: string;
  pathParams?: string[];
  payloadExample: Record<string, unknown>;
}

export interface BackendSummary {
  bridge: {
    configured: boolean;
    url: string;
    disabledUntil: number;
    lastError: string;
    hasToken: boolean;
  };
  health: Record<string, unknown> | null;
  groups: BackendResourceGroup[];
  actions?: BackendAction[];
}
