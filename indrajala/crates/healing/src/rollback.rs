use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RollbackStep {
    pub order: u32,
    pub description: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RollbackPlan {
    pub id: Uuid,
    pub target: String,
    pub steps: Vec<RollbackStep>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RollbackOutcome {
    pub rollback_id: Uuid,
    pub target: String,
    pub success: bool,
    pub executed_at: DateTime<Utc>,
    pub message: String,
}

impl RollbackPlan {
    pub fn new(target: &str, steps: Vec<RollbackStep>) -> Self {
        Self {
            id: Uuid::new_v4(),
            target: target.to_string(),
            steps,
        }
    }

    pub fn complete(&self, success: bool, message: &str) -> RollbackOutcome {
        RollbackOutcome {
            rollback_id: self.id,
            target: self.target.clone(),
            success,
            executed_at: Utc::now(),
            message: message.to_string(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rollback_plan_new_assigns_unique_ids() {
        let p1 = RollbackPlan::new("node/a", vec![]);
        let p2 = RollbackPlan::new("node/a", vec![]);
        assert_ne!(p1.id, p2.id);
        assert_eq!(p1.target, "node/a");
    }

    #[test]
    fn rollback_plan_new_preserves_steps() {
        let steps = vec![
            RollbackStep {
                order: 1,
                description: "restore".to_string(),
            },
            RollbackStep {
                order: 2,
                description: "verify".to_string(),
            },
        ];
        let plan = RollbackPlan::new("svc/api", steps);
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[0].order, 1);
        assert_eq!(plan.steps[1].description, "verify");
    }

    #[test]
    fn complete_success_preserves_plan_id_and_target() {
        let plan = RollbackPlan::new("node/worker-01", vec![]);
        let outcome = plan.complete(true, "rollback complete");
        assert_eq!(outcome.rollback_id, plan.id);
        assert_eq!(outcome.target, "node/worker-01");
        assert!(outcome.success);
        assert_eq!(outcome.message, "rollback complete");
    }

    #[test]
    fn complete_failure_sets_success_false() {
        let plan = RollbackPlan::new("pod/api", vec![]);
        let outcome = plan.complete(false, "could not restore");
        assert!(!outcome.success);
        assert_eq!(outcome.message, "could not restore");
    }

    #[test]
    fn rollback_outcome_serde_round_trip() {
        let plan = RollbackPlan::new(
            "deployment/web",
            vec![RollbackStep {
                order: 1,
                description: "step one".to_string(),
            }],
        );
        let outcome = plan.complete(true, "ok");
        let json = serde_json::to_string(&outcome).unwrap();
        let decoded: RollbackOutcome = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.rollback_id, outcome.rollback_id);
        assert_eq!(decoded.target, "deployment/web");
        assert!(decoded.success);
    }

    #[test]
    fn rollback_plan_serde_round_trip() {
        let plan = RollbackPlan::new(
            "ns/prod",
            vec![RollbackStep {
                order: 1,
                description: "undo patch".to_string(),
            }],
        );
        let json = serde_json::to_string(&plan).unwrap();
        let decoded: RollbackPlan = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.id, plan.id);
        assert_eq!(decoded.target, "ns/prod");
        assert_eq!(decoded.steps[0].order, 1);
    }

    #[test]
    fn rollback_step_serde_round_trip() {
        let s = RollbackStep {
            order: 3,
            description: "revert config".to_string(),
        };
        let json = serde_json::to_string(&s).unwrap();
        let decoded: RollbackStep = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.order, 3);
        assert_eq!(decoded.description, "revert config");
    }
}

#[cfg(kani)]
mod verification {
    use super::{RollbackPlan, RollbackStep};

    #[kani::proof]
    fn proof_complete_keeps_plan_identity() {
        let plan = RollbackPlan::new(
            "node/worker-01",
            vec![RollbackStep {
                order: 1,
                description: "restore previous state".to_string(),
            }],
        );

        let outcome = plan.complete(true, "rollback complete");
        assert_eq!(outcome.rollback_id, plan.id);
        assert_eq!(outcome.target, plan.target);
        assert!(outcome.success);
    }
}
