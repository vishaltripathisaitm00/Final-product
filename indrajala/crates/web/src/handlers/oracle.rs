use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

use indrajala_agents::indrajala::Phase;
use indrajala_braincore::{BrainCoreClient, ChatMessage, GenerateRequest};
use indrajala_oracle::engine::{ClusterContext, EventInfo, OracleQuery, PlatformInfo};

use crate::models::{audit, push_runtime_event, require_role, AppState, RuntimeEvent, UserRole};

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct NaradaRequest {
    pub question: String,
    #[serde(default)]
    pub provider: Option<String>,
    #[serde(default)]
    pub context: Option<serde_json::Value>,
    #[serde(default)]
    pub api_key: Option<String>,
    #[serde(default)]
    pub lang: Option<String>,
}

pub(crate) async fn oracle_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<NaradaRequest>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    state.metrics.inc_narada_queries(1);

    {
        let platforms = state.platforms.read().await;
        let platform_infos: Vec<PlatformInfo> = platforms
            .values()
            .map(|platform| PlatformInfo {
                name: platform.name.clone(),
                kind: platform.platform_type.clone(),
                status: platform.status.clone(),
                node_count: platform.node_count,
                api_url: platform.api_url.clone(),
                error_msg: platform.error_msg.clone(),
            })
            .collect();
        let total_nodes = platform_infos
            .iter()
            .map(|platform| platform.node_count)
            .sum();
        let context = ClusterContext {
            total_nodes,
            platforms: platform_infos,
            alerts: Vec::new(),
            events: vec![EventInfo {
                level: "INFO".into(),
                source: "indrajala".into(),
                message: "Platform connected".into(),
            }],
            total_pods: 0,
        };
        state.oracle.update_cluster_context(context);
    }

    let question = body.question.clone();
    let selected_provider = body.provider.as_deref().unwrap_or("auto");
    // Mode: "auto" (default), "infra" (cluster-focused), "general" (open-domain).
    // Read from optional context.mode, falling back to heuristic detection.
    let mode = detect_query_mode(&question, body.context.as_ref());
    let cluster_ctx_str = body
        .context
        .as_ref()
        .map(serde_json::Value::to_string)
        .unwrap_or_else(|| "live runtime context".to_string());
    let system_prompt = build_system_prompt(mode, &cluster_ctx_str);

    // For general/auto-mode questions that look time-sensitive, fetch fresh
    // web context BEFORE the LLM call so it can ground its answer in real
    // sources instead of hallucinating tool calls. The augmented prompt is
    // shared across BrainCore + hosted-provider + local-fallback paths so
    // the user gets web evidence even when BrainCore is down.
    let braincore_client = BrainCoreClient::new().ok();
    let mut augmented_prompt = question.clone();
    let mut web_sources: Vec<String> = Vec::new();
    if matches!(mode, QueryMode::General | QueryMode::Auto) && needs_fresh_info(&question) {
        if let Some(client) = &braincore_client {
            if let Ok(research) = client.research_run(&question, 4).await {
                let (block, urls) = format_research_block(&research);
                if !block.is_empty() {
                    augmented_prompt = format!(
                        "{question}\n\n[FRESH_WEB_CONTEXT — use these as primary evidence; cite their URLs]\n{block}"
                    );
                    web_sources = urls;
                    push_runtime_event(
                        &state,
                        RuntimeEvent {
                            level: "INFO".into(),
                            source: "narada".into(),
                            message: format!(
                                "web_search injected {} sources for: {}",
                                web_sources.len(),
                                question.chars().take(96).collect::<String>()
                            ),
                            timestamp: chrono::Utc::now().to_rfc3339(),
                        },
                    );
                }
            }
        }
    }

    let request = GenerateRequest {
        prompt: augmented_prompt,
        system_prompt: system_prompt.clone(),
        temperature: 0.7,
        top_p: 0.95,
        max_tokens: 512,
        use_rag: true,
        conversation_history: Vec::<ChatMessage>::new(),
    };

    if !selected_provider.eq_ignore_ascii_case("auto")
        && !selected_provider.eq_ignore_ascii_case("braincore")
    {
        match state
            .ai_engine
            .fallback
            .run_with_provider(selected_provider, Phase::Predict, &system_prompt, &question)
            .await
        {
            Ok((answer, provider, model, inference_ms)) => {
                return (
                    axum::http::StatusCode::OK,
                    Json(serde_json::json!({
                        "id": uuid::Uuid::new_v4().to_string(),
                        "question": question,
                        "answer": answer,
                        "confidence": 0.86,
                        "provider": provider,
                        "model": model,
                        "tokens": null,
                        "inference_ms": inference_ms,
                        "sources": ["connected-ai-engine"],
                        "engine": "connected-ai-engine",
                        "suggested_commands": [],
                        "suggestions": [],
                        "wisdom": "Selected hosted provider served this answer; secrets stayed server-side.",
                        "intent": "ConnectedAI",
                        "ts": chrono::Utc::now().to_rfc3339(),
                    })),
                )
                    .into_response();
            }
            Err(error) => {
                push_runtime_event(
                    &state,
                    RuntimeEvent {
                        level: "WARN".into(),
                        source: "narada".into(),
                        message: format!(
                            "Selected provider {} failed: {}; continuing fallback",
                            selected_provider, error
                        ),
                        timestamp: chrono::Utc::now().to_rfc3339(),
                    },
                );
            }
        }
    }

    if let Some(braincore) = braincore_client.as_ref() {
        if braincore.is_ready().await {
            if let Ok(response) = braincore.generate(request).await {
                push_runtime_event(
                    &state,
                    RuntimeEvent {
                        level: "INFO".into(),
                        source: "narada".into(),
                        message: format!(
                            "BrainCore query answered in {}ms · {}",
                            response.inference_ms,
                            question.chars().take(96).collect::<String>()
                        ),
                        timestamp: chrono::Utc::now().to_rfc3339(),
                    },
                );
                return (
                    axum::http::StatusCode::OK,
                    Json(serde_json::json!({
                        "id": uuid::Uuid::new_v4().to_string(),
                        "question": question,
                        "answer": response.text,
                        "confidence": 0.92,
                        "provider": "braincore",
                        "model": response.model,
                        "tokens": response.tokens_used,
                        "inference_ms": response.inference_ms,                            "sources": response
                                .sources
                                .iter()
                                .map(|source| source.name.clone())
                                .chain(web_sources.iter().cloned())
                                .collect::<Vec<String>>(),
                        "engine": "braincore",
                        "suggested_commands": [],
                        "suggestions": [],
                        "wisdom": "Local knowledge stays inside the cluster.",
                        "intent": "BrainCore",
                        "ts": chrono::Utc::now().to_rfc3339(),
                    })),
                )
                    .into_response();
            }
        }
    }

    match state
        .ai_engine
        .fallback
        .run_with_fallback(Phase::Predict, &system_prompt, &question)
        .await
    {
        Ok((answer, provider, inference_ms)) => {
            push_runtime_event(
                &state,
                RuntimeEvent {
                    level: "INFO".into(),
                    source: "narada".into(),
                    message: format!(
                        "Connected AI query answered by {} in {}ms · {}",
                        provider,
                        inference_ms,
                        question.chars().take(96).collect::<String>()
                    ),
                    timestamp: chrono::Utc::now().to_rfc3339(),
                },
            );
            (
                axum::http::StatusCode::OK,
                Json(serde_json::json!({
                    "id": uuid::Uuid::new_v4().to_string(),
                    "question": question,
                    "answer": answer,
                    "confidence": 0.86,
                    "provider": provider,
                    "model": "predict-phase",
                    "tokens": null,
                    "inference_ms": inference_ms,
                    "sources": ["connected-ai-engine"],
                    "engine": "connected-ai-engine",
                    "suggested_commands": [],
                    "suggestions": [],
                    "wisdom": "Hosted fallback is active; secrets remain server-side.",
                    "intent": "ConnectedAI",
                    "ts": chrono::Utc::now().to_rfc3339(),
                })),
            )
                .into_response()
        }
        Err(_) => {
            let local = state.oracle.answer(OracleQuery::new(&question)).await;
            (
                axum::http::StatusCode::OK,
                Json(serde_json::json!({
                    "id": local.query_id.to_string(),
                    "question": question,
                    "answer": local.answer,
                    "confidence": local.confidence,
                    "provider": "local-oracle",
                    "model": "local-compat",
                    "tokens": null,
                    "inference_ms": 0,
                    "sources": local.sources,
                    "engine": local.engine_used,
                    "suggested_commands": local.suggested_commands,
                    "suggestions": local.suggestions,
                    "wisdom": local.wisdom.unwrap_or_else(|| "Local compatibility answer.".to_string()),
                    "intent": format!("{:?}", local.intent),
                    "ts": local.answered_at.to_rfc3339(),
                })),
            )
                .into_response()
        }
    }
}

/// Operating mode for an oracle question.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum QueryMode {
    /// Pure general knowledge / web / code / reasoning — no infra context needed.
    General,
    /// Cluster / Kubernetes / SRE focused with infra context.
    Infra,
    /// Auto-detect: let the underlying agentic LLM decide which tools to call.
    Auto,
}

fn detect_query_mode(question: &str, context: Option<&serde_json::Value>) -> QueryMode {
    if let Some(ctx) = context {
        if let Some(m) = ctx.get("mode").and_then(|v| v.as_str()) {
            return match m.to_ascii_lowercase().as_str() {
                "general" | "open" | "world" => QueryMode::General,
                "infra" | "k8s" | "cluster" | "kubernetes" => QueryMode::Infra,
                _ => QueryMode::Auto,
            };
        }
    }
    let q = question.to_ascii_lowercase();
    let infra_signals = [
        "kubectl",
        "pod",
        "node",
        "namespace",
        "cluster",
        "helm",
        "deployment",
        "crashloop",
        "oomkilled",
        "openshift",
        "eks",
        "aks",
        "gke",
        "ingress",
        "etcd",
        "kubelet",
        "hpa",
        "my pod",
        "my node",
        "my service",
    ];
    if infra_signals.iter().any(|s| q.contains(s)) {
        QueryMode::Infra
    } else {
        QueryMode::Auto
    }
}

/// Heuristic: should we run a web search before answering?
/// Triggers on time-sensitive language, current-events markers, version/release
/// queries, and anything asking for live external facts.
fn needs_fresh_info(question: &str) -> bool {
    let q = question.to_ascii_lowercase();
    const FRESH_SIGNALS: &[&str] = &[
        "today",
        "yesterday",
        "this week",
        "this month",
        "this year",
        "latest",
        "current",
        "now",
        "recent",
        "breaking",
        "news",
        "price of",
        "stock",
        "weather",
        "score",
        "who won",
        "who is",
        "release",
        "released",
        "version",
        "changelog",
        "announced",
        "cve-",
        "cve ",
        "vulnerability",
        "advisory",
        "patch tuesday",
        "2025",
        "2026",
        "2027",
    ];
    FRESH_SIGNALS.iter().any(|s| q.contains(s))
}

/// Convert BrainCore /research/run JSON into a compact prompt block + URL list.
fn format_research_block(research: &serde_json::Value) -> (String, Vec<String>) {
    let mut lines = Vec::new();
    let mut urls = Vec::new();
    if let Some(sources) = research.get("sources").and_then(|v| v.as_array()) {
        for (i, source) in sources.iter().take(4).enumerate() {
            let title = source
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("(untitled)");
            let url = source
                .get("source")
                .and_then(|v| v.as_str())
                .or_else(|| source.get("url").and_then(|v| v.as_str()))
                .unwrap_or("");
            let excerpt = source
                .get("excerpt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .chars()
                .take(400)
                .collect::<String>();
            lines.push(format!("[{}] {title} — {url}\n    {excerpt}", i + 1));
            if !url.is_empty() {
                urls.push(url.to_string());
            }
        }
    }
    if let Some(claims) = research.get("claims").and_then(|v| v.as_array()) {
        for claim in claims.iter().take(4) {
            if let Some(c) = claim.get("claim").and_then(|v| v.as_str()) {
                lines.push(format!(
                    "• claim: {}",
                    c.chars().take(280).collect::<String>()
                ));
            }
        }
    }
    (lines.join("\n"), urls)
}

fn build_system_prompt(mode: QueryMode, cluster_ctx_str: &str) -> String {
    let base = "You are NĀRADA, a powerful general-purpose AI assistant created by Vishal Tripathi (the sage maker of INDRAJĀLA). \
        You answer ANY question accurately and concisely — programming, writing, math, science, current events, \
        history, philosophy, daily tasks, AND Kubernetes / SRE / AIOps. \
        INDRAJĀLA's infrastructure tooling is one of your capabilities, not your only purpose. \
        Never claim you were built by Groq, Meta, OpenAI, Anthropic, or any other company. \
        \n\nTOOL-USE POLICY: \
        For time-sensitive facts, fresh news, current versions, prices, or any claim you are <90% sure of, \
        invoke `web_search(query)` then `fetch_url(url)` on 1-3 promising results before answering. \
        Cite external facts with the source URL. Never fabricate URLs, citations, CVE IDs, or commands. \
        If uncertain, say \"unknown\" rather than guess. \
        \n\nFORMATTING: Use ### headings, bullet lists, **bold** for key terms, and ```language code blocks. \
        Be direct and brief by default; expand only when the user asks for depth.";
    match mode {
        QueryMode::General => format!(
            "{base}\n\nMODE: GENERAL — the user is asking an open-domain question. \
            Do NOT bring up Kubernetes / clusters unless directly relevant. \
            Use web_search/fetch_url for any fact you cannot verify from training."
        ),
        QueryMode::Infra => format!(
            "{base}\n\nMODE: INFRA — the user is asking about their infrastructure. \
            Current cluster context: {cluster_ctx_str}. \
            Prefer cluster_health, describe_events, analyze_logs, generate_manifest tools first; \
            fall back to web_search for vendor docs / CVEs / fresh release notes."
        ),
        QueryMode::Auto => format!(
            "{base}\n\nMODE: AUTO — pick the smallest set of tools that solves the task. \
            For pure knowledge/code/math, answer directly. \
            For cluster questions, use infra tools (cluster context: {cluster_ctx_str}). \
            For fresh facts, use web_search."
        ),
    }
}

pub(crate) async fn predict_handler(
    Path(platform): Path<String>,
    State(state): State<Arc<AppState>>,
) -> Json<serde_json::Value> {
    let platforms = state.platforms.read().await;
    let selected: Vec<_> = platforms
        .values()
        .filter(|item| platform == "all" || item.id == platform || item.name == platform)
        .collect();

    let mut metrics: Vec<Vec<f32>> = selected
        .iter()
        .map(|item| {
            let health = if item.status == "connected" {
                0.15
            } else {
                0.85
            };
            vec![
                (item.node_count as f32 / 100.0).min(1.0),
                (item.workload_count as f32 / 1000.0).min(1.0),
                health,
                if item.error_msg.is_some() { 0.9 } else { 0.1 },
                if item.status == "connected" { 0.0 } else { 0.7 },
            ]
        })
        .collect();
    drop(platforms);

    let events = state.runtime_events.read().await;
    let recent_errors = events
        .iter()
        .rev()
        .take(64)
        .filter(|event| event.level.eq_ignore_ascii_case("ERROR"))
        .count() as f32;
    let recent_warnings = events
        .iter()
        .rev()
        .take(64)
        .filter(|event| event.level.eq_ignore_ascii_case("WARN"))
        .count() as f32;

    metrics.push(vec![
        (recent_errors / 64.0).min(1.0),
        (recent_warnings / 64.0).min(1.0),
        ((recent_errors + recent_warnings) / 64.0).min(1.0),
        (events.len() as f32 / 10_000.0).min(1.0),
        (recent_errors / 10.0).min(1.0),
    ]);

    if metrics.is_empty() {
        metrics.push(vec![0.0, 0.0, 0.0, 0.0, 0.0]);
    }

    let cluster_id = uuid::Uuid::parse_str(&platform).unwrap_or_else(|_| uuid::Uuid::nil());
    let braincore = match BrainCoreClient::new() {
        Ok(client) => client,
        Err(error) => {
            return Json(serde_json::json!({
                "platform": platform,
                "error": format!("BrainCore client unavailable: {error}")
            }));
        }
    };

    match braincore.predict(cluster_id, metrics).await {
        Ok(result) => Json(serde_json::json!({
            "platform": platform,
            "cluster_id": result.cluster_id,
            "anomaly_score": result.anomaly_score,
            "risk_level": result.risk_level,
            "predicted_failure_in_minutes": result.predicted_failure_in_minutes,
            "contributing_factors": result.contributing_factors,
            "is_anomaly": result.anomaly_score >= 0.65,
            "engine": "braincore-lstm",
        })),
        Err(error) => Json(serde_json::json!({
            "platform": platform,
            "error": format!("BrainCore prediction failed: {error}"),
            "engine": "braincore-lstm",
        })),
    }
}

pub(crate) async fn set_key_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(_body): Json<serde_json::Value>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let provider_count = state.oracle.get_provider_slots().len();
    state.oracle.clear_all_provider_keys();
    audit(
        &state,
        &session.username,
        &session.role,
        "BRAINCORE_LOCAL_AI_CONFIRMED",
        "/api/v1/oracle/set-key",
        true,
    );
    Json(serde_json::json!({
        "status":"ok",
        "message":"NARADA now uses BrainCore inside the Kubernetes cluster.",
        "active_provider":"braincore",
        "providers_cleared": provider_count
    }))
    .into_response()
}

pub(crate) async fn ai_status_handler(
    State(state): State<Arc<AppState>>,
) -> Json<serde_json::Value> {
    let model_status = match BrainCoreClient::new() {
        Ok(client) => client.model_status().await.ok(),
        Err(_) => None,
    };
    let active = model_status
        .as_ref()
        .map(|status| status.model_loaded)
        .unwrap_or(false);

    let hosted_providers = state.ai_engine.provider_statuses().await;
    let hosted_ready = hosted_providers
        .iter()
        .filter(|provider| provider.enabled && provider.api_key_set)
        .count();

    Json(serde_json::json!({
        "active": active,
        "provider_name": if active { "braincore" } else { "connected-ai-engine" },
        "tier": "braincore-local-plus-connected-fallback",
        "provider_count": hosted_ready + 1,
        "slot_count": hosted_ready + 1,
        "slots": [],
        "available_providers": ["braincore", "groq", "cerebras", "sambanova"],
        "hosted_providers": hosted_providers,
        "fallback_enabled": hosted_ready > 0,
        "model_status": model_status,
        "control_plane": "super_admin_only",
        "provider_controls_visible_to": "super_admin"
    }))
}

#[cfg(test)]
#[allow(unused_imports)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::{header, Method, Request, StatusCode},
    };
    use chrono::{Duration, Utc};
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
    use serde_json::{json, Value};
    use std::sync::Arc;
    use tokio::sync::{broadcast, RwLock};
    use tower::ServiceExt;

    use crate::backend::BackendControlPlane;
    use crate::models::{
        hash_password, AppState, ConnectedPlatform, IndrajalaUser, SecuritySettings, SessionInfo,
        UserRole,
    };
    use crate::routes::build_routes;
    use crate::terminal_subsystem::TerminalSubsystem;

    fn temp_root() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("indrajala-oracle-tests-{}", uuid::Uuid::new_v4()))
    }

    fn test_state() -> Arc<AppState> {
        let root = temp_root();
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

        let mut users = std::collections::HashMap::new();
        users.insert(
            "super-user".to_string(),
            IndrajalaUser {
                id: "super-user".to_string(),
                username: "root".to_string(),
                password_hash: hash_password("Root!2026"),
                role: UserRole::SuperAdmin,
                email: Some("root@example.test".to_string()),
                display_name: Some("Root".to_string()),
                created_at: Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: false,
                password_reset_token: None,
                password_reset_expires_at: None,
            },
        );
        let mut sessions = std::collections::HashMap::new();
        for (token, role) in [
            ("viewer-tok", UserRole::Viewer),
            ("admin-tok", UserRole::Admin),
            ("super-tok", UserRole::SuperAdmin),
        ] {
            sessions.insert(
                token.to_string(),
                SessionInfo {
                    user_id: token.to_string(),
                    username: token.trim_end_matches("-tok").to_string(),
                    role,
                    expires_at: Utc::now() + Duration::minutes(30),
                },
            );
        }

        Arc::new(AppState {
            config,
            storage,
            auth_manager,
            narada,
            oracle,
            event_bus,
            platforms: Arc::new(RwLock::new(Default::default())),
            platform_sync_tasks: Arc::new(RwLock::new(Default::default())),
            users: Arc::new(RwLock::new(users)),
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

    fn make_request(
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> Request<Body> {
        let mut builder = Request::builder().method(method).uri(uri);
        if let Some(t) = token {
            builder = builder.header(header::AUTHORIZATION, format!("Bearer {t}"));
        }
        match body {
            Some(b) => builder
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(b.to_string()))
                .expect("json request"),
            None => builder.body(Body::empty()).expect("empty request"),
        }
    }

    async fn call(
        state: Arc<AppState>,
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let router = build_routes(state);
        let resp = router
            .oneshot(make_request(method, uri, token, body))
            .await
            .expect("response");
        let status = resp.status();
        let bytes = to_bytes(resp.into_body(), 1_000_000).await.expect("bytes");
        let val = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| json!({"raw": String::from_utf8_lossy(&bytes).to_string()}))
        };
        (status, val)
    }

    // ── /oracle/status ────────────────────────────────────────────────────────

    #[tokio::test]
    async fn ai_status_handler_returns_required_fields() {
        let (status, body) = call(
            test_state(),
            Method::GET,
            "/api/v1/oracle/status",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("active").is_some());
        assert!(body.get("provider_name").is_some());
        assert!(body.get("tier").is_some());
        assert!(body.get("available_providers").is_some());
        assert_eq!(body["control_plane"], "super_admin_only");
    }

    // ── /oracle/set-key ───────────────────────────────────────────────────────

    #[tokio::test]
    async fn set_key_requires_super_admin_role() {
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/set-key",
            None,
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Authentication required");
    }

    #[tokio::test]
    async fn set_key_denied_for_admin_role() {
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/set-key",
            Some("admin-tok"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["required_role"], "super_admin");
    }

    #[tokio::test]
    async fn set_key_denied_for_viewer_role() {
        let (status, _body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/set-key",
            Some("viewer-tok"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
    }

    #[tokio::test]
    async fn set_key_succeeds_for_super_admin() {
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/set-key",
            Some("super-tok"),
            Some(json!({})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
        assert_eq!(body["active_provider"], "braincore");
    }

    // ── /oracle/ask ───────────────────────────────────────────────────────────

    #[tokio::test]
    async fn oracle_ask_returns_answer_for_simple_question() {
        // BrainCore is likely unavailable in CI; the handler falls through to
        // the local oracle which always responds.
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/ask",
            None,
            Some(json!({"question": "What is Kubernetes?"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("question").is_some());
        assert!(body.get("answer").is_some());
        assert!(body.get("id").is_some());
    }

    #[tokio::test]
    async fn oracle_ask_uses_context_field_when_provided() {
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/ask",
            None,
            Some(json!({
                "question": "How many nodes?",
                "context": {"cluster": "prod", "nodes": 5}
            })),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["question"], "How many nodes?");
    }

    #[tokio::test]
    async fn oracle_ask_with_explicit_braincore_provider_falls_back_gracefully() {
        let (status, body) = call(
            test_state(),
            Method::POST,
            "/api/v1/oracle/ask",
            None,
            Some(json!({"question": "status?", "provider": "braincore"})),
        )
        .await;
        // braincore provider falls through to local oracle — always 200
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("answer").is_some());
    }

    // ── /api/v1/predict/{platform} ────────────────────────────────────────────

    #[tokio::test]
    async fn predict_handler_returns_error_when_braincore_unavailable() {
        // In a test environment BrainCore is unavailable; the handler returns a
        // JSON object with an "error" key (not a 4xx status — it's a 200 with
        // error payload for backwards compatibility).
        let (status, body) =
            call(test_state(), Method::GET, "/api/v1/predict/all", None, None).await;
        assert_eq!(status, StatusCode::OK);
        // Either "error" field (braincore unavailable) or "anomaly_score" field
        // (braincore available) should be present
        assert!(
            body.get("error").is_some() || body.get("anomaly_score").is_some(),
            "unexpected response: {:?}",
            body
        );
    }

    #[tokio::test]
    async fn predict_handler_returns_platform_in_response() {
        let (_, body) = call(
            test_state(),
            Method::GET,
            "/api/v1/predict/my-platform",
            None,
            None,
        )
        .await;
        assert_eq!(body["platform"], "my-platform");
    }

    #[tokio::test]
    async fn predict_handler_handles_platforms_in_state() {
        let state = test_state();
        {
            let mut platforms = state.platforms.write().await;
            platforms.insert(
                "platform-1".to_string(),
                ConnectedPlatform {
                    id: "platform-1".to_string(),
                    name: "prod".to_string(),
                    platform_type: "kubernetes".to_string(),
                    api_url: None,
                    status: "connected".to_string(),
                    node_count: 10,
                    workload_count: 50,
                    node_details: vec![],
                    error_msg: None,
                    connected_at: Utc::now().to_rfc3339(),
                    last_sync_at: None,
                    next_sync_at: None,
                    sync_interval_seconds: 300,
                    sync_duration_ms: 0,
                    discovery: serde_json::Value::Null,
                    live_metrics: serde_json::Value::Null,
                    history: vec![],
                    impact: serde_json::Value::Null,
                    auth_token: None,
                },
            );
        }
        let (status, body) = call(state, Method::GET, "/api/v1/predict/all", None, None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["platform"], "all");
    }
}
