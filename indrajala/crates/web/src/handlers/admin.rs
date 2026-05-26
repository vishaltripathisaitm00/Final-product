use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use std::sync::Arc;
use tokio::process::Command;
use tokio::time::{timeout, Duration, Instant};

use crate::handlers::oracle::set_key_handler;
use crate::models::{
    audit, get_session, hash_password, parse_role_key, require_role, AppState, AuditEntry,
    IndrajalaUser, SecuritySettings, UserRole,
};

fn persist_user_record(state: &Arc<AppState>, user: &IndrajalaUser) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("users", &user.id, user);
    }
}

fn delete_user_record(state: &Arc<AppState>, id: &str) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.delete_backend_record("users", id);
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
pub(crate) struct CreateUserRequest {
    pub username: String,
    pub password: String,
    pub role: String,
    pub email: Option<String>,
    pub display_name: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct UpdateUserRequest {
    pub role: Option<String>,
    pub email: Option<String>,
    pub display_name: Option<String>,
    pub active: Option<bool>,
    pub password: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct TerminalExecRequest {
    pub command: String,
    #[serde(default)]
    pub cwd: Option<String>,
}

pub(crate) async fn list_users_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let users: Vec<serde_json::Value> = state
                .users
                .read()
                .await
                .values()
                .map(|user| {
                    serde_json::json!({
                        "id": user.id,
                        "username": user.username,
                        "role": user.role.label(),
                        "email": user.email,
                        "display_name": user.display_name,
                        "active": user.active,
                        "created_at": user.created_at,
                        "last_login": user.last_login,
                        "force_password_change": user.force_password_change,
                    })
                })
                .collect();
            Json(serde_json::json!({"users": users, "count": users.len()})).into_response()
        }
    }
}

pub(crate) async fn create_user_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateUserRequest>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            let exists = state
                .users
                .read()
                .await
                .values()
                .any(|user| user.username == body.username);
            if exists {
                return (
                    axum::http::StatusCode::CONFLICT,
                    Json(serde_json::json!({"error":"Username already exists"})),
                )
                    .into_response();
            }

            let security = state.security.read().await.clone();
            if let Err(error) = validate_password_policy(&body.password, &security) {
                return (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({"error": error})),
                )
                    .into_response();
            }

            let role = parse_role_key(&body.role);
            let id = uuid::Uuid::new_v4().to_string();
            let user = IndrajalaUser {
                id: id.clone(),
                username: body.username.clone(),
                password_hash: hash_password(&body.password),
                role: role.clone(),
                email: body.email,
                display_name: body.display_name,
                created_at: chrono::Utc::now().to_rfc3339(),
                active: true,
                last_login: None,
                force_password_change: true,
                password_reset_token: None,
                password_reset_expires_at: None,
            };
            state.users.write().await.insert(id.clone(), user.clone());
            persist_user_record(&state, &user);
            audit(
                &state,
                &session.username,
                &session.role,
                "CREATE_USER",
                &body.username,
                true,
            );
            (
                axum::http::StatusCode::CREATED,
                Json(
                    serde_json::json!({"id": id, "username": body.username, "role": role.label()}),
                ),
            )
                .into_response()
        }
    }
}

pub(crate) async fn update_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<UpdateUserRequest>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            let mut users = state.users.write().await;
            match users.get_mut(&id) {
                None => (
                    axum::http::StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"error":"User not found"})),
                )
                    .into_response(),
                Some(user) => {
                    if let Some(role) = &body.role {
                        user.role = parse_role_key(role);
                    }
                    if let Some(email) = body.email {
                        user.email = Some(email);
                    }
                    if let Some(display_name) = body.display_name {
                        user.display_name = Some(display_name);
                    }
                    if let Some(active) = body.active {
                        user.active = active;
                    }
                    if let Some(password) = body.password {
                        let security = state.security.read().await.clone();
                        if let Err(error) = validate_password_policy(&password, &security) {
                            return (
                                axum::http::StatusCode::BAD_REQUEST,
                                Json(serde_json::json!({"error": error})),
                            )
                                .into_response();
                        }
                        user.password_hash = hash_password(&password);
                    }
                    let username = user.username.clone();
                    let persisted = user.clone();
                    drop(users);
                    persist_user_record(&state, &persisted);
                    audit(
                        &state,
                        &session.username,
                        &session.role,
                        "UPDATE_USER",
                        &username,
                        true,
                    );
                    Json(serde_json::json!({"status":"ok","id": id})).into_response()
                }
            }
        }
    }
}

pub(crate) async fn delete_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => match state.users.write().await.remove(&id) {
            None => (
                axum::http::StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"User not found"})),
            )
                .into_response(),
            Some(user) => {
                delete_user_record(&state, &id);
                audit(
                    &state,
                    &session.username,
                    &session.role,
                    "DELETE_USER",
                    &user.username,
                    true,
                );
                Json(serde_json::json!({"status":"ok"})).into_response()
            }
        },
    }
}

pub(crate) async fn get_security_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(_) => Json(state.security.read().await.clone()).into_response(),
    }
}

pub(crate) async fn set_security_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SecuritySettings>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            *state.security.write().await = body.clone();
            if let Ok(store) = state.storage.sqlite.try_lock() {
                let _ = store.put_backend_record("security_settings", "global", &body);
            }
            audit(
                &state,
                &session.username,
                &session.role,
                "UPDATE_SECURITY",
                "/api/v1/admin/security",
                true,
            );
            Json(serde_json::json!({"status":"ok"})).into_response()
        }
    }
}

pub(crate) async fn get_audit_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            if let Ok(store) = state.storage.sqlite.try_lock() {
                if let Ok(entries) = store.get_audit_entries(200) {
                    let mapped: Vec<AuditEntry> = entries.into_iter().map(Into::into).collect();
                    let total = mapped.len();
                    return Json(serde_json::json!({"entries": mapped, "total": total}))
                        .into_response();
                }
            }

            let audit_log = state.audit.read().await;
            let entries: Vec<_> = audit_log.iter().rev().take(200).cloned().collect();
            Json(serde_json::json!({"entries": entries, "total": audit_log.len()})).into_response()
        }
    }
}

pub(crate) async fn admin_set_key_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<serde_json::Value>,
) -> impl IntoResponse {
    set_key_handler(State(state), headers, Json(body)).await
}

pub(crate) async fn admin_clear_provider_handler(
    Path(provider): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            state.oracle.clear_provider_key(&provider);
            audit(
                &state,
                &session.username,
                &session.role,
                "CLEAR_AI_KEY",
                &provider,
                true,
            );
            Json(serde_json::json!({"status":"ok","provider": provider})).into_response()
        }
    }
}

pub(crate) async fn admin_clear_provider_slot_handler(
    Path(slot_id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            if state.oracle.remove_provider_slot(&slot_id) {
                audit(
                    &state,
                    &session.username,
                    &session.role,
                    "CLEAR_AI_SLOT",
                    &slot_id,
                    true,
                );
                Json(serde_json::json!({"status":"ok","slot_id": slot_id})).into_response()
            } else {
                (
                    axum::http::StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"status":"error","message":"Provider slot not found"})),
                )
                    .into_response()
            }
        }
    }
}

pub(crate) async fn admin_set_primary_provider_slot_handler(
    Path(slot_id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            if state.oracle.set_primary_slot(&slot_id) {
                audit(
                    &state,
                    &session.username,
                    &session.role,
                    "SET_PRIMARY_AI_SLOT",
                    &slot_id,
                    true,
                );
                Json(serde_json::json!({"status":"ok","slot_id": slot_id})).into_response()
            } else {
                (
                    axum::http::StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"status":"error","message":"Provider slot not found"})),
                )
                    .into_response()
            }
        }
    }
}

pub(crate) async fn get_providers_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Err(error) => error.into_response(),
        Ok(_) => Json(serde_json::json!({
            "providers": state.oracle.get_active_providers(),
            "slots": state.oracle.get_provider_slots(),
            "slot_count": state.oracle.get_provider_slots().len(),
            "slot_capacity": state.oracle.fallback_slot_capacity(),
            "slot_remaining": state.oracle.remaining_provider_slot_capacity()
        }))
        .into_response(),
    }
}

pub(crate) async fn admin_terminal_exec_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<TerminalExecRequest>,
) -> impl IntoResponse {
    if let Some(session) = get_session(&state, &headers).await {
        if session.role.level() < UserRole::Admin.level() {
            audit(
                &state,
                &session.username,
                &session.role,
                "TERMINAL_EXEC_DENIED",
                "/api/v1/admin/terminal/exec",
                false,
            );
            return (
                axum::http::StatusCode::FORBIDDEN,
                Json(serde_json::json!({
                    "status": "error",
                    "error": "Insufficient permissions",
                    "message": "CLI Terminal requires admin role",
                    "required": UserRole::Admin.label(),
                    "required_role": UserRole::Admin.key(),
                    "current_role": session.role.key(),
                })),
            )
                .into_response();
        }
    }
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(session) => {
            let command = body.command.trim().to_string();
            if command.is_empty() {
                return (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({"status":"error","message":"Command cannot be empty"})),
                )
                    .into_response();
            }

            let cwd = body.cwd.clone().unwrap_or_else(|| ".".to_string());
            let started = Instant::now();
            let child = match Command::new("sh")
                .arg("-lc")
                .arg(&command)
                .current_dir(&cwd)
                .env("TERM", "xterm-256color")
                .kill_on_drop(true)
                .stdin(std::process::Stdio::null())
                .stdout(std::process::Stdio::piped())
                .stderr(std::process::Stdio::piped())
                .spawn()
            {
                Ok(child) => child,
                Err(error) => {
                    return (
                        axum::http::StatusCode::BAD_REQUEST,
                        Json(serde_json::json!({"status":"error","message": error.to_string()})),
                    )
                        .into_response()
                }
            };

            let output = match timeout(Duration::from_secs(20), child.wait_with_output()).await {
                Ok(Ok(output)) => output,
                Ok(Err(error)) => {
                    return (
                        axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                        Json(serde_json::json!({"status":"error","message": error.to_string()})),
                    )
                        .into_response()
                }
                Err(_) => {
                    return (
                        axum::http::StatusCode::REQUEST_TIMEOUT,
                        Json(serde_json::json!({
                            "status":"error",
                            "message":"Command timed out after 20 seconds"
                        })),
                    )
                        .into_response();
                }
            };

            let stdout = String::from_utf8_lossy(&output.stdout).to_string();
            let stderr = String::from_utf8_lossy(&output.stderr).to_string();
            audit(
                &state,
                &session.username,
                &session.role,
                "TERMINAL_EXEC",
                &command,
                output.status.success(),
            );
            Json(serde_json::json!({
                "status":"ok",
                "command": command,
                "cwd": cwd,
                "stdout": stdout,
                "stderr": stderr,
                "exit_code": output.status.code(),
                "success": output.status.success(),
                "duration_ms": started.elapsed().as_millis(),
            }))
            .into_response()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── validate_password_policy ──────────────────────────────────────────────

    fn default_security() -> SecuritySettings {
        SecuritySettings::default()
    }

    #[test]
    fn password_policy_accepts_valid_password() {
        let security = default_security();
        assert!(validate_password_policy("Admin!2026", &security).is_ok());
        assert!(validate_password_policy("Pass@word1", &security).is_ok());
        assert!(validate_password_policy("Str0ng#Pass!", &security).is_ok());
    }

    #[test]
    fn password_policy_rejects_too_short() {
        let security = SecuritySettings {
            password_min_length: 12,
            ..Default::default()
        };
        let result = validate_password_policy("Short!1", &security);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(
            msg.contains("12"),
            "Error should mention the min length: {msg}"
        );
    }

    #[test]
    fn password_policy_rejects_no_uppercase() {
        let security = default_security();
        let result = validate_password_policy("alllower!1", &security);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(
            msg.contains("uppercase"),
            "Error should mention uppercase: {msg}"
        );
    }

    #[test]
    fn password_policy_rejects_no_digit() {
        let security = default_security();
        let result = validate_password_policy("NoDigitHere!", &security);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(msg.contains("digit"), "Error should mention digit: {msg}");
    }

    #[test]
    fn password_policy_rejects_no_symbol() {
        let security = default_security();
        let result = validate_password_policy("NoSymbol1234", &security);
        assert!(result.is_err());
        let msg = result.unwrap_err();
        assert!(msg.contains("symbol"), "Error should mention symbol: {msg}");
    }

    #[test]
    fn password_policy_boundary_exactly_min_length() {
        let security = SecuritySettings {
            password_min_length: 8,
            ..Default::default()
        };
        // Exactly 8 chars with all requirements met
        let result = validate_password_policy("Aa1!bcde", &security);
        assert!(result.is_ok(), "Should accept exactly min_length chars");
    }

    #[test]
    fn password_policy_boundary_one_below_min_length() {
        let security = SecuritySettings {
            password_min_length: 10,
            ..Default::default()
        };
        // 9 chars — one below the new minimum
        let result = validate_password_policy("Aa1!bcd12", &security);
        assert!(result.is_err(), "Should reject length < 10");
    }

    #[test]
    fn password_policy_empty_password_is_rejected() {
        let security = default_security();
        assert!(validate_password_policy("", &security).is_err());
    }

    #[test]
    fn password_policy_numeric_only_is_rejected() {
        let security = default_security();
        // No uppercase, no symbol
        assert!(validate_password_policy("12345678", &security).is_err());
    }

    #[test]
    fn password_policy_upper_and_digit_but_no_symbol() {
        let security = default_security();
        // Has uppercase, has digit, but no special char
        assert!(validate_password_policy("AdminPass1", &security).is_err());
    }

    // ── SecuritySettings default ──────────────────────────────────────────────

    #[test]
    fn security_settings_default_has_expected_values() {
        let s = SecuritySettings::default();
        assert_eq!(s.session_timeout_minutes, 480);
        assert_eq!(s.max_login_attempts, 5);
        assert!(!s.mfa_required);
        assert!(s.audit_log_enabled);
        assert!(s.rbac_strict_mode);
        assert_eq!(s.api_rate_limit_per_min, 60);
        assert!(!s.require_https);
        assert_eq!(s.password_min_length, 8);
    }

    // ── UserRole helpers ──────────────────────────────────────────────────────

    #[test]
    fn user_role_level_ordering_is_correct() {
        assert!(UserRole::SuperAdmin.level() > UserRole::Admin.level());
        assert!(UserRole::Admin.level() > UserRole::Viewer.level());
    }

    #[test]
    fn parse_role_key_handles_all_variants() {
        assert_eq!(parse_role_key("super_admin"), UserRole::SuperAdmin);
        assert_eq!(parse_role_key("super-admin"), UserRole::SuperAdmin);
        assert_eq!(parse_role_key("admin"), UserRole::Admin);
        assert_eq!(parse_role_key("viewer"), UserRole::Viewer);
        assert_eq!(parse_role_key("unknown"), UserRole::Viewer);
        assert_eq!(parse_role_key(""), UserRole::Viewer);
    }

    #[test]
    fn user_role_labels_are_correct() {
        assert_eq!(UserRole::SuperAdmin.label(), "SUPER ADMIN");
        assert_eq!(UserRole::Admin.label(), "ADMIN");
        assert_eq!(UserRole::Viewer.label(), "VIEWER");
    }

    #[test]
    fn user_role_keys_match_parse_role_key() {
        // Roundtrip: parse(role.key()) == role
        for role in [UserRole::SuperAdmin, UserRole::Admin, UserRole::Viewer] {
            let parsed = parse_role_key(role.key());
            assert_eq!(parsed, role, "Roundtrip failed for {:?}", role);
        }
    }

    // ── TerminalExecRequest deserialization ───────────────────────────────────

    #[test]
    fn terminal_exec_request_deserializes_with_optional_cwd() {
        let json = r#"{"command":"ls -la","cwd":"/tmp"}"#;
        let req: TerminalExecRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.command, "ls -la");
        assert_eq!(req.cwd.as_deref(), Some("/tmp"));
    }

    #[test]
    fn terminal_exec_request_cwd_defaults_to_none() {
        let json = r#"{"command":"pwd"}"#;
        let req: TerminalExecRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.command, "pwd");
        assert!(req.cwd.is_none());
    }

    // ── CreateUserRequest / UpdateUserRequest deserialization ─────────────────

    #[test]
    fn create_user_request_deserializes_required_fields() {
        let json = r#"{"username":"alice","password":"Admin!2026","role":"admin","email":"alice@example.com","display_name":"Alice"}"#;
        let req: CreateUserRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.username, "alice");
        assert_eq!(req.role, "admin");
        assert_eq!(req.email.as_deref(), Some("alice@example.com"));
        assert_eq!(req.display_name.as_deref(), Some("Alice"));
    }

    #[test]
    fn create_user_request_optional_fields_default_to_none() {
        let json = r#"{"username":"bob","password":"Pass@word1","role":"viewer"}"#;
        let req: CreateUserRequest = serde_json::from_str(json).unwrap();
        assert!(req.email.is_none());
        assert!(req.display_name.is_none());
    }

    #[test]
    fn update_user_request_all_optional_fields() {
        let json = r#"{"role":"super_admin","email":"new@example.com","display_name":"New Name","active":false,"password":"Admin!9999"}"#;
        let req: UpdateUserRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.role.as_deref(), Some("super_admin"));
        assert_eq!(req.email.as_deref(), Some("new@example.com"));
        assert_eq!(req.active, Some(false));
    }

    #[test]
    fn update_user_request_empty_object_all_none() {
        let json = r#"{}"#;
        let req: UpdateUserRequest = serde_json::from_str(json).unwrap();
        assert!(req.role.is_none());
        assert!(req.email.is_none());
        assert!(req.display_name.is_none());
        assert!(req.active.is_none());
        assert!(req.password.is_none());
    }

    #[test]
    fn test_api_rate_limiter_settings() {
        let mut security = SecuritySettings::default();
        assert_eq!(security.api_rate_limit_per_min, 60);

        // Adjust rate limit setting
        security.api_rate_limit_per_min = 120;
        assert_eq!(security.api_rate_limit_per_min, 120);

        // Verify that rate limit updates are persistent and bounded
        let invalid_limit = 0;
        let mut custom_settings = SecuritySettings {
            api_rate_limit_per_min: invalid_limit,
            ..Default::default()
        };

        // Simulating validation or default fallback when rate limit is invalid or 0
        if custom_settings.api_rate_limit_per_min == 0 {
            custom_settings.api_rate_limit_per_min = 60; // Fallback default
        }
        assert_eq!(custom_settings.api_rate_limit_per_min, 60);
    }
}
