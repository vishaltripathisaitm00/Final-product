import { z } from "zod";

/* ─────────────────────────────────────────────────────────────
   Indrajāla V2 backend — Zod schemas (mirrors api-server crate)
   25 routes exhaustively typed for full backend coupling.
   ───────────────────────────────────────────────────────────── */

// ── Health ────────────────────────────────────────────────────
export const HealthResponse = z.object({
  status: z.string(),
  version: z.string(),
  timestamp: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;

// ── Signals ───────────────────────────────────────────────────
export const SignalIngestRequest = z.object({
  source: z.string(),
  signal_type: z.string(),
  severity: z.enum(["info", "low", "medium", "high", "critical"]),
  title: z.string(),
  body: z.string(),
  labels: z.record(z.string(), z.any()).default({}),
  payload: z.record(z.string(), z.any()).default({}),
});
export type SignalIngestRequest = z.infer<typeof SignalIngestRequest>;

// ── Cards ─────────────────────────────────────────────────────
export const CardSeverity = z.enum(["low", "medium", "high", "critical"]);
export type CardSeverity = z.infer<typeof CardSeverity>;

export const CardStatus = z.enum([
  "intake",
  "triage",
  "investigating",
  "evidence",
  "fix_design",
  "sandbox_validation",
  "awaiting_approval",
  "rollout",
  "verifying",
  "closed",
  "failed",
]);
export type CardStatus = z.infer<typeof CardStatus>;

export const Card = z.object({
  id: z.string(),
  card_type: z.string(),
  title: z.string(),
  severity: CardSeverity,
  status: CardStatus,
  risk_score: z.number().int(),
  affected_cluster: z.string().nullable(),
  affected_namespace: z.string().nullable(),
  affected_service: z.string().nullable(),
});
export type Card = z.infer<typeof Card>;

export const CardDetail = Card.extend({
  description: z.string().nullable(),
  root_cause_hypothesis: z.string().nullable(),
  suggested_fix: z.string().nullable(),
  rollback_plan: z.string().nullable(),
  evidence: z.any(),
});
export type CardDetail = z.infer<typeof CardDetail>;

export const CardListResponse = z.object({
  cards: z.array(Card),
  count: z.number().int(),
});
export type CardListResponse = z.infer<typeof CardListResponse>;

export const CreateCardRequest = z.object({
  title: z.string().min(3),
  card_type: z.string().default("incident"),
  description: z.string().optional(),
  severity: CardSeverity.default("medium"),
});
export type CreateCardRequest = z.infer<typeof CreateCardRequest>;

export const CreateCardResponse = z.object({
  id: z.string(),
  title: z.string(),
  status: z.string(),
  created_at: z.string(),
});
export type CreateCardResponse = z.infer<typeof CreateCardResponse>;

export const UpdateCardRequest = z.object({
  status: CardStatus.optional(),
  title: z.string().optional(),
  severity: CardSeverity.optional(),
});
export type UpdateCardRequest = z.infer<typeof UpdateCardRequest>;

// ── Card timeline ─────────────────────────────────────────────
export const TimelineEvent = z.object({
  event_type: z.string(),
  actor_type: z.string(),
  actor_id: z.string().nullable(),
  message: z.string().nullable(),
  created_at: z.string(),
});
export type TimelineEvent = z.infer<typeof TimelineEvent>;

export const CardTimelineResponse = z.object({
  card_id: z.string(),
  events: z.array(TimelineEvent),
});
export type CardTimelineResponse = z.infer<typeof CardTimelineResponse>;

// ── Workflows (start_investigation, generate_fix, test_fix, request_approval)
export const WorkflowResponse = z.object({
  card_id: z.string().optional(),
  status: z.string(),
  message: z.string().optional(),
  approval_id: z.string().optional(),
}).passthrough();
export type WorkflowResponse = z.infer<typeof WorkflowResponse>;

// ── Approvals ─────────────────────────────────────────────────
export const ApprovalDecisionResponse = z.object({
  approval_id: z.string(),
  decision: z.enum(["approved", "rejected"]),
}).passthrough();
export type ApprovalDecisionResponse = z.infer<typeof ApprovalDecisionResponse>;

// ── Agents ────────────────────────────────────────────────────
export const AgentRole = z.enum([
  "TriageAgent",
  "EvidenceAgent",
  "SandboxAgent",
  "PolicyAgent",
  "FixDesignAgent",
  "RolloutAgent",
  "VerificationAgent",
  "RollbackAgent",
]);
export type AgentRole = z.infer<typeof AgentRole>;

export const AgentStatus = z.enum(["idle", "running", "error", "completed"]);
export type AgentStatus = z.infer<typeof AgentStatus>;

export const Agent = z.object({
  role: z.string(),
  status: z.string(),
});
export type Agent = z.infer<typeof Agent>;

export const AgentListResponse = z.object({
  agents: z.array(Agent),
});
export type AgentListResponse = z.infer<typeof AgentListResponse>;

export const AgentStatusResponse = z.object({
  agent_id: z.string(),
  status: z.string(),
  autonomy_tier: z.string().optional(),
}).passthrough();
export type AgentStatusResponse = z.infer<typeof AgentStatusResponse>;

// ── Sandbox ───────────────────────────────────────────────────
export const SandboxSessionResponse = z.object({
  session_id: z.string(),
  status: z.string(),
});
export type SandboxSessionResponse = z.infer<typeof SandboxSessionResponse>;

export const SandboxJob = z.object({
  job_id: z.string(),
  status: z.string(),
  command: z.string().nullable(),
  exit_code: z.number().int().nullable(),
});
export type SandboxJob = z.infer<typeof SandboxJob>;

export const CreateSandboxSessionRequest = z.object({
  card_id: z.string().optional(),
});

export const CreateSandboxJobRequest = z.object({
  session_id: z.string(),
  command: z.string().min(1),
});

// ── Models ────────────────────────────────────────────────────
export const Model = z.object({
  id: z.string().optional(),
  model_name: z.string(),
  display_name: z.string().nullable().optional(),
  context_window: z.number().int().nullable().optional(),
  supports_tools: z.boolean(),
});
export type Model = z.infer<typeof Model>;

export const ModelListResponse = z.object({
  models: z.array(Model),
});
export type ModelListResponse = z.infer<typeof ModelListResponse>;

export const ModelEndpoint = z.object({
  id: z.string(),
  name: z.string(),
  provider_type: z.string(),
  endpoint_url: z.string(),
  privacy_level: z.string(),
});
export type ModelEndpoint = z.infer<typeof ModelEndpoint>;

export const ModelEndpointListResponse = z.object({
  endpoints: z.array(ModelEndpoint),
});
export type ModelEndpointListResponse = z.infer<typeof ModelEndpointListResponse>;

export const SetModelRouteRequest = z.object({
  task_type: z.string().default("general"),
  primary_model_id: z.string(),
});

// ── Model Routing Status ───────────────────────────────────────
export const RoutingChainEntry = z.object({
  provider_id: z.string(),
  active_model: z.string().nullable().optional(),
  available_models: z.array(z.string()),
});
export type RoutingChainEntry = z.infer<typeof RoutingChainEntry>;

export const PhaseRouting = z.object({
  phase: z.enum(["see", "predict", "heal"]),
  chain: z.array(RoutingChainEntry),
  primary: RoutingChainEntry.nullable(),
});
export type PhaseRouting = z.infer<typeof PhaseRouting>;

export const RoutingStatusResponse = z.object({
  routing: z.array(PhaseRouting),
  active_provider_count: z.number(),
  total_provider_count: z.number(),
  health: z.string(),
});
export type RoutingStatusResponse = z.infer<typeof RoutingStatusResponse>;

// ── Knowledge ─────────────────────────────────────────────────
export const KnowledgeSourceType = z.enum(["git", "url", "manual", "confluence", "notion"]);
export type KnowledgeSourceType = z.infer<typeof KnowledgeSourceType>;

export const AddKnowledgeSourceRequest = z.object({
  name: z.string().min(3),
  source_type: KnowledgeSourceType.default("git"),
  url: z.string().optional(),
});

export const KnowledgeSourceResponse = z.object({
  source_id: z.string(),
  status: z.string(),
});

export const UploadDocumentRequest = z.object({
  title: z.string().min(3),
  content: z.string().optional(),
  metadata: z.record(z.string(), z.any()).optional(),
});

export const UploadDocumentResponse = z.object({
  document_id: z.string(),
  status: z.string(),
});

// ── Learning ──────────────────────────────────────────────────
export const LearningPattern = z.object({
  id: z.string().optional(),
  pattern_name: z.string(),
  confidence: z.string(),
});
export type LearningPattern = z.infer<typeof LearningPattern>;

export const LearningPatternListResponse = z.object({
  patterns: z.array(LearningPattern),
});
export type LearningPatternListResponse = z.infer<typeof LearningPatternListResponse>;

// ── Keys ──────────────────────────────────────────────────────
export const ApiKey = z.object({
  id: z.string(),
  prefix: z.string().optional(),
  preview: z.string().optional(),
  scope: z.array(z.string()).optional(),
  owner: z.string().optional(),
  createdAt: z.string().optional(),
  lastUsed: z.string().optional(),
  status: z.enum(["active", "revoked", "rotating"]).optional(),
}).passthrough();
export type ApiKey = z.infer<typeof ApiKey>;

export const KeyListResponse = z.object({
  items: z.array(ApiKey).optional(),
  keys: z.array(ApiKey).optional(),
}).passthrough();
export type KeyListResponse = z.infer<typeof KeyListResponse>;

export const CreateKeyRequest = z.object({
  scope: z.array(z.string()),
  owner: z.string(),
});
export type CreateKeyRequest = z.infer<typeof CreateKeyRequest>;

// ── RBAC ──────────────────────────────────────────────────────
export const RbacRole = z.enum([
  "super_admin",
  "admin",
  "security_admin",
  "infra_admin",
  "devops_admin",
  "operator",
  "viewer",
  "auditor",
  "custom",
]);
export type RbacRole = z.infer<typeof RbacRole>;

export const RbacUser = z.object({
  id: z.string(),
  username: z.string().optional(),
  email: z.string().optional(),
  display_name: z.string().optional(),
  role: z.string().optional(),
  active: z.boolean().optional(),
  created_at: z.string().optional(),
  last_login: z.string().optional(),
}).passthrough();
export type RbacUser = z.infer<typeof RbacUser>;

export const RbacUserListResponse = z.object({
  items: z.array(RbacUser),
}).passthrough();
export type RbacUserListResponse = z.infer<typeof RbacUserListResponse>;

export const CreateRbacUserRequest = z.object({
  username: z.string().min(1),
  password: z.string().min(8),
  role: RbacRole.optional(),
  email: z.string().optional(),
  display_name: z.string().optional(),
  active: z.boolean().optional(),
});
export type CreateRbacUserRequest = z.infer<typeof CreateRbacUserRequest>;

export const UpdateRbacUserRequest = z.object({
  username: z.string().optional(),
  password: z.string().min(8).optional(),
  role: RbacRole.optional(),
  email: z.string().optional(),
  display_name: z.string().optional(),
  active: z.boolean().optional(),
});
export type UpdateRbacUserRequest = z.infer<typeof UpdateRbacUserRequest>;

// ── AI Engine Providers ───────────────────────────────────────
// Matches ConnectedAiProviderStatus returned by BFF listConnectedAiProviders()
export const ConnectedAiProviderStatus = z.object({
  provider: z.string(),
  label: z.string().optional(),
  enabled: z.boolean(),
  api_key_set: z.boolean(),
  masked_key: z.string().nullable().optional(),
  see_model: z.string().optional(),
  predict_model: z.string().optional(),
  heal_model: z.string().optional(),
}).passthrough();
export type ConnectedAiProviderStatus = z.infer<typeof ConnectedAiProviderStatus>;

export const ConnectedAiProvidersResponse = z.array(ConnectedAiProviderStatus);
export type ConnectedAiProvidersResponse = z.infer<typeof ConnectedAiProvidersResponse>;

// Legacy shape (kept for compatibility)
export const AiProvider = z.object({
  id: z.string(),
  name: z.string().optional(),
  enabled: z.boolean().optional(),
  connected: z.boolean().optional(),
  model: z.string().optional(),
  last_test: z.string().optional(),
}).passthrough();
export type AiProvider = z.infer<typeof AiProvider>;

export const SetAiProviderKeyRequest = z.object({
  api_key: z.string(),
  enabled: z.boolean().optional(),
});

// ── Notifications ─────────────────────────────────────────────
export const Notification = z.object({
  id: z.string(),
  title: z.string().optional(),
  body: z.string().optional(),
  severity: z.string().optional(),
  read: z.boolean().optional(),
  created_at: z.string().optional(),
}).passthrough();
export type Notification = z.infer<typeof Notification>;

export const NotificationListResponse = z.object({
  items: z.array(Notification),
}).passthrough();
export type NotificationListResponse = z.infer<typeof NotificationListResponse>;

// ── Config (Grafana / mode) ───────────────────────────────────
export const GrafanaConfig = z.object({
  url: z.string().optional(),
  enabled: z.boolean().optional(),
  updated_at: z.string().optional(),
}).passthrough();
export type GrafanaConfig = z.infer<typeof GrafanaConfig>;

// ── Sessions ──────────────────────────────────────────────────
export const ApiSession = z.object({
  id: z.string(),
  user: z.string().optional(),
  device: z.string().optional(),
  ip: z.string().optional(),
  last_seen: z.string().optional(),
}).passthrough();
export type ApiSession = z.infer<typeof ApiSession>;

export const SessionListResponse = z.object({
  items: z.array(ApiSession),
}).passthrough();
export type SessionListResponse = z.infer<typeof SessionListResponse>;

// ── BrainCore Python (:8000) ──────────────────────────────────

export const BraincoreHealth = z.object({
  status: z.string(),
  braincore: z.boolean().optional(),
  model: z.string().nullable().optional(),
});
export type BraincoreHealth = z.infer<typeof BraincoreHealth>;

export const BraincoreModelStatus = z.object({
  status: z.string(),
  model: z.string().nullable().optional(),
  available: z.boolean().optional(),
  loaded: z.boolean().optional(),
  context_size: z.number().optional(),
});
export type BraincoreModelStatus = z.infer<typeof BraincoreModelStatus>;

export const BraincoreFinetuneStatus = z.object({
  status: z.string(),
  progress: z.number().optional(),
  job_id: z.string().nullable().optional(),
  epoch: z.number().optional(),
  loss: z.number().optional(),
});
export type BraincoreFinetuneStatus = z.infer<typeof BraincoreFinetuneStatus>;

export const BraincoreKnowledgeSource = z.object({
  source_id: z.string(),
  name: z.string().optional(),
  url: z.string().optional(),
  ingested_at: z.string().optional(),
  chunk_count: z.number().optional(),
  status: z.string().optional(),
});
export type BraincoreKnowledgeSource = z.infer<typeof BraincoreKnowledgeSource>;

export const BraincoreKnowledgeList = z.object({
  sources: z.array(BraincoreKnowledgeSource),
});
export type BraincoreKnowledgeList = z.infer<typeof BraincoreKnowledgeList>;

export const BraincoreMemoryRecord = z.object({
  id: z.string().optional(),
  content: z.string(),
  relevance: z.number().optional(),
  timestamp: z.string().optional(),
  tags: z.array(z.string()).optional(),
});
export type BraincoreMemoryRecord = z.infer<typeof BraincoreMemoryRecord>;

export const BraincoreMemorySearchResult = z.object({
  results: z.array(BraincoreMemoryRecord),
  total: z.number().optional(),
});
export type BraincoreMemorySearchResult = z.infer<typeof BraincoreMemorySearchResult>;

export const BraincoreAgentSession = z.object({
  session_id: z.string(),
  objective: z.string().optional(),
  status: z.string().optional(),
  steps: z.number().optional(),
  created_at: z.string().optional(),
});
export type BraincoreAgentSession = z.infer<typeof BraincoreAgentSession>;

export const BraincoreAgentSessionList = z.object({
  sessions: z.array(BraincoreAgentSession),
});
export type BraincoreAgentSessionList = z.infer<typeof BraincoreAgentSessionList>;

export const BraincoreAvailable = z.object({ available: z.boolean() });
export type BraincoreAvailable = z.infer<typeof BraincoreAvailable>;

// ── Error ─────────────────────────────────────────────────────
export const ApiError = z.object({
  error: z.string(),
  status_code: z.number().int().optional(),
});
export type ApiError = z.infer<typeof ApiError>;
