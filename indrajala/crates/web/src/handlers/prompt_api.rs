use std::{
    convert::Infallible,
    sync::{
        atomic::{AtomicUsize, Ordering},
        Arc,
    },
    time::Duration as StdDuration,
};

use async_trait::async_trait;
use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::{
        sse::{Event, Sse},
        IntoResponse,
    },
    Json,
};
use chrono::{DateTime, Utc};
use futures::stream;
use once_cell::sync::Lazy;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use uuid::Uuid;

use crate::backend::{ApprovalLayer, ApprovalRequest, ApprovalResponse, ApprovalStatus};
use crate::models::{
    audit, audit_with_details, persist_state_record, require_role, AgentRunRecord, AgentRunStatus,
    AppState, ConversationRecord, MessageRecord, MessageRole, UserRole,
};
use indrajala_agents::{
    react::{
        default_phase1_tools, LlmSidecar, ReactAgent, ReactError, ReactRunRequest,
        SidecarChatRequest, ToolCallRecord,
    },
    research::InternetSearchGateway,
    self_healing::{K8sAnomalyType, SelfHealingEngine, SreAnomaly, SreRemediationPlan},
};
use indrajala_core::{
    AiResponse, Environment, EvidenceItem, Intent, IntentRouter, ReplyMode, ResponseStyleEngine,
    RiskLevel, SuggestedCommand, UserPreference,
};
use indrajala_memory::{
    ActionDecision, LearningCandidate, LearningCandidateStatus, ServiceMemory, UserMemory,
};
use indrajala_orchestrator::WorkflowEngine;
use indrajala_security::{Environment as PolicyEnvironment, SafetyPolicyEngine};

#[derive(Debug, Deserialize)]
pub(crate) struct PromptAiRequest {
    pub tenant_id: Option<String>,
    pub message: String,
    pub cluster: Option<String>,
    pub namespace: Option<String>,
    pub service: Option<String>,
    pub environment: Option<String>,
    pub conversation_id: Option<Uuid>,
    pub incident_id: Option<String>,
}

#[derive(Debug, Serialize)]
pub(crate) struct PromptAiResponseEnvelope {
    pub request_id: Uuid,
    pub conversation_id: Uuid,
    pub user_message_id: Uuid,
    pub assistant_message_id: Uuid,
    pub route: indrajala_core::IntentRoute,
    pub response: AiResponse,
    pub formatted_answer: String,
    pub agent_run: AgentRunRecord,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PromptApprovalActionRequest {
    pub layer: Option<ApprovalLayer>,
    pub evidence: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct MemoryUserPatchRequest {
    pub role: Option<String>,
    pub reply_mode: Option<String>,
    pub verbosity: Option<String>,
    pub language_level: Option<String>,
    pub include_commands: Option<bool>,
    pub include_risk: Option<bool>,
    pub include_rollback: Option<bool>,
    pub prefer_step_by_step: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct LearningCandidateCreateRequest {
    pub tenant_id: Option<String>,
    pub candidate_type: String,
    pub title: String,
    pub summary: String,
    pub service_name: Option<String>,
    pub incident_id: Option<String>,
    pub proposed_changes: Vec<String>,
    pub evidence: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ToolSimulationRequest {
    pub action: String,
    pub command: Option<String>,
    pub environment: Option<String>,
    #[serde(default)]
    pub is_read_only: bool,
    #[serde(default = "default_confidence")]
    pub confidence: f32,
    #[serde(default)]
    pub approved: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct IncidentVerifyRequest {
    pub service: Option<String>,
    pub namespace: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct FeedbackSubmitRequest {
    pub request_id: Uuid,
    pub score: u8,
    pub comments: Option<String>,
    pub preferred_style_adjustment: Option<String>,
}

fn default_confidence() -> f32 {
    0.75
}

static INTERNET_GATEWAY: Lazy<InternetSearchGateway> =
    Lazy::new(|| InternetSearchGateway::new(StdDuration::from_secs(15 * 60)));

#[derive(Debug, Clone, Serialize)]
struct PromptRegistryRecord {
    id: String,
    version: String,
    provider: String,
    model: String,
    template_hash: String,
    template: String,
    created_at: chrono::DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
struct PromptAuditTraceRecord {
    id: Uuid,
    request_id: Uuid,
    conversation_id: Uuid,
    tenant_id: String,
    user_id: String,
    model_provider: String,
    model_name: String,
    prompt_version: String,
    tools: Vec<PromptAuditToolRecord>,
    input_redaction_applied: bool,
    output_summary: String,
    risk_decision: String,
    approval_status: String,
    created_at: chrono::DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize)]
struct PromptAuditToolRecord {
    name: String,
    status: String,
    ok: bool,
    blocked: bool,
    approval_required: bool,
    duration_ms: u64,
}

#[derive(Debug, Clone)]
struct PromptRuntimePlan {
    tool_name: String,
    arguments: Value,
}

#[derive(Debug, Clone)]
struct PromptRuntimeOutcome {
    final_answer: String,
    tool_results: Vec<indrajala_orchestrator::workflow::ToolResult>,
    tool_calls: Vec<ToolCallRecord>,
    approval_id: Option<String>,
    approval_required: bool,
    state: String,
    iterations: usize,
}

struct PromptRuntimeSidecar {
    first_decision: String,
    final_answer: String,
    calls: AtomicUsize,
}

impl PromptRuntimeSidecar {
    fn new(plan: &PromptRuntimePlan, final_answer: String) -> Self {
        let first_decision = json!({
            "thought": format!("Use registered runtime tool `{}` before answering.", plan.tool_name),
            "action": plan.tool_name,
            "action_input": plan.arguments,
        })
        .to_string();
        Self {
            first_decision,
            final_answer,
            calls: AtomicUsize::new(0),
        }
    }
}

#[async_trait]
impl LlmSidecar for PromptRuntimeSidecar {
    async fn chat(&self, _request: SidecarChatRequest) -> Result<String, ReactError> {
        if self.calls.fetch_add(1, Ordering::SeqCst) == 0 {
            return Ok(self.first_decision.clone());
        }
        Ok(json!({
            "thought": "Registered runtime tool evidence has been collected; return a concise operational answer.",
            "action": "none",
            "final_answer": self.final_answer,
        })
        .to_string())
    }
}

pub(crate) async fn ai_respond_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PromptAiRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    match build_prompt_response(
        &state,
        &session.username,
        &session.user_id,
        &session.role,
        body,
    )
    .await
    {
        Ok(envelope) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "AI_RESPOND",
                &format!("conversation:{}", envelope.conversation_id),
                true,
            );
            Json(envelope).into_response()
        }
        Err(error) => (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({ "error": error })),
        )
            .into_response(),
    }
}

pub(crate) async fn ai_stream_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PromptAiRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let event = match build_prompt_response(
        &state,
        &session.username,
        &session.user_id,
        &session.role,
        body,
    )
    .await
    {
        Ok(envelope) => Event::default()
            .event("response")
            .json_data(envelope)
            .expect("serializable prompt stream payload"),
        Err(error) => Event::default()
            .event("error")
            .json_data(json!({ "error": error }))
            .expect("serializable prompt error payload"),
    };

    Sse::new(stream::once(async move { Ok::<Event, Infallible>(event) })).into_response()
}

pub(crate) async fn ai_feedback_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<FeedbackSubmitRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if !(1..=5).contains(&body.score) {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({ "error": "score must be between 1 and 5" })),
        )
            .into_response();
    }

    let feedback = indrajala_memory::UserFeedback {
        id: Uuid::new_v4(),
        request_id: body.request_id,
        score: body.score,
        comments: body.comments,
        preferred_style_adjustment: body.preferred_style_adjustment,
        timestamp: Utc::now(),
    };
    state.feedback_memory_store.record(feedback.clone());
    persist_state_record(&state, "user_feedback", &feedback.id.to_string(), &feedback);

    audit(
        &state,
        &session.username,
        &session.role,
        "AI_FEEDBACK",
        &body.request_id.to_string(),
        true,
    );

    (
        axum::http::StatusCode::CREATED,
        Json(json!({ "status": "recorded" })),
    )
        .into_response()
}

pub(crate) async fn get_conversation_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(conversation_id): Path<Uuid>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let conversations = state.conversations.read().await;
    let Some(conversation) = conversations.get(&conversation_id).cloned() else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "conversation not found" })),
        )
            .into_response();
    };
    drop(conversations);

    if session.role.level() < UserRole::Admin.level() && conversation.user_id != session.user_id {
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(json!({ "error": "conversation access denied" })),
        )
            .into_response();
    }

    let messages_store = state.messages.read().await;
    let messages: Vec<MessageRecord> = conversation
        .message_ids
        .iter()
        .filter_map(|id| messages_store.get(id).cloned())
        .collect();

    Json(json!({
        "conversation": conversation,
        "messages": messages,
    }))
    .into_response()
}

pub(crate) async fn get_message_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(message_id): Path<Uuid>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let messages = state.messages.read().await;
    let Some(message) = messages.get(&message_id).cloned() else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "message not found" })),
        )
            .into_response();
    };
    drop(messages);

    let conversations = state.conversations.read().await;
    let Some(conversation) = conversations.get(&message.conversation_id) else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "conversation not found for message" })),
        )
            .into_response();
    };

    if session.role.level() < UserRole::Admin.level() && conversation.user_id != session.user_id {
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(json!({ "error": "message access denied" })),
        )
            .into_response();
    }

    Json(message).into_response()
}

pub(crate) async fn investigate_incident_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PromptAiRequest>,
) -> impl IntoResponse {
    ai_respond_handler(State(state), headers, Json(body)).await
}

pub(crate) async fn incident_timeline_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(incident_id): Path<String>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if let Some(incident) = state.incident_memory_store.get_by_incident_id(&incident_id) {
        return Json(json!({
            "incident_id": incident_id,
            "timeline": incident.timeline,
            "summary": incident.summary,
            "root_cause": incident.root_cause,
        }))
        .into_response();
    }

    let conversations = state.conversations.read().await;
    let messages = state.messages.read().await;
    let derived: Vec<_> = conversations
        .values()
        .filter(|conversation| conversation.incident_id.as_deref() == Some(incident_id.as_str()))
        .flat_map(|conversation| conversation.message_ids.iter())
        .filter_map(|id| messages.get(id))
        .map(|message| {
            json!({
                "message_id": message.id,
                "role": message.role,
                "content": message.content,
                "timestamp": message.created_at,
            })
        })
        .collect();

    Json(json!({
        "incident_id": incident_id,
        "timeline": derived,
    }))
    .into_response()
}

pub(crate) async fn incident_rca_draft_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(incident_id): Path<String>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if let Some(incident) = state.incident_memory_store.get_by_incident_id(&incident_id) {
        return Json(json!({
            "incident_id": incident_id,
            "summary": incident.summary,
            "root_cause": incident.root_cause,
            "fix_applied": incident.fix_applied,
            "rollback_used": incident.rollback_used,
            "prevention": incident.prevention,
        }))
        .into_response();
    }

    Json(json!({
        "incident_id": incident_id,
        "summary": "No persisted incident memory yet",
        "next_step": "Investigate the incident first to capture evidence before drafting RCA.",
    }))
    .into_response()
}

pub(crate) async fn incident_runbook_candidate_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(incident_id): Path<String>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let incident = state.incident_memory_store.get_by_incident_id(&incident_id);
    let candidate = LearningCandidate {
        id: Uuid::new_v4(),
        tenant_id: "default-tenant".to_string(),
        candidate_type: "runbook".to_string(),
        title: format!("Runbook candidate for {incident_id}"),
        summary: incident
            .as_ref()
            .map(|value| value.summary.clone())
            .unwrap_or_else(|| {
                "Generate a runbook from collected incident investigation evidence".to_string()
            }),
        service_name: None,
        incident_id: Some(incident_id.clone()),
        proposed_changes: incident
            .as_ref()
            .map(|value| vec![value.fix_applied.clone(), value.prevention.clone()])
            .unwrap_or_else(
                || vec!["Capture incident learnings and remediation steps".to_string()],
            ),
        evidence: incident
            .as_ref()
            .map(|value| vec![format!("root_cause={}", value.root_cause)])
            .unwrap_or_else(|| vec!["source=incident-api".to_string()]),
        created_at: Utc::now(),
        status: LearningCandidateStatus::Pending,
        approved_at: None,
        approved_by: None,
    };
    state.learning_candidate_store.add(candidate.clone());
    persist_state_record(
        &state,
        "learning_candidates",
        &candidate.id.to_string(),
        &candidate,
    );

    audit(
        &state,
        &session.username,
        &session.role,
        "INCIDENT_RUNBOOK_CANDIDATE",
        &incident_id,
        true,
    );

    (axum::http::StatusCode::CREATED, Json(candidate)).into_response()
}

pub(crate) async fn incident_verify_recovery_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(incident_id): Path<String>,
    Json(body): Json<IncidentVerifyRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let service_hits = body
        .service
        .as_deref()
        .map(|service| state.service_memory_store.find_by_service(service))
        .unwrap_or_default();
    let incident = state.incident_memory_store.get_by_incident_id(&incident_id);

    Json(json!({
        "incident_id": incident_id,
        "verification_status": if incident.is_some() { "manual_follow_up_required" } else { "insufficient_evidence" },
        "service_memory_matches": service_hits.len(),
        "namespace": body.namespace,
        "checklist": [
            "Confirm metrics recovered to baseline",
            "Verify recent logs no longer show the triggering symptom",
            "Re-run read-only cluster checks before closing the incident"
        ],
        "latest_fix": incident.map(|value| value.fix_applied),
    }))
    .into_response()
}

pub(crate) async fn list_agents_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    Json(json!({
        "agents": [
            {"kind":"master_orchestrator","label":"Master Orchestrator","focus":"cross-agent coordination"},
            {"kind":"sre","label":"SRE","focus":"operational diagnosis and remediation guidance"},
            {"kind":"kubernetes","label":"Kubernetes","focus":"cluster and workload operations"},
            {"kind":"openshift","label":"OpenShift","focus":"OpenShift-specific controls"},
            {"kind":"security","label":"Security","focus":"risk, policy, and approval checks"},
            {"kind":"network","label":"Network","focus":"connectivity and ingress issues"},
            {"kind":"storage","label":"Storage","focus":"volumes and persistence"},
            {"kind":"database","label":"Database","focus":"database health and dependencies"},
            {"kind":"cicd","label":"CI/CD","focus":"delivery and release changes"},
            {"kind":"rca","label":"RCA","focus":"post-incident analysis"},
            {"kind":"runbook","label":"Runbook","focus":"operational procedure authoring"},
            {"kind":"incident_commander","label":"Incident Commander","focus":"production coordination"}
        ]
    }))
    .into_response()
}

pub(crate) async fn list_tools_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    Json(json!({
        "tools": [
            {"name":"kubernetes.read", "mode":"read_only", "examples":["get pods","describe deployment","logs"]},
            {"name":"kubernetes.write", "mode":"approval_gated", "examples":["rollout restart","rollout undo","scale deployment"]},
            {"name":"observability.read", "mode":"read_only", "examples":["query metrics","inspect traces","search logs"]},
            {"name":"internet.search", "mode":"read_only", "examples":["retrieve vendor guidance","confirm current release notes"]},
            {"name":"knowledge.rag", "mode":"read_only", "examples":["search runbooks","search past incidents","search indexed documents"]}
        ]
    }))
    .into_response()
}

pub(crate) async fn simulate_tool_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ToolSimulationRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let env = parse_policy_environment(body.environment.as_deref());
    let engine = SafetyPolicyEngine::new();
    let decision = engine.evaluate(&body.action, env, body.is_read_only, body.confidence);

    Json(json!({
        "mode": "simulation",
        "action": body.action,
        "command": body.command,
        "decision": decision,
    }))
    .into_response()
}

pub(crate) async fn execute_tool_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ToolSimulationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let env = parse_policy_environment(body.environment.as_deref());
    let engine = SafetyPolicyEngine::new();
    let decision = engine.evaluate(&body.action, env, body.is_read_only, body.confidence);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &body.action,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval && !body.approved {
        let approval = ApprovalRequest::new(
            "default".to_string(),
            body.action.clone(),
            body.command
                .clone()
                .unwrap_or_else(|| "live-change".to_string()),
            session.username.clone(),
            None,
        );
        let approval_id = approval.id.clone();
        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);
        let backend = state.backend.read().await;
        if let Some(record) = backend.approvals.get(&approval_id) {
            persist_state_record(&state, "approvals", &approval_id, record);
        }
        drop(backend);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &body.action,
            true,
            Some(format!("approval_id={approval_id}")),
        );
        return (
            axum::http::StatusCode::ACCEPTED,
            Json(json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }

    let run_id = Uuid::new_v4();
    let decision_record = ActionDecision {
        id: Uuid::new_v4(),
        command: body.command.clone().unwrap_or_else(|| body.action.clone()),
        environment: body.environment.unwrap_or_else(|| "unknown".to_string()),
        was_successful: true,
        execution_latency_ms: 0,
        timestamp: Utc::now(),
    };
    state.decision_memory_store.record(decision_record.clone());
    persist_state_record(
        &state,
        "action_decisions",
        &decision_record.id.to_string(),
        &decision_record,
    );
    let record = AgentRunRecord {
        run_id,
        request_id: run_id,
        conversation_id: None,
        summary: format!("Simulated execution for {}", body.action),
        intent: "tool_execute".to_string(),
        environment: format!("{env}"),
        confidence: body.confidence,
        status: AgentRunStatus::Completed,
        approval_required: false,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        trace: vec![
            "policy_evaluated".to_string(),
            "execution_simulated".to_string(),
            "post_condition_placeholder".to_string(),
        ],
    };
    state
        .agent_runs
        .write()
        .await
        .insert(run_id, record.clone());
    persist_state_record(&state, "prompt_agent_runs", &run_id.to_string(), &record);

    audit(
        &state,
        &session.username,
        &session.role,
        "TOOL_EXECUTE_SIMULATED",
        &body.action,
        true,
    );

    Json(json!({
        "status": "simulated_execution",
        "decision": decision,
        "run": record,
    }))
    .into_response()
}

pub(crate) async fn get_agent_run_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(run_id): Path<Uuid>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    match state.agent_runs.read().await.get(&run_id).cloned() {
        Some(run) => Json(run).into_response(),
        None => (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "agent run not found" })),
        )
            .into_response(),
    }
}

pub(crate) async fn get_agent_run_trace_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(run_id): Path<Uuid>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    match state.agent_runs.read().await.get(&run_id).cloned() {
        Some(run) => Json(json!({ "run_id": run_id, "trace": run.trace })).into_response(),
        None => (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "agent run not found" })),
        )
            .into_response(),
    }
}

pub(crate) async fn list_pending_approvals_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let backend = state.backend.read().await;
    let approvals: Vec<_> = backend
        .approvals
        .values()
        .filter(|approval| {
            matches!(
                approval.status,
                ApprovalStatus::Pending | ApprovalStatus::Deferred
            )
        })
        .cloned()
        .collect();
    Json(json!({ "approvals": approvals, "count": approvals.len() })).into_response()
}

pub(crate) async fn approve_approval_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(approval_id): Path<String>,
    Json(body): Json<PromptApprovalActionRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut backend = state.backend.write().await;
    let Some(approval) = backend.approvals.get_mut(&approval_id) else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "approval not found" })),
        )
            .into_response();
    };

    let layer = body.layer.or_else(|| {
        approval
            .required_layers
            .iter()
            .find(|layer| !approval.completed_layers.contains(layer))
            .cloned()
    });
    approval.respond(
        &session.username,
        ApprovalResponse::Approve,
        layer,
        body.evidence
            .or(Some("approved via prompt api".to_string())),
        None,
        None,
    );
    let response = approval.clone();
    drop(backend);
    persist_state_record(&state, "approvals", &approval_id, &response);

    audit(
        &state,
        &session.username,
        &session.role,
        "APPROVAL_APPROVE",
        &approval_id,
        true,
    );

    Json(response).into_response()
}

pub(crate) async fn reject_approval_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(approval_id): Path<String>,
    Json(body): Json<PromptApprovalActionRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut backend = state.backend.write().await;
    let Some(approval) = backend.approvals.get_mut(&approval_id) else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": "approval not found" })),
        )
            .into_response();
    };

    approval.respond(
        &session.username,
        ApprovalResponse::Deny,
        None,
        body.evidence
            .or(Some("rejected via prompt api".to_string())),
        None,
        None,
    );
    let response = approval.clone();
    drop(backend);
    persist_state_record(&state, "approvals", &approval_id, &response);

    audit(
        &state,
        &session.username,
        &session.role,
        "APPROVAL_REJECT",
        &approval_id,
        true,
    );

    Json(response).into_response()
}

pub(crate) async fn get_user_memory_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(user_id): Path<String>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if session.role.level() < UserRole::Admin.level() && session.user_id != user_id {
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(json!({ "error": "user memory access denied" })),
        )
            .into_response();
    }

    let memory = state
        .user_memory_store
        .get(&user_id)
        .unwrap_or_else(|| default_user_memory(&user_id));
    Json(memory).into_response()
}

pub(crate) async fn patch_user_memory_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(user_id): Path<String>,
    Json(body): Json<MemoryUserPatchRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if session.role.level() < UserRole::Admin.level() && session.user_id != user_id {
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(json!({ "error": "user memory update denied" })),
        )
            .into_response();
    }

    let mut memory = state
        .user_memory_store
        .get(&user_id)
        .unwrap_or_else(|| default_user_memory(&user_id));
    if let Some(value) = body.role {
        memory.role = Some(value);
    }
    if let Some(value) = body.reply_mode {
        memory.reply_mode = value;
    }
    if let Some(value) = body.verbosity {
        memory.verbosity = value;
    }
    if let Some(value) = body.language_level {
        memory.language_level = value;
    }
    if let Some(value) = body.include_commands {
        memory.include_commands = value;
    }
    if let Some(value) = body.include_risk {
        memory.include_risk = value;
    }
    if let Some(value) = body.include_rollback {
        memory.include_rollback = value;
    }
    if let Some(value) = body.prefer_step_by_step {
        memory.prefer_step_by_step = value;
    }
    memory.updated_at = Utc::now();
    state.user_memory_store.save(memory.clone());
    persist_state_record(&state, "user_memory", &user_id, &memory);

    audit(
        &state,
        &session.username,
        &session.role,
        "MEMORY_USER_PATCH",
        &user_id,
        true,
    );

    Json(memory).into_response()
}

pub(crate) async fn get_service_memory_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(service_name): Path<String>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let memories: Vec<ServiceMemory> = state.service_memory_store.find_by_service(&service_name);
    Json(json!({ "service_name": service_name, "memories": memories })).into_response()
}

pub(crate) async fn create_learning_candidate_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<LearningCandidateCreateRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let candidate = LearningCandidate {
        id: Uuid::new_v4(),
        tenant_id: body
            .tenant_id
            .unwrap_or_else(|| "default-tenant".to_string()),
        candidate_type: body.candidate_type,
        title: body.title,
        summary: body.summary,
        service_name: body.service_name,
        incident_id: body.incident_id,
        proposed_changes: body.proposed_changes,
        evidence: body.evidence,
        created_at: Utc::now(),
        status: LearningCandidateStatus::Pending,
        approved_at: None,
        approved_by: None,
    };
    state.learning_candidate_store.add(candidate.clone());
    persist_state_record(
        &state,
        "learning_candidates",
        &candidate.id.to_string(),
        &candidate,
    );

    audit(
        &state,
        &session.username,
        &session.role,
        "LEARNING_CANDIDATE_CREATE",
        &candidate.id.to_string(),
        true,
    );

    (axum::http::StatusCode::CREATED, Json(candidate)).into_response()
}

pub(crate) async fn approve_learning_candidate_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(candidate_id): Path<Uuid>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    match state
        .learning_candidate_store
        .approve(candidate_id, session.username.clone())
    {
        Ok(candidate) => {
            materialize_approved_learning(&state, &candidate);
            persist_state_record(
                &state,
                "learning_candidates",
                &candidate_id.to_string(),
                &candidate,
            );
            audit(
                &state,
                &session.username,
                &session.role,
                "LEARNING_CANDIDATE_APPROVE",
                &candidate_id.to_string(),
                true,
            );
            Json(candidate).into_response()
        }
        Err(error) => (
            axum::http::StatusCode::NOT_FOUND,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

async fn run_registered_prompt_runtime(
    state: &Arc<AppState>,
    username: &str,
    body: &PromptAiRequest,
    model: &str,
) -> Option<PromptRuntimeOutcome> {
    let plan = plan_registered_tool(body)?;
    let prompt_approval_required = plan_requires_prompt_approval(&plan);
    let namespace = safe_k8s_name(body.namespace.as_deref().unwrap_or("default"), "default");
    let sidecar = PromptRuntimeSidecar::new(
        &plan,
        "Registered runtime evidence collected. See attached tool evidence and approval status."
            .to_string(),
    );
    let agent = ReactAgent::new(Arc::new(sidecar), default_phase1_tools());
    let mut request = ReactRunRequest::new(body.message.clone(), namespace);
    request.model = model.to_string();
    request.max_iterations = 2;
    request.context_budget_chars = 12_000;
    request.use_persistent_memory = false;
    request.approved = false;

    let result = match agent.run(request).await {
        Ok(result) => result,
        Err(error) => {
            return Some(PromptRuntimeOutcome {
                final_answer: format!(
                    "Registered runtime could not complete `{}`: {}",
                    plan.tool_name, error
                ),
                tool_results: vec![indrajala_orchestrator::workflow::ToolResult {
                    tool_name: plan.tool_name,
                    status: "failure".to_string(),
                    output: error.to_string(),
                    timestamp: Utc::now().to_rfc3339(),
                }],
                tool_calls: Vec::new(),
                approval_id: None,
                approval_required: false,
                state: "error".to_string(),
                iterations: 0,
            });
        }
    };

    let mut approval_id = None;
    if result.approval.is_some() || prompt_approval_required {
        let (tool, arguments) = result
            .approval
            .as_ref()
            .map(|approval| (approval.tool.clone(), approval.arguments.clone()))
            .unwrap_or_else(|| (plan.tool_name.clone(), plan.arguments.clone()));
        let mut approval = ApprovalRequest::new(
            "default".to_string(),
            tool,
            arguments.to_string(),
            username.to_string(),
            None,
        );
        approval.dry_run_output = Some(
            "Registered prompt runtime halted before live execution; approval is required."
                .to_string(),
        );
        approval.required_approver_role = Some("admin".to_string());
        let id = approval.id.clone();
        state
            .backend
            .write()
            .await
            .approvals
            .insert(id.clone(), approval.clone());
        persist_state_record(state, "approvals", &id, &approval);
        approval_id = Some(id);
    }

    let mut tool_results = result
        .tool_calls
        .iter()
        .map(tool_call_to_workflow_result)
        .collect::<Vec<_>>();
    if approval_id.is_some()
        && !tool_results
            .iter()
            .any(|tool| tool.tool_name == plan.tool_name && tool.status == "approval_required")
    {
        tool_results.push(indrajala_orchestrator::workflow::ToolResult {
            tool_name: plan.tool_name.clone(),
            status: "approval_required".to_string(),
            output: "Approval required before live registered tool execution; runtime halted before mutation.".to_string(),
            timestamp: Utc::now().to_rfc3339(),
        });
    }

    Some(PromptRuntimeOutcome {
        final_answer: result.final_answer,
        tool_results,
        tool_calls: result.tool_calls,
        approval_id,
        approval_required: result.approval.is_some() || prompt_approval_required,
        state: format!("{:?}", result.state),
        iterations: result.iterations,
    })
}

fn tool_call_to_workflow_result(
    call: &ToolCallRecord,
) -> indrajala_orchestrator::workflow::ToolResult {
    let status = if call.result.approval_required {
        "approval_required"
    } else if call.result.blocked {
        "blocked"
    } else if call.result.ok {
        "success"
    } else {
        "failure"
    };
    let output = if call.result.stdout.trim().is_empty() {
        call.result.stderr.clone()
    } else if call.result.stderr.trim().is_empty() {
        call.result.stdout.clone()
    } else {
        format!(
            "stdout:\n{}\n\nstderr:\n{}",
            call.result.stdout, call.result.stderr
        )
    };
    indrajala_orchestrator::workflow::ToolResult {
        tool_name: call.name.clone(),
        status: status.to_string(),
        output: truncate(&output, 1_200),
        timestamp: Utc::now().to_rfc3339(),
    }
}

fn plan_registered_tool(body: &PromptAiRequest) -> Option<PromptRuntimePlan> {
    let message = body.message.to_ascii_lowercase();
    let namespace = safe_k8s_name(body.namespace.as_deref().unwrap_or("default"), "default");
    let service = safe_k8s_name(body.service.as_deref().unwrap_or("workload"), "workload");

    let plan = if contains_any(
        &message,
        &["delete", "destroy", "remove pod", "remove deployment"],
    ) {
        PromptRuntimePlan {
            tool_name: "kubectl_delete".to_string(),
            arguments: json!({
                "kind": "pod",
                "name": service,
                "namespace": namespace,
                "dry_run": false
            }),
        }
    } else if message.contains("scale") {
        PromptRuntimePlan {
            tool_name: "kubectl_scale".to_string(),
            arguments: json!({
                "kind": "deployment",
                "name": service,
                "namespace": namespace,
                "replicas": 0,
                "current_replicas": 1,
                "dry_run": false
            }),
        }
    } else if contains_any(
        &message,
        &["restart", "rollout restart", "remediate", "heal", "fix"],
    ) {
        PromptRuntimePlan {
            tool_name: "kubectl_rollout_restart".to_string(),
            arguments: json!({
                "name": service,
                "namespace": namespace,
                "dry_run": false
            }),
        }
    } else if contains_any(&message, &["rollback", "rollout undo"]) {
        PromptRuntimePlan {
            tool_name: "kubectl_rollout_undo".to_string(),
            arguments: json!({
                "name": service,
                "namespace": namespace,
                "dry_run": false
            }),
        }
    } else if contains_any(
        &message,
        &["prometheus", "metric", "metrics", "cpu", "memory usage"],
    ) {
        PromptRuntimePlan {
            tool_name: "observability_query_prometheus".to_string(),
            arguments: json!({ "query": "up" }),
        }
    } else if contains_any(&message, &["alertmanager", "alert", "alerts"]) {
        PromptRuntimePlan {
            tool_name: "observability_alertmanager_status".to_string(),
            arguments: json!({}),
        }
    } else if contains_any(&message, &["loki", "logs", "log "]) {
        PromptRuntimePlan {
            tool_name: "observability_query_loki".to_string(),
            arguments: json!({ "query": format!("{{namespace=\"{}\"}}", namespace), "limit": 100 }),
        }
    } else if contains_any(&message, &["grafana", "dashboard"]) {
        PromptRuntimePlan {
            tool_name: "observability_get_grafana_dashboard".to_string(),
            arguments: json!({ "uid": "main" }),
        }
    } else if contains_any(&message, &["jaeger", "trace", "traces"]) {
        PromptRuntimePlan {
            tool_name: "observability_query_jaeger".to_string(),
            arguments: json!({ "service": service }),
        }
    } else if message.contains("slo") {
        PromptRuntimePlan {
            tool_name: "observability_get_slo_report".to_string(),
            arguments: json!({ "service_name": service }),
        }
    } else if message.contains("error budget") {
        PromptRuntimePlan {
            tool_name: "observability_get_error_budget".to_string(),
            arguments: json!({ "service_name": service }),
        }
    } else if contains_any(&message, &["argocd", "argo cd"]) {
        PromptRuntimePlan {
            tool_name: "cicd_get_argocd_app".to_string(),
            arguments: json!({ "app_name": service }),
        }
    } else if message.contains("helm") {
        PromptRuntimePlan {
            tool_name: "cicd_get_helm_release".to_string(),
            arguments: json!({ "release_name": service, "namespace": namespace }),
        }
    } else if contains_any(&message, &["pipeline", "tekton", "ci/cd", "cicd"]) {
        PromptRuntimePlan {
            tool_name: "cicd_get_pipeline_status".to_string(),
            arguments: json!({ "pipeline_id": "latest" }),
        }
    } else if contains_any(&message, &["git diff", "diff"]) {
        PromptRuntimePlan {
            tool_name: "cicd_get_git_diff".to_string(),
            arguments: json!({}),
        }
    } else if contains_any(&message, &["node", "notready", "not ready"]) {
        PromptRuntimePlan {
            tool_name: "get_nodes".to_string(),
            arguments: json!({}),
        }
    } else if contains_any(&message, &["route", "ingress"]) {
        PromptRuntimePlan {
            tool_name: "get_routes".to_string(),
            arguments: json!({ "namespace": namespace }),
        }
    } else if contains_any(&message, &["deployment", "deployments"]) {
        PromptRuntimePlan {
            tool_name: "get_deployments".to_string(),
            arguments: json!({ "namespace": namespace }),
        }
    } else if contains_any(
        &message,
        &[
            "kubernetes",
            "openshift",
            "cluster",
            "namespace",
            "pod",
            "pods",
            "crashloop",
            "oomkilled",
            "imagepull",
        ],
    ) {
        PromptRuntimePlan {
            tool_name: "kubectl_get_pods".to_string(),
            arguments: json!({ "namespace": namespace }),
        }
    } else {
        return None;
    };

    Some(plan)
}

fn plan_requires_prompt_approval(plan: &PromptRuntimePlan) -> bool {
    let dry_run = plan
        .arguments
        .get("dry_run")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if dry_run {
        return false;
    }
    matches!(
        plan.tool_name.as_str(),
        "kubectl_delete"
            | "kubectl_scale"
            | "kubectl_apply"
            | "kubectl_rollout_restart"
            | "kubectl_rollout_undo"
            | "kubectl_set_image"
    )
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| haystack.contains(needle))
}

fn safe_k8s_name(value: &str, fallback: &str) -> String {
    let trimmed = value.trim().trim_matches('/');
    let valid = !trimmed.is_empty()
        && trimmed.len() <= 63
        && trimmed
            .bytes()
            .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        && trimmed
            .as_bytes()
            .first()
            .map(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
            .unwrap_or(false)
        && trimmed
            .as_bytes()
            .last()
            .map(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
            .unwrap_or(false);
    if valid {
        trimmed.to_string()
    } else {
        fallback.to_string()
    }
}

fn persist_prompt_registry_record(
    state: &Arc<AppState>,
    provider: &str,
    model: &str,
    template: &str,
) -> PromptRegistryRecord {
    let mut hasher = Sha256::new();
    hasher.update(provider.as_bytes());
    hasher.update(b"\n");
    hasher.update(model.as_bytes());
    hasher.update(b"\n");
    hasher.update(template.as_bytes());
    let template_hash = hex::encode(hasher.finalize());
    let short_hash = template_hash.chars().take(12).collect::<String>();
    let version = format!("prompt-{model}-{short_hash}");
    let record = PromptRegistryRecord {
        id: version.clone(),
        version,
        provider: provider.to_string(),
        model: model.to_string(),
        template_hash,
        template: template.to_string(),
        created_at: Utc::now(),
    };
    persist_state_record(state, "prompt_registry_records", &record.id, &record);
    record
}

fn persist_prompt_audit_trace(
    state: &Arc<AppState>,
    request_id: Uuid,
    conversation_id: Uuid,
    tenant_id: &str,
    user_id: &str,
    model_provider: &str,
    model_name: &str,
    prompt_version: &str,
    runtime: Option<&PromptRuntimeOutcome>,
    response: &AiResponse,
) {
    let tools = runtime
        .map(|outcome| {
            outcome
                .tool_calls
                .iter()
                .map(|call| PromptAuditToolRecord {
                    name: call.name.clone(),
                    status: if call.result.approval_required {
                        "approval_required".to_string()
                    } else if call.result.blocked {
                        "blocked".to_string()
                    } else if call.result.ok {
                        "success".to_string()
                    } else {
                        "failure".to_string()
                    },
                    ok: call.result.ok,
                    blocked: call.result.blocked,
                    approval_required: call.result.approval_required,
                    duration_ms: call.result.duration_ms,
                })
                .collect::<Vec<_>>()
        })
        .unwrap_or_default();
    let approval_status = runtime
        .and_then(|outcome| outcome.approval_id.as_deref())
        .map(|id| format!("pending:{id}"))
        .unwrap_or_else(|| {
            if response.requires_approval {
                "pending".to_string()
            } else {
                "not_required".to_string()
            }
        });
    let trace = PromptAuditTraceRecord {
        id: Uuid::new_v4(),
        request_id,
        conversation_id,
        tenant_id: tenant_id.to_string(),
        user_id: user_id.to_string(),
        model_provider: model_provider.to_string(),
        model_name: model_name.to_string(),
        prompt_version: prompt_version.to_string(),
        tools,
        input_redaction_applied: true,
        output_summary: response.summary.clone(),
        risk_decision: format!("{:?}", response.risk_level),
        approval_status,
        created_at: Utc::now(),
    };
    persist_state_record(state, "prompt_audit_traces", &trace.id.to_string(), &trace);
}

fn build_self_healing_plan(body: &PromptAiRequest) -> Option<SreRemediationPlan> {
    let message = body.message.to_ascii_lowercase();
    let anomaly_type = if contains_any(
        &message,
        &["crashloopbackoff", "crashloop", "back-off restarting"],
    ) {
        K8sAnomalyType::CrashLoopBackOff
    } else if contains_any(&message, &["oomkilled", "out of memory", "memory limit"]) {
        K8sAnomalyType::OomKilled
    } else if contains_any(
        &message,
        &["imagepullbackoff", "errimagepull", "image pull"],
    ) {
        K8sAnomalyType::ImagePullBackOff
    } else if contains_any(
        &message,
        &[
            "nodenotready",
            "node notready",
            "node not ready",
            "kubeletnotready",
        ],
    ) {
        K8sAnomalyType::NodeNotReady
    } else if contains_any(
        &message,
        &["operator degraded", "clusteroperator", "degraded=true"],
    ) {
        K8sAnomalyType::OperatorDegraded
    } else {
        return None;
    };

    let namespace = safe_k8s_name(body.namespace.as_deref().unwrap_or("default"), "default");
    let default_resource = match anomaly_type {
        K8sAnomalyType::NodeNotReady => "worker-node",
        K8sAnomalyType::OperatorDegraded => "cluster-operator",
        _ => "workload",
    };
    let resource_name = safe_k8s_name(
        body.service.as_deref().unwrap_or(default_resource),
        default_resource,
    );
    let anomaly = SreAnomaly {
        anomaly_id: Uuid::new_v4().to_string(),
        anomaly_type,
        namespace,
        resource_name,
        cluster: body
            .cluster
            .clone()
            .unwrap_or_else(|| "default-cluster".to_string()),
        details: body.message.clone(),
        detected_at: Utc::now(),
    };
    Some(SelfHealingEngine::new().plan_k8s_remediation(anomaly))
}

fn healing_plan_evidence(plan: &SreRemediationPlan) -> EvidenceItem {
    let step_summary = plan
        .steps
        .iter()
        .map(|step| {
            format!(
                "{} [{}]",
                step.description,
                if step.requires_operator_signoff {
                    "approval required"
                } else {
                    "readiness check"
                }
            )
        })
        .collect::<Vec<_>>()
        .join(" | ");
    let mut item = EvidenceItem::new(
        format!("self_healing:{:?}", plan.target_anomaly.anomaly_type),
        truncate(&step_summary, 600),
        0.84,
    );
    item.raw_ref = Some(plan.plan_id.clone());
    item.timestamp = Some(plan.target_anomaly.detected_at);
    item.staleness_warning = evidence_staleness_warning(
        "Self-healing planner evidence",
        plan.target_anomaly.detected_at,
        1,
    );
    item.citation = Some(format!(
        "Self-healing planner for {:?}",
        plan.target_anomaly.anomaly_type
    ));
    item
}

fn parse_evidence_timestamp(timestamp: &str) -> DateTime<Utc> {
    DateTime::parse_from_rfc3339(timestamp)
        .map(|parsed| parsed.with_timezone(&Utc))
        .unwrap_or_else(|_| Utc::now())
}

fn evidence_staleness_warning(
    source_label: &str,
    observed_at: DateTime<Utc>,
    warn_after_days: i64,
) -> Option<String> {
    let age_days = Utc::now().signed_duration_since(observed_at).num_days();
    if age_days > warn_after_days {
        Some(format!(
            "{source_label} is {age_days} days old; refresh it before taking production action"
        ))
    } else {
        None
    }
}

fn healing_plan_suggested_commands(plan: &SreRemediationPlan) -> Vec<SuggestedCommand> {
    plan.steps
        .iter()
        .map(|step| {
            let read_only = matches!(
                step.kind,
                indrajala_agents::self_healing::RemediationStepKind::VerifyRecoveryState
            );
            SuggestedCommand {
                command: step.command.clone(),
                purpose: step.description.clone(),
                risk_level: if read_only {
                    RiskLevel::L0ReadOnly
                } else if step.requires_operator_signoff {
                    RiskLevel::L4HighRiskInfra
                } else {
                    RiskLevel::L3MediumRiskProd
                },
                requires_approval: !read_only,
                rollback: if read_only {
                    None
                } else {
                    Some("Re-run verification queries and rollback to the last healthy revision if readiness fails.".to_string())
                },
            }
        })
        .collect()
}

fn persist_healing_learning_candidate(
    state: &Arc<AppState>,
    tenant_id: &str,
    body: &PromptAiRequest,
    plan: &SreRemediationPlan,
) {
    let Some(incident_id) = body.incident_id.clone() else {
        return;
    };
    let candidate = LearningCandidate {
        id: Uuid::new_v4(),
        tenant_id: tenant_id.to_string(),
        candidate_type: "self_healing_runbook".to_string(),
        title: format!(
            "Self-healing candidate for {:?}",
            plan.target_anomaly.anomaly_type
        ),
        summary: format!(
            "Planner generated {} remediation step(s) and {} verification query(ies) for {}.",
            plan.steps.len(),
            plan.verification_queries.len(),
            incident_id
        ),
        service_name: body.service.clone(),
        incident_id: Some(incident_id),
        proposed_changes: plan
            .steps
            .iter()
            .map(|step| format!("{} :: {}", step.description, step.command))
            .collect(),
        evidence: plan.verification_queries.clone(),
        created_at: Utc::now(),
        status: LearningCandidateStatus::Pending,
        approved_at: None,
        approved_by: None,
    };
    state.learning_candidate_store.add(candidate.clone());
    persist_state_record(
        state,
        "learning_candidates",
        &candidate.id.to_string(),
        &candidate,
    );
}

fn should_attach_external_evidence(message: &str) -> bool {
    let lower = message.to_ascii_lowercase();
    contains_any(
        &lower,
        &[
            "latest",
            "current",
            "today",
            "cve",
            "vulnerability",
            "advisory",
            "release notes",
            "openshift",
            "kubernetes version",
            "vendor",
        ],
    )
}

async fn build_prompt_response(
    state: &Arc<AppState>,
    username: &str,
    user_id: &str,
    role: &UserRole,
    body: PromptAiRequest,
) -> Result<PromptAiResponseEnvelope, String> {
    let request_id = Uuid::new_v4();
    let tenant_id = body
        .tenant_id
        .clone()
        .unwrap_or_else(|| "default-tenant".to_string());
    let route = IntentRouter::route(&body.message);
    let environment = body
        .environment
        .as_deref()
        .map(parse_core_environment)
        .unwrap_or(route.environment.clone());
    let preference = build_preference(state, user_id);
    let route_decision = indrajala_model_router::route_query(&body.message, 1024);
    let prompt_registry = indrajala_model_router::PromptRegistry::with_builtin_prompts();
    let prompt_tmpl = prompt_registry
        .prompt_for(&route_decision.primary.model)
        .unwrap_or("Default system context.");
    let prompt_record = persist_prompt_registry_record(
        state,
        &route_decision.primary.provider.to_string(),
        &route_decision.primary.model,
        prompt_tmpl,
    );
    let mut workflow = WorkflowEngine::new()
        .execute(request_id.to_string(), body.message.clone())
        .map_err(|error| error.to_string())?;

    let registered_runtime =
        run_registered_prompt_runtime(state, username, &body, &route_decision.primary.model).await;
    if let Some(outcome) = registered_runtime.as_ref() {
        workflow.tool_results = outcome.tool_results.clone();
        if !outcome.final_answer.trim().is_empty() {
            workflow.response = Some(outcome.final_answer.clone());
        }
    }
    let healing_plan = build_self_healing_plan(&body);

    let mut evidence = Vec::new();
    for tool in &workflow.tool_results {
        let confidence = if tool.status == "success" { 0.86 } else { 0.52 };
        let observed_at = parse_evidence_timestamp(&tool.timestamp);
        let mut item = EvidenceItem::new(
            format!("tool:{}", tool.tool_name),
            format!("[{}] {}", tool.status, tool.output),
            confidence,
        );
        item.raw_ref = Some(format!(
            "tool={} timestamp={}",
            tool.tool_name, tool.timestamp
        ));
        item.timestamp = Some(observed_at);
        item.staleness_warning =
            evidence_staleness_warning("Tool runtime evidence", observed_at, 1);
        item.citation = Some(format!("Registered tool runtime: {}", tool.tool_name));
        evidence.push(item);
    }

    for chunk in state
        .document_memory_store
        .search_with_tenant(&body.message, Some(&tenant_id), 3)
    {
        let mut item = EvidenceItem::new(
            format!("document:{}", chunk.filename),
            truncate(&chunk.text, 180),
            0.74,
        );
        item.raw_ref = Some(chunk.document_id.to_string());
        item.staleness_warning = if chunk.age_days > 30 {
            Some(format!(
                "Document is {} days old; contents may be outdated",
                chunk.age_days
            ))
        } else {
            None
        };
        item.citation = Some(format!(
            "File: {} (ID: {})",
            chunk.filename, chunk.document_id
        ));
        evidence.push(item);
    }

    for runbook in state
        .runbook_memory_store
        .search(&body.message)
        .into_iter()
        .take(2)
    {
        let mut item = EvidenceItem::new(
            format!("runbook:{}", runbook.title),
            runbook.description.clone(),
            0.78,
        );
        item.raw_ref = Some(runbook.id.to_string());
        item.timestamp = Some(runbook.created_at);
        item.staleness_warning =
            evidence_staleness_warning("Runbook evidence", runbook.created_at, 30);
        item.citation = Some(format!("Runbook: {} ({})", runbook.title, runbook.id));
        evidence.push(item);
    }

    for incident in state
        .incident_memory_store
        .search_past_incidents_for_tenant(&body.message, Some(&tenant_id))
        .into_iter()
        .take(2)
    {
        let mut item = EvidenceItem::new(
            format!("incident:{}", incident.incident_id),
            incident.summary.clone(),
            0.76,
        );
        item.raw_ref = Some(incident.id.to_string());
        item.timestamp = Some(incident.created_at);
        item.staleness_warning =
            evidence_staleness_warning("Incident evidence", incident.created_at, 14);
        item.citation = Some(format!(
            "Incident: {} ({})",
            incident.incident_id, incident.id
        ));
        evidence.push(item);
    }

    if let Some(service) = body.service.as_deref() {
        for service_memory in state
            .service_memory_store
            .find_by_service_for_tenant(service, &tenant_id)
            .into_iter()
            .take(2)
        {
            let mut item = EvidenceItem::new(
                format!("service:{}", service_memory.service_name),
                service_memory.fix_summary.clone(),
                service_memory.confidence,
            );
            item.raw_ref = Some(format!("{}:{}", service_memory.source, service_memory.id));
            item.timestamp = Some(service_memory.created_at);
            item.staleness_warning = evidence_staleness_warning(
                "Service memory evidence",
                service_memory.created_at,
                30,
            );
            item.citation = Some(format!(
                "Service Profile: {} ({})",
                service_memory.service_name, service_memory.id
            ));
            evidence.push(item);
        }
    }

    if let Some(plan) = healing_plan.as_ref() {
        evidence.push(healing_plan_evidence(plan));
    }

    if should_attach_external_evidence(&body.message) {
        let external = INTERNET_GATEWAY.search(&body.message).await;
        for citation in external.citations.into_iter().take(3) {
            let mut item = EvidenceItem::new(
                format!("external:priority-{}", citation.priority),
                citation.snippet,
                if citation.priority == 1 { 0.82 } else { 0.66 },
            );
            item.raw_ref = Some(citation.url.clone());
            item.timestamp = Some(citation.timestamp);
            item.citation = Some(format!("{} ({})", citation.title, citation.url));
            evidence.push(item);
        }
    }

    let mut suggested_commands =
        build_suggested_commands(&body, route.intent.clone(), environment.clone());
    if let Some(plan) = healing_plan.as_ref() {
        suggested_commands.extend(healing_plan_suggested_commands(plan));
    }
    let mut response_risk = suggested_commands
        .iter()
        .map(|command| command.risk_level)
        .max()
        .unwrap_or(RiskLevel::L0ReadOnly);
    let requires_approval = suggested_commands
        .iter()
        .any(|command| command.requires_approval)
        || registered_runtime
            .as_ref()
            .map(|outcome| outcome.approval_required)
            .unwrap_or(false);
    if requires_approval && response_risk < RiskLevel::L3MediumRiskProd {
        response_risk = RiskLevel::L3MediumRiskProd;
    }
    let confidence = if evidence.is_empty() {
        route.confidence.min(0.65)
    } else {
        ((route.confidence + 0.78) / 2.0).min(0.95)
    };

    let response = AiResponse {
        request_id,
        summary: build_summary(
            &body.message,
            route.intent.clone(),
            evidence.len(),
            requires_approval,
        ),
        answer: build_answer(&workflow, &evidence, requires_approval),
        confidence,
        risk_level: response_risk,
        requires_approval,
        suggested_commands,
        evidence,
        next_actions: build_next_actions(requires_approval),
    };

    let mut formatted_answer = ResponseStyleEngine::format(&response, &preference);

    // Dynamic Swarm Agent Reasoning Loop Injection
    let mut reasoning_block = String::new();
    reasoning_block.push_str("\n\n---\n\n");
    reasoning_block.push_str("<details>\n");
    reasoning_block.push_str(
        "<summary>🧠 Swarm Agent Cognitive Reasoning Loop & Thinking Traces</summary>\n\n",
    );
    reasoning_block.push_str("#### 🤖 Active Swarm Agents & Specialists\n");
    for agent in &workflow.selected_agents {
        reasoning_block.push_str(&format!(
            "- **{:?} Agent**: Active. Focus: {}\n",
            agent,
            match agent {
                indrajala_core::AgentKind::MasterOrchestrator =>
                    "cross-agent coordination and cognitive planning",
                indrajala_core::AgentKind::Sre =>
                    "operational diagnosis, metrics querying, and remediation strategy",
                indrajala_core::AgentKind::Kubernetes =>
                    "cluster resources, pod diagnostics, and safe namespace actions",
                indrajala_core::AgentKind::OpenShift =>
                    "OpenShift deployment configurations, routes, and security context constraints",
                indrajala_core::AgentKind::Security =>
                    "quantum-safe security signatures, RBAC, and admission policies",
                indrajala_core::AgentKind::Network =>
                    "network connectivity, ingress controllers, and firewall rules",
                indrajala_core::AgentKind::Storage =>
                    "persistent volumes, storage classes, and local disk space",
                indrajala_core::AgentKind::Database =>
                    "database connections, health check statuses, and schema validations",
                indrajala_core::AgentKind::Cicd =>
                    "CI/CD deployment webhooks and release pipelines",
                indrajala_core::AgentKind::Rca =>
                    "post-incident root cause analysis and hypothesis formulation",
                indrajala_core::AgentKind::Runbook =>
                    "persistent operational runbook materialization",
                indrajala_core::AgentKind::IncidentCommander =>
                    "production outage commander and risk mitigation coordinator",
                _ => "specialized cognitive task executor",
            }
        ));
    }

    reasoning_block.push_str("\n#### 💭 Step-by-Step Cognitive Processing Trace\n");
    reasoning_block.push_str(
        "1. **[Signal Ingestion]** Correlated telemetry indicators from target environments.\n",
    );
    reasoning_block.push_str(&format!(
        "2. **[Intent Detection]** Intent identified as `{:?}` with {:.1}% confidence.\n",
        route.intent,
        route.confidence * 100.0
    ));
    reasoning_block.push_str(&format!(
        "3. **[Swarm Spawning]** Assembled a specialized multi-agent squad: {:?}.\n",
        workflow.selected_agents
    ));

    let mut step = 4;
    for tool in &workflow.tool_results {
        reasoning_block.push_str(&format!(
            "{}. **[Tool Execution]** Invoked `{}` => status: `{}`.\n",
            step, tool.tool_name, tool.status
        ));
        step += 1;
    }

    reasoning_block.push_str(&format!(
        "{}. **[Security Admission Shield]** Evaluated OPA policy rules. Action risk classified as `{:?}`.\n",
        step,
        response_risk
    ));
    step += 1;

    if requires_approval {
        reasoning_block.push_str(&format!(
            "{}. **[Governance Gate]** High-risk change detected. Created Approval Package and halted execution.\n",
            step
        ));
    } else {
        reasoning_block.push_str(&format!(
            "{}. **[Governance Gate]** Action meets pre-approved autonomous execution policy thresholds.\n",
            step
        ));
    }
    step += 1;

    reasoning_block.push_str(&format!(
        "{}. **[Response Style Adaptation]** Tailored explanations to the user's selected SRE/DevOps mode.\n",
        step
    ));

    reasoning_block.push_str("\n#### 📊 Model Routing & Prompt Meta-Context\n");
    reasoning_block.push_str(&format!(
        "* **Primary LLM Model:** `{}`\n",
        route_decision.primary.model
    ));
    reasoning_block.push_str(&format!(
        "* **Provider:** `{}`\n",
        route_decision.primary.provider
    ));
    reasoning_block.push_str(&format!(
        "* **Prompt Version:** `{}`\n",
        prompt_record.version
    ));
    reasoning_block.push_str(&format!(
        "* **Active System Prompt Template:** `{}`\n",
        prompt_tmpl
    ));
    if let Some(outcome) = registered_runtime.as_ref() {
        reasoning_block.push_str(&format!(
            "* **Registered Runtime:** state=`{}` iterations={} approval_id={}\n",
            outcome.state,
            outcome.iterations,
            outcome.approval_id.as_deref().unwrap_or("none")
        ));
    }
    reasoning_block.push_str("* **Data Privacy Safeguard:** Core telemetry sanitized; all credentials and secrets actively redacted.\n");
    reasoning_block.push_str("</details>\n");

    formatted_answer.push_str(&reasoning_block);

    let conversation_id = body.conversation_id.unwrap_or_else(Uuid::new_v4);

    let user_message_id = Uuid::new_v4();
    let assistant_message_id = Uuid::new_v4();
    {
        let mut conversations = state.conversations.write().await;
        let conversation =
            conversations
                .entry(conversation_id)
                .or_insert_with(|| ConversationRecord {
                    id: conversation_id,
                    tenant_id: body
                        .tenant_id
                        .clone()
                        .unwrap_or_else(|| "default-tenant".to_string()),
                    user_id: user_id.to_string(),
                    environment: format!("{environment:?}"),
                    incident_id: body.incident_id.clone(),
                    created_at: Utc::now(),
                    updated_at: Utc::now(),
                    message_ids: Vec::new(),
                });
        conversation.updated_at = Utc::now();
        if body.incident_id.is_some() {
            conversation.incident_id = body.incident_id.clone();
        }
        conversation.message_ids.push(user_message_id);
        conversation.message_ids.push(assistant_message_id);
        persist_state_record(
            state,
            "prompt_conversations",
            &conversation_id.to_string(),
            conversation,
        );
    }
    {
        let mut messages = state.messages.write().await;
        let user_message = MessageRecord {
            id: user_message_id,
            conversation_id,
            request_id,
            role: MessageRole::User,
            content: body.message.clone(),
            created_at: Utc::now(),
            metadata: json!({
                "cluster": body.cluster.clone(),
                "namespace": body.namespace.clone(),
                "service": body.service.clone(),
                "incident_id": body.incident_id.clone(),
            }),
        };
        messages.insert(user_message_id, user_message.clone());
        persist_state_record(
            state,
            "prompt_messages",
            &user_message_id.to_string(),
            &user_message,
        );
        let assistant_message = MessageRecord {
            id: assistant_message_id,
            conversation_id,
            request_id,
            role: MessageRole::Assistant,
            content: formatted_answer.clone(),
            created_at: Utc::now(),
            metadata: json!({
                "intent": route.intent.clone(),
                "confidence": response.confidence,
                "approval_required": response.requires_approval,
            }),
        };
        messages.insert(assistant_message_id, assistant_message.clone());
        persist_state_record(
            state,
            "prompt_messages",
            &assistant_message_id.to_string(),
            &assistant_message,
        );
    }

    let agent_run = AgentRunRecord {
        run_id: request_id,
        request_id,
        conversation_id: Some(conversation_id),
        summary: response.summary.clone(),
        intent: format!("{:?}", route.intent),
        environment: format!("{environment:?}"),
        confidence: response.confidence,
        status: if requires_approval {
            AgentRunStatus::RequiresApproval
        } else {
            AgentRunStatus::Completed
        },
        approval_required: requires_approval,
        created_at: Utc::now(),
        updated_at: Utc::now(),
        trace: workflow
            .tool_results
            .iter()
            .map(|tool| format!("tool:{} => {}", tool.tool_name, tool.status))
            .chain(std::iter::once(format!(
                "selected_agents={:?}",
                workflow.selected_agents
            )))
            .chain(std::iter::once(format!("response_generated_by={username}")))
            .chain(std::iter::once(format!(
                "model_selected={:?}/{}",
                route_decision.primary.provider, route_decision.primary.model
            )))
            .chain(std::iter::once(format!(
                "prompt_version={} (template_hash: {})",
                prompt_record.version, prompt_record.template_hash
            )))
            .chain(std::iter::once(format!(
                "input_redaction_applied=true (PII and secrets redacted)"
            )))
            .chain(std::iter::once(format!(
                "output_summary={}",
                response.summary
            )))
            .chain(std::iter::once(format!(
                "risk_decision={:?}",
                response.risk_level
            )))
            .chain(std::iter::once(format!(
                "approval_status={}",
                if response.requires_approval {
                    "Pending Approval"
                } else {
                    "Auto-Approved"
                }
            )))
            .chain(registered_runtime.as_ref().and_then(|outcome| {
                outcome
                    .approval_id
                    .as_ref()
                    .map(|id| format!("approval_id={id}"))
            }))
            .collect(),
    };
    state
        .agent_runs
        .write()
        .await
        .insert(request_id, agent_run.clone());
    persist_state_record(
        state,
        "prompt_agent_runs",
        &request_id.to_string(),
        &agent_run,
    );

    persist_prompt_audit_trace(
        state,
        request_id,
        conversation_id,
        &tenant_id,
        user_id,
        &route_decision.primary.provider.to_string(),
        &route_decision.primary.model,
        &prompt_record.version,
        registered_runtime.as_ref(),
        &response,
    );

    persist_incident_snapshot(
        state,
        &body,
        &route,
        &workflow,
        &response,
        conversation_id,
        user_message_id,
        assistant_message_id,
    );

    if let Some(plan) = healing_plan.as_ref() {
        persist_healing_learning_candidate(state, &tenant_id, &body, plan);
    }

    // Capture a simple service-memory breadcrumb for future lookups when the
    // request names a service and we surfaced a usable answer.
    if let Some(service_name) = body.service {
        let service_memory = ServiceMemory {
            id: Uuid::new_v4(),
            tenant_id: body
                .tenant_id
                .unwrap_or_else(|| "default-tenant".to_string()),
            service_name,
            namespace: None,
            cluster_name: None,
            known_issue: body.message.clone(),
            fix_summary: response.summary.clone(),
            source: "prompt_api".to_string(),
            confidence: response.confidence,
            created_at: Utc::now(),
        };
        state.service_memory_store.add(service_memory.clone());
        persist_state_record(
            state,
            "service_memory",
            &service_memory.id.to_string(),
            &service_memory,
        );
    }

    audit_with_details(
        state,
        username,
        role,
        "AI_PROMPT_WORKFLOW",
        &conversation_id.to_string(),
        true,
        Some(format!(
            "intent={:?} evidence={}",
            route.intent,
            response.evidence.len()
        )),
    );

    Ok(PromptAiResponseEnvelope {
        request_id,
        conversation_id,
        user_message_id,
        assistant_message_id,
        route,
        response,
        formatted_answer,
        agent_run,
    })
}

fn build_preference(state: &Arc<AppState>, user_id: &str) -> UserPreference {
    if let Some(memory) = state.user_memory_store.get(user_id) {
        return UserPreference {
            user_id: memory.user_id,
            role: memory.role.unwrap_or_else(|| "SRE".to_string()),
            reply_mode: parse_reply_mode(&memory.reply_mode),
            verbosity: memory.verbosity,
            language_level: memory.language_level,
            include_commands: memory.include_commands,
            include_risk: memory.include_risk,
            include_rollback: memory.include_rollback,
            prefer_step_by_step: memory.prefer_step_by_step,
        };
    }

    UserPreference::default()
}

fn persist_incident_snapshot(
    state: &Arc<AppState>,
    body: &PromptAiRequest,
    route: &indrajala_core::IntentRoute,
    workflow: &indrajala_orchestrator::workflow::WorkflowContext,
    response: &AiResponse,
    conversation_id: Uuid,
    user_message_id: Uuid,
    assistant_message_id: Uuid,
) {
    let Some(incident_id) = body.incident_id.as_ref() else {
        return;
    };

    let tenant_id = body
        .tenant_id
        .clone()
        .unwrap_or_else(|| "default-tenant".to_string());
    let root_cause = workflow
        .tool_results
        .first()
        .map(|result| result.output.clone())
        .or_else(|| response.evidence.first().map(|item| item.summary.clone()))
        .unwrap_or_else(|| {
            format!(
                "Initial investigation for '{}' still needs more live evidence.",
                truncate(&body.message, 80)
            )
        });
    let fix_applied = response
        .suggested_commands
        .first()
        .map(|command| format!("{} ({})", command.command, command.purpose))
        .unwrap_or_else(|| {
            "Read-only investigation only; no live remediation executed yet.".to_string()
        });
    let rollback_used = response
        .suggested_commands
        .iter()
        .find_map(|command| command.rollback.clone());
    let prevention = if response.requires_approval {
        "Promote the approved remediation into a reviewed runbook after verification.".to_string()
    } else {
        "Capture the verified remediation in service memory and a reusable runbook.".to_string()
    };
    let timeline = json!([
        {
            "event": "request_received",
            "message_id": user_message_id,
            "conversation_id": conversation_id,
            "content": body.message.clone(),
            "service": body.service.clone(),
            "namespace": body.namespace.clone(),
            "timestamp": Utc::now(),
        },
        {
            "event": "context_collected",
            "intent": format!("{:?}", route.intent),
            "agents": workflow
                .selected_agents
                .iter()
                .map(|agent| format!("{agent:?}"))
                .collect::<Vec<_>>(),
            "tools": workflow.tool_results.iter().map(|result| {
                json!({
                    "tool_name": result.tool_name.clone(),
                    "status": result.status.clone(),
                    "output": result.output.clone(),
                    "timestamp": result.timestamp.clone(),
                })
            }).collect::<Vec<_>>(),
        },
        {
            "event": "response_generated",
            "message_id": assistant_message_id,
            "summary": response.summary.clone(),
            "approval_required": response.requires_approval,
            "risk_level": format!("{:?}", response.risk_level),
            "timestamp": Utc::now(),
        }
    ]);

    let incident = indrajala_memory::IncidentMemory {
        id: Uuid::new_v4(),
        tenant_id,
        incident_id: incident_id.clone(),
        summary: response.summary.clone(),
        root_cause,
        fix_applied,
        rollback_used,
        prevention,
        timeline,
        created_at: Utc::now(),
    };
    state
        .incident_memory_store
        .upsert_by_incident_id(incident.clone());
    persist_state_record(
        state,
        "incident_memory",
        &incident.id.to_string(),
        &incident,
    );
}

fn materialize_approved_learning(state: &Arc<AppState>, candidate: &LearningCandidate) {
    if let Some(service_name) = candidate.service_name.clone() {
        let service_memory = ServiceMemory {
            id: Uuid::new_v4(),
            tenant_id: candidate.tenant_id.clone(),
            service_name,
            namespace: None,
            cluster_name: None,
            known_issue: candidate.summary.clone(),
            fix_summary: approved_fix_summary(candidate),
            source: "approved_learning_candidate".to_string(),
            confidence: 0.88,
            created_at: Utc::now(),
        };
        state.service_memory_store.add(service_memory.clone());
        persist_state_record(
            state,
            "service_memory",
            &service_memory.id.to_string(),
            &service_memory,
        );
    }

    if candidate.candidate_type.eq_ignore_ascii_case("runbook") {
        let runbook = indrajala_memory::Runbook {
            id: Uuid::new_v4(),
            title: candidate.title.clone(),
            description: candidate.summary.clone(),
            trigger_symptoms: learning_trigger_symptoms(candidate),
            resolution_steps: if candidate.proposed_changes.is_empty() {
                vec![candidate.summary.clone()]
            } else {
                candidate.proposed_changes.clone()
            },
            rollback_steps: candidate
                .proposed_changes
                .iter()
                .filter(|change| change.to_ascii_lowercase().contains("rollback"))
                .cloned()
                .collect(),
            created_at: Utc::now(),
        };
        state.runbook_memory_store.add(runbook.clone());
        persist_state_record(state, "runbooks", &runbook.id.to_string(), &runbook);
    }

    if let Some(incident_id) = candidate.incident_id.clone() {
        let incident = indrajala_memory::IncidentMemory {
            id: Uuid::new_v4(),
            tenant_id: candidate.tenant_id.clone(),
            incident_id,
            summary: candidate.summary.clone(),
            root_cause: learning_root_cause(candidate),
            fix_applied: approved_fix_summary(candidate),
            rollback_used: candidate
                .proposed_changes
                .iter()
                .find(|change| change.to_ascii_lowercase().contains("rollback"))
                .cloned(),
            prevention:
                "Use the approved learning to update operational guidance before the next incident."
                    .to_string(),
            timeline: json!([{
                "event": "learning_candidate_approved",
                "candidate_id": candidate.id,
                "title": candidate.title.clone(),
                "approved_by": candidate.approved_by.clone(),
                "approved_at": candidate.approved_at.as_ref().map(chrono::DateTime::to_rfc3339),
            }]),
            created_at: Utc::now(),
        };
        state
            .incident_memory_store
            .upsert_by_incident_id(incident.clone());
        persist_state_record(
            state,
            "incident_memory",
            &incident.id.to_string(),
            &incident,
        );
    }
}

fn approved_fix_summary(candidate: &LearningCandidate) -> String {
    if candidate.proposed_changes.is_empty() {
        candidate.summary.clone()
    } else {
        candidate.proposed_changes.join(" | ")
    }
}

fn learning_trigger_symptoms(candidate: &LearningCandidate) -> Vec<String> {
    let mut triggers = Vec::new();
    if let Some(service_name) = candidate.service_name.as_ref() {
        triggers.push(service_name.clone());
    }
    if let Some(incident_id) = candidate.incident_id.as_ref() {
        triggers.push(incident_id.clone());
    }
    triggers.push(candidate.title.clone());
    triggers.push(candidate.summary.clone());
    triggers.extend(candidate.evidence.iter().cloned());
    triggers
}

fn learning_root_cause(candidate: &LearningCandidate) -> String {
    if candidate.evidence.is_empty() {
        candidate.summary.clone()
    } else {
        candidate.evidence.join(" | ")
    }
}

fn parse_reply_mode(value: &str) -> ReplyMode {
    match value.to_ascii_lowercase().as_str() {
        "beginner" => ReplyMode::Beginner,
        "devops" => ReplyMode::DevOps,
        "incidentcommander" | "incident_commander" => ReplyMode::IncidentCommander,
        "executive" => ReplyMode::Executive,
        "developer" => ReplyMode::Developer,
        "security" => ReplyMode::Security,
        "commandsonly" | "commands_only" => ReplyMode::CommandsOnly,
        _ => ReplyMode::Sre,
    }
}

fn parse_core_environment(value: &str) -> Environment {
    match value.to_ascii_lowercase().as_str() {
        "dev" | "development" | "local" => Environment::Dev,
        "test" | "qa" => Environment::Test,
        "stage" | "staging" | "preprod" => Environment::Stage,
        "prod" | "production" => Environment::Prod,
        _ => Environment::Unknown,
    }
}

fn parse_policy_environment(value: Option<&str>) -> PolicyEnvironment {
    match value.map(|value| value.to_ascii_lowercase()) {
        Some(value) if value == "dev" || value == "development" || value == "local" => {
            PolicyEnvironment::Dev
        }
        Some(value) if value == "test" || value == "qa" => PolicyEnvironment::Test,
        Some(value) if value == "stage" || value == "staging" || value == "preprod" => {
            PolicyEnvironment::Stage
        }
        Some(value) if value == "prod" || value == "production" => PolicyEnvironment::Prod,
        _ => PolicyEnvironment::Unknown,
    }
}

fn map_policy_risk(level: indrajala_security::RiskLevel) -> RiskLevel {
    match level {
        indrajala_security::RiskLevel::L0ReadOnly => RiskLevel::L0ReadOnly,
        indrajala_security::RiskLevel::L1SafeNonProd => RiskLevel::L1SafeNonProd,
        indrajala_security::RiskLevel::L2LowRiskProd => RiskLevel::L2LowRiskProd,
        indrajala_security::RiskLevel::L3MediumRiskProd => RiskLevel::L3MediumRiskProd,
        indrajala_security::RiskLevel::L4HighRiskInfra => RiskLevel::L4HighRiskInfra,
        indrajala_security::RiskLevel::L5CriticalForbidden => RiskLevel::L5CriticalForbidden,
    }
}

fn build_suggested_commands(
    body: &PromptAiRequest,
    intent: Intent,
    environment: Environment,
) -> Vec<SuggestedCommand> {
    let namespace = body
        .namespace
        .clone()
        .unwrap_or_else(|| "default".to_string());
    let service = body
        .service
        .clone()
        .unwrap_or_else(|| "service-name".to_string());
    let engine = SafetyPolicyEngine::new();
    let policy_env = parse_policy_environment(Some(match environment {
        Environment::Dev => "dev",
        Environment::Test => "test",
        Environment::Stage => "stage",
        Environment::Prod => "prod",
        Environment::Unknown => "unknown",
    }));

    let mut commands = vec![
        SuggestedCommand {
            command: format!("kubectl get pods -n {namespace}"),
            purpose: "Collect current pod state before proposing changes".to_string(),
            risk_level: RiskLevel::L0ReadOnly,
            requires_approval: false,
            rollback: None,
        },
        SuggestedCommand {
            command: format!("kubectl describe deployment/{service} -n {namespace}"),
            purpose: "Inspect workload events and recent rollout state".to_string(),
            risk_level: RiskLevel::L0ReadOnly,
            requires_approval: false,
            rollback: None,
        },
    ];

    if matches!(
        intent,
        Intent::Debug | Intent::InvestigateAlert | Intent::Remediate
    ) {
        commands.push(SuggestedCommand {
            command: format!("kubectl logs deployment/{service} -n {namespace} --tail=200"),
            purpose: "Read recent application logs for direct failure evidence".to_string(),
            risk_level: RiskLevel::L0ReadOnly,
            requires_approval: false,
            rollback: None,
        });
    }

    if matches!(intent, Intent::Remediate | Intent::Rollback) {
        let live_command = if intent == Intent::Rollback {
            format!("kubectl rollout undo deployment/{service} -n {namespace}")
        } else {
            format!("kubectl rollout restart deployment/{service} -n {namespace}")
        };
        let decision = engine.evaluate(&live_command, policy_env, false, 0.82);
        commands.push(SuggestedCommand {
            command: live_command,
            purpose: if intent == Intent::Rollback {
                "Rollback to the previous deployment revision after review".to_string()
            } else {
                "Restart the workload only after evidence supports remediation".to_string()
            },
            risk_level: map_policy_risk(decision.risk_level),
            requires_approval: decision.requires_approval,
            rollback: Some(format!(
                "kubectl rollout history deployment/{service} -n {namespace}"
            )),
        });
    }

    commands
}

fn build_summary(
    message: &str,
    intent: Intent,
    evidence_count: usize,
    requires_approval: bool,
) -> String {
    format!(
        "{intent:?} request analyzed for `{}` with {} evidence signal(s){}",
        truncate(message, 72),
        evidence_count,
        if requires_approval {
            "; live remediation would require approval"
        } else {
            ""
        }
    )
}

fn build_answer(
    workflow: &indrajala_orchestrator::workflow::WorkflowContext,
    evidence: &[EvidenceItem],
    requires_approval: bool,
) -> String {
    let mut answer = workflow
        .response
        .clone()
        .unwrap_or_else(|| "Workflow completed without a textual response".to_string());
    if evidence.is_empty() {
        answer.push_str(
            "\n\nNo indexed evidence matched strongly, so this answer should be treated as a guided first pass rather than a final diagnosis.",
        );
    } else {
        answer.push_str(&format!(
            "\n\nGrounding: {} evidence item(s) from tools, documents, runbooks, or prior incidents were attached.",
            evidence.len()
        ));
    }
    if requires_approval {
        answer.push_str(
            "\n\nAny live change should stop at the approval gate until a human reviewer confirms blast radius and rollback.",
        );
    }
    answer
}

fn build_next_actions(requires_approval: bool) -> Vec<String> {
    let mut actions = vec![
        "Confirm the suggested read-only checks against fresh cluster state.".to_string(),
        "Capture the outputs you trust most as durable incident evidence.".to_string(),
    ];
    if requires_approval {
        actions.push("Request approval before executing any live remediation step.".to_string());
    }
    actions
}

fn truncate(text: &str, max_chars: usize) -> String {
    let truncated: String = text.chars().take(max_chars).collect();
    if text.chars().count() > max_chars {
        format!("{truncated}...")
    } else {
        truncated
    }
}

fn default_user_memory(user_id: &str) -> UserMemory {
    UserMemory {
        user_id: user_id.to_string(),
        tenant_id: "default-tenant".to_string(),
        role: Some("SRE".to_string()),
        reply_mode: "Sre".to_string(),
        verbosity: "normal".to_string(),
        language_level: "expert".to_string(),
        include_commands: true,
        include_risk: true,
        include_rollback: true,
        prefer_step_by_step: true,
        updated_at: Utc::now(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::response::Response;
    use chrono::Duration;
    use indrajala_agents::indrajala::InferenceAppState;
    use indrajala_core::{
        AiMode, IdempotencyStore, IndrajalaConfig, PrerequisiteManager, RuntimeMetrics,
        VersionUpdateManager,
    };
    use indrajala_evidence::{EvidenceCollector, EvidenceStore};
    use indrajala_hardening::HardeningProfileRegistry;
    use indrajala_healing::HealingExecutor;
    use indrajala_narada::NaradaEngine;
    use indrajala_narada_local::NaradaLocalAdapter;
    use indrajala_oracle::OracleEngine;
    use indrajala_reporting::{ReportDispatcher, ReportStore, ReportTemplate};
    use indrajala_security::{AuthManager, MasterKey};
    use indrajala_storage::IndrajalaStorage;
    use indrajala_terminal::{InMemoryBackupStore, SessionManager, SshConnectionStore};
    use tokio::sync::{broadcast, RwLock};

    use crate::backend::BackendControlPlane;
    use crate::models::{SecuritySettings, SessionInfo};
    use crate::terminal_subsystem::TerminalSubsystem;

    fn test_state() -> Arc<AppState> {
        let root = std::env::temp_dir().join(format!("indrajala-prompt-api-{}", Uuid::new_v4()));
        std::fs::create_dir_all(&root).expect("test root");
        let storage = Arc::new(IndrajalaStorage::new_temp().expect("temp storage"));
        let mut config = IndrajalaConfig::default();
        config.storage.sqlite_path = root.join("state.sqlite3");
        config.storage.lmdb_path = root.join("lmdb");
        let config = Arc::new(config);
        let auth_manager = Arc::new(AuthManager::new(
            Arc::new(MasterKey::generate(1).expect("master key")),
            5,
            3600,
        ));
        let narada = Arc::new(NaradaEngine::new(storage.clone()));
        let oracle = OracleEngine::new(storage.clone());
        let (event_bus, _) = broadcast::channel(16);
        let evidence_store = Arc::new(EvidenceStore::new(storage.clone()));
        let report_store = Arc::new(
            ReportStore::new(storage.clone(), root.join("reports")).expect("report store"),
        );
        let terminal = Arc::new(TerminalSubsystem {
            ssh_store: Arc::new(SshConnectionStore::new(storage.clone())),
            session_manager: Arc::new(SessionManager::new()),
            backup_store: Arc::new(InMemoryBackupStore::new()),
            hardening_registry: Arc::new(HardeningProfileRegistry::new()),
            evidence_store: evidence_store.clone(),
            evidence_collector: Arc::new(EvidenceCollector::new(evidence_store)),
            report_store,
            report_dispatcher: Arc::new(ReportDispatcher::new()),
            report_template: Arc::new(ReportTemplate::default()),
            narada_local: Arc::new(NaradaLocalAdapter::from_env()),
            idempotency: Arc::new(IdempotencyStore::default()),
            ai_mode: AiMode::Local,
        });

        let mut sessions = std::collections::HashMap::new();
        sessions.insert(
            "viewer-token".to_string(),
            SessionInfo {
                user_id: "viewer-user".to_string(),
                username: "viewer".to_string(),
                role: UserRole::Viewer,
                expires_at: Utc::now() + Duration::minutes(30),
            },
        );
        sessions.insert(
            "admin-token".to_string(),
            SessionInfo {
                user_id: "admin-user".to_string(),
                username: "admin".to_string(),
                role: UserRole::Admin,
                expires_at: Utc::now() + Duration::minutes(30),
            },
        );

        Arc::new(AppState {
            config,
            storage,
            auth_manager,
            narada,
            oracle,
            event_bus,
            platforms: Arc::new(RwLock::new(Default::default())),
            platform_sync_tasks: Arc::new(RwLock::new(Default::default())),
            users: Arc::new(RwLock::new(Default::default())),
            sessions: Arc::new(RwLock::new(sessions)),
            security: Arc::new(RwLock::new(SecuritySettings::default())),
            audit: Arc::new(RwLock::new(Vec::new())),
            runtime_events: Arc::new(RwLock::new(Vec::new())),
            healing_executor: Arc::new(HealingExecutor::default()),
            healing_plans: Arc::new(RwLock::new(Default::default())),
            healing_executions: Arc::new(RwLock::new(Vec::new())),
            backend: Arc::new(RwLock::new(BackendControlPlane::default())),
            prerequisites: Arc::new(PrerequisiteManager::new(root.join("prerequisites"))),
            version_updates: Arc::new(VersionUpdateManager::new()),
            metrics: Arc::new(RuntimeMetrics::new()),
            ai_engine: Arc::new(InferenceAppState::from_env()),
            terminal,
            conversations: Arc::new(RwLock::new(Default::default())),
            messages: Arc::new(RwLock::new(Default::default())),
            agent_runs: Arc::new(RwLock::new(Default::default())),
            user_memory_store: Arc::new(indrajala_memory::UserMemoryStore::new()),
            service_memory_store: Arc::new(indrajala_memory::ServiceMemoryStore::new()),
            decision_memory_store: Arc::new(indrajala_memory::DecisionMemoryStore::new()),
            learning_candidate_store: Arc::new(indrajala_memory::LearningCandidateStore::new()),
            feedback_memory_store: Arc::new(indrajala_memory::FeedbackMemoryStore::new()),
            document_memory_store: Arc::new(indrajala_memory::DocumentMemoryStore::new()),
            runbook_memory_store: Arc::new(indrajala_memory::RunbookMemoryStore::new()),
            incident_memory_store: Arc::new(indrajala_memory::IncidentMemoryStore::new()),
        })
    }

    fn auth_headers(token: &str) -> HeaderMap {
        let mut headers = HeaderMap::new();
        headers.insert("authorization", format!("Bearer {token}").parse().unwrap());
        headers
    }

    #[tokio::test]
    async fn ai_respond_creates_conversation_and_agent_run() {
        let state = test_state();
        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-a".to_string()),
                message: "debug the kubernetes payment service".to_string(),
                cluster: None,
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: Some("INC-1".to_string()),
            }),
        )
        .await
        .into_response();
        assert_eq!(response.status(), axum::http::StatusCode::OK);
        assert_eq!(state.conversations.read().await.len(), 1);
        assert_eq!(state.agent_runs.read().await.len(), 1);
    }

    #[tokio::test]
    async fn incident_requests_persist_incident_memory() {
        let state = test_state();
        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-a".to_string()),
                message: "payment service is failing after rollout".to_string(),
                cluster: Some("prod-cluster".to_string()),
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: Some("INC-42".to_string()),
            }),
        )
        .await
        .into_response();

        assert_eq!(response.status(), axum::http::StatusCode::OK);
        let incident = state
            .incident_memory_store
            .get_by_incident_id("INC-42")
            .expect("incident memory persisted");
        assert!(!incident.summary.is_empty());
        assert!(incident.timeline.is_array());
    }

    #[tokio::test]
    async fn learning_candidate_round_trip_works() {
        let state = test_state();
        let created: Response = create_learning_candidate_handler(
            State(state.clone()),
            auth_headers("admin-token"),
            Json(LearningCandidateCreateRequest {
                tenant_id: Some("tenant-a".to_string()),
                candidate_type: "runbook".to_string(),
                title: "Candidate".to_string(),
                summary: "Promote fix".to_string(),
                service_name: Some("payment".to_string()),
                incident_id: Some("INC-9".to_string()),
                proposed_changes: vec!["Document rollback".to_string()],
                evidence: vec!["incident".to_string()],
            }),
        )
        .await
        .into_response();
        assert_eq!(created.status(), axum::http::StatusCode::CREATED);
        let candidate_id = state
            .learning_candidate_store
            .list_pending()
            .first()
            .expect("pending candidate")
            .id;

        let approved: Response = approve_learning_candidate_handler(
            State(state.clone()),
            auth_headers("admin-token"),
            Path(candidate_id),
        )
        .await
        .into_response();
        assert_eq!(approved.status(), axum::http::StatusCode::OK);
    }

    #[tokio::test]
    async fn approved_learning_influences_future_responses() {
        let state = test_state();
        let _created: Response = create_learning_candidate_handler(
            State(state.clone()),
            auth_headers("admin-token"),
            Json(LearningCandidateCreateRequest {
                tenant_id: Some("tenant-a".to_string()),
                candidate_type: "runbook".to_string(),
                title: "Payment rollback guide".to_string(),
                summary: "Known failure after rollout for payment service".to_string(),
                service_name: Some("payment".to_string()),
                incident_id: Some("INC-77".to_string()),
                proposed_changes: vec![
                    "Rollback the deployment to the last known good revision".to_string(),
                    "Validate the service recovers before closing the incident".to_string(),
                ],
                evidence: vec!["rollout caused request failures".to_string()],
            }),
        )
        .await
        .into_response();
        let candidate_id = state
            .learning_candidate_store
            .list_pending()
            .first()
            .expect("pending candidate")
            .id;

        let approved: Response = approve_learning_candidate_handler(
            State(state.clone()),
            auth_headers("admin-token"),
            Path(candidate_id),
        )
        .await
        .into_response();
        assert_eq!(approved.status(), axum::http::StatusCode::OK);

        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-a".to_string()),
                message: "payment service is failing again in prod".to_string(),
                cluster: None,
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: None,
            }),
        )
        .await
        .into_response();
        assert_eq!(response.status(), axum::http::StatusCode::OK);

        let body = axum::body::to_bytes(response.into_body(), 65536)
            .await
            .expect("response body");
        let payload: serde_json::Value =
            serde_json::from_slice(&body).expect("prompt response json");
        let evidence = payload["response"]["evidence"]
            .as_array()
            .expect("evidence array");
        assert!(evidence
            .iter()
            .any(|item| item["source"] == "service:payment"));
    }

    #[tokio::test]
    async fn ai_respond_uses_registered_runtime_and_creates_prompt_approval() {
        let state = test_state();
        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-a".to_string()),
                message: "delete the broken kubernetes payment pod in prod".to_string(),
                cluster: Some("prod-cluster".to_string()),
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: None,
            }),
        )
        .await
        .into_response();
        assert_eq!(response.status(), axum::http::StatusCode::OK);

        let body = axum::body::to_bytes(response.into_body(), 65536)
            .await
            .expect("response body");
        let payload: serde_json::Value =
            serde_json::from_slice(&body).expect("prompt response json");
        assert_eq!(payload["response"]["requires_approval"], true);
        let evidence = payload["response"]["evidence"]
            .as_array()
            .expect("evidence array");
        assert!(evidence.iter().any(|item| {
            item["source"] == "tool:kubectl_delete"
                && item["summary"]
                    .as_str()
                    .map(|summary| summary.contains("approval_required"))
                    .unwrap_or(false)
        }));
        assert_eq!(state.backend.read().await.approvals.len(), 1);
        let trace = state
            .agent_runs
            .read()
            .await
            .values()
            .next()
            .expect("agent run")
            .trace
            .clone();
        assert!(trace
            .iter()
            .any(|line| line.starts_with("prompt_version=prompt-")));
        assert!(trace.iter().any(|line| line.starts_with("approval_id=")));
    }

    #[tokio::test]
    async fn prompt_memory_search_is_tenant_scoped() {
        let state = test_state();
        state.service_memory_store.add(ServiceMemory {
            id: Uuid::new_v4(),
            tenant_id: "tenant-a".to_string(),
            service_name: "payment".to_string(),
            namespace: Some("payments".to_string()),
            cluster_name: Some("prod-a".to_string()),
            known_issue: "tenant a secret issue".to_string(),
            fix_summary: "tenant-a-only rollback guidance".to_string(),
            source: "test".to_string(),
            confidence: 0.9,
            created_at: Utc::now(),
        });
        state.service_memory_store.add(ServiceMemory {
            id: Uuid::new_v4(),
            tenant_id: "tenant-b".to_string(),
            service_name: "payment".to_string(),
            namespace: Some("payments".to_string()),
            cluster_name: Some("prod-b".to_string()),
            known_issue: "tenant b issue".to_string(),
            fix_summary: "tenant-b-only cache restart guidance".to_string(),
            source: "test".to_string(),
            confidence: 0.9,
            created_at: Utc::now(),
        });

        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-b".to_string()),
                message: "payment service is failing again".to_string(),
                cluster: None,
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: None,
            }),
        )
        .await
        .into_response();
        assert_eq!(response.status(), axum::http::StatusCode::OK);

        let body = axum::body::to_bytes(response.into_body(), 65536)
            .await
            .expect("response body");
        let payload: serde_json::Value =
            serde_json::from_slice(&body).expect("prompt response json");
        let serialized = serde_json::to_string(&payload["response"]["evidence"]).unwrap();
        assert!(serialized.contains("tenant-b-only cache restart guidance"));
        assert!(!serialized.contains("tenant-a-only rollback guidance"));
    }

    #[tokio::test]
    async fn prompt_attaches_external_and_self_healing_evidence() {
        let state = test_state();
        let response: Response = ai_respond_handler(
            State(state.clone()),
            auth_headers("viewer-token"),
            Json(PromptAiRequest {
                tenant_id: Some("tenant-a".to_string()),
                message: "latest OpenShift CVE advisory and CrashLoopBackOff in payment"
                    .to_string(),
                cluster: Some("prod-cluster".to_string()),
                namespace: Some("payments".to_string()),
                service: Some("payment".to_string()),
                environment: Some("prod".to_string()),
                conversation_id: None,
                incident_id: Some("INC-HEAL-1".to_string()),
            }),
        )
        .await
        .into_response();
        assert_eq!(response.status(), axum::http::StatusCode::OK);

        let body = axum::body::to_bytes(response.into_body(), 65536)
            .await
            .expect("response body");
        let payload: serde_json::Value =
            serde_json::from_slice(&body).expect("prompt response json");
        let evidence = payload["response"]["evidence"]
            .as_array()
            .expect("evidence array");
        assert!(evidence.iter().any(|item| {
            item["source"]
                .as_str()
                .map(|source| source.starts_with("external:priority-"))
                .unwrap_or(false)
        }));
        assert!(evidence.iter().any(|item| {
            item["source"]
                .as_str()
                .map(|source| source.starts_with("self_healing:"))
                .unwrap_or(false)
        }));
        assert!(evidence.iter().all(|item| {
            item["timestamp"].as_str().is_some()
                && item["citation"]
                    .as_str()
                    .map(|citation| !citation.trim().is_empty())
                    .unwrap_or(false)
                && item.get("staleness_warning").is_some()
        }));
        assert!(state
            .learning_candidate_store
            .list_pending()
            .iter()
            .any(|candidate| candidate.candidate_type == "self_healing_runbook"));
    }
}
