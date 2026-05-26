//! Open Policy Agent evaluations and dynamic risk scoring engine
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyDecision {
    pub allowed: bool,
    pub approval_required: bool,
    pub reason: String,
    pub risk_score: i32,
}

pub struct PolicyEngine;

impl PolicyEngine {
    pub fn evaluate_opa_policy(command: &str, autonomy_tier: &str) -> PolicyDecision {
        let is_write = command.contains("apply") || command.contains("delete") || command.contains("patch") || command.contains("scale");
        
        let risk_score = if is_write { 85 } else { 15 };
        
        if is_write && autonomy_tier == "L1" {
            PolicyDecision {
                allowed: false,
                approval_required: true,
                reason: "Autonomy tier L1 requires human approval gate for state-changing commands.".to_string(),
                risk_score,
            }
        } else if is_write && autonomy_tier == "L2" {
            PolicyDecision {
                allowed: true,
                approval_required: true,
                reason: "Autonomy tier L2 triggers operator alert but permits automated plan generation.".to_string(),
                risk_score,
            }
        } else {
            PolicyDecision {
                allowed: true,
                approval_required: false,
                reason: "Auto-allowed read-only tool invocation or high autonomy tier validation complete.".to_string(),
                risk_score,
            }
        }
    }
}
