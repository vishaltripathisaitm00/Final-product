//! API handlers for Safety & Governance Engine
//!
//! Provides endpoints for:
//! - Policy evaluation
//! - Secret redaction
//! - Audit logging

use crate::models::{audit_with_details, require_role, AppState, UserRole};
use axum::{extract::State, http::HeaderMap, response::IntoResponse, Json};
use indrajala_security::{Environment, RedactionEngine, RiskLevel, SafetyPolicyEngine};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::Arc;
use uuid::Uuid;

#[derive(Debug, Serialize, Deserialize)]
pub struct PolicyEvaluationRequest {
    pub action: String,
    pub environment: String,
    pub is_read_only: bool,
    pub confidence: f32,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct PolicyEvaluationResponse {
    pub allowed: bool,
    pub requires_approval: bool,
    pub risk_level: String,
    pub reason: String,
    pub confidence: f32,
    pub blast_radius: Option<String>,
    pub rollback_available: bool,
    pub request_id: Uuid,
}

pub async fn evaluate_policy(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<PolicyEvaluationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(response) => return response.into_response(),
    };
    let request_id = Uuid::new_v4();

    let env = match body.environment.as_str() {
        "dev" => Environment::Dev,
        "test" => Environment::Test,
        "stage" => Environment::Stage,
        "prod" => Environment::Prod,
        _ => Environment::Unknown,
    };

    let engine = SafetyPolicyEngine::new();
    let decision = engine.evaluate(&body.action, env, body.is_read_only, body.confidence);
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "SAFETY_POLICY_EVALUATE",
        &body.action,
        decision.allowed,
        Some(format!(
            "environment={} approval_required={}",
            body.environment, decision.requires_approval
        )),
    );

    let response = PolicyEvaluationResponse {
        allowed: decision.allowed,
        requires_approval: decision.requires_approval,
        risk_level: format!("{}", decision.risk_level),
        reason: decision.reason,
        confidence: decision.confidence,
        blast_radius: decision.blast_radius,
        rollback_available: decision.rollback_available,
        request_id,
    };

    Json(response).into_response()
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RedactionRequest {
    pub text: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RedactionResponse {
    pub original_length: usize,
    pub redacted_text: String,
    pub redacted_length: usize,
    pub secrets_found: usize,
}

pub async fn redact_secrets(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<RedactionRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(response) => return response.into_response(),
    };
    let engine = RedactionEngine::new();
    let redacted = engine.redact(&body.text);

    let secrets_found = body.text.len() - redacted.len();
    let secrets_count = if secrets_found > 0 { 1 } else { 0 };

    let response = RedactionResponse {
        original_length: body.text.len(),
        redacted_text: redacted.clone(),
        redacted_length: redacted.len(),
        secrets_found: secrets_count,
    };
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "SAFETY_REDACT",
        "payload",
        true,
        Some(format!("secrets_found={secrets_count}")),
    );

    Json(response).into_response()
}

#[derive(Debug, Serialize, Deserialize)]
pub struct AuditQueryRequest {
    pub user_id: Option<String>,
    pub action: Option<String>,
    pub limit: Option<usize>,
}

pub async fn list_audit_logs(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(_body): Json<AuditQueryRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(response) => return response.into_response(),
    };
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "SAFETY_AUDIT_LIST",
        "audit_logs",
        true,
        None,
    );
    Json(json!({
        "entries": [],
        "total": 0,
        "message": "Audit logs endpoint protected by RBAC; durable audit stream is available via /api/v1/admin/audit"
    }))
    .into_response()
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RiskClassificationRequest {
    pub action: String,
    pub target_environment: String,
    pub is_read_only: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RiskClassificationResponse {
    pub risk_level: String,
    pub description: String,
    pub requires_approval: bool,
}

pub async fn classify_risk(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<RiskClassificationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(response) => return response.into_response(),
    };
    let env = match body.target_environment.as_str() {
        "dev" => Environment::Dev,
        "test" => Environment::Test,
        "stage" => Environment::Stage,
        "prod" => Environment::Prod,
        _ => Environment::Unknown,
    };

    let engine = SafetyPolicyEngine::new();
    let risk = engine.classify_risk(&body.action, env, body.is_read_only);

    let requires_approval = SafetyPolicyEngine::requires_approval(risk, env, 0.75);
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "SAFETY_RISK_CLASSIFY",
        &body.action,
        !matches!(risk, RiskLevel::L5CriticalForbidden),
        Some(format!(
            "target_environment={} approval_required={requires_approval}",
            body.target_environment
        )),
    );

    let response = RiskClassificationResponse {
        risk_level: format!("{}", risk),
        description: match risk {
            RiskLevel::L0ReadOnly => "Read-only operation, no approval needed".to_string(),
            RiskLevel::L1SafeNonProd => "Safe non-production operation".to_string(),
            RiskLevel::L2LowRiskProd => "Low-risk production operation".to_string(),
            RiskLevel::L3MediumRiskProd => {
                "Medium-risk production operation, approval required".to_string()
            }
            RiskLevel::L4HighRiskInfra => {
                "High-risk infrastructure operation, approval required".to_string()
            }
            RiskLevel::L5CriticalForbidden => {
                "FORBIDDEN - This operation cannot be executed".to_string()
            }
        },
        requires_approval,
    };

    Json(response).into_response()
}
