//! indrajala-security/src/approval.rs — Human Approval Engine
//!
//! Based on Section 11 of `indrajala_master_implementation_prompt.md`.
//! Manages approval requests, workflow, and execution gates for high-risk operations.

use serde::{Deserialize, Serialize};
use uuid::Uuid;
use chrono::{DateTime, Utc, Duration};
use std::collections::HashMap;
use super::policy::RiskLevel;

/// Current state of an approval request
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
    Executed,
    Failed,
    RolledBack,
}

impl std::fmt::Display for ApprovalStatus {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            ApprovalStatus::Pending => write!(f, "pending"),
            ApprovalStatus::Approved => write!(f, "approved"),
            ApprovalStatus::Rejected => write!(f, "rejected"),
            ApprovalStatus::Expired => write!(f, "expired"),
            ApprovalStatus::Executed => write!(f, "executed"),
            ApprovalStatus::Failed => write!(f, "failed"),
            ApprovalStatus::RolledBack => write!(f, "rolled_back"),
        }
    }
}

/// Approval request details (from master prompt, line ~695)
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub id: Uuid,
    pub tenant_id: String,
    pub requested_by: String,
    pub action: String,
    pub command: Option<String>,
    pub risk_level: RiskLevel,
    pub environment: String,
    pub evidence: Vec<String>,
    pub rollback: Option<String>,
    pub status: ApprovalStatus,
    pub approved_by: Option<String>,
    pub rejection_reason: Option<String>,
    pub created_at: DateTime<Utc>,
    pub approved_at: Option<DateTime<Utc>>,
    pub expires_at: DateTime<Utc>,
    pub target_cluster: Option<String>,
    pub target_namespace: Option<String>,
    pub target_service: Option<String>,
    pub expected_result: Option<String>,
    pub blast_radius: Option<String>,
    pub dry_run_output: Option<String>,
    pub required_approver_role: String,
}

impl ApprovalRequest {
    pub fn new(
        tenant_id: impl Into<String>,
        requested_by: impl Into<String>,
        action: impl Into<String>,
        risk_level: RiskLevel,
        environment: impl Into<String>,
    ) -> Self {
        let now = Utc::now();
        let expires_at = now + Duration::hours(24);

        Self {
            id: Uuid::new_v4(),
            tenant_id: tenant_id.into(),
            requested_by: requested_by.into(),
            action: action.into(),
            command: None,
            risk_level,
            environment: environment.into(),
            evidence: Vec::new(),
            rollback: None,
            status: ApprovalStatus::Pending,
            approved_by: None,
            rejection_reason: None,
            created_at: now,
            approved_at: None,
            expires_at,
            target_cluster: None,
            target_namespace: None,
            target_service: None,
            expected_result: None,
            blast_radius: None,
            dry_run_output: None,
            required_approver_role: "admin".to_string(),
        }
    }

    pub fn is_expired(&self) -> bool {
        Utc::now() > self.expires_at
    }

    pub fn can_be_approved(&self) -> bool {
        self.status == ApprovalStatus::Pending && !self.is_expired()
    }

    pub fn can_be_rejected(&self) -> bool {
        self.status == ApprovalStatus::Pending
    }
}

/// In-memory approval store (replace with database in production)
#[derive(Debug, Clone)]
pub struct ApprovalStore {
    requests: HashMap<Uuid, ApprovalRequest>,
}

impl ApprovalStore {
    pub fn new() -> Self {
        Self {
            requests: HashMap::new(),
        }
    }

    /// Create a new approval request
    pub fn create(&mut self, request: ApprovalRequest) -> Uuid {
        let id = request.id;
        self.requests.insert(id, request);
        id
    }

    /// Get an approval request
    pub fn get(&self, id: Uuid) -> Option<ApprovalRequest> {
        self.requests.get(&id).cloned()
    }

    /// List pending approvals for a tenant
    pub fn list_pending(&self, tenant_id: &str) -> Vec<ApprovalRequest> {
        self.requests
            .values()
            .filter(|r| r.tenant_id == tenant_id && r.status == ApprovalStatus::Pending)
            .cloned()
            .collect()
    }

    /// Approve a request
    pub fn approve(
        &mut self,
        id: Uuid,
        approved_by: impl Into<String>,
    ) -> Result<ApprovalRequest, String> {
        let request = self.requests.get_mut(&id)
            .ok_or_else(|| "Approval request not found".to_string())?;

        if !request.can_be_approved() {
            return Err(format!("Cannot approve request with status: {:?}", request.status));
        }

        request.approved_by = Some(approved_by.into());
        request.status = ApprovalStatus::Approved;
        request.approved_at = Some(Utc::now());

        Ok(request.clone())
    }

    /// Reject a request
    pub fn reject(
        &mut self,
        id: Uuid,
        reason: impl Into<String>,
    ) -> Result<ApprovalRequest, String> {
        let request = self.requests.get_mut(&id)
            .ok_or_else(|| "Approval request not found".to_string())?;

        if !request.can_be_rejected() {
            return Err(format!("Cannot reject request with status: {:?}", request.status));
        }

        request.rejection_reason = Some(reason.into());
        request.status = ApprovalStatus::Rejected;

        Ok(request.clone())
    }

    /// Mark request as executed
    pub fn mark_executed(&mut self, id: Uuid) -> Result<ApprovalRequest, String> {
        let request = self.requests.get_mut(&id)
            .ok_or_else(|| "Approval request not found".to_string())?;

        if request.status != ApprovalStatus::Approved {
            return Err(format!("Cannot execute request with status: {:?}", request.status));
        }

        request.status = ApprovalStatus::Executed;
        Ok(request.clone())
    }

    /// Mark request as failed
    pub fn mark_failed(&mut self, id: Uuid, error: impl Into<String>) -> Result<ApprovalRequest, String> {
        let request = self.requests.get_mut(&id)
            .ok_or_else(|| "Approval request not found".to_string())?;

        request.rejection_reason = Some(error.into());
        request.status = ApprovalStatus::Failed;
        Ok(request.clone())
    }

    /// Mark request as rolled back
    pub fn mark_rolled_back(&mut self, id: Uuid) -> Result<ApprovalRequest, String> {
        let request = self.requests.get_mut(&id)
            .ok_or_else(|| "Approval request not found".to_string())?;

        request.status = ApprovalStatus::RolledBack;
        Ok(request.clone())
    }

    /// Expire old pending requests
    pub fn expire_pending(&mut self) {
        for request in self.requests.values_mut() {
            if request.status == ApprovalStatus::Pending && request.is_expired() {
                request.status = ApprovalStatus::Expired;
            }
        }
    }
}

impl Default for ApprovalStore {
    fn default() -> Self {
        Self::new()
    }
}

/// High-level approval engine combining policy and workflow
#[derive(Debug, Clone)]
pub struct ApprovalEngine {
    store: ApprovalStore,
    require_two_factor_approval: bool,
    approval_timeout_hours: i64,
}

impl ApprovalEngine {
    pub fn new() -> Self {
        Self {
            store: ApprovalStore::new(),
            require_two_factor_approval: false,
            approval_timeout_hours: 24,
        }
    }

    pub fn with_two_factor(mut self) -> Self {
        self.require_two_factor_approval = true;
        self
    }

    pub fn with_timeout(mut self, hours: i64) -> Self {
        self.approval_timeout_hours = hours;
        self
    }

    /// Create a new approval request
    pub fn request_approval(
        &mut self,
        tenant_id: impl Into<String>,
        user: impl Into<String>,
        action: impl Into<String>,
        risk: RiskLevel,
        env: impl Into<String>,
    ) -> Uuid {
        let req = ApprovalRequest::new(tenant_id, user, action, risk, env);
        self.store.create(req)
    }

    /// Get pending approvals for a tenant
    pub fn get_pending(&self, tenant_id: &str) -> Vec<ApprovalRequest> {
        self.store.list_pending(tenant_id)
    }

    /// Get a specific approval
    pub fn get(&self, id: Uuid) -> Option<ApprovalRequest> {
        self.store.get(id)
    }

    /// Approve a request
    pub fn approve(&mut self, id: Uuid, approver: impl Into<String>) -> Result<(), String> {
        self.store.approve(id, approver)?;
        Ok(())
    }

    /// Reject a request
    pub fn reject(&mut self, id: Uuid, reason: impl Into<String>) -> Result<(), String> {
        self.store.reject(id, reason)?;
        Ok(())
    }

    /// Mark as executed
    pub fn execute(&mut self, id: Uuid) -> Result<(), String> {
        self.store.mark_executed(id)?;
        Ok(())
    }

    /// Clean up expired requests
    pub fn cleanup_expired(&mut self) {
        self.store.expire_pending();
    }
}

impl Default for ApprovalEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_request_creation() {
        let req = ApprovalRequest::new("tenant-1", "user-1", "scale-deployment", RiskLevel::L3MediumRiskProd, "prod");
        assert_eq!(req.status, ApprovalStatus::Pending);
        assert!(!req.is_expired());
        assert!(req.can_be_approved());
    }

    #[test]
    fn approval_workflow() {
        let mut store = ApprovalStore::new();
        let req = ApprovalRequest::new("tenant-1", "user-1", "scale-deployment", RiskLevel::L3MediumRiskProd, "prod");
        let id = req.id;
        store.create(req);

        // Approve
        let result = store.approve(id, "approver-1");
        assert!(result.is_ok());
        let approved = store.get(id).unwrap();
        assert_eq!(approved.status, ApprovalStatus::Approved);
        assert_eq!(approved.approved_by, Some("approver-1".to_string()));

        // Mark executed
        let result = store.mark_executed(id);
        assert!(result.is_ok());
        let executed = store.get(id).unwrap();
        assert_eq!(executed.status, ApprovalStatus::Executed);
    }

    #[test]
    fn rejection_workflow() {
        let mut store = ApprovalStore::new();
        let req = ApprovalRequest::new("tenant-1", "user-1", "delete-pod", RiskLevel::L4HighRiskInfra, "prod");
        let id = req.id;
        store.create(req);

        // Reject
        let result = store.reject(id, "Too risky without investigation");
        assert!(result.is_ok());
        let rejected = store.get(id).unwrap();
        assert_eq!(rejected.status, ApprovalStatus::Rejected);
        assert_eq!(rejected.rejection_reason, Some("Too risky without investigation".to_string()));
    }

    #[test]
    fn list_pending_approvals() {
        let mut store = ApprovalStore::new();
        store.create(ApprovalRequest::new("tenant-1", "user-1", "action-1", RiskLevel::L3MediumRiskProd, "prod"));
        store.create(ApprovalRequest::new("tenant-1", "user-2", "action-2", RiskLevel::L2LowRiskProd, "prod"));
        store.create(ApprovalRequest::new("tenant-2", "user-3", "action-3", RiskLevel::L3MediumRiskProd, "prod"));

        let pending = store.list_pending("tenant-1");
        assert_eq!(pending.len(), 2);
    }

    #[test]
    fn approval_engine() {
        let mut engine = ApprovalEngine::new();
        let id = engine.request_approval("tenant-1", "user-1", "scale", RiskLevel::L3MediumRiskProd, "prod");

        let pending = engine.get_pending("tenant-1");
        assert_eq!(pending.len(), 1);

        // Approve and execute
        assert!(engine.approve(id, "approver-1").is_ok());
        assert!(engine.execute(id).is_ok());

        let final_req = engine.get(id).unwrap();
        assert_eq!(final_req.status, ApprovalStatus::Executed);
    }
}
