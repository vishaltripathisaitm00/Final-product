//! Transparent proxy routes from INDRAJALA frontend to the BrainCore pod.

use axum::{
    body::Bytes,
    extract::{OriginalUri, State},
    http::{HeaderMap, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{delete, get, post},
    Router,
};
use reqwest::Client;
use std::{sync::Arc, time::Duration};

use crate::AppState;

const BRAINCORE_INTERNAL: &str = "http://braincore-service:8000/api/v1";
const TIMEOUT: Duration = Duration::from_secs(120);
const PROXY_PREFIXES: [&str; 2] = ["/api/v1/braincore", "/api/braincore"];

pub(crate) fn braincore_proxy_router() -> Router<Arc<AppState>> {
    Router::new()
        .route("/model/status", get(proxy_get))
        .route("/models", get(proxy_get))
        .route("/prompt/current", get(proxy_get))
        .route("/health", get(proxy_get))
        .route("/ready", get(proxy_get))
        .route("/chat", post(proxy_post))
        .route("/verify", post(proxy_post))
        .route("/optimize", post(proxy_post))
        .route("/crawl", post(proxy_post))
        .route("/research/run", post(proxy_post))
        .route("/memory/store", post(proxy_post))
        .route("/memory/search", post(proxy_post))
        .route("/memory/graph", get(proxy_get))
        .route("/graph/query", post(proxy_post))
        .route("/generate", post(proxy_post))
        .route("/embed", post(proxy_post))
        .route("/predict", post(proxy_post))
        .route("/agentic/plan", post(proxy_post))
        .route("/analyze/report", post(proxy_post))
        .route("/ingest/document", post(proxy_post))
        .route("/ingest/url", post(proxy_post))
        .route("/ingest/kcs", post(proxy_post))
        .route("/knowledge", get(proxy_get))
        .route("/knowledge/{id}", delete(proxy_delete))
        .route("/knowledge/refresh/{id}", post(proxy_post))
        .route("/feedback", post(proxy_post))
        .route("/finetune/trigger", post(proxy_post))
        .route("/finetune/status", get(proxy_get))
        .route("/model/update", post(proxy_post))
        .route("/model/import/ollama", post(proxy_post))
        .route("/voice/synthesize", post(proxy_post))
        .route("/agent/start", post(proxy_post))
        .route("/agent/stream/{session_id}", get(proxy_get))
        .route("/agent/respond/{session_id}", post(proxy_post))
        .route("/agent/sessions", get(proxy_get))
        .route("/agent/session/{session_id}", get(proxy_get))
}

fn braincore_path(path: &str) -> String {
    PROXY_PREFIXES
        .iter()
        .find_map(|prefix| path.strip_prefix(prefix))
        .unwrap_or(path)
        .trim_start_matches('/')
        .to_string()
}

fn internal_token() -> String {
    std::env::var("BRAINCORE_INTERNAL_TOKEN").unwrap_or_default()
}

fn internal_base_url() -> String {
    if let Ok(url) = std::env::var("BRAINCORE_INTERNAL_URL") {
        return url;
    }
    if let Ok(url) = std::env::var("BRAINCORE_URL") {
        let trimmed = url.trim_end_matches('/');
        return if trimmed.ends_with("/api/v1") {
            trimmed.to_string()
        } else {
            format!("{trimmed}/api/v1")
        };
    }
    BRAINCORE_INTERNAL.to_string()
}

async fn forward(method: Method, uri_path: &str, body: Option<Bytes>) -> Response {
    let client = match Client::builder().timeout(TIMEOUT).build() {
        Ok(client) => client,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                format!("{{\"error\":\"BrainCore proxy client error: {error}\"}}"),
            )
                .into_response()
        }
    };

    let path = braincore_path(uri_path);
    let url = format!("{}/{}", internal_base_url().trim_end_matches('/'), path);
    let mut request = client
        .request(method, &url)
        .header("Content-Type", "application/json");
    let token = internal_token();
    if !token.is_empty() {
        request = request.header("X-Internal-Token", token);
    }
    if let Some(bytes) = body {
        request = request.body(bytes);
    }

    match request.send().await {
        Ok(response) => {
            let status = response.status();
            let mut headers = HeaderMap::new();
            if let Some(content_type) = response.headers().get("content-type") {
                headers.insert("content-type", content_type.clone());
            }
            let bytes = response.bytes().await.unwrap_or_default();
            (
                StatusCode::from_u16(status.as_u16()).unwrap_or(StatusCode::INTERNAL_SERVER_ERROR),
                headers,
                bytes,
            )
                .into_response()
        }
        Err(error) => {
            tracing::error!(%error, "BrainCore proxy error");
            (
                StatusCode::BAD_GATEWAY,
                format!("{{\"error\":\"BrainCore unreachable: {error}\"}}"),
            )
                .into_response()
        }
    }
}

async fn proxy_get(State(_state): State<Arc<AppState>>, OriginalUri(uri): OriginalUri) -> Response {
    forward(Method::GET, uri.path(), None).await
}

async fn proxy_post(
    State(_state): State<Arc<AppState>>,
    OriginalUri(uri): OriginalUri,
    body: Bytes,
) -> Response {
    forward(Method::POST, uri.path(), Some(body)).await
}

async fn proxy_delete(
    State(_state): State<Arc<AppState>>,
    OriginalUri(uri): OriginalUri,
) -> Response {
    forward(Method::DELETE, uri.path(), None).await
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── braincore_path ────────────────────────────────────────────────────────

    #[test]
    fn braincore_path_strips_api_v1_prefix() {
        assert_eq!(braincore_path("/api/v1/braincore/health"), "health");
        assert_eq!(
            braincore_path("/api/v1/braincore/model/status"),
            "model/status"
        );
        assert_eq!(braincore_path("/api/v1/braincore/chat"), "chat");
    }

    #[test]
    fn braincore_path_strips_api_prefix() {
        assert_eq!(braincore_path("/api/braincore/health"), "health");
        assert_eq!(braincore_path("/api/braincore/generate"), "generate");
    }

    #[test]
    fn braincore_path_returns_stripped_path_unchanged_when_no_prefix() {
        // Path not matching any prefix is trimmed of leading slash
        assert_eq!(braincore_path("/some/other/path"), "some/other/path");
        assert_eq!(braincore_path("/health"), "health");
    }

    #[test]
    fn braincore_path_handles_root_path() {
        assert_eq!(braincore_path("/api/v1/braincore"), "");
        assert_eq!(braincore_path("/api/braincore"), "");
    }

    // ── internal_base_url ─────────────────────────────────────────────────────

    #[test]
    fn internal_base_url_falls_back_to_constant_when_no_env_vars() {
        // Unset both vars in this test's perspective (they may be absent anyway)
        // We verify that the returned URL is a non-empty string ending with /api/v1
        // or matching the default constant.
        let url = {
            // Remove env vars temporarily (test may run in isolation)
            let saved_internal = std::env::var("BRAINCORE_INTERNAL_URL").ok();
            let saved_url = std::env::var("BRAINCORE_URL").ok();
            unsafe {
                std::env::remove_var("BRAINCORE_INTERNAL_URL");
                std::env::remove_var("BRAINCORE_URL");
            }
            let result = internal_base_url();
            // Restore
            if let Some(v) = saved_internal {
                unsafe { std::env::set_var("BRAINCORE_INTERNAL_URL", v) };
            }
            if let Some(v) = saved_url {
                unsafe { std::env::set_var("BRAINCORE_URL", v) };
            }
            result
        };
        assert!(!url.is_empty());
        assert!(
            url.ends_with("/api/v1") || url.contains("braincore"),
            "unexpected url: {url}"
        );
    }

    #[test]
    fn internal_base_url_prefers_braincore_internal_url() {
        let saved = std::env::var("BRAINCORE_INTERNAL_URL").ok();
        unsafe { std::env::set_var("BRAINCORE_INTERNAL_URL", "http://custom-host:9000/api/v1") };
        let url = internal_base_url();
        if let Some(v) = saved {
            unsafe { std::env::set_var("BRAINCORE_INTERNAL_URL", v) };
        } else {
            unsafe { std::env::remove_var("BRAINCORE_INTERNAL_URL") };
        }
        assert_eq!(url, "http://custom-host:9000/api/v1");
    }

    #[test]
    fn internal_base_url_appends_api_v1_to_braincore_url_when_missing() {
        let saved_internal = std::env::var("BRAINCORE_INTERNAL_URL").ok();
        let saved_url = std::env::var("BRAINCORE_URL").ok();
        unsafe {
            std::env::remove_var("BRAINCORE_INTERNAL_URL");
            std::env::set_var("BRAINCORE_URL", "http://braincore-svc:8000");
        }
        let url = internal_base_url();
        unsafe {
            if let Some(v) = saved_internal {
                std::env::set_var("BRAINCORE_INTERNAL_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_INTERNAL_URL");
            }
            if let Some(v) = saved_url {
                std::env::set_var("BRAINCORE_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_URL");
            }
        }
        assert!(
            url.ends_with("/api/v1"),
            "expected /api/v1 suffix, got: {url}"
        );
    }

    #[test]
    fn internal_base_url_does_not_double_append_api_v1() {
        let saved_internal = std::env::var("BRAINCORE_INTERNAL_URL").ok();
        let saved_url = std::env::var("BRAINCORE_URL").ok();
        unsafe {
            std::env::remove_var("BRAINCORE_INTERNAL_URL");
            std::env::set_var("BRAINCORE_URL", "http://braincore-svc:8000/api/v1");
        }
        let url = internal_base_url();
        unsafe {
            if let Some(v) = saved_internal {
                std::env::set_var("BRAINCORE_INTERNAL_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_INTERNAL_URL");
            }
            if let Some(v) = saved_url {
                std::env::set_var("BRAINCORE_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_URL");
            }
        }
        // Must not double-suffix
        let count = url.matches("/api/v1").count();
        assert_eq!(count, 1, "expected exactly one /api/v1 in: {url}");
    }

    // ── internal_token ────────────────────────────────────────────────────────

    #[test]
    fn internal_token_returns_empty_when_env_not_set() {
        let saved = std::env::var("BRAINCORE_INTERNAL_TOKEN").ok();
        unsafe { std::env::remove_var("BRAINCORE_INTERNAL_TOKEN") };
        let token = internal_token();
        if let Some(v) = saved {
            unsafe { std::env::set_var("BRAINCORE_INTERNAL_TOKEN", v) };
        }
        assert_eq!(token, "");
    }

    #[test]
    fn internal_token_returns_env_value_when_set() {
        let saved = std::env::var("BRAINCORE_INTERNAL_TOKEN").ok();
        unsafe { std::env::set_var("BRAINCORE_INTERNAL_TOKEN", "secret-token-xyz") };
        let token = internal_token();
        if let Some(v) = saved {
            unsafe { std::env::set_var("BRAINCORE_INTERNAL_TOKEN", v) };
        } else {
            unsafe { std::env::remove_var("BRAINCORE_INTERNAL_TOKEN") };
        }
        assert_eq!(token, "secret-token-xyz");
    }

    // ── forward (network-level) — unreachable upstream → BAD_GATEWAY ─────────

    #[tokio::test]
    async fn forward_returns_bad_gateway_when_braincore_unreachable() {
        // Point at a port that nothing listens on
        let saved_internal = std::env::var("BRAINCORE_INTERNAL_URL").ok();
        let saved_url = std::env::var("BRAINCORE_URL").ok();
        unsafe {
            std::env::set_var("BRAINCORE_INTERNAL_URL", "http://127.0.0.1:19999/api/v1");
            std::env::remove_var("BRAINCORE_URL");
        }
        let response = forward(Method::GET, "/api/v1/braincore/health", None).await;
        unsafe {
            if let Some(v) = saved_internal {
                std::env::set_var("BRAINCORE_INTERNAL_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_INTERNAL_URL");
            }
            if let Some(v) = saved_url {
                std::env::set_var("BRAINCORE_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_URL");
            }
        }
        assert_eq!(response.status(), StatusCode::BAD_GATEWAY);
    }

    // ── router surface ────────────────────────────────────────────────────────

    #[tokio::test]
    async fn proxy_routes_are_wired_and_return_bad_gateway_without_upstream() {
        use axum::{body::Body, http::Request};
        #[allow(unused_imports)]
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
        use std::sync::Arc;
        use tokio::sync::{broadcast, RwLock};
        use tower::ServiceExt;

        use crate::backend::BackendControlPlane;
        #[allow(unused_imports)]
        use crate::models::{
            hash_password, AppState, IndrajalaUser, SecuritySettings, SessionInfo, UserRole,
        };
        use crate::routes::build_routes;
        use crate::terminal_subsystem::TerminalSubsystem;

        // Force the proxy to use a non-listening port
        let saved_internal = std::env::var("BRAINCORE_INTERNAL_URL").ok();
        let saved_url = std::env::var("BRAINCORE_URL").ok();
        unsafe {
            std::env::set_var("BRAINCORE_INTERNAL_URL", "http://127.0.0.1:19998/api/v1");
            std::env::remove_var("BRAINCORE_URL");
        }

        let root = std::env::temp_dir().join(format!("indrajala-bcproxy-{}", uuid::Uuid::new_v4()));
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

        let users = std::collections::HashMap::new();
        let sessions = std::collections::HashMap::new();
        let state = Arc::new(AppState {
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
        });

        let router = build_routes(state);
        for (method_str, path, body) in [
            ("GET", "/api/v1/braincore/health", None),
            ("GET", "/api/v1/braincore/model/status", None),
            (
                "POST",
                "/api/v1/braincore/chat",
                Some(r#"{"message":"hi"}"#),
            ),
            ("DELETE", "/api/v1/braincore/knowledge/doc-1", None),
        ] {
            let method = Method::from_bytes(method_str.as_bytes()).unwrap();
            let builder = Request::builder().method(method.clone()).uri(path);
            let req = match body {
                Some(b) => builder
                    .header("Content-Type", "application/json")
                    .body(Body::from(b))
                    .unwrap(),
                None => builder.body(Body::empty()).unwrap(),
            };
            let resp = router.clone().oneshot(req).await.expect("response");
            // Proxy to unreachable upstream → 502 Bad Gateway
            assert_eq!(
                resp.status(),
                StatusCode::BAD_GATEWAY,
                "expected 502 for {method_str} {path}"
            );
        }

        unsafe {
            if let Some(v) = saved_internal {
                std::env::set_var("BRAINCORE_INTERNAL_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_INTERNAL_URL");
            }
            if let Some(v) = saved_url {
                std::env::set_var("BRAINCORE_URL", v);
            } else {
                std::env::remove_var("BRAINCORE_URL");
            }
        }
    }
}
