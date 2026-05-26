use axum::{
    extract::{
        ws::{Message, WebSocket},
        State, WebSocketUpgrade,
    },
    response::IntoResponse,
    Json,
};
use std::sync::Arc;
use tracing::info;

use crate::models::AppState;
use indrajala_hardware::HardwareIntegrationManager;

pub(crate) async fn health_handler() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "status": "healthy",
        "service": "indrajala",
        "version": env!("CARGO_PKG_VERSION"),
        "timestamp": chrono::Utc::now().to_rfc3339()
    }))
}

pub(crate) async fn events_handler(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    state.metrics.inc_api_requests(1);
    let events = state.runtime_events.read().await.clone();
    Json(serde_json::to_value(events).unwrap_or_else(|_| serde_json::json!([])))
}

pub(crate) async fn classic_handler() -> impl IntoResponse {
    (
        [(axum::http::header::CONTENT_TYPE, "text/html; charset=utf-8")],
        crate::assets::classic_html(),
    )
}

pub(crate) async fn mermaid_asset_handler() -> impl IntoResponse {
    (
        [(
            axum::http::header::CONTENT_TYPE,
            "application/javascript; charset=utf-8",
        )],
        crate::assets::mermaid_js(),
    )
}

pub(crate) async fn three_asset_handler() -> impl IntoResponse {
    (
        [(
            axum::http::header::CONTENT_TYPE,
            "application/javascript; charset=utf-8",
        )],
        crate::assets::three_js(),
    )
}

pub(crate) async fn ws_handler(
    ws: WebSocketUpgrade,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    ws.on_upgrade(move |socket| handle_ws(socket, state))
}

async fn handle_ws(mut socket: WebSocket, state: Arc<AppState>) {
    info!("WebSocket client connected");
    let mut rx = state.event_bus.subscribe();

    loop {
        tokio::select! {
            Ok(message) = rx.recv() => {
                if let Ok(json) = serde_json::to_string(&message) {
                    if socket.send(Message::Text(json.into())).await.is_err() {
                        break;
                    }
                }
            }
            Some(Ok(message)) = socket.recv() => {
                match message {
                    Message::Close(_) => break,
                    Message::Text(text) => {
                        let _ = socket.send(Message::Text(format!("{{\"echo\":\"{}\"}}", text).into())).await;
                    }
                    _ => {}
                }
            }
        }
    }

    info!("WebSocket client disconnected");
}

pub(crate) async fn runtime_metrics_handler(
    State(state): State<Arc<AppState>>,
) -> Json<serde_json::Value> {
    Json(serde_json::to_value(state.metrics.snapshot()).unwrap_or_else(|_| serde_json::json!({})))
}

pub(crate) async fn connectivity_handler() -> Json<serde_json::Value> {
    let connected = check_internet_connectivity().await;
    Json(serde_json::json!({
        "connected": connected,
        "mode": if connected { "connected" } else { "air_gapped" },
        "checked_at": chrono::Utc::now().to_rfc3339()
    }))
}

async fn check_internet_connectivity() -> bool {
    let client = match reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(5))
        .build()
    {
        Ok(client) => client,
        Err(_) => return false,
    };
    for target in ["https://1.1.1.1", "https://1.0.0.1"] {
        if client
            .head(target)
            .send()
            .await
            .map(|response| response.status().is_success())
            .unwrap_or(false)
        {
            return true;
        }
    }
    false
}

pub(crate) async fn hardware_inventory_handler() -> Json<serde_json::Value> {
    Json(
        serde_json::to_value(HardwareIntegrationManager.probe_all())
            .unwrap_or_else(|_| serde_json::json!({ "devices": [] })),
    )
}

pub(crate) async fn grpc_descriptor_handler() -> Json<serde_json::Value> {
    Json(crate::grpc::service_descriptor())
}

#[cfg(test)]
#[allow(unused_imports)]
mod tests {
    use super::*;
    use axum::{
        body::{to_bytes, Body},
        http::{Method, Request, StatusCode},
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
        hash_password, AppState, IndrajalaUser, RuntimeEvent, SecuritySettings, SessionInfo,
        UserRole,
    };
    use crate::routes::build_routes;
    use crate::terminal_subsystem::TerminalSubsystem;

    fn temp_root() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("indrajala-system-tests-{}", uuid::Uuid::new_v4()))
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
        sessions.insert(
            "super-tok".to_string(),
            SessionInfo {
                user_id: "super-user".to_string(),
                username: "root".to_string(),
                role: UserRole::SuperAdmin,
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

    async fn one_shot(
        state: Arc<AppState>,
        method: Method,
        uri: &str,
        token: Option<&str>,
    ) -> (StatusCode, Value) {
        let mut builder = Request::builder().method(method).uri(uri);
        if let Some(t) = token {
            builder = builder.header("Authorization", format!("Bearer {t}"));
        }
        let req = builder.body(Body::empty()).expect("request");
        let router = build_routes(state);
        let resp = router.oneshot(req).await.expect("response");
        let status = resp.status();
        let bytes = to_bytes(resp.into_body(), 1_000_000).await.expect("bytes");
        let body = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| json!({"raw": String::from_utf8_lossy(&bytes).to_string()}))
        };
        (status, body)
    }

    // ── /health ───────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn health_handler_returns_healthy_status() {
        let (status, body) = one_shot(test_state(), Method::GET, "/health", None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "healthy");
        assert_eq!(body["service"], "indrajala");
        assert!(body.get("version").is_some());
        assert!(body.get("timestamp").is_some());
    }

    // ── /api/v1/events ────────────────────────────────────────────────────────

    #[tokio::test]
    async fn events_handler_returns_empty_list_when_no_events() {
        let (status, body) = one_shot(test_state(), Method::GET, "/api/v1/events", None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.is_array(), "expected array, got: {:?}", body);
        assert_eq!(body.as_array().unwrap().len(), 0);
    }

    #[tokio::test]
    async fn events_handler_returns_seeded_events() {
        let state = test_state();
        {
            let mut events = state.runtime_events.write().await;
            events.push(RuntimeEvent {
                level: "INFO".to_string(),
                source: "test".to_string(),
                message: "seeded event".to_string(),
                timestamp: Utc::now().to_rfc3339(),
            });
        }
        let (status, body) = one_shot(state, Method::GET, "/api/v1/events", None).await;
        assert_eq!(status, StatusCode::OK);
        let arr = body.as_array().unwrap();
        assert_eq!(arr.len(), 1);
        assert_eq!(arr[0]["source"], "test");
        assert_eq!(arr[0]["message"], "seeded event");
    }

    // ── /api/v1/metrics/runtime ───────────────────────────────────────────────

    #[tokio::test]
    async fn runtime_metrics_handler_returns_object() {
        let (status, body) =
            one_shot(test_state(), Method::GET, "/api/v1/metrics/runtime", None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.is_object(), "expected metrics object");
    }

    // ── /api/v1/system/connectivity ───────────────────────────────────────────

    #[tokio::test]
    async fn connectivity_handler_returns_mode_field() {
        let (status, body) = one_shot(
            test_state(),
            Method::GET,
            "/api/v1/system/connectivity",
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("connected").is_some());
        let mode = body["mode"].as_str().unwrap_or("");
        assert!(
            mode == "connected" || mode == "air_gapped",
            "unexpected mode: {mode}"
        );
        assert!(body.get("checked_at").is_some());
    }

    // ── /api/v1/hardware/inventory ────────────────────────────────────────────

    #[tokio::test]
    async fn hardware_inventory_handler_returns_json() {
        let (status, body) = one_shot(
            test_state(),
            Method::GET,
            "/api/v1/hardware/inventory",
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        // Just check it is valid JSON — actual device list varies by host
        assert!(body.is_object() || body.is_array());
    }

    // ── /api/v1/grpc/descriptor ───────────────────────────────────────────────

    #[tokio::test]
    async fn grpc_descriptor_handler_returns_json_object() {
        let (status, body) =
            one_shot(test_state(), Method::GET, "/api/v1/grpc/descriptor", None).await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.is_object());
    }
}
