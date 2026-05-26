use axum::{extract::State, http::HeaderMap, response::IntoResponse, Json};
use chrono::{Duration, Utc};
use serde::{Deserialize, Serialize};
use std::sync::Arc;

use crate::models::{
    audit, get_session, hash_password, AppState, SecuritySettings, SessionInfo, UserRole,
};

fn request_ip(headers: &HeaderMap) -> Option<String> {
    headers
        .get("x-forwarded-for")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.split(',').next())
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| {
            headers
                .get("x-real-ip")
                .and_then(|value| value.to_str().ok())
                .map(str::to_string)
        })
}

fn ip_allowed(ip: Option<&str>, allowlist: &[String], blocklist: &[String]) -> bool {
    let Some(ip) = ip else {
        return allowlist.is_empty();
    };
    if blocklist.iter().any(|entry| entry == ip) {
        return false;
    }
    allowlist.is_empty() || allowlist.iter().any(|entry| entry == ip)
}

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct ChallengeResponse {
    pub challenge_id: String,
    pub nonce: String,
    pub expires_in_seconds: i64,
}

#[derive(Debug, Serialize, Deserialize)]
pub(crate) struct AuthRequest {
    pub challenge_id: String,
    pub signature: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct LoginRequest {
    pub username: String,
    pub password: String,
}

fn matches_login_identifier(user: &crate::models::IndrajalaUser, identifier: &str) -> bool {
    let identifier = identifier.trim();
    if identifier.is_empty() {
        return false;
    }

    if user.username.eq_ignore_ascii_case(identifier) {
        return true;
    }

    if let Some(email) = &user.email {
        if email.eq_ignore_ascii_case(identifier) {
            return true;
        }
    }

    let Some(local_part) = identifier.split_once('@').map(|(local_part, _)| local_part) else {
        return false;
    };

    if user.username.eq_ignore_ascii_case(local_part) {
        return true;
    }

    user.email
        .as_ref()
        .and_then(|email| {
            email
                .split_once('@')
                .map(|(email_local_part, _)| email_local_part)
        })
        .is_some_and(|email_local_part| email_local_part.eq_ignore_ascii_case(local_part))
}

pub(crate) async fn challenge_handler(
    State(state): State<Arc<AppState>>,
) -> Json<ChallengeResponse> {
    let challenge = state.auth_manager.issue_challenge().await;
    let seconds = (challenge.expires_at - Utc::now()).num_seconds();
    Json(ChallengeResponse {
        challenge_id: challenge.challenge_id.to_string(),
        nonce: challenge.nonce,
        expires_in_seconds: seconds,
    })
}

pub(crate) async fn auth_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<AuthRequest>,
) -> impl IntoResponse {
    match state
        .auth_manager
        .verify_challenge(&body.challenge_id, &body.signature, None)
        .await
    {
        Ok(token) => (
            axum::http::StatusCode::OK,
            Json(serde_json::json!({
                "token": token,
                "expires_in": state.config.security.session_ttl_seconds
            })),
        )
            .into_response(),
        Err(error) => (
            axum::http::StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

pub(crate) async fn login_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<LoginRequest>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    let ip = request_ip(&headers);
    let policy = state
        .backend
        .read()
        .await
        .workspaces
        .get("ws-prod")
        .cloned();
    if let Some(policy) = &policy {
        if !ip_allowed(ip.as_deref(), &policy.ip_allowlist, &policy.ip_blocklist) {
            audit(
                &state,
                &body.username,
                &UserRole::Viewer,
                "LOGIN_IP_DENIED",
                ip.as_deref().unwrap_or("unknown"),
                false,
            );
            return (
                axum::http::StatusCode::FORBIDDEN,
                Json(serde_json::json!({"error":"IP not allowed by workspace policy"})),
            )
                .into_response();
        }
    }
    let identifier = body.username.trim();
    let password_hash = hash_password(&body.password);
    let found = state
        .users
        .read()
        .await
        .values()
        .find(|user| {
            matches_login_identifier(user, identifier)
                && user.password_hash == password_hash
                && user.active
        })
        .map(|user| {
            (
                user.id.clone(),
                user.username.clone(),
                user.role.clone(),
                user.display_name.clone(),
                user.force_password_change,
            )
        });

    match found {
        None => {
            audit(
                &state,
                identifier,
                &UserRole::Viewer,
                "LOGIN_FAIL",
                "/api/v1/auth/login",
                false,
            );
            if let Ok(store) = state.storage.sqlite.try_lock() {
                let _ = store.record_failed_auth(None, "invalid credentials");
            }
            (
                axum::http::StatusCode::UNAUTHORIZED,
                Json(serde_json::json!({"error":"Invalid credentials"})),
            )
                .into_response()
        }
        Some((user_id, username, role, display_name, force_password_change)) => {
            if let Some(policy) = &policy {
                // Same-user, same-credentials login should never be a hard
                // lockout. The cap is to bound *fan-out*, not to deny a
                // legitimate operator a fresh seat. So while at-or-over the
                // cap, evict the oldest session(s) for this user and proceed.
                let cap = policy.max_sessions_per_user as usize;
                let mut sessions = state.sessions.write().await;
                let mut owned: Vec<(String, chrono::DateTime<chrono::Utc>)> = sessions
                    .iter()
                    .filter(|(_, s)| s.user_id == user_id)
                    .map(|(t, s)| (t.clone(), s.expires_at))
                    .collect();
                if owned.len() >= cap {
                    owned.sort_by_key(|(_, exp)| *exp);
                    let to_evict = owned.len().saturating_sub(cap.saturating_sub(1));
                    for (token, _) in owned.iter().take(to_evict) {
                        sessions.remove(token);
                        if let Ok(store) = state.storage.sqlite.try_lock() {
                            let _ = store.revoke_session(token);
                        }
                    }
                    audit(
                        &state,
                        &username,
                        &role,
                        "LOGIN_SESSION_EVICTED",
                        &format!("evicted={to_evict} cap={cap}"),
                        true,
                    );
                }
                drop(sessions);
            }
            let token = uuid::Uuid::new_v4().to_string();
            let expires_at =
                Utc::now() + Duration::seconds(state.config.security.session_ttl_seconds as i64);
            state.sessions.write().await.insert(
                token.clone(),
                SessionInfo {
                    user_id: user_id.clone(),
                    username: username.clone(),
                    role: role.clone(),
                    expires_at,
                },
            );
            state
                .metrics
                .set_active_sessions(state.sessions.read().await.len() as u64);
            if let Some(user) = state.users.write().await.get_mut(&user_id) {
                user.last_login = Some(Utc::now().to_rfc3339());
            }
            if let Ok(store) = state.storage.sqlite.try_lock() {
                let _ = store.save_session(&token, &username, &expires_at);
            }
            audit(
                &state,
                &username,
                &role,
                "LOGIN",
                "/api/v1/auth/login",
                true,
            );
            (
                axum::http::StatusCode::OK,
                Json(serde_json::json!({
                    "token": token,
                    "username": username,
                    "role": role.label(),
                    "display_name": display_name,
                    "user_id": user_id,
                    "force_password_change": force_password_change,
                })),
            )
                .into_response()
        }
    }
}

pub(crate) async fn logout_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> Json<serde_json::Value> {
    state.metrics.inc_api_requests(1);
    if let Some(token) = headers
        .get("Authorization")
        .and_then(|value| value.to_str().ok())
        .and_then(|value| value.strip_prefix("Bearer "))
    {
        if let Some(session) = state.sessions.write().await.remove(token) {
            audit(
                &state,
                &session.username,
                &session.role,
                "LOGOUT",
                "/api/v1/auth/logout",
                true,
            );
        }
        if let Ok(store) = state.storage.sqlite.try_lock() {
            let _ = store.revoke_session(token);
        }
    }
    state
        .metrics
        .set_active_sessions(state.sessions.read().await.len() as u64);
    Json(serde_json::json!({"status":"ok"}))
}

pub(crate) async fn me_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    match get_session(&state, &headers).await {
        Some(session) => {
            let users = state.users.read().await;
            let profile = users.get(&session.user_id);
            Json(serde_json::json!({
                "authenticated": true,
                "user": {
                    "id": session.user_id,
                    "username": session.username,
                    "role": session.role.label(),
                    "role_key": session.role.key(),
                    "display_name": profile.and_then(|user| user.display_name.clone()),
                    "email": profile.and_then(|user| user.email.clone()),
                    "active": profile.map(|user| user.active).unwrap_or(true),
                    "last_login": profile.and_then(|user| user.last_login.clone()),
                    "force_password_change": profile.map(|user| user.force_password_change).unwrap_or(false),
                },
                "capabilities": {
                    "can_view_dashboard": true,
                    "can_manage_clusters": session.role.level() >= UserRole::Admin.level(),
                    "can_execute_healing": session.role.level() >= UserRole::Admin.level(),
                    "can_execute_terminal": session.role.level() >= UserRole::Admin.level(),
                    "can_manage_users": session.role.level() >= UserRole::SuperAdmin.level(),
                    "can_manage_security": session.role.level() >= UserRole::SuperAdmin.level(),
                    "can_manage_ai": session.role.level() >= UserRole::SuperAdmin.level(),
                    "can_view_audit": session.role.level() >= UserRole::SuperAdmin.level()
                }
            }))
            .into_response()
        }
        None => Json(serde_json::json!({
            "authenticated": false,
            "user": serde_json::Value::Null,
            "capabilities": {
                "can_view_dashboard": true,
                "can_manage_clusters": false,
                "can_execute_healing": false,
                "can_execute_terminal": false,
                "can_manage_users": false,
                "can_manage_security": false,
                "can_manage_ai": false,
                "can_view_audit": false
            }
        }))
        .into_response(),
    }
}

fn validate_password_policy(password: &str, security: &SecuritySettings) -> Result<(), String> {
    if password.len() < security.password_min_length as usize {
        return Err(format!(
            "Password must be at least {} characters",
            security.password_min_length
        ));
    }
    if !password.chars().any(char::is_uppercase) {
        return Err("Password must include an uppercase letter".to_string());
    }
    if !password.chars().any(|ch| ch.is_ascii_digit()) {
        return Err("Password must include a digit".to_string());
    }
    if !password.chars().any(|ch| !ch.is_ascii_alphanumeric()) {
        return Err("Password must include a symbol".to_string());
    }
    Ok(())
}

#[derive(Debug, Deserialize)]
pub(crate) struct ChangePasswordRequest {
    pub current_password: String,
    pub new_password: String,
}

pub(crate) async fn change_password_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ChangePasswordRequest>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    let Some(session) = get_session(&state, &headers).await else {
        return (
            axum::http::StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"Authentication required"})),
        )
            .into_response();
    };

    let mut users = state.users.write().await;
    let Some(user) = users.get_mut(&session.user_id) else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"User not found"})),
        )
            .into_response();
    };

    if hash_password(&body.current_password) != user.password_hash {
        audit(
            &state,
            &session.username,
            &session.role,
            "CHANGE_PASSWORD_FAIL",
            "invalid current password",
            false,
        );
        return (
            axum::http::StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"Current password is incorrect"})),
        )
            .into_response();
    }

    let security = state.security.read().await.clone();
    if let Err(error) = validate_password_policy(&body.new_password, &security) {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error": error})),
        )
            .into_response();
    }

    user.password_hash = hash_password(&body.new_password);
    user.force_password_change = false;
    user.password_reset_token = None;
    user.password_reset_expires_at = None;
    let persisted = user.clone();
    drop(users);

    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("users", &persisted.id, &persisted);
    }

    audit(
        &state,
        &session.username,
        &session.role,
        "CHANGE_PASSWORD",
        &session.user_id,
        true,
    );
    Json(serde_json::json!({"status":"ok"})).into_response()
}

#[derive(Debug, Deserialize)]
pub(crate) struct RequestPasswordReset {
    pub username: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ResetPasswordRequest {
    pub token: String,
    pub new_password: String,
}

pub(crate) async fn request_password_reset_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<RequestPasswordReset>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    let session = match get_session(&state, &headers).await {
        Some(s) => s,
        None => {
            return (
                axum::http::StatusCode::UNAUTHORIZED,
                Json(serde_json::json!({"error":"Authentication required"})),
            )
                .into_response();
        }
    };

    if session.role.level() < UserRole::Admin.level() {
        audit(
            &state,
            &session.username,
            &session.role,
            "REQUEST_PASSWORD_RESET_DENIED",
            &body.username,
            false,
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({"error":"Admin role required"})),
        )
            .into_response();
    }

    let mut users = state.users.write().await;
    let user = match users.values_mut().find(|u| u.username == body.username) {
        Some(u) => u,
        None => {
            return (
                axum::http::StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"User not found"})),
            )
                .into_response();
        }
    };

    let token = uuid::Uuid::new_v4().to_string();
    let expires_at = (Utc::now() + Duration::hours(24)).to_rfc3339();
    user.password_reset_token = Some(token.clone());
    user.password_reset_expires_at = Some(expires_at);
    let persisted = user.clone();
    drop(users);

    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("users", &persisted.id, &persisted);
    }

    audit(
        &state,
        &session.username,
        &session.role,
        "REQUEST_PASSWORD_RESET",
        &body.username,
        true,
    );
    Json(serde_json::json!({
        "status": "ok",
        "reset_token": token,
        "message": "Password reset token generated (admin view only — share securely)"
    }))
    .into_response()
}

pub(crate) async fn reset_password_handler(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ResetPasswordRequest>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);

    let security = state.security.read().await.clone();
    if let Err(error) = validate_password_policy(&body.new_password, &security) {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error": error})),
        )
            .into_response();
    }

    let mut users = state.users.write().await;
    let user = match users
        .values_mut()
        .find(|u| u.password_reset_token.as_deref() == Some(&body.token))
    {
        Some(u) => u,
        None => {
            return (
                axum::http::StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"Invalid or expired reset token"})),
            )
                .into_response();
        }
    };

    if let Some(expires_at) = &user.password_reset_expires_at {
        if let Ok(expires) = chrono::DateTime::parse_from_rfc3339(expires_at) {
            if Utc::now() > expires.with_timezone(&Utc) {
                return (
                    axum::http::StatusCode::GONE,
                    Json(serde_json::json!({"error":"Reset token has expired"})),
                )
                    .into_response();
            }
        }
    }

    user.password_hash = hash_password(&body.new_password);
    user.force_password_change = false;
    user.password_reset_token = None;
    user.password_reset_expires_at = None;
    let username = user.username.clone();
    let persisted = user.clone();
    drop(users);

    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("users", &persisted.id, &persisted);
    }

    audit(
        &state,
        &username,
        &UserRole::Viewer,
        "RESET_PASSWORD",
        &username,
        true,
    );
    Json(serde_json::json!({"status":"ok","message":"Password has been reset"})).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::HeaderValue;

    #[test]
    fn request_ip_prefers_forwarded_for_then_real_ip_and_ignores_blanks() {
        let mut headers = HeaderMap::new();
        assert_eq!(request_ip(&headers), None);

        headers.insert("x-real-ip", HeaderValue::from_static("10.0.0.5"));
        assert_eq!(request_ip(&headers).as_deref(), Some("10.0.0.5"));

        headers.insert(
            "x-forwarded-for",
            HeaderValue::from_static(" 203.0.113.10, 10.0.0.5 "),
        );
        assert_eq!(request_ip(&headers).as_deref(), Some("203.0.113.10"));

        headers.insert("x-forwarded-for", HeaderValue::from_static("   "));
        assert_eq!(request_ip(&headers).as_deref(), Some("10.0.0.5"));
    }

    #[test]
    fn ip_policy_supports_default_allow_allowlist_and_blocklist() {
        assert!(ip_allowed(None, &[], &[]));
        assert!(!ip_allowed(None, &["10.0.0.1".to_string()], &[]));
        assert!(ip_allowed(Some("10.0.0.1"), &[], &[]));
        assert!(ip_allowed(Some("10.0.0.1"), &["10.0.0.1".to_string()], &[]));
        assert!(!ip_allowed(
            Some("10.0.0.2"),
            &["10.0.0.1".to_string()],
            &[]
        ));
        assert!(!ip_allowed(
            Some("10.0.0.1"),
            &["10.0.0.1".to_string()],
            &["10.0.0.1".to_string()]
        ));
    }

    #[test]
    fn password_policy_reports_each_missing_requirement() {
        let mut security = SecuritySettings {
            password_min_length: 10,
            ..SecuritySettings::default()
        };
        assert!(validate_password_policy("Strong!2026", &security).is_ok());
        assert_eq!(
            validate_password_policy("S1!", &security).unwrap_err(),
            "Password must be at least 10 characters"
        );

        security.password_min_length = 4;
        assert_eq!(
            validate_password_policy("lowercase1!", &security).unwrap_err(),
            "Password must include an uppercase letter"
        );
        assert_eq!(
            validate_password_policy("NoDigits!", &security).unwrap_err(),
            "Password must include a digit"
        );
        assert_eq!(
            validate_password_policy("NoSymbol1", &security).unwrap_err(),
            "Password must include a symbol"
        );
    }

    // ── Integration tests using the full router ───────────────────────────────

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
        hash_password, AppState, IndrajalaUser, SecuritySettings, SessionInfo, UserRole,
    };
    use crate::routes::build_routes;
    use crate::terminal_subsystem::TerminalSubsystem;

    fn temp_root() -> std::path::PathBuf {
        std::env::temp_dir().join(format!("indrajala-auth-tests-{}", uuid::Uuid::new_v4()))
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
            "user-root".to_string(),
            IndrajalaUser {
                id: "user-root".to_string(),
                username: "root".to_string(),
                password_hash: hash_password("Root!2026"),
                role: UserRole::SuperAdmin,
                email: Some("root@example.test".to_string()),
                display_name: Some("Root User".to_string()),
                created_at: Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: false,
                password_reset_token: None,
                password_reset_expires_at: None,
            },
        );
        users.insert(
            "user-admin".to_string(),
            IndrajalaUser {
                id: "user-admin".to_string(),
                username: "admin".to_string(),
                password_hash: hash_password("Admin!2026"),
                role: UserRole::SuperAdmin,
                email: None,
                display_name: Some("Administrator".to_string()),
                created_at: Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: false,
                password_reset_token: None,
                password_reset_expires_at: None,
            },
        );
        users.insert(
            "user-inactive".to_string(),
            IndrajalaUser {
                id: "user-inactive".to_string(),
                username: "inactive".to_string(),
                password_hash: hash_password("Inactive!2026"),
                role: UserRole::Viewer,
                email: None,
                display_name: None,
                created_at: Utc::now().to_rfc3339(),
                active: false,
                last_login: None,
                force_password_change: false,
                password_reset_token: None,
                password_reset_expires_at: None,
            },
        );
        users.insert(
            "user-force-change".to_string(),
            IndrajalaUser {
                id: "user-force-change".to_string(),
                username: "changepass".to_string(),
                password_hash: hash_password("Change!2026"),
                role: UserRole::Viewer,
                email: None,
                display_name: None,
                created_at: Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: true,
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
                    user_id: format!("user-{}", token.trim_end_matches("-tok")),
                    username: token.trim_end_matches("-tok").to_string(),
                    role,
                    expires_at: Utc::now() + Duration::minutes(30),
                },
            );
        }
        // Valid session that maps back to user-root for change-password tests
        sessions.insert(
            "root-tok".to_string(),
            SessionInfo {
                user_id: "user-root".to_string(),
                username: "root".to_string(),
                role: UserRole::SuperAdmin,
                expires_at: Utc::now() + Duration::minutes(30),
            },
        );
        // Expired session
        sessions.insert(
            "expired-tok".to_string(),
            SessionInfo {
                user_id: "user-root".to_string(),
                username: "root".to_string(),
                role: UserRole::SuperAdmin,
                expires_at: Utc::now() - Duration::minutes(5),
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

    async fn call_route(
        state: Arc<AppState>,
        method: Method,
        uri: &str,
        token: Option<&str>,
        body: Option<Value>,
    ) -> (StatusCode, Value) {
        let router = build_routes(state);
        let response = router
            .oneshot(make_request(method, uri, token, body))
            .await
            .expect("response");
        let status = response.status();
        let bytes = to_bytes(response.into_body(), 1_000_000)
            .await
            .expect("bytes");
        let body = if bytes.is_empty() {
            Value::Null
        } else {
            serde_json::from_slice(&bytes)
                .unwrap_or_else(|_| json!({"raw": String::from_utf8_lossy(&bytes).to_string()}))
        };
        (status, body)
    }

    // ── /challenge ────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn challenge_handler_returns_challenge_id_and_nonce() {
        let (status, body) = call_route(
            test_state(),
            Method::GET,
            "/api/v1/auth/challenge",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(body.get("challenge_id").is_some(), "missing challenge_id");
        assert!(body.get("nonce").is_some(), "missing nonce");
        assert!(body.get("expires_in_seconds").is_some());
    }

    // ── /verify ───────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn verify_handler_rejects_invalid_challenge() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/verify",
            None,
            Some(json!({
                "challenge_id": "00000000-0000-0000-0000-000000000000",
                "signature": "badsig"
            })),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert!(body.get("error").is_some());
    }

    // ── /login ────────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn login_handler_succeeds_with_correct_credentials() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"root","password":"Root!2026"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert!(
            body.get("token").is_some(),
            "token missing from login response"
        );
        assert_eq!(body["username"], "root");
        assert!(body.get("role").is_some());
        assert!(body.get("user_id").is_some());
    }

    #[tokio::test]
    async fn login_handler_accepts_email_identity_for_username_backed_users() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"admin@indrajala.io","password":"Admin!2026"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["username"], "admin");
        assert_eq!(body["role"], "SUPER ADMIN");
        assert!(body.get("token").is_some());
    }

    #[tokio::test]
    async fn login_handler_rejects_wrong_password() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"root","password":"WrongPass!999"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Invalid credentials");
    }

    #[tokio::test]
    async fn login_handler_rejects_unknown_user() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"nobody","password":"SomePass!1"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Invalid credentials");
    }

    #[tokio::test]
    async fn login_handler_rejects_inactive_user() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"inactive","password":"Inactive!2026"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Invalid credentials");
    }

    #[tokio::test]
    async fn login_handler_exposes_force_password_change_flag() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/login",
            None,
            Some(json!({"username":"changepass","password":"Change!2026"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["force_password_change"], true);
    }

    // ── /logout ───────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn logout_handler_returns_ok_for_valid_token() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/logout",
            Some("viewer-tok"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
    }

    #[tokio::test]
    async fn logout_handler_returns_ok_without_token() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/logout",
            None,
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
    }

    // ── /me ───────────────────────────────────────────────────────────────────

    #[tokio::test]
    async fn me_handler_returns_authenticated_for_valid_session() {
        let (status, body) = call_route(
            test_state(),
            Method::GET,
            "/api/v1/auth/me",
            Some("admin-tok"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["authenticated"], true);
        assert!(body["user"]["username"].is_string());
    }

    #[tokio::test]
    async fn me_handler_returns_unauthenticated_without_token() {
        let (status, body) =
            call_route(test_state(), Method::GET, "/api/v1/auth/me", None, None).await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["authenticated"], false);
        assert_eq!(body["capabilities"]["can_manage_clusters"], false);
        assert_eq!(body["capabilities"]["can_view_dashboard"], true);
    }

    #[tokio::test]
    async fn me_handler_returns_unauthenticated_for_expired_token() {
        let (status, body) = call_route(
            test_state(),
            Method::GET,
            "/api/v1/auth/me",
            Some("expired-tok"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["authenticated"], false);
    }

    #[tokio::test]
    async fn me_handler_viewer_cannot_manage_clusters() {
        let (status, body) = call_route(
            test_state(),
            Method::GET,
            "/api/v1/auth/me",
            Some("viewer-tok"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["authenticated"], true);
        assert_eq!(body["capabilities"]["can_manage_clusters"], false);
        assert_eq!(body["capabilities"]["can_manage_users"], false);
    }

    #[tokio::test]
    async fn me_handler_super_admin_gets_all_capabilities() {
        let (status, body) = call_route(
            test_state(),
            Method::GET,
            "/api/v1/auth/me",
            Some("super-tok"),
            None,
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["capabilities"]["can_manage_users"], true);
        assert_eq!(body["capabilities"]["can_manage_security"], true);
        assert_eq!(body["capabilities"]["can_manage_ai"], true);
        assert_eq!(body["capabilities"]["can_view_audit"], true);
    }

    // ── /change-password ──────────────────────────────────────────────────────

    #[tokio::test]
    async fn change_password_rejects_unauthenticated_request() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            None,
            Some(json!({"current_password":"Root!2026","new_password":"NewPass!2027"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Authentication required");
    }

    #[tokio::test]
    async fn change_password_rejects_wrong_current_password() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            Some("root-tok"),
            Some(json!({"current_password":"WrongCurrent!1","new_password":"NewPass!2027"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Current password is incorrect");
    }

    #[tokio::test]
    async fn change_password_rejects_new_password_too_short() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            Some("root-tok"),
            Some(json!({"current_password":"Root!2026","new_password":"Ab1!"})),
        )
        .await;
        // password_min_length defaults to 8, "Ab1!" is 4 chars
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(body["error"].as_str().unwrap().contains("least"));
    }

    #[tokio::test]
    async fn change_password_rejects_new_password_without_uppercase() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            Some("root-tok"),
            Some(json!({"current_password":"Root!2026","new_password":"lowercase1!ok"})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(body["error"].as_str().unwrap().contains("uppercase"));
    }

    #[tokio::test]
    async fn change_password_rejects_new_password_without_symbol() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            Some("root-tok"),
            Some(json!({"current_password":"Root!2026","new_password":"NoSymbol123"})),
        )
        .await;
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(body["error"].as_str().unwrap().contains("symbol"));
    }

    #[tokio::test]
    async fn change_password_succeeds_with_valid_credentials() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/change-password",
            Some("root-tok"),
            Some(json!({"current_password":"Root!2026","new_password":"NewStrong!2027"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
    }

    // ── /request-password-reset ───────────────────────────────────────────────

    #[tokio::test]
    async fn request_password_reset_rejects_unauthenticated() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/request-password-reset",
            None,
            Some(json!({"username":"root"})),
        )
        .await;
        assert_eq!(status, StatusCode::UNAUTHORIZED);
        assert_eq!(body["error"], "Authentication required");
    }

    #[tokio::test]
    async fn request_password_reset_rejects_viewer_role() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/request-password-reset",
            Some("viewer-tok"),
            Some(json!({"username":"root"})),
        )
        .await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["error"], "Admin role required");
    }

    #[tokio::test]
    async fn request_password_reset_returns_not_found_for_unknown_user() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/request-password-reset",
            Some("admin-tok"),
            Some(json!({"username":"nosuchuser"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(body["error"], "User not found");
    }

    #[tokio::test]
    async fn request_password_reset_succeeds_for_admin() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/request-password-reset",
            Some("admin-tok"),
            Some(json!({"username":"root"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
        assert!(body.get("reset_token").is_some());
    }

    // ── /reset-password ───────────────────────────────────────────────────────

    #[tokio::test]
    async fn reset_password_rejects_invalid_token() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/reset-password",
            None,
            Some(json!({"token":"no-such-token","new_password":"NewValid!2027"})),
        )
        .await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(body["error"], "Invalid or expired reset token");
    }

    #[tokio::test]
    async fn reset_password_rejects_weak_password() {
        let (status, body) = call_route(
            test_state(),
            Method::POST,
            "/api/v1/auth/reset-password",
            None,
            Some(json!({"token":"any","new_password":"weak"})),
        )
        .await;
        // password policy is checked before looking up token
        assert_eq!(status, StatusCode::BAD_REQUEST);
        assert!(body["error"].as_str().is_some());
    }

    #[tokio::test]
    async fn reset_password_uses_valid_token_and_succeeds() {
        // First, generate a reset token via request-password-reset
        let state = test_state();
        let router = build_routes(state.clone());
        let req = make_request(
            Method::POST,
            "/api/v1/auth/request-password-reset",
            Some("admin-tok"),
            Some(json!({"username":"root"})),
        );
        let resp = router.oneshot(req).await.expect("resp");
        let bytes = to_bytes(resp.into_body(), 100_000).await.unwrap();
        let reset_body: Value = serde_json::from_slice(&bytes).unwrap();
        let token = reset_body["reset_token"].as_str().unwrap().to_string();

        // Now use the token to reset
        let (status, body) = call_route(
            state,
            Method::POST,
            "/api/v1/auth/reset-password",
            None,
            Some(json!({"token": token, "new_password": "Reset!2027"})),
        )
        .await;
        assert_eq!(status, StatusCode::OK);
        assert_eq!(body["status"], "ok");
    }
}
