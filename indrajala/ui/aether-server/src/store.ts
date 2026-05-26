import { randomUUID } from "node:crypto";
import { storeMode } from "./db.js";
import type {
  ApiKeyDoc,
  AgentControlDoc,
  AssetInventoryDoc,
  AutomationWorkflowDoc,
  ConnectorDoc,
  DevtoolsFlagDoc,
  DocsItemDoc,
  EventDoc,
  GovernanceControlDoc,
  HealingDoc,
  IncidentDoc,
  MetricsSnapshot,
  NotificationDoc,
  ObservabilitySignalDoc,
  OracleAttachmentDoc,
  OracleQueryDoc,
  PlatformDoc,
  PlatformDashboardDoc,
  PortalItemDoc,
  RecoveryPlanDoc,
  SecurityScanDoc,
  SessionDoc,
  WebhookDoc,
  HealingStatus,
  Level,
} from "./types.js";
import { Table } from "surrealdb";
import { db } from "./db.js";
import {
  askBackendOracle,
  backendBridgeInfo,
  approveBackendHealingPlan,
  BackendHttpError,
  connectBackendPlatform,
  createBackendHealingPlan,
  deleteBackendPlatform,
  executeBackendHealingPlan,
  fetchBackendEvents,
  fetchBackendHealingPlans,
  fetchBackendPlatformDashboard,
  fetchBackendPlatforms,
  fetchBackendResources,
  fetchBackendRuntimeMetrics,
  forwardBackendJson,
  listBackendActions,
  mergeRuntimeMetrics,
  runBackendAction,
  syncBackendPlatform,
} from "./backendClient.js";
import { askHostedAi, askHostedAiAgentic, type AgenticStreamEvent, type AgenticStreamEmitter } from "./aiEngine.js";
import { runOrchestration } from "./orchestrator.js";
import { getSpecStore } from "./specStore.js";
import { recallEpisodes, recordEpisode, vectorMemoryEnabled } from "./vectorMemory.js";
import { getEmbeddedVectorMemory } from "./embeddedMemory.js";

type AuthRole = "super_admin" | "admin" | "security_admin" | "infra_admin" | "devops_admin" | "operator" | "viewer" | "auditor" | "custom";

interface AuthUserDoc {
  id: string;
  username: string;
  role: AuthRole;
  email?: string;
  display_name?: string;
  active: boolean;
  created_at: string;
  last_login?: string | null;
  force_password_change?: boolean;
}

interface CustomRoleDoc {
  id: string;
  name: string;
  description: string;
  permissions: string[];
  createdAt: string;
  updatedAt: string;
  userCount: number;
}

interface LocalSessionDoc {
  token: string;
  userId: string;
  expiresAt: string;
}

interface AuditDoc {
  id: string;
  ts: string;
  actor: string;
  role: string;
  action: string;
  target: string;
  success: boolean;
}

const NOW = () => new Date().toISOString();
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const fromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

function pick<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)] as T;
}

const PLATFORM_TYPES = ["kubernetes", "eks", "aks", "gke", "openshift"] as const;
const REGIONS = ["bom-1", "ind-2", "fra-1", "iad-1", "sin-1", "syd-1"] as const;
const STATUSES = ["healthy", "healthy", "healthy", "degraded", "syncing", "unreachable"] as const;
const LEVELS: Level[] = ["INFO", "INFO", "INFO", "WARN", "WARN", "ERROR", "DEBUG"];
const HEAL_STATES: HealingStatus[] = ["detected", "planned", "executing", "verified", "restored"];
const EVENT_TAXONOMY = [
  { pattern: /replica|lag|database|statefulset|persistentvolume/i, type: "kubernetes.stateful_workload_risk", category: "kubernetes", action: "Open recovery plan and verify workload health" },
  { pattern: /latency|p95|p99|slo|drift|spike/i, type: "service.latency_drift", category: "observability", action: "Inspect traces, compare recent deploys, and warm affected cache" },
  { pattern: /oom|crash|restart|pod|deployment/i, type: "kubernetes.workload_unhealthy", category: "kubernetes", action: "Review pod events and create a guarded healing plan" },
  { pattern: /node|disk|cpu|memory|pressure/i, type: "infrastructure.capacity_pressure", category: "infrastructure", action: "Check node saturation and rebalance workloads" },
  { pattern: /tls|cert|secret|vault|token|key/i, type: "security.secret_or_cert_risk", category: "security", action: "Rotate credential or verify certificate chain" },
  { pattern: /eks|aks|gke|openshift|kubernetes/i, type: "kubernetes.provider_signal", category: "kubernetes", action: "Inspect cluster adapter status and recent changes" },
  { pattern: /compliance|soc2|iso|pci|audit/i, type: "governance.control_signal", category: "governance", action: "Collect evidence and review control owner" },
  { pattern: /.*/i, type: "runtime.signal", category: "runtime", action: "Open event details and correlate with nearby platform changes" },
] as const;
const SEED_PROMPTS = [
  "Explain the Kubernetes event spike over the last 30 minutes.",
  "Generate a healing plan for a StatefulSet restart loop.",
  "Why is the p99 latency drifting above SLO on the API gateway?",
  "Summarize this morning's anomalies in plain English for the standup.",
] as const;

export const seedPlatforms: PlatformDoc[] = Array.from({ length: 14 }, (_, i) => ({
  id: `p_${i + 1}`,
  name: `${pick(PLATFORM_TYPES)}-${(i + 1).toString().padStart(2, "0")}`,
  type: pick(PLATFORM_TYPES),
  status: pick(STATUSES),
  region: pick(REGIONS),
  latencyMs: 8 + Math.floor(Math.random() * 240),
  signalStrength: 60 + Math.floor(Math.random() * 40),
  ownedBy: pick(["sre", "platform", "data", "security"]),
  tags: Array.from(new Set([pick(["prod", "stage", "dev"]), pick(["tier-0", "tier-1", "tier-2"])])),
  updatedAt: NOW(),
}));

export const seedEvents: EventDoc[] = Array.from({ length: 80 }, (_, i) => {
  const l = pick(LEVELS);
  const platform = pick(seedPlatforms);
  return enrichEvent({
    id: `e_${i + 1}`,
    ts: new Date(Date.now() - i * 18_000 - Math.floor(Math.random() * 12_000)).toISOString(),
    level: l,
    source: `${platform.type}.${pick(["events", "metrics", "audit", "oracle", "heal"])}`,
    message:
      l === "ERROR"
        ? `replica lag exceeded threshold on ${platform.name}`
        : l === "WARN"
        ? `latency drift on ${platform.name} (${platform.latencyMs}ms)`
        : l === "DEBUG"
        ? `trace flush · ${platform.name}`
        : `health check ok · ${platform.name}`,
    platform: platform.id,
    meta: { latency: platform.latencyMs, region: platform.region },
  });
});

export const seedHealings: HealingDoc[] = Array.from({ length: 12 }, (_, i) => {
  const platform = pick(seedPlatforms);
  const status = HEAL_STATES[i % HEAL_STATES.length] as HealingStatus;
  return {
    id: `h_${i + 1}`,
    title: `${platform.name} · ${pick(["replica re-sync", "vault unseal", "topic rebalance", "cache warm", "tls rotate"])}`,
    status,
    platform: platform.id,
    severity: pick(["low", "med", "high", "critical"] as const),
    createdAt: new Date(Date.now() - i * 600_000).toISOString(),
    updatedAt: NOW(),
    steps: [
      { name: "Detect", ok: true },
      { name: "Plan", ok: status !== "detected" },
      { name: "Execute", ok: ["executing", "verified", "restored"].includes(status) },
      { name: "Verify", ok: ["verified", "restored"].includes(status) },
      { name: "Restore", ok: status === "restored" },
    ],
  };
});

export const seedSessions: SessionDoc[] = Array.from({ length: 9 }, (_, i) => ({
  id: `s_${i + 1}`,
  user: pick(["tripathi", "ananya", "kabir", "isha", "vivaan", "meera"]),
  persona: pick(["operator", "viewer", "oracle", "automation"] as const),
  startedAt: new Date(Date.now() - i * 1_300_000 - Math.floor(Math.random() * 600_000)).toISOString(),
  lastEventAt: new Date(Date.now() - Math.floor(Math.random() * 500_000)).toISOString(),
  events: 12 + Math.floor(Math.random() * 240),
  ip: `10.${i}.${10 + i}.${20 + i}`,
}));

export const seedKeys: ApiKeyDoc[] = Array.from({ length: 8 }, (_, i) => ({
  id: `k_${i + 1}`,
  fingerprint: `sk_${randomUUID().replace(/-/g, "").slice(0, 18)}`,
  scope: pick([["read"], ["read", "write"], ["read", "write", "admin"], ["oracle"], ["heal"]]),
  status: pick(["active", "active", "active", "rotating", "revoked"] as const),
  createdAt: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(),
  lastUsedAt: new Date(Date.now() - Math.floor(Math.random() * 1_800_000)).toISOString(),
  ownedBy: pick(["tripathi", "platform-bot", "ci", "ananya", "oracle-bridge"]),
}));

export const seedOracle: OracleQueryDoc[] = Array.from({ length: 6 }, (_, i) => ({
  id: `o_${i + 1}`,
  question: SEED_PROMPTS[i % SEED_PROMPTS.length] as string,
  answer: "BrainCore correlates the spike across cluster events, gateway latency, and workload restart signals.",
  wisdom: "“In the net of Indra, every jewel reflects every other.”",
  command: "indrajala heal --platform kubernetes --plan guarded-rollout-check --apply",
  provider: "braincore",
  confidence: 0.7 + Math.random() * 0.28,
  ts: new Date(Date.now() - i * 900_000).toISOString(),
}));

export const seedSecurityScans: SecurityScanDoc[] = [
  {
    id: "scan_1",
    name: "Gateway SAST baseline",
    type: "sast",
    status: "passed",
    target: "api-gateway",
    owner: "security",
    startedAt: ago(3_600_000),
    finishedAt: ago(3_420_000),
    durationSec: 180,
    findings: { critical: 0, high: 0, medium: 3, low: 11 },
    coveragePct: 92,
    lastFinding: "Input validation warning in request normalizer",
  },
  {
    id: "scan_2",
    name: "Container image drift",
    type: "container",
    status: "failed",
    target: "registry/indrajala/oracle-worker:prod",
    owner: "platform",
    startedAt: ago(5_400_000),
    finishedAt: ago(5_160_000),
    durationSec: 240,
    findings: { critical: 1, high: 4, medium: 9, low: 18 },
    coveragePct: 100,
    lastFinding: "Base image contains unfixed openssl advisory",
  },
  {
    id: "scan_3",
    name: "Runtime DAST sweep",
    type: "dast",
    status: "running",
    target: "https://aether.indrajala.internal",
    owner: "appsec",
    startedAt: ago(720_000),
    durationSec: 720,
    findings: { critical: 0, high: 1, medium: 2, low: 5 },
    coveragePct: 64,
    lastFinding: "Missing security header on debug route",
  },
  {
    id: "scan_4",
    name: "Dependency SCA delta",
    type: "sca",
    status: "queued",
    target: "ui/aether",
    owner: "frontend",
    startedAt: ago(60_000),
    durationSec: 0,
    findings: { critical: 0, high: 0, medium: 0, low: 0 },
    coveragePct: 0,
  },
];

export const seedAutomationWorkflows: AutomationWorkflowDoc[] = [
  {
    id: "wf_1",
    name: "Replica lag auto-heal",
    trigger: "event",
    status: "enabled",
    owner: "sre",
    lastRunAt: ago(1_200_000),
    nextRunAt: fromNow(1_800_000),
    successRatePct: 96.4,
    runCount24h: 18,
    steps: [
      { name: "Detect lag breach", type: "detect", enabled: true },
      { name: "Request approval for primary", type: "approve", enabled: true },
      { name: "Re-sync replica", type: "execute", enabled: true },
      { name: "Verify read latency", type: "verify", enabled: true },
      { name: "Notify data owners", type: "notify", enabled: true },
    ],
  },
  {
    id: "wf_2",
    name: "Certificate rotation",
    trigger: "schedule",
    status: "enabled",
    owner: "security",
    lastRunAt: ago(86_400_000),
    nextRunAt: fromNow(6_048_000_000),
    successRatePct: 99.1,
    runCount24h: 3,
    steps: [
      { name: "Find expiring certs", type: "detect", enabled: true },
      { name: "Rotate secret", type: "execute", enabled: true },
      { name: "Probe TLS endpoints", type: "verify", enabled: true },
      { name: "Open audit note", type: "notify", enabled: true },
    ],
  },
  {
    id: "wf_3",
    name: "Cost anomaly triage",
    trigger: "webhook",
    status: "paused",
    owner: "finops",
    lastRunAt: ago(7_200_000),
    successRatePct: 87.8,
    runCount24h: 6,
    steps: [
      { name: "Classify anomaly", type: "detect", enabled: true },
      { name: "Apply budget guardrail", type: "execute", enabled: false },
      { name: "Notify service owner", type: "notify", enabled: true },
    ],
  },
];

export const seedConnectors: ConnectorDoc[] = [
  {
    id: "conn_1",
    name: "EKS production cluster",
    kind: "cluster",
    provider: "eks",
    status: "connected",
    owner: "platform",
    scopes: ["cluster:read", "nodes:read", "events:read"],
    lastSyncAt: ago(180_000),
    latencyMs: 94,
    errorRatePct: 0.02,
  },
  {
    id: "conn_2",
    name: "GitHub engineering",
    kind: "git",
    provider: "github",
    status: "connected",
    owner: "devex",
    scopes: ["repo:read", "checks:read", "actions:read"],
    lastSyncAt: ago(420_000),
    latencyMs: 138,
    errorRatePct: 0.06,
  },
  {
    id: "conn_3",
    name: "SIEM bridge",
    kind: "security",
    provider: "splunk",
    status: "degraded",
    owner: "security",
    scopes: ["events:read", "alerts:write"],
    lastSyncAt: ago(1_800_000),
    latencyMs: 420,
    errorRatePct: 2.4,
  },
];

export const seedWebhooks: WebhookDoc[] = [
  {
    id: "wh_1",
    name: "Incident fanout",
    url: "https://hooks.indrajala.internal/incidents",
    events: ["incident.created", "incident.escalated", "incident.resolved"],
    status: "active",
    secretRotatedAt: ago(2_592_000_000),
    lastDeliveryAt: ago(90_000),
    successRatePct: 99.7,
  },
  {
    id: "wh_2",
    name: "Deploy guardrail",
    url: "https://ci.indrajala.internal/aether/deploy",
    events: ["deployment.started", "deployment.blocked"],
    status: "active",
    secretRotatedAt: ago(604_800_000),
    lastDeliveryAt: ago(540_000),
    successRatePct: 98.2,
  },
  {
    id: "wh_3",
    name: "Compliance evidence sink",
    url: "https://evidence.indrajala.internal/aether",
    events: ["control.changed", "scan.completed"],
    status: "failing",
    secretRotatedAt: ago(7_776_000_000),
    lastDeliveryAt: ago(3_600_000),
    successRatePct: 76.5,
  },
];

export const seedGovernanceControls: GovernanceControlDoc[] = [
  {
    id: "ctrl_1",
    framework: "SOC2",
    control: "CC6.1",
    title: "Logical access is restricted and reviewed",
    status: "compliant",
    owner: "security",
    evidenceCount: 18,
    dueAt: fromNow(1_209_600_000),
    risk: "medium",
  },
  {
    id: "ctrl_2",
    framework: "ISO27001",
    control: "A.12.4",
    title: "Event logs are protected and monitored",
    status: "partial",
    owner: "sre",
    evidenceCount: 9,
    dueAt: fromNow(432_000_000),
    risk: "high",
  },
  {
    id: "ctrl_3",
    framework: "CIS",
    control: "K8S-5.1.5",
    title: "Secrets are encrypted at rest",
    status: "non_compliant",
    owner: "platform",
    evidenceCount: 3,
    dueAt: fromNow(172_800_000),
    risk: "critical",
  },
];

export const seedAssetsInventory: AssetInventoryDoc[] = [
  {
    id: "asset_1",
    name: "api-gateway",
    category: "service",
    environment: "prod",
    owner: "platform",
    region: "bom-1",
    criticality: "tier-0",
    lifecycle: "active",
    dependencies: ["postgres-01", "redis-02", "vault-05"],
    costMonthlyUsd: 1840,
    updatedAt: NOW(),
  },
  {
    id: "asset_2",
    name: "postgres-indrajala",
    category: "database",
    environment: "prod",
    owner: "data",
    region: "ind-2",
    criticality: "tier-0",
    lifecycle: "active",
    dependencies: ["s3-archive", "vault-05"],
    costMonthlyUsd: 3220,
    updatedAt: NOW(),
  },
  {
    id: "asset_3",
    name: "event-spine",
    category: "queue",
    environment: "prod",
    owner: "sre",
    region: "sin-1",
    criticality: "tier-1",
    lifecycle: "active",
    dependencies: ["kafka-01"],
    costMonthlyUsd: 2760,
    updatedAt: NOW(),
  },
  {
    id: "asset_4",
    name: "legacy-reporting",
    category: "service",
    environment: "stage",
    owner: "analytics",
    region: "iad-1",
    criticality: "tier-3",
    lifecycle: "deprecated",
    dependencies: ["snowflake-08"],
    costMonthlyUsd: 420,
    updatedAt: ago(604_800_000),
  },
];

export const seedObservabilitySignals: ObservabilitySignalDoc[] = [
  {
    id: "sig_1",
    source: "api-gateway",
    kind: "slo",
    name: "Availability SLO",
    status: "nominal",
    value: 99.96,
    unit: "%",
    window: "30d",
    trend: "flat",
    updatedAt: NOW(),
  },
  {
    id: "sig_2",
    source: "kafka-01",
    kind: "metric",
    name: "Consumer lag",
    status: "warning",
    value: 18400,
    unit: "messages",
    window: "15m",
    trend: "up",
    updatedAt: NOW(),
  },
  {
    id: "sig_3",
    source: "oracle-worker",
    kind: "trace",
    name: "p95 inference span",
    status: "critical",
    value: 2400,
    unit: "ms",
    window: "5m",
    trend: "up",
    updatedAt: NOW(),
  },
  {
    id: "sig_4",
    source: "vault-05",
    kind: "log",
    name: "Audit denials",
    status: "nominal",
    value: 2,
    unit: "events",
    window: "1h",
    trend: "down",
    updatedAt: NOW(),
  },
];

export const seedDocsItems: DocsItemDoc[] = [
  {
    id: "doc_1",
    title: "AETHER operator HLD",
    kind: "hld",
    status: "published",
    owner: "architecture",
    path: "/docs/aether/hld.md",
    tags: ["aether", "observability", "healing"],
    updatedAt: ago(172_800_000),
  },
  {
    id: "doc_2",
    title: "Replica lag runbook",
    kind: "runbook",
    status: "review",
    owner: "sre",
    path: "/docs/runbooks/replica-lag.md",
    tags: ["postgres", "healing"],
    updatedAt: ago(86_400_000),
  },
  {
    id: "doc_3",
    title: "Connector event contract",
    kind: "yaml",
    status: "draft",
    owner: "devex",
    path: "/docs/contracts/connectors.yaml",
    tags: ["connectors", "webhooks"],
    updatedAt: ago(43_200_000),
  },
];

export const seedDevtoolsFlags: DevtoolsFlagDoc[] = [
  {
    id: "flag_1",
    key: "aether.command_bar.streaming",
    description: "Stream oracle command responses into the command bar.",
    enabled: true,
    rolloutPct: 100,
    environment: "prod",
    owner: "frontend",
    updatedAt: ago(86_400_000),
  },
  {
    id: "flag_2",
    key: "aether.debug_signal_overlay",
    description: "Show signal provenance and stale-data hints for operators.",
    enabled: false,
    rolloutPct: 0,
    environment: "prod",
    owner: "devtools",
    updatedAt: ago(604_800_000),
  },
  {
    id: "flag_3",
    key: "aether.mobile_diagnostics",
    description: "Enable mobile layout diagnostics and gesture telemetry.",
    enabled: true,
    rolloutPct: 25,
    environment: "stage",
    owner: "qa",
    updatedAt: ago(21_600_000),
  },
];

export const seedIncidents: IncidentDoc[] = [
  {
    id: "inc_1",
    title: "Kafka lag breach",
    status: "active",
    severity: "high",
    owner: "sre",
    service: "event-spine",
    startedAt: ago(780_000),
    responders: 4,
  },
  {
    id: "inc_2",
    title: "Gateway error-budget burn",
    status: "watching",
    severity: "medium",
    owner: "platform",
    service: "api-gateway",
    startedAt: ago(2_400_000),
    responders: 2,
  },
  {
    id: "inc_3",
    title: "Vault audit delay",
    status: "resolved",
    severity: "low",
    owner: "security",
    service: "vault-05",
    startedAt: ago(8_640_000),
    responders: 3,
  },
];

export const seedRecoveryPlans: RecoveryPlanDoc[] = [
  {
    id: "dr_1",
    title: "Postgres PITR schedule",
    status: "verified",
    target: "postgres-indrajala",
    rpo: "5m",
    rto: "18m",
    owner: "data",
    updatedAt: NOW(),
  },
  {
    id: "dr_2",
    title: "Kubernetes namespace snapshot",
    status: "running",
    target: "prod/aether",
    rpo: "15m",
    rto: "35m",
    owner: "platform",
    updatedAt: NOW(),
  },
  {
    id: "dr_3",
    title: "Rollback bundle: gateway",
    status: "ready",
    target: "api-gateway",
    rpo: "release",
    rto: "7m",
    owner: "sre",
    updatedAt: NOW(),
  },
];

export const seedAgentControls: AgentControlDoc[] = [
  {
    id: "agent_1",
    name: "RCA sentinel",
    status: "online",
    mode: "observe",
    model: "local-mistral",
    policy: "read-only",
    updatedAt: NOW(),
  },
  {
    id: "agent_2",
    name: "Healing planner",
    status: "guarded",
    mode: "plan",
    model: "gpt",
    policy: "approval-required",
    updatedAt: NOW(),
  },
  {
    id: "agent_3",
    name: "MCP bridge",
    status: "online",
    mode: "tool-router",
    model: "system",
    policy: "scoped-tools",
    updatedAt: NOW(),
  },
];

export const seedPortalItems: PortalItemDoc[] = [
  {
    id: "svc_1",
    title: "Golden path: API service",
    status: "available",
    owner: "devex",
    score: 94,
    requests: 12,
    updatedAt: NOW(),
  },
  {
    id: "svc_2",
    title: "Workspace template: data product",
    status: "available",
    owner: "data",
    score: 89,
    requests: 8,
    updatedAt: NOW(),
  },
  {
    id: "svc_3",
    title: "Scorecard: production readiness",
    status: "review",
    owner: "platform",
    score: 77,
    requests: 5,
    updatedAt: NOW(),
  },
];

const seedRbacUsers: AuthUserDoc[] = [
  {
    id: "u_super",
    username: "superadmin",
    role: "super_admin",
    email: "superadmin@indrajala.local",
    display_name: "Super Admin",
    active: true,
    created_at: ago(30 * 86_400_000),
    last_login: ago(900_000),
    force_password_change: false,
  },
  {
    id: "u_admin",
    username: "admin",
    role: "admin",
    email: "admin@indrajala.local",
    display_name: "AETHER Admin",
    active: true,
    created_at: ago(21 * 86_400_000),
    last_login: ago(1_800_000),
    force_password_change: false,
  },
  {
    id: "u_operator",
    username: "operator",
    role: "operator",
    email: "operator@indrajala.local",
    display_name: "Platform Operator",
    active: true,
    created_at: ago(14 * 86_400_000),
    last_login: ago(3_600_000),
    force_password_change: false,
  },
  {
    id: "u_viewer",
    username: "viewer",
    role: "viewer",
    email: "viewer@indrajala.local",
    display_name: "Read Only",
    active: true,
    created_at: ago(7 * 86_400_000),
    last_login: null,
    force_password_change: false,
  },
];

const localPasswords = new Map<string, string>([
  ["superadmin", "SuperAdmin!2026"],
  ["admin", "Admin!2026"],
  ["operator", "Operator!2026"],
  ["viewer", "Viewer!2026"],
]);

const seedCustomRoles: CustomRoleDoc[] = [
  {
    id: "role_auditor_plus",
    name: "Audit Reviewer",
    description: "Audit, security posture, and backup history without mutation access.",
    permissions: ["audit_view", "security_view", "backups_view"],
    createdAt: ago(9 * 86_400_000),
    updatedAt: NOW(),
    userCount: 0,
  },
];

const seedAudit: AuditDoc[] = [
  { id: "audit_1", ts: ago(900_000), actor: "admin", role: "admin", action: "LOGIN", target: "/api/v1/auth/login", success: true },
  { id: "audit_2", ts: ago(1_600_000), actor: "superadmin", role: "super_admin", action: "RBAC_REVIEW", target: "users", success: true },
  { id: "audit_3", ts: ago(2_400_000), actor: "operator", role: "operator", action: "VIEW_PLATFORM", target: "platforms", success: true },
];

const memory = {
  // All collections start empty — the Rust backend (or its absence) is the
  // source of truth. `rbacUsers` keeps its seed because the local-fallback
  // login flow needs at least one Admin to authenticate against when the
  // Rust backend can't be reached.
  platforms: [] as PlatformDoc[],
  events: [] as typeof seedEvents,
  healings: [] as typeof seedHealings,
  sessions: [] as typeof seedSessions,
  keys: [] as typeof seedKeys,
  oracle: [] as typeof seedOracle,
  securityScans: [] as typeof seedSecurityScans,
  automationWorkflows: [] as typeof seedAutomationWorkflows,
  connectors: [] as typeof seedConnectors,
  webhooks: [] as typeof seedWebhooks,
  governanceControls: [] as typeof seedGovernanceControls,
  assetsInventory: [] as typeof seedAssetsInventory,
  observabilitySignals: [] as typeof seedObservabilitySignals,
  docsItems: [] as typeof seedDocsItems,
  devtoolsFlags: [] as typeof seedDevtoolsFlags,
  incidents: [] as typeof seedIncidents,
  recoveryPlans: [] as typeof seedRecoveryPlans,
  agentControls: [] as typeof seedAgentControls,
  portalItems: [] as typeof seedPortalItems,
  // Kept seeded — required for the local-fallback login path.
  rbacUsers: structuredClone(seedRbacUsers),
  customRoles: [] as typeof seedCustomRoles,
  localSessions: [] as LocalSessionDoc[],
  audit: [] as typeof seedAudit,
};

// Synthetic event/metric ticker disabled: real data must come from the Rust
// backend (live platform sync) or stay empty. No fake events on an empty
// memory.platforms list.
const syntheticMetricTimer = setInterval(() => {
  if (memory.platforms.length === 0) return;
  const p = pick(memory.platforms);
  p.latencyMs = Math.max(6, p.latencyMs + (Math.random() * 60 - 30));
  p.signalStrength = Math.min(100, Math.max(20, p.signalStrength + (Math.random() * 6 - 3)));
  p.updatedAt = NOW();
}, 4000);
syntheticMetricTimer.unref?.();

function normalizeRole(value: unknown): AuthRole {
  const raw = String(value ?? "viewer").toLowerCase().replace(/\s+/g, "_");
  if (raw.includes("super")) return "super_admin";
  if (raw === "admin") return "admin";
  if (raw.includes("security")) return "security_admin";
  if (raw.includes("infra")) return "infra_admin";
  if (raw.includes("devops")) return "devops_admin";
  if (raw.includes("operator")) return "operator";
  if (raw.includes("audit")) return "auditor";
  if (raw.includes("custom")) return "custom";
  return "viewer";
}

function roleLevel(role: AuthRole): number {
  if (role === "super_admin") return 90;
  if (role === "admin") return 80;
  if (["security_admin", "infra_admin", "devops_admin"].includes(role)) return 70;
  if (role === "operator") return 50;
  if (role === "auditor") return 40;
  return 10;
}

function sanitizeUser(user: AuthUserDoc) {
  return { ...user, role_key: user.role, role: user.role };
}

function auditLocal(actor: string, role: string, action: string, target: string, success = true) {
  memory.audit.unshift({ id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, ts: NOW(), actor, role, action, target, success });
  memory.audit = memory.audit.slice(0, 300);
}

function localSessionFromToken(token?: string) {
  if (!token) return null;
  const session = memory.localSessions.find((item) => item.token === token && new Date(item.expiresAt).getTime() > Date.now());
  if (!session) return null;
  const user = memory.rbacUsers.find((item) => item.id === session.userId && item.active);
  return user ? { session, user } : null;
}

function requireLocalRole(token: string | undefined, minRole: AuthRole): AuthUserDoc | null {
  const current = localSessionFromToken(token)?.user;
  if (!current || roleLevel(current.role) < roleLevel(minRole)) return null;
  return current;
}

function capabilitiesFor(role: AuthRole) {
  const level = roleLevel(role);
  return {
    can_view_dashboard: true,
    can_manage_clusters: level >= roleLevel("operator") && role !== "auditor",
    can_execute_healing: level >= roleLevel("operator") && role !== "auditor",
    can_execute_terminal: level >= roleLevel("admin"),
    can_manage_users: role === "super_admin",
    can_manage_security: role === "super_admin" || role === "security_admin",
    can_manage_ai: level >= roleLevel("admin"),
    can_view_audit: role === "super_admin" || role === "security_admin" || role === "auditor",
    can_manage_connectors: ["super_admin", "admin", "devops_admin"].includes(role),
    can_run_backend_actions: level >= roleLevel("admin"),
  };
}

const rolePermissions: Record<AuthRole, string[]> = {
  super_admin: ["*"],
  admin: [
    "dashboard_view", "platforms_view", "platforms_manage", "events_view", "events_ack", "oracle_view",
    "healing_view", "healing_execute", "security_view", "automation_view", "automation_manage",
    "connectors_view", "connectors_manage", "governance_view", "governance_manage", "assets_view", "assets_manage",
    "observability_view", "observability_manage", "incidents_view", "incidents_manage", "backups_view", "backups_manage",
    "agents_view", "agents_manage", "portal_view", "portal_manage", "docs_view", "docs_manage", "devtools_view",
    "backend_view", "backend_actions", "sessions_view", "sessions_manage", "keys_view", "keys_manage",
    "settings_view", "settings_manage",
  ],
  security_admin: ["dashboard_view", "events_view", "oracle_view", "security_view", "security_manage", "governance_view", "governance_manage", "observability_view", "incidents_view", "docs_view", "audit_view", "rbac_view", "settings_view"],
  infra_admin: ["dashboard_view", "platforms_view", "platforms_manage", "events_view", "oracle_view", "healing_view", "healing_execute", "assets_view", "assets_manage", "observability_view", "observability_manage", "backups_view", "backups_manage", "backend_view", "docs_view", "settings_view"],
  devops_admin: ["dashboard_view", "platforms_view", "events_view", "oracle_view", "healing_view", "automation_view", "automation_manage", "connectors_view", "connectors_manage", "incidents_view", "incidents_manage", "backups_view", "portal_view", "portal_manage", "docs_view", "docs_manage", "settings_view"],
  operator: ["dashboard_view", "platforms_view", "events_view", "events_ack", "oracle_view", "healing_view", "healing_execute", "security_view", "automation_view", "observability_view", "incidents_view", "backups_view", "agents_view", "portal_view", "docs_view", "settings_view"],
  viewer: ["dashboard_view", "platforms_view", "events_view", "oracle_view", "healing_view", "security_view", "automation_view", "connectors_view", "governance_view", "assets_view", "observability_view", "incidents_view", "backups_view", "agents_view", "portal_view", "docs_view", "settings_view"],
  auditor: ["dashboard_view", "events_view", "security_view", "governance_view", "backups_view", "docs_view", "rbac_view", "audit_view", "settings_view"],
  custom: [],
};

function hasRolePermission(role: AuthRole, permission: string) {
  const permissions = rolePermissions[role] ?? [];
  return permissions.includes("*") || permissions.includes(permission);
}

const capabilityPermissions: Record<string, string> = {
  platforms_manage: "can_manage_clusters",
  healing_execute: "can_execute_healing",
  security_manage: "can_manage_security",
  connectors_manage: "can_manage_connectors",
  backend_actions: "can_run_backend_actions",
  rbac_manage: "can_manage_users",
  sessions_manage: "can_manage_users",
  keys_manage: "can_manage_users",
  audit_view: "can_view_audit",
  settings_manage: "can_manage_ai",
};

export async function requirePermission(token: string | undefined, permission: string) {
  const local = localSessionFromToken(token);
  if (local?.user && hasRolePermission(local.user.role, permission)) return local.user;

  if (token && !token.startsWith("local_")) {
    const session = await currentUser(token);
    const role = normalizeRole(session.user?.role_key ?? session.user?.role);
    const capability = capabilityPermissions[permission];
    const capabilities = session.capabilities as Record<string, boolean | undefined>;
    if (session.authenticated && (hasRolePermission(role, permission) || (capability && capabilities[capability]))) {
      return session.user;
    }
  }

  throw new Error(`${permission} permission required.`);
}

function roleForRust(role: AuthRole) {
  if (role === "super_admin") return "super_admin";
  if (role === "admin" || role.endsWith("_admin") || role === "operator") return "admin";
  return "viewer";
}

function normalizeBackendUser(raw: unknown) {
  const value = raw as Record<string, unknown>;
  return sanitizeUser({
    id: String(value.id ?? value.user_id ?? value.username ?? `user_${Date.now()}`),
    username: String(value.username ?? "user"),
    role: normalizeRole(value.role_key ?? value.role),
    email: typeof value.email === "string" ? value.email : undefined,
    display_name: typeof value.display_name === "string" ? value.display_name : undefined,
    active: value.active !== false,
    created_at: typeof value.created_at === "string" ? value.created_at : NOW(),
    last_login: typeof value.last_login === "string" ? value.last_login : null,
    force_password_change: Boolean(value.force_password_change),
  });
}

function classifyEvent(event: EventDoc) {
  const text = `${event.source} ${event.message}`;
  const fallback = EVENT_TAXONOMY[EVENT_TAXONOMY.length - 1] ?? {
    pattern: /.*/i,
    type: "runtime.signal",
    category: "runtime",
    action: "Open event details and correlate with nearby platform changes",
  };
  const match = EVENT_TAXONOMY.find((item) => item.pattern.test(text)) ?? fallback;
  const priority = event.level === "ERROR" ? 100 : event.level === "WARN" ? 70 : event.level === "DEBUG" ? 20 : 35;
  return {
    type: match.type,
    category: match.category,
    action: match.action,
    priority,
  };
}

function enrichEvent(event: EventDoc): EventDoc {
  const classification = classifyEvent(event);
  return {
    ...event,
    meta: {
      ...(event.meta ?? {}),
      event_type: classification.type,
      category: classification.category,
      recommended_action: classification.action,
      priority: classification.priority,
    },
  };
}

function notificationFromEvent(event: EventDoc): NotificationDoc {
  const enriched = enrichEvent(event);
  const category = String(enriched.meta?.category ?? "runtime");
  const action = String(enriched.meta?.recommended_action ?? "Inspect event details");
  const title = event.level === "ERROR"
    ? `Critical ${category} signal`
    : event.level === "WARN"
    ? `${category} warning`
    : `${category} update`;
  return {
    id: `n_${event.id}`,
    ts: event.ts,
    level: event.level,
    title,
    body: event.message,
    source: event.source,
    category,
    action,
    eventId: event.id,
    platform: event.platform,
    read: false,
  };
}

function summarizeBy<T extends string>(items: T[]) {
  return items.reduce<Record<string, number>>((acc, item) => {
    acc[item] = (acc[item] ?? 0) + 1;
    return acc;
  }, {});
}

function formatCounts(counts: Record<string, number>, fallback: string) {
  const summary = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([label, count]) => `${label} ${count}`)
    .join(", ");
  return summary || fallback;
}

function normalizeOracleAttachments(attachments: OracleAttachmentDoc[] = []): OracleAttachmentDoc[] {
  return attachments.slice(0, 8).map((attachment, index) => ({
    id: attachment.id ?? `att_${index}_${Date.now()}`,
    name: attachment.name.slice(0, 180),
    type: attachment.type || "application/octet-stream",
    size: Math.max(0, Math.min(attachment.size, 10_000_000)),
    kind: attachment.kind,
    content: attachment.content?.slice(0, 160_000),
    truncated: attachment.truncated || Boolean(attachment.content && attachment.content.length > 160_000),
  }));
}

function attachmentPromptBlock(attachments: OracleAttachmentDoc[]) {
  if (attachments.length === 0) return "";
  let remaining = 80_000;
  const parts = attachments.map((attachment, index) => {
    const header = `Attachment ${index + 1}: ${attachment.name} (${attachment.kind}, ${attachment.type || "unknown"}, ${attachment.size} bytes${attachment.truncated ? ", truncated" : ""})`;
    if (!attachment.content) return `${header}\nNo readable text was extracted; use filename, type, and size as context.`;
    const text = attachment.content.slice(0, Math.max(0, remaining));
    remaining -= text.length;
    return `${header}\n${text}`;
  });
  return `\n\nAttached context for Nārada:\n${parts.join("\n\n---\n\n")}`;
}

function hydrateQuestionWithAttachments(question: string, attachments: OracleAttachmentDoc[]) {
  return `${question.trim()}${attachmentPromptBlock(attachments)}`.slice(0, 100_000);
}

function attachmentFallbackAnswer(attachments: OracleAttachmentDoc[]) {
  const readable = attachments.filter((attachment) => attachment.content?.trim());
  const names = attachments.map((attachment) => `${attachment.name} (${attachment.kind})`).join(", ");
  const excerpts = readable
    .slice(0, 4)
    .map((attachment) => {
      const excerpt = attachment.content?.replace(/\s+/g, " ").trim().slice(0, 420);
      return `- ${attachment.name}: ${excerpt}${attachment.truncated ? " ..." : ""}`;
    })
    .join("\n");
  return [
    `I received ${attachments.length} attachment${attachments.length === 1 ? "" : "s"} for Nārada: ${names}.`,
    excerpts ? `Readable context:\n${excerpts}` : "These files do not expose readable text in the current local path. Text, Markdown, JSON, YAML, CSV, logs, and source files can be reasoned over immediately; image OCR/vision still needs the multimodal backend path.",
    "Ask a specific question about the attached material and I will correlate it with live events, healings, sessions, incidents, and platform state.",
  ].join("\n\n");
}

function attachmentInsightQuery(question: string, attachments: OracleAttachmentDoc[]): OracleQueryDoc | null {
  if (attachments.length === 0) return null;
  const text = question.toLowerCase();
  const wantsAttachmentReview = /(attachment|attached|file|review|summari[sz]e|analy[sz]e|risk|explain|parse|read|what.*inside)/i.test(text);
  if (!wantsAttachmentReview) return null;

  const readable = attachments.filter((attachment) => attachment.content?.trim());
  const combined = readable.map((attachment) => `${attachment.name}\n${attachment.content}`).join("\n\n").toLowerCase();
  const signals = [
    { pattern: /replica|lag|postgres|mysql|mongo|redis|database/i, label: "database reliability", action: "check replication health, failover readiness, and write/read split behavior" },
    { pattern: /latency|p95|p99|slo|drift|spike/i, label: "latency/SLO drift", action: "correlate traces, recent deploys, queue depth, and cache pressure" },
    { pattern: /error|exception|panic|crash|oom|restart/i, label: "runtime failure", action: "inspect crash loops, memory pressure, recent deploys, and rollback candidates" },
    { pattern: /secret|token|key|password|cert|tls|vault/i, label: "secret or certificate exposure", action: "rotate credentials and verify access logs before broader sharing" },
    { pattern: /critical|sev|outage|incident|down|unreachable/i, label: "incident severity", action: "open incident command, assign owner, and attach this file as evidence" },
    { pattern: /cost|budget|spend|anomaly/i, label: "cost anomaly", action: "compare usage deltas by service owner and region" },
  ];
  const matches = signals.filter((signal) => signal.pattern.test(combined));
  const excerpts = readable
    .slice(0, 4)
    .map((attachment) => {
      const excerpt = attachment.content?.replace(/\s+/g, " ").trim().slice(0, 420);
      return `- ${attachment.name}: ${excerpt}${attachment.truncated ? " ..." : ""}`;
    })
    .join("\n");
  const unreadable = attachments.filter((attachment) => !attachment.content?.trim());
  const answer = [
    `Attachment review complete: ${attachments.length} file${attachments.length === 1 ? "" : "s"} received, ${readable.length} readable text source${readable.length === 1 ? "" : "s"}.`,
    matches.length
      ? `Detected signals:\n${matches.map((match) => `- ${match.label}: ${match.action}.`).join("\n")}`
      : "Detected signals: no high-confidence operational risk keywords were found in the readable text.",
    excerpts ? `Readable excerpts:\n${excerpts}` : "",
    unreadable.length ? `Metadata-only files: ${unreadable.map((attachment) => `${attachment.name} (${attachment.kind}, ${attachment.type || "unknown"}, ${attachment.size} bytes)`).join(", ")}.` : "",
    "Next step: ask Nārada to turn these findings into a healing plan, incident summary, or command checklist.",
  ].filter(Boolean).join("\n\n");

  return {
    id: `o_${Date.now()}`,
    question,
    answer,
    wisdom: "Files become useful when their local signal is linked back to live platform state.",
    command: matches.length ? "indrajala oracle --from-attachment --correlate-events" : undefined,
    provider: "narada-attachments",
    confidence: readable.length ? 0.84 : 0.62,
    ts: NOW(),
    attachments,
  };
}

export async function listPlatforms(userToken?: string): Promise<PlatformDoc[]> {
  const backend = await fetchBackendPlatforms(userToken);
  if (backend) return backend;
  if (storeMode === "surreal") return (await db.select(new Table("platforms"))) as unknown as PlatformDoc[];
  // Backend unreachable. Return an empty list rather than fabricated seed
  // data — the UI must render an honest "no platforms connected" state.
  return [];
}

function fallbackPlatformDashboard(platform: PlatformDoc): PlatformDashboardDoc {
  const parsedNodeCount = Number(platform.tags.find((tag) => tag.includes("nodes"))?.split(" ")[0]);
  const nodeCount = platform.nodeCount ?? (Number.isFinite(parsedNodeCount) && parsedNodeCount > 0 ? parsedNodeCount : 3);
  const workloadCount = platform.workloadCount ?? 24 + Math.floor(platform.signalStrength / 4);
  const history = platform.history?.length
    ? platform.history
    : Array.from({ length: 24 }, (_, index) => ({
        ts: new Date(Date.now() - (23 - index) * 15_000).toISOString(),
        nodes_ready: Math.max(1, nodeCount - (index % 11 === 0 ? 1 : 0)),
        nodes_not_ready: index % 11 === 0 ? 1 : 0,
        workloads: workloadCount + Math.round(Math.sin(index / 3) * 3),
        cpu_usage_pct: Math.max(8, Math.min(92, 30 + Math.sin(index / 4) * 12 + platform.latencyMs / 18)),
        memory_usage_pct: Math.max(12, Math.min(94, 42 + Math.cos(index / 5) * 8 + platform.latencyMs / 24)),
        events: index % 7 === 0 ? 2 : 0,
        status: platform.status,
      }));
  const discovery = platform.discovery ?? {
    summary: {
      node_count: nodeCount,
      nodes_ready: Math.max(1, nodeCount - (platform.status === "degraded" ? 1 : 0)),
      workload_count: workloadCount,
      namespace_count: 6,
      network_count: 10,
      storage_count: 4,
      event_count: 12,
      snapshot_at: platform.updatedAt,
    },
    component_counts: {
      nodes: nodeCount,
      namespaces: 6,
      workloads: workloadCount,
      services: 10,
      storage: 4,
      events: 12,
      images: Math.max(4, Math.floor(workloadCount / 3)),
    },
    breakdowns: {
      node_statuses: { Ready: Math.max(1, nodeCount - (platform.status === "degraded" ? 1 : 0)), NotReady: platform.status === "degraded" ? 1 : 0 },
      server_os: { "auto-discovered after backend connection": nodeCount },
      workload_statuses: { Healthy: Math.max(1, workloadCount - 2), Warning: platform.status === "degraded" ? 2 : 0 },
      workloads_by_namespace: { default: 4, kube_system: 8, applications: Math.max(1, workloadCount - 12) },
    },
    nodes: platform.nodeDetails ?? [],
    workloads: [],
    namespaces: ["default", "kube-system", "applications", "monitoring", "ingress", "storage"],
    networks: [],
    storage: [],
    events: [],
  };
  const latest = history[history.length - 1] ?? {};
  const liveMetrics = platform.liveMetrics ?? {
    status: platform.status,
    sampled_at: platform.updatedAt,
    nodes_ready: Number(latest.nodes_ready ?? nodeCount),
    nodes_not_ready: Number(latest.nodes_not_ready ?? 0),
    workloads: workloadCount,
    cpu_usage_pct: Number(latest.cpu_usage_pct ?? 0),
    memory_usage_pct: Number(latest.memory_usage_pct ?? 0),
    restart_count: platform.status === "degraded" ? 3 : 0,
    events: Number(latest.events ?? 0),
  };
  const impact = platform.impact ?? {
    read_only: true,
    mutating_requests_per_sync: 0,
    sync_interval_seconds: 15,
    mode: "cached local dashboard fallback",
    dashboard_cluster_api_requests: 0,
  };
  return {
    platform: { ...platform, nodeCount, workloadCount, discovery, liveMetrics, history, impact },
    summary: {
      id: platform.id,
      name: platform.name,
      type: platform.type,
      status: platform.status,
      node_count: nodeCount,
      workload_count: workloadCount,
      last_sync_at: platform.lastSyncAt ?? platform.updatedAt,
      next_sync_at: platform.nextSyncAt,
      sync_interval_seconds: platform.syncIntervalSeconds ?? 15,
      sync_duration_ms: platform.syncDurationMs ?? platform.latencyMs,
      error_msg: platform.errorMsg,
    },
    discovery,
    liveMetrics,
    history,
    impact,
    editableFields: { local_alias: true, operator_notes: true, tags: true },
  };
}

export async function getPlatformDashboard(id: string, userToken?: string): Promise<PlatformDashboardDoc> {
  const backend = await fetchBackendPlatformDashboard(id, userToken);
  if (backend) return backend;
  const platforms = await listPlatforms(userToken);
  const platform = platforms.find((item) => item.id === id);
  if (!platform) throw new Error("Platform not found");
  return fallbackPlatformDashboard(platform);
}

export async function syncPlatform(id: string, userToken?: string): Promise<PlatformDashboardDoc> {
  const backend = await syncBackendPlatform(id, userToken);
  if (backend) {
    // Refresh the cluster-derived panels (Assets / Observability / Security)
    // off the response path so the sync call still returns promptly.
    void syncClusterPanels(userToken).catch(() => { /* best-effort */ });
    return backend;
  }
  throw new Error("Backend unavailable — platform sync requires the Rust backend to be reachable.");
}

// ─── Cluster → panel sync ──────────────────────────────────────────────
//
// The Assets / Observability / Security panels read from in-memory
// stores that nothing ever populated — so they rendered empty even with
// a live cluster connected. syncClusterPanels() derives real records
// from the connected cluster (via the Rust backend's kubectl bridge)
// and fills those stores. Wired to run on startup, on every platform
// sync, and on a periodic interval.

function namespaceEnvironment(ns: string): AssetInventoryDoc["environment"] {
  const n = ns.toLowerCase();
  if (/prod/.test(n)) return "prod";
  if (/stag|stg|uat|pre-?prod/.test(n)) return "stage";
  if (/dev|test|qa|sandbox/.test(n)) return "dev";
  return "shared";
}

// Freshness tracking for the lazy, token-authorised panel sync.
let lastClusterSyncAt = 0;
let clusterSyncInFlight: Promise<unknown> | null = null;
const CLUSTER_SYNC_TTL_MS = 90_000;

/**
 * Ensure the cluster-derived panels are reasonably fresh. Called from the
 * Assets / Observability / Security GET handlers with the operator's
 * bearer token — that token authorises the kubectl bridge, which a
 * token-less startup sync cannot. First load (panels empty) blocks until
 * populated; later loads serve cached data and refresh in the background.
 */
export async function ensureClusterPanelsFresh(userToken?: string): Promise<void> {
  const empty =
    memory.assetsInventory.length === 0 &&
    memory.observabilitySignals.length === 0 &&
    memory.securityScans.length === 0;
  const stale = Date.now() - lastClusterSyncAt > CLUSTER_SYNC_TTL_MS;
  if (!empty && !stale) return;
  if (!clusterSyncInFlight) {
    clusterSyncInFlight = syncClusterPanels(userToken)
      .finally(() => { clusterSyncInFlight = null; });
  }
  // Block only when there's nothing at all to show; otherwise serve the
  // cached data immediately and let the refresh complete in the background.
  if (empty) await clusterSyncInFlight;
}

export async function syncClusterPanels(
  userToken?: string,
): Promise<{ ok: boolean; assets: number; signals: number; scans: number; detail?: string }> {
  try {
    const platforms = await fetchBackendPlatforms(userToken);
    if (!platforms || platforms.length === 0) {
      return { ok: false, assets: 0, signals: 0, scans: 0, detail: "no connected platform" };
    }
    const assets: AssetInventoryDoc[] = [];
    const signals: ObservabilitySignalDoc[] = [];
    const scans: SecurityScanDoc[] = [];
    const nowIso = new Date().toISOString();
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    let totalRaw = 0;

    for (const p of platforms) {
      const listKind = async (kind: string): Promise<Array<Record<string, unknown>>> => {
        try {
          const r = await forwardBackendJson(
            "/api/v1/tools/kubectl/list", "POST", { platform_id: p.id, kind }, userToken, true, 20_000,
          );
          const items = (r as Record<string, unknown>)?.items;
          return Array.isArray(items) ? (items as Array<Record<string, unknown>>) : [];
        } catch { return []; }
      };
      const [nodes, deployments, pods, services] = await Promise.all([
        listKind("node"), listKind("deployment"), listKind("pod"), listKind("service"),
      ]);
      totalRaw += nodes.length + deployments.length + pods.length + services.length;

      // Assets — nodes (cluster tier-0) + deployments + services.
      for (const n of nodes) {
        const name = str(n.name) || "node";
        assets.push({
          id: `asset_${p.id}_node_${name}`, name: `${name} · node`,
          category: "cluster", environment: "shared", owner: p.name,
          region: p.region || "cluster", criticality: "tier-0", lifecycle: "active",
          dependencies: [], costMonthlyUsd: 0, updatedAt: nowIso,
        });
      }
      for (const d of deployments) {
        const name = str(d.name) || "deployment";
        const ns = str(d.namespace) || "default";
        assets.push({
          id: `asset_${p.id}_deploy_${ns}_${name}`, name,
          category: "service", environment: namespaceEnvironment(ns), owner: ns,
          region: p.region || "cluster", criticality: "tier-2", lifecycle: "active",
          dependencies: [], costMonthlyUsd: 0, updatedAt: nowIso,
        });
      }
      for (const s of services) {
        const name = str(s.name) || "service";
        const ns = str(s.namespace) || "default";
        assets.push({
          id: `asset_${p.id}_svc_${ns}_${name}`, name: `${name} · svc`,
          category: "service", environment: namespaceEnvironment(ns), owner: ns,
          region: p.region || "cluster", criticality: "tier-3", lifecycle: "active",
          dependencies: [], costMonthlyUsd: 0, updatedAt: nowIso,
        });
      }

      // Observability — running-pod metric, non-running-pod alert, node count.
      const badPods = pods.filter((pod) => {
        const st = str(pod.status).toLowerCase();
        return st !== "" && !/run|succ|complet|active/.test(st);
      });
      signals.push({
        id: `sig_${p.id}_pods`, source: p.name, kind: "metric", name: "Running pods",
        status: badPods.length === 0 ? "nominal" : badPods.length > 3 ? "critical" : "warning",
        value: Math.max(0, pods.length - badPods.length), unit: "pods", window: "live",
        trend: "flat", updatedAt: nowIso,
      });
      if (badPods.length > 0) {
        signals.push({
          id: `sig_${p.id}_badpods`, source: p.name, kind: "alert", name: "Non-running pods",
          status: badPods.length > 3 ? "critical" : "warning", value: badPods.length,
          unit: "pods", window: "live", trend: "up", updatedAt: nowIso,
        });
      }
      signals.push({
        id: `sig_${p.id}_nodes`, source: p.name, kind: "metric", name: "Cluster nodes",
        status: "nominal", value: nodes.length, unit: "nodes", window: "live",
        trend: "flat", updatedAt: nowIso,
      });

      // Security — an infra posture scan derived from workload health.
      scans.push({
        id: `scan_${p.id}_infra`, name: `Cluster posture · ${p.name}`,
        type: "infra", status: badPods.length > 0 ? "failed" : "passed",
        target: p.name, owner: "SNE", startedAt: nowIso, finishedAt: nowIso, durationSec: 1,
        findings: { critical: badPods.length, high: 0, medium: 0, low: 0 },
        coveragePct: 100,
        lastFinding: badPods.length > 0 ? `${badPods.length} non-running pod(s)` : "All workloads healthy",
      });
    }

    // A real cluster always has ≥1 node and many pods. If every kubectl
    // list came back empty, the bridge call failed (almost always an auth
    // / token problem) — do NOT commit garbage or mark the panels fresh,
    // so the next request with a valid token genuinely re-syncs.
    if (totalRaw === 0) {
      return {
        ok: false, assets: 0, signals: 0, scans: 0,
        detail: "kubectl bridge returned no cluster resources — token not authorised for the cluster tools.",
      };
    }

    memory.assetsInventory = assets;
    memory.observabilitySignals = signals;
    memory.securityScans = scans;
    lastClusterSyncAt = Date.now();
    return { ok: true, assets: assets.length, signals: signals.length, scans: scans.length };
  } catch (err) {
    return { ok: false, assets: 0, signals: 0, scans: 0, detail: err instanceof Error ? err.message : String(err) };
  }
}
export async function listEvents(opts: { limit?: number; level?: Level } = {}): Promise<EventDoc[]> {
  const limit = Math.min(Math.max(opts.limit ?? 60, 1), 500);
  const backend = await fetchBackendEvents();
  if (backend) {
    let evs = backend;
    if (opts.level) evs = evs.filter((e) => e.level === opts.level);
    return evs.slice(0, limit).map(enrichEvent);
  }
  if (storeMode === "surreal") {
    let events = (await db.select(new Table("events"))) as unknown as EventDoc[];
    if (opts.level) events = events.filter(e => e.level === opts.level);
    events.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
    return events.slice(0, limit).map(enrichEvent);
  }
  let evs = memory.events;
  if (opts.level) evs = evs.filter((e) => e.level === opts.level);
  return evs.slice(0, limit).map(enrichEvent);
}
export async function listNotifications(opts: { limit?: number } = {}): Promise<NotificationDoc[]> {
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const events = await listEvents({ limit: 250 });
  return events
    .filter((event) => event.level === "ERROR" || event.level === "WARN")
    .map(notificationFromEvent)
    .sort((a, b) => {
      const ap = a.level === "ERROR" ? 2 : 1;
      const bp = b.level === "ERROR" ? 2 : 1;
      return bp - ap || new Date(b.ts).getTime() - new Date(a.ts).getTime();
    })
    .slice(0, limit);
}
export async function listHealings(): Promise<HealingDoc[]> {
  const backend = await fetchBackendHealingPlans();
  if (backend) return backend;
  if (storeMode === "surreal") return (await db.select(new Table("healings"))) as unknown as HealingDoc[];
  return memory.healings;
}
export async function listSessions(): Promise<SessionDoc[]> {
  if (storeMode === "surreal") return (await db.select(new Table("sessions"))) as unknown as SessionDoc[];
  return memory.sessions;
}
export async function listKeys(): Promise<ApiKeyDoc[]> {
  if (storeMode === "surreal") return (await db.select(new Table("apikeys"))) as unknown as ApiKeyDoc[];
  return memory.keys;
}
export async function listOracle(): Promise<OracleQueryDoc[]> {
  if (storeMode === "surreal") {
    const records = (await db.select(new Table("oracle"))) as unknown as OracleQueryDoc[];
    return records.sort((a, b) => new Date(b.ts).getTime() - new Date(a.ts).getTime());
  }
  return memory.oracle;
}

export async function listSecurityScans(): Promise<SecurityScanDoc[]> {
  return memory.securityScans;
}
export async function listAutomationWorkflows(): Promise<AutomationWorkflowDoc[]> {
  return memory.automationWorkflows;
}
export async function listConnectors(): Promise<ConnectorDoc[]> {
  return memory.connectors;
}
export async function listWebhooks(): Promise<WebhookDoc[]> {
  return memory.webhooks;
}
export async function listGovernanceControls(): Promise<GovernanceControlDoc[]> {
  return memory.governanceControls;
}
export async function listAssetsInventory(): Promise<AssetInventoryDoc[]> {
  return memory.assetsInventory;
}
export async function listObservabilitySignals(): Promise<ObservabilitySignalDoc[]> {
  return memory.observabilitySignals;
}
export async function listDocsItems(): Promise<DocsItemDoc[]> {
  return memory.docsItems;
}
export async function listDevtoolsFlags(): Promise<DevtoolsFlagDoc[]> {
  return memory.devtoolsFlags;
}
export async function listIncidents(): Promise<IncidentDoc[]> {
  return memory.incidents;
}
export async function listRecoveryPlans(): Promise<RecoveryPlanDoc[]> {
  return memory.recoveryPlans;
}
export async function listAgentControls(): Promise<AgentControlDoc[]> {
  return memory.agentControls;
}
export async function listPortalItems(): Promise<PortalItemDoc[]> {
  return memory.portalItems;
}

export async function loginUser(username: string, password: string) {
  try {
    const backend = await forwardBackendJson("/api/v1/auth/login", "POST", { username, password }, undefined, false);
    if (backend?.token) {
      const user: AuthUserDoc = {
        id: String(backend.user_id ?? backend.id ?? username),
        username: String(backend.username ?? username),
        role: normalizeRole(backend.role_key ?? backend.role),
        display_name: typeof backend.display_name === "string" ? backend.display_name : undefined,
        email: typeof backend.email === "string" ? backend.email : undefined,
        active: true,
        created_at: NOW(),
        last_login: NOW(),
        force_password_change: Boolean(backend.force_password_change),
      };
      return {
        token: String(backend.token),
        user: sanitizeUser(user),
        capabilities: capabilitiesFor(user.role),
        source: "rust",
      };
    }
  } catch (err) {
    // Only fall back to local mode when the backend was unreachable. If the
    // backend *answered* with a 4xx/5xx (bad credentials, session-limit,
    // policy block) we MUST surface that error — silently minting a local
    // token would hide the truth and produce later 401s on every Rust call.
    if (err instanceof BackendHttpError) throw err;
  }

  let user = memory.rbacUsers.find((item) => item.username === username && item.active);
  if (!user && username.includes("@")) {
    const parts = username.split("@");
    const namePart = parts[0];
    user = memory.rbacUsers.find(
      (item) => (item.username === namePart || item.email === username || item.email?.split("@")[0] === namePart) && item.active
    );
  }

  const lookupUsername = user ? user.username : username;
  if (!user || localPasswords.get(lookupUsername) !== password) {
    auditLocal(username, "viewer", "LOGIN_FAIL", "/api/v1/auth/login", false);
    throw new Error("Invalid credentials");
  }
  const token = `local_${randomUUID()}`;
  user.last_login = NOW();
  memory.localSessions.push({ token, userId: user.id, expiresAt: fromNow(24 * 60 * 60 * 1000) });
  auditLocal(user.username, user.role, "LOGIN", "/api/v1/auth/login", true);
  return {
    token,
    user: sanitizeUser(user),
    capabilities: capabilitiesFor(user.role),
    source: "local",
  };
}

export async function logoutUser(token?: string) {
  if (token && !token.startsWith("local_")) {
    try {
      await forwardBackendJson("/api/v1/auth/logout", "POST", undefined, token);
    } catch {
    }
  }
  if (token) {
    memory.localSessions = memory.localSessions.filter((session) => session.token !== token);
  }
  return { ok: true };
}

export async function currentUser(token?: string) {
  if (!token) return { authenticated: false, user: null, capabilities: capabilitiesFor("viewer") };
  if (!token.startsWith("local_")) {
    try {
      const backend = await forwardBackendJson("/api/v1/auth/me", "GET", undefined, token);
      if (backend?.authenticated && backend.user && typeof backend.user === "object") {
        const raw = backend.user as Record<string, unknown>;
        const role = normalizeRole(raw.role_key ?? raw.role);
        return {
          authenticated: true,
          user: sanitizeUser({
            id: String(raw.id ?? raw.user_id ?? "backend-user"),
            username: String(raw.username ?? "backend"),
            role,
            display_name: typeof raw.display_name === "string" ? raw.display_name : undefined,
            email: typeof raw.email === "string" ? raw.email : undefined,
            active: raw.active !== false,
            created_at: NOW(),
            last_login: typeof raw.last_login === "string" ? raw.last_login : undefined,
            force_password_change: Boolean(raw.force_password_change),
          }),
          capabilities: { ...(typeof backend.capabilities === "object" && backend.capabilities ? backend.capabilities : {}), ...capabilitiesFor(role) },
          source: "rust",
        };
      }
    } catch {
    }
  }
  const local = localSessionFromToken(token);
  if (!local) return { authenticated: false, user: null, capabilities: capabilitiesFor("viewer") };
  return { authenticated: true, user: sanitizeUser(local.user), capabilities: capabilitiesFor(local.user.role), source: "local" };
}

export async function listRbacUsers(token?: string) {
  if (token && !token.startsWith("local_")) {
    try {
      const backend = await forwardBackendJson("/api/v1/admin/users", "GET", undefined, token);
      if (Array.isArray(backend?.users)) return backend.users.map(normalizeBackendUser);
    } catch {
    }
  }
  const actor = requireLocalRole(token, "super_admin");
  if (!actor) throw new Error("Super admin role required to manage users.");
  return memory.rbacUsers.map(sanitizeUser);
}

export async function createRbacUser(token: string | undefined, input: Partial<AuthUserDoc> & { password?: string }) {
  const actor = requireLocalRole(token, "super_admin");
  if (!actor && token && !token.startsWith("local_")) {
    try {
      const backend = await forwardBackendJson("/api/v1/admin/users", "POST", {
        username: input.username,
        password: input.password,
        role: roleForRust(normalizeRole(input.role)),
        email: input.email,
        display_name: input.display_name,
      }, token);
      if (backend?.id) return sanitizeUser({ id: String(backend.id), username: String(backend.username ?? input.username), role: normalizeRole(backend.role), email: input.email, display_name: input.display_name, active: true, created_at: NOW() });
    } catch {
    }
  }
  if (!actor) throw new Error("Super admin role required to create users.");
  if (!input.username || !input.password) throw new Error("Username and password are required.");
  if (memory.rbacUsers.some((user) => user.username === input.username)) throw new Error("Username already exists.");
  const user: AuthUserDoc = {
    id: `u_${Date.now()}`,
    username: input.username,
    role: normalizeRole(input.role),
    email: input.email,
    display_name: input.display_name,
    active: input.active ?? true,
    created_at: NOW(),
    last_login: null,
    force_password_change: true,
  };
  memory.rbacUsers.unshift(user);
  localPasswords.set(user.username, input.password);
  auditLocal(actor.username, actor.role, "CREATE_USER", user.username, true);
  return sanitizeUser(user);
}

export async function updateRbacUser(token: string | undefined, id: string, input: Partial<AuthUserDoc> & { password?: string }) {
  const actor = requireLocalRole(token, "super_admin");
  if (!actor && token && !token.startsWith("local_")) {
    try {
      await forwardBackendJson(`/api/v1/admin/users/${encodeURIComponent(id)}`, "PUT", {
        role: input.role ? roleForRust(normalizeRole(input.role)) : undefined,
        email: input.email,
        display_name: input.display_name,
        active: input.active,
        password: input.password,
      }, token);
      return { ok: true };
    } catch {
    }
  }
  if (!actor) throw new Error("Super admin role required to update users.");
  const user = memory.rbacUsers.find((item) => item.id === id);
  if (!user) throw new Error("User not found.");
  if (input.role) user.role = normalizeRole(input.role);
  if (input.email !== undefined) user.email = input.email;
  if (input.display_name !== undefined) user.display_name = input.display_name;
  if (input.active !== undefined) user.active = input.active;
  if (input.password) localPasswords.set(user.username, input.password);
  auditLocal(actor.username, actor.role, "UPDATE_USER", user.username, true);
  return { ok: true };
}

export async function deleteRbacUser(token: string | undefined, id: string) {
  const actor = requireLocalRole(token, "super_admin");
  if (!actor && token && !token.startsWith("local_")) {
    try {
      await forwardBackendJson(`/api/v1/admin/users/${encodeURIComponent(id)}`, "DELETE", undefined, token);
      return { ok: true };
    } catch {
    }
  }
  if (!actor) throw new Error("Super admin role required to delete users.");
  const idx = memory.rbacUsers.findIndex((item) => item.id === id);
  if (idx < 0) throw new Error("User not found.");
  const [removed] = memory.rbacUsers.splice(idx, 1);
  if (removed) {
    localPasswords.delete(removed.username);
    auditLocal(actor.username, actor.role, "DELETE_USER", removed.username, true);
  }
  return { ok: true };
}

export async function listRbacAudit(token?: string) {
  if (token && !token.startsWith("local_")) {
    try {
      const backend = await forwardBackendJson("/api/v1/admin/audit", "GET", undefined, token);
      if (Array.isArray(backend?.entries)) return backend.entries;
    } catch {
    }
  }
  const actor = requireLocalRole(token, "auditor");
  if (!actor) throw new Error("Audit permission required.");
  return memory.audit;
}

export function listRbacRoles() {
  return {
    defaults: [
      { id: "super_admin", name: "Super Admin", description: "Unrestricted system, security, RBAC, and backend action access." },
      { id: "admin", name: "Admin", description: "Workspace-wide platform, automation, healing, and operations control." },
      { id: "security_admin", name: "Security Admin", description: "Security posture, scans, approvals, audit review." },
      { id: "infra_admin", name: "Infrastructure Admin", description: "Platforms, assets, backups, rollback, and GitOps." },
      { id: "devops_admin", name: "DevOps Admin", description: "Automation, connectors, portal, deployments, and recovery workflows." },
      { id: "operator", name: "Operator", description: "Day-two operations with guarded mutation access." },
      { id: "viewer", name: "Viewer", description: "Read-only access to operational dashboards." },
      { id: "auditor", name: "Auditor", description: "Audit, security, and evidence-focused read-only access." },
    ],
    custom: memory.customRoles,
  };
}

export function createCustomRole(token: string | undefined, input: Pick<CustomRoleDoc, "name" | "description" | "permissions">) {
  const actor = localSessionFromToken(token)?.user;
  if (!actor && (!token || token.startsWith("local_"))) throw new Error("Super admin role required to create custom roles.");
  const role: CustomRoleDoc = {
    id: `custom_${Date.now()}`,
    name: input.name,
    description: input.description,
    permissions: input.permissions,
    createdAt: NOW(),
    updatedAt: NOW(),
    userCount: 0,
  };
  memory.customRoles.unshift(role);
  auditLocal(actor?.username ?? "backend-admin", actor?.role ?? "super_admin", "CREATE_ROLE", role.name, true);
  return role;
}

async function liveInfrastructureQuery(question: string): Promise<OracleQueryDoc | null> {
  const text = question.toLowerCase();
  const platforms = await listPlatforms();
  const events = await listEvents({ limit: 200 });
  const healings = await listHealings();
  const sessions = await listSessions();
  const incidents = await listIncidents();
  const notifications = await listNotifications({ limit: 20 });

  const platformCounts = summarizeBy(platforms.map((platform) => platform.status));
  const typeCounts = summarizeBy(platforms.map((platform) => platform.type));
  const eventCounts = summarizeBy(events.map((event) => event.level));
  const activeIncidents = incidents.filter((incident) => incident.status !== "resolved");
  const activeHealings = healings.filter((healing) => healing.status !== "restored");
  const criticalNotifications = notifications.filter((item) => item.level === "ERROR");

  let answer = "";
  let command = "";

  if (/(how many|count).*(node|cluster|platform|system|adapter|connected)/i.test(text) || /\bnodes?\b/i.test(text)) {
    answer = [
      `Live query result: ${platforms.length} connected platforms are visible through AETHER.`,
      `${platformCounts.healthy ?? 0} healthy, ${platformCounts.degraded ?? 0} degraded, ${platformCounts.syncing ?? 0} syncing, ${platformCounts.unreachable ?? 0} unreachable.`,
      platforms.length > 0
        ? `Top platform types: ${formatCounts(typeCounts, "none")}.`
        : "No platform adapters are connected yet. Use the Platforms console to attach Kubernetes, EKS, AKS, GKE, or OpenShift sources.",
    ].join("\n");
    command = "indrajala status --platforms";
  } else if (/(event|alert|notification|error|warning)/i.test(text)) {
    answer = [
      `Live event horizon: ${events.length} recent events with ${eventCounts.ERROR ?? 0} errors and ${eventCounts.WARN ?? 0} warnings.`,
      `${criticalNotifications.length} critical notifications require attention now.`,
      notifications.slice(0, 3).map((item) => `- ${item.title}: ${item.body} -> ${item.action}`).join("\n") || "No urgent notification is active.",
    ].join("\n");
    command = "indrajala events --level warn --limit 20";
  } else if (/(incident|outage|sev|severity)/i.test(text)) {
    answer = [
      `Incident command sees ${activeIncidents.length} active or watching incidents out of ${incidents.length}.`,
      activeIncidents.slice(0, 4).map((incident) => `- ${incident.severity}: ${incident.title} on ${incident.service} (${incident.status})`).join("\n") || "No active incidents are open.",
    ].join("\n");
    command = "indrajala incident list --active";
  } else if (/(heal|healing|remediation|fix|restore)/i.test(text)) {
    answer = [
      `Self-healing has ${activeHealings.length} active plans and ${healings.length} total plans in the board.`,
      activeHealings.slice(0, 4).map((healing) => `- ${healing.severity}: ${healing.title} (${healing.status})`).join("\n") || "All known healing plans are restored.",
    ].join("\n");
    command = "indrajala heal --list --active";
  } else if (/(session|operator|user online|who.*in)/i.test(text)) {
    answer = `There are ${sessions.length} active operator sessions. Personas: ${formatCounts(summarizeBy(sessions.map((session) => session.persona)), "none active")}.`;
    command = "indrajala sessions";
  } else if (/(health|status|summary|standup|morning)/i.test(text)) {
    answer = [
      `Live status: ${platforms.length} platforms, ${events.length} recent events, ${activeHealings.length} active healings, ${activeIncidents.length} active incidents.`,
      `Health mix: ${platformCounts.healthy ?? 0} healthy, ${platformCounts.degraded ?? 0} degraded, ${platformCounts.syncing ?? 0} syncing, ${platformCounts.unreachable ?? 0} unreachable.`,
      notifications[0] ? `Top action: ${notifications[0].action} (${notifications[0].body}).` : "No urgent action is currently queued.",
    ].join("\n");
    command = "indrajala status --summary";
  }

  if (!answer) return null;
  return {
    id: `o_${Date.now()}`,
    question,
    answer,
    wisdom: "Live lattice answers are synthesized from platforms, events, healings, sessions, and incidents currently visible to AETHER.",
    command,
    provider: "narada-live",
    confidence: 0.88,
    ts: NOW(),
  };
}

async function rememberOracleQuery(query: OracleQueryDoc) {
  if (storeMode === "surreal") {
    await db.query("UPSERT type::thing('oracle', $id) CONTENT $data;", { id: query.id, data: query as any });
  } else {
    memory.oracle.unshift(query);
    memory.oracle = memory.oracle.slice(0, 50);
  }
}

// ─── Conversation memory ─────────────────────────────────────────────────────
//
// Per-operator session thread that survives across requests so Nārada can
// reference earlier turns ("what about the other namespace?"). Kept in
// process memory only — restart clears it. Persistent cross-session recall
// rides on `memory.oracle` / OracleQuery (storage layer).

interface SessionTurn {
  question: string;
  answer: string;
  ts: string;
  tool_calls?: Array<{ name: string; arguments: unknown; result_preview?: string }>;
}
const SESSION_TURN_LIMIT = 20;
const SESSION_MEMORY = new Map<string, SessionTurn[]>();

function sessionKey(userToken?: string): string {
  return userToken && userToken.length > 0 ? userToken : "anonymous";
}

function loadSessionHistory(userToken?: string): SessionTurn[] {
  return SESSION_MEMORY.get(sessionKey(userToken)) ?? [];
}

function appendSessionTurn(userToken: string | undefined, turn: SessionTurn) {
  const key = sessionKey(userToken);
  const list = SESSION_MEMORY.get(key) ?? [];
  list.push(turn);
  while (list.length > SESSION_TURN_LIMIT) list.shift();
  SESSION_MEMORY.set(key, list);
}

/** Manual reset — useful if the UI offers a "New conversation" button. */
export function resetOracleSession(userToken?: string) {
  SESSION_MEMORY.delete(sessionKey(userToken));
}

/**
 * Streaming wrapper around the agentic Oracle path. Same logic as the
 * synchronous askOracle, but emits AgenticStreamEvents as each step
 * happens. SSE-friendly — the caller pushes each event into an HTTP
 * response body without buffering the full answer.
 */
export async function askOracleStream(
  question: string,
  provider: string | undefined,
  attachments: OracleAttachmentDoc[] = [],
  userToken: string | undefined,
  emit: AgenticStreamEmitter,
  permissionMode?: PermissionMode,
): Promise<OracleQueryDoc> {
  const oracleAttachments = normalizeOracleAttachments(attachments);
  const hydratedQuestion = hydrateQuestionWithAttachments(question, oracleAttachments);

  const connectedPlatforms = await listPlatforms(userToken);
  if (connectedPlatforms.length === 0) {
    // No platforms — degrade to the non-streaming path (no tool calls
    // can run without a platform anyway). Emit a synthetic final event.
    const q = await askOracle(question, provider, attachments, userToken, permissionMode);
    emit({ type: "final", answer: q.answer, iterations: 0, latency_ms: 0 });
    return q;
  }

  const sessionHistory = loadSessionHistory(userToken).map((turn) => ({
    question: turn.question,
    answer: turn.answer,
    tool_calls: turn.tool_calls?.map((tc) => ({ name: tc.name, arguments: tc.arguments, result_preview: tc.result_preview })),
  }));

  // SNE §1.2 — Pattern Recall / Long-term Memory retrieval:
  let recallNote = "";
  let recallSource = "";
  try {
    if (vectorMemoryEnabled()) {
      const matches = await recallEpisodes(hydratedQuestion, 3, 0.35);
      if (matches.length > 0) {
        recallSource = "pgvector — cosine similarity";
        recallNote = matches
          .map((m) => `  • [${m.similarity.toFixed(2)}] ${m.success ? "✓" : "✗"} ${m.agent ?? "?"} · ${m.question.slice(0, 120)}`)
          .join("\n");
      }
    }
    if (!recallNote) {
      const embed = await getEmbeddedVectorMemory().recall(hydratedQuestion, 3, 0.18);
      if (embed.length > 0) {
        recallSource = "embedded TF-IDF — air-gapped";
        recallNote = embed
          .map((m) => `  • [${m.similarity.toFixed(2)}] ${m.success ? "✓" : "✗"} ${m.agent ?? "?"} · ${m.question.slice(0, 120)}`)
          .join("\n");
      }
    }
    if (!recallNote) {
      const matches = await getSpecStore().recall(hydratedQuestion, 3);
      if (matches.length > 0) {
        recallSource = "spec-store Jaccard";
        recallNote = matches
          .map((m) => `  • [${m.score.toFixed(2)}] ${m.platform_slug} · ${m.title} (${m.created_at.slice(0, 10)})`)
          .join("\n");
      }
    }
    if (recallNote) recallNote = `Pattern recall (${recallSource}):\n${recallNote}`;
    try {
      const promoted = await getEmbeddedVectorMemory().promotedPatternsPrompt();
      if (promoted) recallNote = recallNote ? `${recallNote}\n\n${promoted}` : promoted;
    } catch { /* best-effort */ }
  } catch { /* recall is best-effort */ }

  if (recallNote) {
    emit({
      type: "memory_recall",
      source: recallSource || "Local RAG Retrieval",
      note: recallNote,
    });
  }

  const crossSessionContext = memory.oracle
    .slice(0, 5)
    .filter((entry) => entry.question.trim() && entry.answer.trim())
    .map((entry, idx) => `${idx + 1}. Q: ${entry.question.slice(0, 200)}\n   A: ${entry.answer.slice(0, 280)}`)
    .join("\n");

  const agentic = await askHostedAiAgentic(
    hydratedQuestion,
    {
      platforms: connectedPlatforms.map((p) => ({ id: p.id, name: p.name, type: p.type, status: p.status })),
      userToken,
      sessionHistory: sessionHistory.map((turn) => ({ question: turn.question, answer: turn.answer, tool_calls: turn.tool_calls })),
      crossSessionContext: [crossSessionContext, recallNote].filter(Boolean).join("\n\n") || undefined,
      permissionMode,
    },
    provider && provider !== "auto" ? provider : undefined,
    emit,
  );

  if (!agentic) {
    emit({ type: "error", detail: "All providers exhausted." });
    // Fall back to the synchronous path's final fallback.
    return await askOracle(question, provider, attachments, userToken, permissionMode);
  }

  const q: OracleQueryDoc = {
    id: `o_${Date.now()}`,
    question,
    answer: agentic.answer,
    wisdom: `Streaming tool-use · ${agentic.iterations} iteration(s) · ${agentic.tool_calls.length} tool call(s) · ${agentic.latency_ms}ms`,
    command: agentic.tool_calls.length ? agentic.tool_calls.map((tc) => `${tc.name}(${JSON.stringify(tc.arguments)})`).join("\n") : undefined,
    provider: agentic.provider,
    confidence: 0.88,
    ts: NOW(),
    attachments: oracleAttachments.length ? oracleAttachments : undefined,
    tool_calls: agentic.tool_calls.length ? agentic.tool_calls : undefined,
  };
  appendSessionTurn(userToken, {
    question, answer: agentic.answer, ts: q.ts,
    tool_calls: agentic.tool_calls.map((tc) => ({ name: tc.name, arguments: tc.arguments, result_preview: tc.result_preview })),
  });
  await rememberOracleQuery(q);

  try {
    const firstPlatformForVec = connectedPlatforms[0];
    const success = !/(error|fail|could not|unable to)/i.test(agentic.answer.slice(0, 200));
    const payload = {
      question,
      answer: agentic.answer,
      success,
      tool_call_count: agentic.tool_calls.length,
      platform_id: firstPlatformForVec?.id,
      platform_name: firstPlatformForVec?.name,
      agent: agentic.agent,
      provider: `${agentic.provider}/${agentic.model}`,
      latency_ms: agentic.latency_ms,
      metadata: { iterations: agentic.iterations, tool_calls: agentic.tool_calls.map((tc) => tc.name) },
    };
    await getEmbeddedVectorMemory().record(payload);
    await recordEpisode(payload); // no-op when pgvector not configured
  } catch { /* vector memory failures must never break the oracle path */ }

  return q;
}

export type PermissionMode = "plan" | "auto" | "full_access";

export async function askOracle(question: string, provider?: string, attachments: OracleAttachmentDoc[] = [], userToken?: string, permissionMode: PermissionMode = "auto"): Promise<OracleQueryDoc> {
  const oracleAttachments = normalizeOracleAttachments(attachments);
  const hydratedQuestion = hydrateQuestionWithAttachments(question, oracleAttachments);
  // `liveInfrastructureQuery` used to synthesise a canned answer + a
  // "Suggested command: indrajala heal --list --active" hint that we
  // then injected into the model prompt AND surfaced in the response
  // wisdom/command. The operator complaint was that this polluted
  // every Oracle reply with healing-plan suggestions even though the
  // Oracle panel is independent of the self-healing system. We now
  // skip it entirely — the model has real tools, the agentic loop
  // produces the answer, no deterministic synth is prepended.
  const attachmentInsight = attachmentInsightQuery(question, oracleAttachments);

  // Conversation memory: replay the per-session thread (this operator,
  // most-recent turns) so follow-ups like "what about the other namespace?"
  // resolve correctly. Plus a short cross-session "recently asked" block so
  // Nārada can ground answers in the product's overall conversation history.
  const sessionHistory = loadSessionHistory(userToken).map((turn) => ({
    question: turn.question,
    answer: turn.answer,
    tool_calls: turn.tool_calls,
  }));
  // SNE §1.2 — pattern recall, autonomous-first:
  //   1) pgvector when configured (best semantic recall)
  //   2) embedded TF-IDF vector store (no infra, always available)
  //   3) SpecStore Jaccard (final safety net)
  let recallNote = "";
  let recallSource = "";
  try {
    if (vectorMemoryEnabled()) {
      const matches = await recallEpisodes(hydratedQuestion, 3, 0.35);
      if (matches.length > 0) {
        recallSource = "pgvector — cosine similarity";
        recallNote = matches
          .map((m) => `  • [${m.similarity.toFixed(2)}] ${m.success ? "✓" : "✗"} ${m.agent ?? "?"} · ${m.question.slice(0, 120)}`)
          .join("\n");
      }
    }
    if (!recallNote) {
      const embed = await getEmbeddedVectorMemory().recall(hydratedQuestion, 3, 0.18);
      if (embed.length > 0) {
        recallSource = "embedded TF-IDF — air-gapped";
        recallNote = embed
          .map((m) => `  • [${m.similarity.toFixed(2)}] ${m.success ? "✓" : "✗"} ${m.agent ?? "?"} · ${m.question.slice(0, 120)}`)
          .join("\n");
      }
    }
    if (!recallNote) {
      const matches = await getSpecStore().recall(hydratedQuestion, 3);
      if (matches.length > 0) {
        recallSource = "spec-store Jaccard";
        recallNote = matches
          .map((m) => `  • [${m.score.toFixed(2)}] ${m.platform_slug} · ${m.title} (${m.created_at.slice(0, 10)})`)
          .join("\n");
      }
    }
    if (recallNote) recallNote = `Pattern recall (${recallSource}):\n${recallNote}`;
    // §5.5 — Promoted patterns. Surfaced regardless of which recall tier
    // is active, since it's a meta-signal about what's known to work.
    try {
      const promoted = await getEmbeddedVectorMemory().promotedPatternsPrompt();
      if (promoted) recallNote = recallNote ? `${recallNote}\n\n${promoted}` : promoted;
    } catch { /* best-effort */ }
  } catch { /* recall is best-effort */ }
  const crossSessionContext = memory.oracle
    .slice(0, 5)
    .filter((entry) => entry.question.trim() && entry.answer.trim())
    .map((entry, idx) => `${idx + 1}. Q: ${entry.question.slice(0, 200)}\n   A: ${entry.answer.slice(0, 280)}`)
    .join("\n");

  // Agentic path: if any platforms are connected, give Nārada a tool-use
  // round-trip so questions like "how many pods in kube-system on crc-local?"
  // get a real answer instead of a generated guess. The hosted path remains
  // the fallback for purely conversational queries.
  const connectedPlatforms = await listPlatforms(userToken);
  if (connectedPlatforms.length > 0) {
    const agentic = await runOrchestration(
      hydratedQuestion,
      {
        platforms: connectedPlatforms.map((p) => ({ id: p.id, name: p.name, type: p.type, status: p.status })),
        userToken,
        sessionHistory: sessionHistory.map((turn) => ({ question: turn.question, answer: turn.answer, tool_calls: turn.tool_calls })),
        crossSessionContext: [crossSessionContext, recallNote].filter(Boolean).join("\n\n") || undefined,
        permissionMode,
      },
      provider && provider !== "auto" ? provider : undefined,
    );
    if (agentic) {
      const q: OracleQueryDoc = {
        id: `o_${Date.now()}`,
        question,
        answer: agentic.answer,
        wisdom: agentic.sub_agents.length > 1
          ? `Multi-agent fan-out · ${agentic.sub_agents.length} sub-agents (${agentic.sub_agents.map((s) => s.agent).join(", ")}) · ${agentic.tool_calls.length} tool calls · ${agentic.latency_ms}ms total · session turns ${sessionHistory.length + 1}`
          : `Tool-use loop · ${agentic.iterations} iteration${agentic.iterations === 1 ? "" : "s"} · ${agentic.tool_calls.length} tool call${agentic.tool_calls.length === 1 ? "" : "s"} · ${agentic.latency_ms}ms total · session turns ${sessionHistory.length + 1}`,
        command: agentic.tool_calls.length ? agentic.tool_calls.map((tc) => `${tc.name}(${JSON.stringify(tc.arguments)})`).join("\n") : undefined,
        provider: agentic.provider,
        confidence: 0.88,
        ts: NOW(),
        attachments: oracleAttachments.length ? oracleAttachments : undefined,
        tool_calls: agentic.tool_calls.length ? agentic.tool_calls : undefined,
      };
      appendSessionTurn(userToken, {
        question,
        answer: agentic.answer,
        ts: q.ts,
        tool_calls: agentic.tool_calls.map((tc) => ({ name: tc.name, arguments: tc.arguments, result_preview: tc.result_preview })),
      });
      await rememberOracleQuery(q);
      // Persist to the spec folder for git/gitops readiness. Best-effort —
      // never fail the user-facing request because disk write hiccuped.
      try {
        const manifest = agentic.tool_calls.find((tc) => tc.name === "kubectl_apply" && typeof (tc.arguments as Record<string, unknown>)?.manifest_yaml === "string");
        const manifestYaml = manifest ? String((manifest.arguments as Record<string, unknown>).manifest_yaml) : undefined;
        const firstPlatform = connectedPlatforms[0];
        await getSpecStore().record({
          platform: firstPlatform ? firstPlatform.name : "global",
          title: question.slice(0, 60),
          question,
          answer: agentic.answer,
          toolCalls: agentic.tool_calls,
          dag: agentic.dag,
          manifest: manifestYaml,
          actor: userToken ? `token:${userToken.slice(0, 8)}` : "anonymous",
          provider: `${agentic.provider}/${agentic.model}`,
        });
      } catch { /* spec store failures must never break the oracle path */ }
      // SNE §1.2 — persist the episode. Always write to the embedded
      // TF-IDF store so air-gapped installs have working recall from
      // turn 1, AND to pgvector when configured.
      try {
        const firstPlatformForVec = connectedPlatforms[0];
        const success = !/(error|fail|could not|unable to)/i.test(agentic.answer.slice(0, 200));
        const payload = {
          question,
          answer: agentic.answer,
          success,
          tool_call_count: agentic.tool_calls.length,
          platform_id: firstPlatformForVec?.id,
          platform_name: firstPlatformForVec?.name,
          agent: agentic.agent,
          provider: `${agentic.provider}/${agentic.model}`,
          latency_ms: agentic.latency_ms,
          metadata: { iterations: agentic.iterations, tool_calls: agentic.tool_calls.map((tc) => tc.name) },
        };
        await getEmbeddedVectorMemory().record(payload);
        await recordEpisode(payload); // no-op when pgvector not configured
      } catch { /* vector memory failures must never break the oracle path */ }
      return q;
    }
  }

  // Build the model's prompt context.
  //
  // The Oracle panel is independent of the Healing-plan / self-healing
  // panel. We deliberately DO NOT inject the deterministic `live`
  // synthesis (e.g. "Self-healing has N active plans · Run `indrajala
  // heal --list --active`") into the model prompt — that polluted
  // every Oracle reply with healing-CLI suggestions that the operator
  // didn't ask for. The model has real tools (`kubectl_*`, etc.); it
  // doesn't need a canned synth to answer.
  //
  // Attachment pre-analysis IS still injected because it carries
  // operator-supplied data the model would otherwise have no access to.
  const contextBlocks = [
    attachmentInsight
      ? [
          "Attachment pre-analysis:",
          attachmentInsight.answer,
          attachmentInsight.command ? `Suggested command: ${attachmentInsight.command}` : "",
        ].filter(Boolean).join("\n")
      : "",
  ].filter(Boolean);
  const modelQuestion = contextBlocks.length
    ? `${hydratedQuestion}\n\n${contextBlocks.join("\n\n")}\n\nUse the context above, but answer the user's question directly.`
    : hydratedQuestion;

  // The Rust OracleEngine (`askBackendOracle` → /api/v1/oracle/ask) is a
  // non-LLM STUB: it returns a fixed "BrainCore local AI is enabled…"
  // template, never a real answer. It must NEVER serve an Oracle reply —
  // that was the bug where "do it now" / "clean my web namespace" got a
  // canned blurb. Every request now routes through askHostedAi, which
  // uses the configured providers (cloud keys + local braincore model)
  // with automatic failover. The streaming path already uses the full
  // agentic engine; this synchronous fallback at least guarantees a real
  // model answer instead of stub text.
  const hosted = await askHostedAi(modelQuestion, provider, question || hydratedQuestion);
  if (hosted) {
    const q: OracleQueryDoc = {
      id: `o_${Date.now()}`,
      question,
      answer: hosted.answer,
      wisdom: `Served by INDRAJĀLA AI Engine in ${hosted.latency_ms}ms · session turns ${sessionHistory.length + 1}.`,
      command: attachmentInsight?.command,
      provider: hosted.provider,
      confidence: 0.82,
      ts: NOW(),
      attachments: oracleAttachments.length ? oracleAttachments : undefined,
    };
    appendSessionTurn(userToken, { question, answer: q.answer, ts: q.ts });
    await rememberOracleQuery(q);
    return q;
  }

  // Final fallback path — every hosted-AI provider AND the backend
  // braincore oracle returned nothing. Be honest: tell the operator
  // we couldn't reach a model, instead of replying with a canned
  // "guarded-rollout-check" healing CLI suggestion that the Oracle
  // panel has no business proposing.
  if (attachmentInsight) {
    await rememberOracleQuery(attachmentInsight);
    return attachmentInsight;
  }
  const q: OracleQueryDoc = {
    id: `o_${Date.now()}`,
    question,
    answer: oracleAttachments.length
      ? attachmentFallbackAnswer(oracleAttachments)
      : "No AI engine answered this turn — every configured provider failed (no API keys, network error, or rate-limit). Open Settings → AI providers to verify keys, then retry. The Oracle does not fall back to canned healing-CLI suggestions.",
    wisdom: undefined,
    command: undefined,
    provider: provider ?? "none",
    confidence: 0.0,
    ts: NOW(),
    attachments: oracleAttachments.length ? oracleAttachments : undefined,
  };
  await rememberOracleQuery(q);
  return q;
}

export async function metricsSnapshot(): Promise<MetricsSnapshot> {
  const platforms = await listPlatforms();
  const events = await listEvents({ limit: 200 });
  const healings = await listHealings();
  const sessions = await listSessions();

  const healthy = platforms.filter((p) => p.status === "healthy").length;
  const degraded = platforms.filter((p) => p.status === "degraded" || p.status === "syncing").length;
  const unreachable = platforms.filter((p) => p.status === "unreachable").length;
  const errors = events.filter((e) => e.level === "ERROR").length;
  const warns = events.filter((e) => e.level === "WARN").length;

  const sparkN = 28;
  const spark = {
    reqPerSec: Array.from({ length: sparkN }, (_, i) => Math.round(2200 + Math.sin(i / 2.4) * 320 + Math.random() * 180)),
    p95Ms: Array.from({ length: sparkN }, (_, i) => Math.round(180 + Math.cos(i / 1.8) * 30 + Math.random() * 20)),
    errorRate: Array.from({ length: sparkN }, () => Number((Math.random() * 0.6).toFixed(2))),
    cpuPct: Array.from({ length: sparkN }, (_, i) => Math.round(46 + Math.sin(i / 1.4) * 14 + Math.random() * 8)),
  };

  const snapshot = {
    ts: NOW(),
    uptimePct: 99.95 - errors * 0.005,
    reqPerSec: spark.reqPerSec[spark.reqPerSec.length - 1] ?? 2200,
    p50Ms: 78 + Math.floor(Math.random() * 12),
    p95Ms: spark.p95Ms[spark.p95Ms.length - 1] ?? 200,
    p99Ms: 320 + Math.floor(Math.random() * 60),
    errorRate: Number((errors / Math.max(events.length, 1)).toFixed(3)),
    cpuPct: spark.cpuPct[spark.cpuPct.length - 1] ?? 50,
    memPct: 58 + Math.floor(Math.random() * 12),
    netInMbps: 220 + Math.floor(Math.random() * 80),
    netOutMbps: 180 + Math.floor(Math.random() * 80),
    spark,
    totals: {
      platforms: platforms.length,
      sessions: sessions.length,
      events24h: events.length,
      healings24h: healings.length,
    },
    health: { healthy, degraded, unreachable },
  };
  return mergeRuntimeMetrics(snapshot, await fetchBackendRuntimeMetrics());
}

export async function backendSummary() {
  return fetchBackendResources();
}

export function backendActions() {
  return listBackendActions();
}

export async function executeBackendAction(actionId: string, payload: Record<string, unknown>) {
  const result = await runBackendAction(actionId, payload);
  if (!result) throw new Error("Rust backend is unavailable; action was not executed.");
  return result;
}

export async function connectPlatform(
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
): Promise<PlatformDoc> {
  const normalized = input.platform_type.toLowerCase().replace(/-/g, "_");
  const supported = ["kubernetes", "eks", "aks", "gke", "openshift"];
  if (!supported.includes(normalized)) {
    throw new Error("Only Kubernetes platforms are supported: kubernetes, eks, aks, gke, openshift");
  }
  const scopedInput = { ...input, platform_type: normalized };
  const backend = await connectBackendPlatform(scopedInput, userToken);
  if (backend) return backend;
  // Refuse to forge a local "connected" platform. Persisting one in memory
  // would lie to the operator (the UI would show a connected cluster that
  // doesn't exist) and any subsequent sync/dashboard call would 404 on the
  // real backend. Surface the actual condition.
  throw new Error(
    backendBridgeInfo().configured
      ? "Rust backend unreachable — platform connection was not persisted. Check backend health and try again."
      : "Rust backend is not configured (INDRAJALA_BACKEND_URL is unset).",
  );
}

export async function disconnectPlatform(id: string, userToken?: string): Promise<{ ok: boolean }> {
  const backend = await deleteBackendPlatform(id, userToken);
  if (backend) return { ok: true };
  throw new Error("Backend unavailable — platform was not disconnected. Check backend health and try again.");
}

export async function createHealingPlan(input: {
  target: string;
  action: string;
  dry_run?: boolean;
  reason?: string;
}): Promise<HealingDoc> {
  const backend = await createBackendHealingPlan(input);
  const rawPlan = backend?.plan;
  if (rawPlan && typeof rawPlan === "object") {
    const plans = await fetchBackendHealingPlans();
    const created = plans?.find((plan) => plan.id === String((rawPlan as Record<string, unknown>).id)) ?? plans?.[0];
    if (created) return created;
  }
  const plan: HealingDoc = {
    id: `h_${Date.now()}`,
    title: `${input.action} · ${input.target}`,
    status: "planned",
    platform: input.target,
    severity: input.dry_run ? "low" : "high",
    createdAt: NOW(),
    updatedAt: NOW(),
    steps: [
      { name: "Detect", ok: true },
      { name: "Plan", ok: true },
      { name: "Execute", ok: false },
      { name: "Verify", ok: false },
    ],
  };
  memory.healings.unshift(plan);
  return plan;
}

export async function revokeSession(id: string): Promise<{ ok: boolean }> {
  const idx = memory.sessions.findIndex((s) => s.id === id);
  if (idx >= 0) memory.sessions.splice(idx, 1);
  return { ok: idx >= 0 };
}

export async function rotateKey(id: string): Promise<{ ok: boolean }> {
  const k = memory.keys.find((x) => x.id === id);
  if (k) { k.status = "rotating"; k.lastUsedAt = NOW(); setTimeout(() => { k.status = "active"; k.fingerprint = `sk_${randomUUID().replace(/-/g, "").slice(0, 18)}`; }, 2000); }
  return { ok: !!k };
}

export async function revokeKey(id: string): Promise<{ ok: boolean }> {
  const k = memory.keys.find((x) => x.id === id);
  if (k) k.status = "revoked";
  return { ok: !!k };
}

export async function createKey(scope: string[], owner: string): Promise<ApiKeyDoc> {
  const k: ApiKeyDoc = {
    id: `k_${Date.now()}`,
    fingerprint: `sk_${randomUUID().replace(/-/g, "").slice(0, 18)}`,
    scope,
    status: "active",
    createdAt: NOW(),
    lastUsedAt: NOW(),
    ownedBy: owner,
  };
  memory.keys.unshift(k);
  return k;
}

export async function advanceHealing(id: string): Promise<{ ok: boolean; execution?: unknown; evidence?: unknown }> {
  const backendPlans = await fetchBackendHealingPlans();
  const backendPlan = backendPlans?.find((plan) => plan.id === id);
  if (backendPlan) {
    if (backendPlan.status === "planned" || backendPlan.status === "detected") {
      const approval = await approveBackendHealingPlan(id, "approve", "Approved from AETHER");
      return { ok: true, execution: approval };
    } else {
      const execution = await executeBackendHealingPlan(id);
      const evidence = executionObjectEvidence(execution);
      return { ok: true, execution, evidence };
    }
  }
  const h = memory.healings.find((x) => x.id === id);
  if (!h) return { ok: false };
  const order: HealingStatus[] = ["detected", "planned", "executing", "verified", "restored"];
  const i = order.indexOf(h.status);
  if (i < order.length - 1) {
    h.status = order[i + 1] as HealingStatus;
    h.updatedAt = NOW();
    h.steps.forEach((s, si) => { s.ok = si <= i + 1; });
  }
  const evidence = h.status === "restored" ? localHealingEvidence(h) : undefined;
  return { ok: true, evidence };
}

function executionObjectEvidence(execution: unknown): unknown {
  if (!execution || typeof execution !== "object") return undefined;
  const envelope = execution as Record<string, unknown>;
  const nested = envelope.execution;
  if (nested && typeof nested === "object") return (nested as Record<string, unknown>).evidence;
  return envelope.evidence;
}

function localHealingEvidence(healing: HealingDoc): Record<string, unknown> {
  const capturedAt = NOW();
  const screenshot = `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="540" viewBox="0 0 960 540"><rect width="960" height="540" fill="#08111f"/><rect x="36" y="36" width="888" height="468" rx="18" fill="#0f1b2d" stroke="#2f4668"/><text x="72" y="108" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="30" font-weight="700">INDRAJALA Remediation Evidence</text><text x="72" y="156" fill="#16a34a" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="700">restored</text><text x="72" y="216" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="16">Healing</text><text x="72" y="250" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="24">${escapeSvg(healing.title)}</text><text x="72" y="318" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="16">Platform</text><text x="72" y="350" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="22">${escapeSvg(healing.platform)}</text><text x="72" y="438" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="15">Captured at ${escapeSvg(capturedAt)}</text></svg>`;
  return {
    captured_at: capturedAt,
    completion_report: {
      healing_id: healing.id,
      title: healing.title,
      platform: healing.platform,
      status: healing.status,
      captured_at: capturedAt,
      evidence_type: "local_automated_completion_screenshot",
    },
    screenshot_svg: screenshot,
    screenshot_alt: `Healing evidence screenshot for ${healing.title}`,
    artifacts: [`local-healing-${healing.id}.json`, `local-healing-${healing.id}.svg`],
  };
}

function escapeSvg(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export async function acknowledgeEvent(id: string): Promise<{ ok: boolean }> {
  const e = memory.events.find((x) => x.id === id);
  if (e) { e.level = "INFO"; e.message = `[ACK] ${e.message}`; }
  return { ok: !!e };
}

export async function toggleFlag(id: string, enabled: boolean): Promise<{ ok: boolean }> {
  const f = memory.devtoolsFlags.find((x) => x.id === id);
  if (f) { f.enabled = enabled; f.updatedAt = NOW(); }
  return { ok: !!f };
}

export async function toggleWorkflow(id: string, status: string): Promise<{ ok: boolean }> {
  const w = memory.automationWorkflows.find((x) => x.id === id);
  if (w) { w.status = status as AutomationWorkflowDoc["status"]; }
  return { ok: !!w };
}

export async function toggleAgent(id: string, status: string): Promise<{ ok: boolean }> {
  const a = memory.agentControls.find((x) => x.id === id);
  if (a) { a.status = status as AgentControlDoc["status"]; a.updatedAt = NOW(); }
  return { ok: !!a };
}

export async function declareIncident(data: { title: string; severity: string; service: string }): Promise<IncidentDoc> {
  const inc: IncidentDoc = {
    id: `inc_${Date.now()}`,
    title: data.title,
    status: "active",
    severity: data.severity as IncidentDoc["severity"],
    owner: "operator",
    service: data.service,
    startedAt: NOW(),
    responders: 1,
  };
  memory.incidents.unshift(inc);
  return inc;
}

export async function resolveIncident(id: string): Promise<{ ok: boolean }> {
  const inc = memory.incidents.find((x) => x.id === id);
  if (inc) inc.status = "resolved";
  return { ok: !!inc };
}
