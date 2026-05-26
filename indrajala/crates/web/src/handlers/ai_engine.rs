use axum::{
    extract::{Path, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use indrajala_agents::consciousness::{
    ConsciousnessLoop, ConsciousnessRunRequest, MorningBriefRequest,
};
use indrajala_agents::indrajala::models::{
    ModelOverrides, PlatformModelOverride, PlatformUpdateRequest, ProviderKeyRequest,
    ProviderTestRequest, RunRequest,
};
use indrajala_agents::megatron::{
    ActiveDefenseCore, AdaptiveThoughtGraph, BrowserIntelligenceCore, BrowserIntelligenceRequest,
    ConstitutionalAction, ConstitutionalSecurityCore, DefenseEvent, FederatedLearningCore,
    FederatedRoundRequest, FormalVerificationRequest, FormalVerifier, GovernanceCore,
    GovernanceReportRequest, MegatronIntegration, NeuroSymbolicEngine, SelfImprovementEngine,
    SelfImprovementRequest, StabilizationEngine, StabilizationRequest, SymbolicSolveRequest,
    ThoughtGraphRequest,
};
use indrajala_agents::protocol::{
    build_a2a_envelope, A2AEnvelopeRequest, McpBridge, McpJsonRpcRequest,
};
use indrajala_agents::react::{HttpSidecarClient, ReactAgent, ReactRunRequest};
use indrajala_agents::reasoning::{MetaReasoningEngine, ReasoningRunRequest};
use indrajala_agents::research::{ResearchPipeline, ResearchRunRequest};
use indrajala_agents::self_healing::{
    DashboardPatchRequest, EngineModificationRequest, SelfHealingEngine, SelfHealthRequest,
    SreAnomaly,
};
use indrajala_agents::society::{MultiAgentOrchestrator, SocietyRunRequest};
use indrajala_agents::training::{
    PromptOptimizationRequest, TrainingCurationRequest, TrainingPipeline,
};
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;

use crate::models::{audit, persist_state_record, require_role, AppState, UserRole};

#[derive(Debug, Deserialize)]
pub(crate) struct NeuralReactRequest {
    query: String,
    namespace: String,
    #[serde(default)]
    model: Option<String>,
    #[serde(default)]
    approved: bool,
    #[serde(default)]
    max_iterations: Option<usize>,
    #[serde(default)]
    use_persistent_memory: Option<bool>,
}

pub(crate) async fn get_config_handler(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(state.ai_engine.gui_config().await).into_response()
}

pub(crate) async fn update_models_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ModelOverrides>,
) -> impl IntoResponse {
    Json(state.ai_engine.update_model_overrides(body).await).into_response()
}

pub(crate) async fn update_platform_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PlatformUpdateRequest>,
) -> impl IntoResponse {
    match state.ai_engine.set_platform(&body.active).await {
        Ok(response) => Json(response).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn set_platform_model_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PlatformModelOverride>,
) -> impl IntoResponse {
    match state.ai_engine.set_platform_model_override(body).await {
        Ok(config) => Json(config).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn provider_statuses_handler(
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    Json(state.ai_engine.provider_statuses().await).into_response()
}

pub(crate) async fn set_provider_key_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(provider): Path<String>,
    Json(body): Json<ProviderKeyRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match state.ai_engine.set_provider_key(&provider, body).await {
        Ok(response) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "SET_CONNECTED_AI_PROVIDER_KEY",
                &provider,
                true,
            );
            Json(response).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn test_provider_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(provider): Path<String>,
    Json(body): Json<ProviderTestRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match state.ai_engine.test_provider(&provider, body).await {
        Ok(response) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "TEST_CONNECTED_AI_PROVIDER",
                &provider,
                true,
            );
            Json(response).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn run_pipeline_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<RunRequest>,
) -> impl IntoResponse {
    match state.ai_engine.submit_run(body).await {
        Ok(response) => (StatusCode::ACCEPTED, Json(response)).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn run_status_handler(
    State(state): State<Arc<AppState>>,
    Path(job_id): Path<String>,
) -> impl IntoResponse {
    match state.ai_engine.job_status(&job_id) {
        Some(status) => Json(status).into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "job not found" })),
        )
            .into_response(),
    }
}

pub(crate) async fn engines_status_handler(
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    Json(state.ai_engine.engines_status().await).into_response()
}

pub(crate) async fn run_neural_react_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<NeuralReactRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut request = ReactRunRequest::new(body.query, body.namespace);
    if let Some(model) = body.model.filter(|value| !value.trim().is_empty()) {
        request.model = model;
    }
    request.approved = body.approved;
    if let Some(max_iterations) = body.max_iterations {
        request.max_iterations = max_iterations;
    }
    if let Some(use_persistent_memory) = body.use_persistent_memory {
        request.use_persistent_memory = use_persistent_memory;
    }

    let agent = ReactAgent::phase2_default(HttpSidecarClient::from_env());
    match agent.run(request).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_REACT_PHASE1",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn run_neural_reason_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ReasoningRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let engine = MetaReasoningEngine::phase3_default(HttpSidecarClient::from_env());
    match engine.run(body).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_REASONING_PHASE3",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn run_neural_society_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SocietyRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let orchestrator = MultiAgentOrchestrator::phase4_default(HttpSidecarClient::from_env());
    let query_str = body.query.clone();
    match orchestrator.run(body).await {
        Ok(mut result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_SOCIETY_PHASE4",
                "neural-engine",
                true,
            );

            // Style adaptation logic: read user preference memory if present
            if let Some(m) = state.user_memory_store.get(&session.user_id) {
                let preference = indrajala_core::ops_models::UserPreference {
                    user_id: m.user_id,
                    role: m.role.unwrap_or_else(|| "SRE".to_string()),
                    reply_mode: match m.reply_mode.as_str() {
                        "Beginner" | "beginner" => indrajala_core::ops_models::ReplyMode::Beginner,
                        "DevOps" | "devops" => indrajala_core::ops_models::ReplyMode::DevOps,
                        "Sre" | "sre" => indrajala_core::ops_models::ReplyMode::Sre,
                        "IncidentCommander" | "incidentcommander" => {
                            indrajala_core::ops_models::ReplyMode::IncidentCommander
                        }
                        "Executive" | "executive" => {
                            indrajala_core::ops_models::ReplyMode::Executive
                        }
                        "Developer" | "developer" => {
                            indrajala_core::ops_models::ReplyMode::Developer
                        }
                        "Security" | "security" => indrajala_core::ops_models::ReplyMode::Security,
                        "CommandsOnly" | "commandsonly" => {
                            indrajala_core::ops_models::ReplyMode::CommandsOnly
                        }
                        _ => indrajala_core::ops_models::ReplyMode::Sre,
                    },
                    verbosity: m.verbosity,
                    language_level: m.language_level,
                    include_commands: m.include_commands,
                    include_risk: m.include_risk,
                    include_rollback: m.include_rollback,
                    prefer_step_by_step: m.prefer_step_by_step,
                };
                let dummy_resp = indrajala_core::ops_models::AiResponse {
                    request_id: uuid::Uuid::new_v4(),
                    summary: format!("Neural society run for query: {}", query_str),
                    answer: result.final_answer.clone(),
                    confidence: result.debate.as_ref().map(|d| d.confidence).unwrap_or(0.85),
                    risk_level: indrajala_core::ops_models::RiskLevel::L0ReadOnly,
                    requires_approval: result.blocked,
                    suggested_commands: vec![],
                    evidence: vec![],
                    next_actions: vec![],
                };
                let adapted_answer =
                    indrajala_core::ResponseStyleEngine::format(&dummy_resp, &preference);
                result.final_answer = adapted_answer;
            }

            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn run_neural_self_heal_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SelfHealthRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let engine = SelfHealingEngine::new();
    match engine.run_health_check(body).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_SELF_HEALING_PHASE5",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn post_k8s_remediation_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SreAnomaly>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let engine = SelfHealingEngine::new();
    let plan = engine.plan_k8s_remediation(body);

    audit(
        &state,
        &session.username,
        &session.role,
        "PLAN_K8S_REMEDIATION_PHASE6",
        &format!("anomaly:{}", plan.target_anomaly.anomaly_id),
        true,
    );

    (StatusCode::OK, Json(plan)).into_response()
}

pub(crate) async fn review_dashboard_patch_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<DashboardPatchRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let engine = SelfHealingEngine::new();
    match engine.review_dashboard_patch(body) {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "REVIEW_NEURAL_DASHBOARD_PATCH_PHASE5",
                "neural-engine",
                result.accepted,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn review_engine_modification_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<EngineModificationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let engine = SelfHealingEngine::new();
    let result = engine.review_engine_modification(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "REVIEW_NEURAL_ENGINE_SELF_MODIFICATION_PHASE5",
        "neural-engine",
        result.accepted,
    );
    Json(result).into_response()
}

pub(crate) async fn run_neural_research_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ResearchRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let pipeline = ResearchPipeline::from_env();
    match pipeline.run(body).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_RESEARCH_PHASE6",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn curate_neural_training_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<TrainingCurationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let pipeline = TrainingPipeline::from_env();
    match pipeline.curate(body).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "CURATE_NEURAL_TRAINING_PHASE7",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn optimize_neural_prompt_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PromptOptimizationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let pipeline = TrainingPipeline::from_env();
    match pipeline.optimize_prompt(body).await {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "OPTIMIZE_NEURAL_PROMPT_PHASE7",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn neural_mcp_manifest_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    audit(
        &state,
        &session.username,
        &session.role,
        "READ_NEURAL_MCP_MANIFEST_PHASE8",
        "neural-engine",
        true,
    );
    Json(McpBridge::new().manifest()).into_response()
}

pub(crate) async fn neural_mcp_rpc_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<McpJsonRpcRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = McpBridge::new().handle_json_rpc(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "RUN_NEURAL_MCP_RPC_PHASE8",
        "neural-engine",
        result.error.is_none(),
    );
    Json(result).into_response()
}

pub(crate) async fn neural_a2a_envelope_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<A2AEnvelopeRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match build_a2a_envelope(body) {
        Ok(envelope) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "BUILD_NEURAL_A2A_ENVELOPE_PHASE8",
                "neural-engine",
                true,
            );
            Json(envelope).into_response()
        }
        Err(error) => (StatusCode::BAD_REQUEST, Json(json!({ "error": error }))).into_response(),
    }
}

pub(crate) async fn neural_a2a_agent_card_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    audit(
        &state,
        &session.username,
        &session.role,
        "READ_NEURAL_A2A_AGENT_CARD_PHASE8",
        "neural-engine",
        true,
    );
    Json(McpBridge::new().a2a_agent_card("/")).into_response()
}

pub(crate) async fn neural_consciousness_event_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ConsciousnessRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match ConsciousnessLoop::default().run_once(body) {
        Ok(result) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "RUN_NEURAL_CONSCIOUSNESS_EVENT_PHASE9",
                "neural-engine",
                true,
            );
            Json(result).into_response()
        }
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn neural_morning_brief_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<MorningBriefRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = ConsciousnessLoop::default().morning_brief(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "BUILD_NEURAL_MORNING_BRIEF_PHASE9",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_verify_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<FormalVerificationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = FormalVerifier::verify(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_FORMAL_VERIFY_STEP7",
        "neural-engine",
        result.verified,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_symbolic_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SymbolicSolveRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = NeuroSymbolicEngine::solve(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_NEURO_SYMBOLIC_STEP8",
        "neural-engine",
        result.satisfiable,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_thought_graph_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ThoughtGraphRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = AdaptiveThoughtGraph::run(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_AGOT_STEP9",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_self_improvement_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SelfImprovementRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = SelfImprovementEngine::evaluate(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_SELF_IMPROVEMENT_SGM_STEP11",
        "neural-engine",
        result.accepted_for_pr,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_security_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ConstitutionalAction>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = ConstitutionalSecurityCore::evaluate(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_CONSTITUTIONAL_SECURITY_STEP12",
        "neural-engine",
        result.allowed,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_stabilize_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<StabilizationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = StabilizationEngine::recover(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_SELF_STABILIZATION_STEP13",
        "neural-engine",
        result.stable,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_federated_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<FederatedRoundRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = FederatedLearningCore::aggregate(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_FEDERATED_DP_STEP14",
        "neural-engine",
        result.privacy_budget_ok,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_defense_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<DefenseEvent>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = ActiveDefenseCore::respond(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_ACTIVE_DEFENSE_STEP16",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_browser_intelligence_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<BrowserIntelligenceRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = BrowserIntelligenceCore::plan(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_BROWSER_INTELLIGENCE_STEP17",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_governance_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<GovernanceReportRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = GovernanceCore::report(body);
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_GOVERNANCE_BENCHMARK_STEP19",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

pub(crate) async fn megatron_integration_status_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let result = MegatronIntegration::status();
    audit(
        &state,
        &session.username,
        &session.role,
        "MEGATRON_INTEGRATION_STATUS_STEP20",
        "neural-engine",
        true,
    );
    Json(result).into_response()
}

#[derive(Debug, Deserialize)]
pub(crate) struct PreferenceUpdateRequest {
    pub role: String,
    pub reply_mode: String,
    pub verbosity: String,
    pub language_level: String,
    pub include_commands: bool,
    pub include_risk: bool,
    pub include_rollback: bool,
    pub prefer_step_by_step: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct FeedbackSubmitRequest {
    pub request_id: uuid::Uuid,
    pub score: u8,
    pub comments: Option<String>,
    pub preferred_style_adjustment: Option<String>,
}

pub(crate) async fn get_user_preferences_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let user_id = session.user_id.clone();
    let memory = state.user_memory_store.get(&user_id);

    let pref = match memory {
        Some(m) => {
            json!({
                "user_id": m.user_id,
                "role": m.role.unwrap_or_else(|| "SRE".to_string()),
                "reply_mode": m.reply_mode,
                "verbosity": m.verbosity,
                "language_level": m.language_level,
                "include_commands": m.include_commands,
                "include_risk": m.include_risk,
                "include_rollback": m.include_rollback,
                "prefer_step_by_step": m.prefer_step_by_step,
            })
        }
        None => {
            json!({
                "user_id": user_id,
                "role": "SRE",
                "reply_mode": "Sre",
                "verbosity": "normal",
                "language_level": "expert",
                "include_commands": true,
                "include_risk": true,
                "include_rollback": true,
                "prefer_step_by_step": true,
            })
        }
    };

    Json(pref).into_response()
}

pub(crate) async fn post_user_preferences_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PreferenceUpdateRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let memory = indrajala_memory::UserMemory {
        user_id: session.user_id.clone(),
        tenant_id: "default-tenant".to_string(),
        role: Some(body.role),
        reply_mode: body.reply_mode,
        verbosity: body.verbosity,
        language_level: body.language_level,
        include_commands: body.include_commands,
        include_risk: body.include_risk,
        include_rollback: body.include_rollback,
        prefer_step_by_step: body.prefer_step_by_step,
        updated_at: chrono::Utc::now(),
    };

    state.user_memory_store.save(memory);
    if let Some(saved) = state.user_memory_store.get(&session.user_id) {
        persist_state_record(&state, "user_memory", &session.user_id, &saved);
    }

    audit(
        &state,
        &session.username,
        &session.role,
        "SAVE_USER_PREFERENCE_PHASE6",
        "user-memory",
        true,
    );

    (
        StatusCode::OK,
        Json(json!({ "status": "preferences saved" })),
    )
        .into_response()
}

pub(crate) async fn post_user_feedback_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<FeedbackSubmitRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if body.score < 1 || body.score > 5 {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": "Score must be between 1 and 5" })),
        )
            .into_response();
    }

    let feedback = indrajala_memory::UserFeedback {
        id: uuid::Uuid::new_v4(),
        request_id: body.request_id,
        score: body.score,
        comments: body.comments,
        preferred_style_adjustment: body.preferred_style_adjustment,
        timestamp: chrono::Utc::now(),
    };

    state.feedback_memory_store.record(feedback);
    if let Some(saved) = state.feedback_memory_store.list().last().cloned() {
        persist_state_record(&state, "user_feedback", &saved.id.to_string(), &saved);
    }

    audit(
        &state,
        &session.username,
        &session.role,
        "SUBMIT_USER_FEEDBACK_PHASE6",
        "feedback-memory",
        true,
    );

    (
        StatusCode::CREATED,
        Json(json!({ "status": "feedback submitted" })),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backend::BackendControlPlane;
    use crate::models::SessionInfo;
    use crate::models::{SecuritySettings, UserRole};
    use crate::terminal_subsystem::TerminalSubsystem;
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

    fn test_state() -> Arc<AppState> {
        let root =
            std::env::temp_dir().join(format!("indrajala-ai-tests-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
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
            "test-token".to_string(),
            SessionInfo {
                user_id: "test-user-id".to_string(),
                username: "test-user".to_string(),
                role: UserRole::Admin,
                expires_at: chrono::Utc::now() + chrono::Duration::minutes(30),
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

    #[tokio::test]
    async fn test_preference_lifecycle() {
        let state = test_state();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer test-token".parse().unwrap());

        // 1. Get default preferences
        let res = get_user_preferences_handler(State(state.clone()), headers.clone())
            .await
            .into_response();
        assert_eq!(res.status(), StatusCode::OK);

        // 2. Post new preferences
        let update = PreferenceUpdateRequest {
            role: "SRE".to_string(),
            reply_mode: "Beginner".to_string(),
            verbosity: "verbose".to_string(),
            language_level: "expert".to_string(),
            include_commands: true,
            include_risk: true,
            include_rollback: true,
            prefer_step_by_step: true,
        };
        let res2 =
            post_user_preferences_handler(State(state.clone()), headers.clone(), Json(update))
                .await
                .into_response();
        assert_eq!(res2.status(), StatusCode::OK);

        // 3. Get updated preferences and verify
        let res3 = get_user_preferences_handler(State(state.clone()), headers.clone())
            .await
            .into_response();
        assert_eq!(res3.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn test_feedback_submission() {
        let state = test_state();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer test-token".parse().unwrap());

        let feedback = FeedbackSubmitRequest {
            request_id: uuid::Uuid::new_v4(),
            score: 5,
            comments: Some("Excellent, adapted well!".to_string()),
            preferred_style_adjustment: Some("Keep explanations simple".to_string()),
        };
        let res = post_user_feedback_handler(State(state.clone()), headers.clone(), Json(feedback))
            .await
            .into_response();
        assert_eq!(res.status(), StatusCode::CREATED);
    }

    #[tokio::test]
    async fn test_k8s_remediation_endpoint() {
        let state = test_state();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer test-token".parse().unwrap());

        use indrajala_agents::self_healing::{K8sAnomalyType, SreAnomaly};
        let anomaly = SreAnomaly {
            anomaly_id: "a-web-123".to_string(),
            anomaly_type: K8sAnomalyType::CrashLoopBackOff,
            namespace: "prod-ns".to_string(),
            resource_name: "checkout-api".to_string(),
            cluster: "aws-cluster-1".to_string(),
            details: "Crashing pod due to uncaught exception".to_string(),
            detected_at: chrono::Utc::now(),
        };

        let res =
            post_k8s_remediation_handler(State(state.clone()), headers.clone(), Json(anomaly))
                .await
                .into_response();
        assert_eq!(res.status(), StatusCode::OK);
    }
}
