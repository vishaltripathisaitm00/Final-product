use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ApprovalDecision {
    Approve,
    Reject,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalPolicy {
    pub required_role: String,
    pub auto_approve_dry_run: bool,
    pub ttl_seconds: i64,
}

impl Default for ApprovalPolicy {
    fn default() -> Self {
        Self {
            required_role: "admin".to_string(),
            auto_approve_dry_run: true,
            ttl_seconds: 900,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalTicket {
    pub id: Uuid,
    pub requested_by: String,
    pub target: String,
    pub action: String,
    pub required_role: String,
    pub status: ApprovalStatus,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub decided_at: Option<DateTime<Utc>>,
    pub decided_by: Option<String>,
    pub decision_note: Option<String>,
}

impl ApprovalPolicy {
    pub fn issue(&self, requested_by: &str, target: &str, action: &str) -> ApprovalTicket {
        let created_at = Utc::now();
        ApprovalTicket {
            id: Uuid::new_v4(),
            requested_by: requested_by.to_string(),
            target: target.to_string(),
            action: action.to_string(),
            required_role: self.required_role.clone(),
            status: ApprovalStatus::Pending,
            created_at,
            expires_at: created_at + Duration::seconds(self.ttl_seconds),
            decided_at: None,
            decided_by: None,
            decision_note: None,
        }
    }
}

impl ApprovalTicket {
    pub fn is_active(&self) -> bool {
        self.status == ApprovalStatus::Pending && Utc::now() < self.expires_at
    }

    pub fn decide(&mut self, actor: &str, decision: ApprovalDecision, note: Option<String>) {
        if Utc::now() >= self.expires_at && self.status == ApprovalStatus::Pending {
            self.status = ApprovalStatus::Expired;
            self.decided_at = Some(Utc::now());
            self.decided_by = Some(actor.to_string());
            self.decision_note = note;
            return;
        }

        self.status = match decision {
            ApprovalDecision::Approve => ApprovalStatus::Approved,
            ApprovalDecision::Reject => ApprovalStatus::Rejected,
        };
        self.decided_at = Some(Utc::now());
        self.decided_by = Some(actor.to_string());
        self.decision_note = note;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn policy() -> ApprovalPolicy {
        ApprovalPolicy::default()
    }

    #[test]
    fn default_policy_fields() {
        let p = policy();
        assert_eq!(p.required_role, "admin");
        assert!(p.auto_approve_dry_run);
        assert_eq!(p.ttl_seconds, 900);
    }

    #[test]
    fn issue_creates_pending_ticket() {
        let p = policy();
        let ticket = p.issue("alice", "node/worker-01", "RestartService");
        assert_eq!(ticket.requested_by, "alice");
        assert_eq!(ticket.target, "node/worker-01");
        assert_eq!(ticket.action, "RestartService");
        assert_eq!(ticket.required_role, "admin");
        assert_eq!(ticket.status, ApprovalStatus::Pending);
        assert!(ticket.decided_at.is_none());
        assert!(ticket.decided_by.is_none());
        assert!(ticket.is_active());
    }

    #[test]
    fn issue_tickets_have_unique_ids() {
        let p = policy();
        let t1 = p.issue("bob", "svc/api", "Drain");
        let t2 = p.issue("bob", "svc/api", "Drain");
        assert_ne!(t1.id, t2.id);
    }

    #[test]
    fn decide_approve_sets_approved_status() {
        let p = policy();
        let mut ticket = p.issue("alice", "node/a", "Restart");
        ticket.decide("admin-user", ApprovalDecision::Approve, None);
        assert_eq!(ticket.status, ApprovalStatus::Approved);
        assert_eq!(ticket.decided_by.as_deref(), Some("admin-user"));
        assert!(ticket.decided_at.is_some());
        assert!(ticket.decision_note.is_none());
    }

    #[test]
    fn decide_reject_sets_rejected_status() {
        let p = policy();
        let mut ticket = p.issue("alice", "node/a", "Drain");
        ticket.decide(
            "admin-user",
            ApprovalDecision::Reject,
            Some("Risk too high".to_string()),
        );
        assert_eq!(ticket.status, ApprovalStatus::Rejected);
        assert_eq!(ticket.decision_note.as_deref(), Some("Risk too high"));
    }

    #[test]
    fn is_active_false_after_approval() {
        let p = policy();
        let mut ticket = p.issue("alice", "node/a", "Restart");
        ticket.decide("admin", ApprovalDecision::Approve, None);
        // After decision, status is Approved — is_active checks Pending
        assert!(!ticket.is_active());
    }

    #[test]
    fn decide_when_already_expired_marks_expired() {
        let p = ApprovalPolicy {
            required_role: "admin".to_string(),
            auto_approve_dry_run: true,
            ttl_seconds: -1,
        };
        let mut ticket = p.issue("alice", "node/x", "Restart");
        // expires_at is in the past due to ttl=-1
        ticket.decide("admin", ApprovalDecision::Approve, None);
        assert_eq!(ticket.status, ApprovalStatus::Expired);
    }

    #[test]
    fn approval_status_serde_round_trip() {
        for status in [
            ApprovalStatus::Pending,
            ApprovalStatus::Approved,
            ApprovalStatus::Rejected,
            ApprovalStatus::Expired,
        ] {
            let json = serde_json::to_string(&status).unwrap();
            let decoded: ApprovalStatus = serde_json::from_str(&json).unwrap();
            assert_eq!(status, decoded);
        }
    }

    #[test]
    fn approval_ticket_serde_round_trip() {
        let p = policy();
        let ticket = p.issue("tester", "node/test", "Restart");
        let json = serde_json::to_string(&ticket).unwrap();
        let decoded: ApprovalTicket = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.id, ticket.id);
        assert_eq!(decoded.requested_by, "tester");
        assert_eq!(decoded.status, ApprovalStatus::Pending);
    }

    #[test]
    fn approval_policy_serde_round_trip() {
        let p = ApprovalPolicy {
            required_role: "super_admin".to_string(),
            auto_approve_dry_run: false,
            ttl_seconds: 600,
        };
        let json = serde_json::to_string(&p).unwrap();
        let decoded: ApprovalPolicy = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.required_role, "super_admin");
        assert!(!decoded.auto_approve_dry_run);
        assert_eq!(decoded.ttl_seconds, 600);
    }
}
