//! API handlers for Approval Workflow Engine
//!
//! Provides endpoints for:
//! - Creating approval requests
//! - Listing pending approvals
//! - Approving/rejecting requests
//! - Tracking approval status

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::sync::{Arc, Mutex};
use indrajala_security::{ApprovalEngine, ApprovalRequest, ApprovalStatus, RiskLevel};
use uuid::Uuid;
use chrono::{DateTime, Utc};

// Global approval engine (replace with database in production)
lazy_static::lazy_static! {
    static ref APPROVAL_ENGINE: Mutex<ApprovalEngine> = Mutex::new(ApprovalEngine::new());
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CreateApprovalRequest {
    pub tenant_id: String,
    pub requested_by: String,
    pub action: String,
    pub risk_level: String,
    pub environment: String,
    pub command: Option<String>,
    pub evidence: Option<Vec<String>>,
    pub rollback: Option<String>,
    pub target_cluster: Option<String>,
    pub target_namespace: Option<String>,
    pub blast_radius: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ApprovalRequestResponse {
    pub id: Uuid,
    pub tenant_id: String,
    pub requested_by: String,
    pub action: String,
    pub risk_level: String,
    pub environment: String,
    pub status: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub command: Option<String>,
    pub evidence: Vec<String>,
    pub rollback: Option<String>,
    pub blast_radius: Option<String>,
}

pub async fn create_approval(
    Json(body): Json<CreateApprovalRequest>,
) -> impl IntoResponse {
    let risk = match body.risk_level.as_str() {
        "L0" => RiskLevel::L0ReadOnly,
        "L1" => RiskLevel::L1SafeNonProd,
        "L2" => RiskLevel::L2LowRiskProd,
        "L3" => RiskLevel::L3MediumRiskProd,
        "L4" => RiskLevel::L4HighRiskInfra,
        "L5" => RiskLevel::L5CriticalForbidden,
        _ => RiskLevel::L2LowRiskProd,
    };

    let mut engine = APPROVAL_ENGINE.lock().unwrap();
    let id = engine.request_approval(
        body.tenant_id.clone(),
        body.requested_by.clone(),
        body.action.clone(),
        risk,
        body.environment.clone(),
    );

    if let Some(req) = engine.get(id) {
        let response = ApprovalRequestResponse {
            id: req.id,
            tenant_id: req.tenant_id,
            requested_by: req.requested_by,
            action: req.action,
            risk_level: format!("{}", req.risk_level),
            environment: req.environment,
            status: format!("{}", req.status),
            created_at: req.created_at,
            expires_at: req.expires_at,
            command: req.command,
            evidence: req.evidence,
            rollback: req.rollback,
            blast_radius: req.blast_radius,
        };
        (StatusCode::CREATED, Json(response)).into_response()
    } else {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({ "error": "Failed to create approval request" })),
        )
            .into_response()
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ListPendingRequest {
    pub tenant_id: String,
    pub limit: Option<usize>,
}

pub async fn list_pending_approvals(
    Json(body): Json<ListPendingRequest>,
) -> impl IntoResponse {
    let engine = APPROVAL_ENGINE.lock().unwrap();
    let pending = engine.get_pending(&body.tenant_id);

    let responses: Vec<ApprovalRequestResponse> = pending
        .iter()
        .map(|req| ApprovalRequestResponse {
            id: req.id,
            tenant_id: req.tenant_id.clone(),
            requested_by: req.requested_by.clone(),
            action: req.action.clone(),
            risk_level: format!("{}", req.risk_level),
            environment: req.environment.clone(),
            status: format!("{}", req.status),
            created_at: req.created_at,
            expires_at: req.expires_at,
            command: req.command.clone(),
            evidence: req.evidence.clone(),
            rollback: req.rollback.clone(),
            blast_radius: req.blast_radius.clone(),
        })
        .collect();

    Json(json!({
        "total": responses.len(),
        "approvals": responses
    }))
    .into_response()
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ApproveRequest {
    pub approver: String,
}

pub async fn approve_request(
    Path(id): Path<Uuid>,
    Json(body): Json<ApproveRequest>,
) -> impl IntoResponse {
    let mut engine = APPROVAL_ENGINE.lock().unwrap();

    match engine.approve(id, body.approver) {
        Ok(_) => {
            if let Some(req) = engine.get(id) {
                let response = ApprovalRequestResponse {
                    id: req.id,
                    tenant_id: req.tenant_id,
                    requested_by: req.requested_by,
                    action: req.action,
                    risk_level: format!("{}", req.risk_level),
                    environment: req.environment,
                    status: format!("{}", req.status),
                    created_at: req.created_at,
                    expires_at: req.expires_at,
                    command: req.command,
                    evidence: req.evidence,
                    rollback: req.rollback,
                    blast_radius: req.blast_radius,
                };
                Json(response).into_response()
            } else {
                (StatusCode::NOT_FOUND, Json(json!({ "error": "Approval not found" }))).into_response()
            }
        }
        Err(err) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": err })),
        )
            .into_response(),
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct RejectRequest {
    pub reason: String,
}

pub async fn reject_request(
    Path(id): Path<Uuid>,
    Json(body): Json<RejectRequest>,
) -> impl IntoResponse {
    let mut engine = APPROVAL_ENGINE.lock().unwrap();

    match engine.get(id) {
        Some(mut req) => {
            req.rejection_reason = Some(body.reason);
            req.status = ApprovalStatus::Rejected;
            
            let response = ApprovalRequestResponse {
                id: req.id,
                tenant_id: req.tenant_id,
                requested_by: req.requested_by,
                action: req.action,
                risk_level: format!("{}", req.risk_level),
                environment: req.environment,
                status: format!("{}", req.status),
                created_at: req.created_at,
                expires_at: req.expires_at,
                command: req.command,
                evidence: req.evidence,
                rollback: req.rollback,
                blast_radius: req.blast_radius,
            };
            Json(response).into_response()
        }
        None => (StatusCode::NOT_FOUND, Json(json!({ "error": "Approval not found" }))).into_response(),
    }
}

pub async fn get_approval(Path(id): Path<Uuid>) -> impl IntoResponse {
    let engine = APPROVAL_ENGINE.lock().unwrap();

    match engine.get(id) {
        Some(req) => {
            let response = ApprovalRequestResponse {
                id: req.id,
                tenant_id: req.tenant_id,
                requested_by: req.requested_by,
                action: req.action,
                risk_level: format!("{}", req.risk_level),
                environment: req.environment,
                status: format!("{}", req.status),
                created_at: req.created_at,
                expires_at: req.expires_at,
                command: req.command,
                evidence: req.evidence,
                rollback: req.rollback,
                blast_radius: req.blast_radius,
            };
            (StatusCode::OK, Json(response)).into_response()
        }
        None => (StatusCode::NOT_FOUND, Json(json!({ "error": "Approval not found" }))).into_response(),
    }
}
