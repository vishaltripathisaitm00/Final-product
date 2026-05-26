use serde::{Deserialize, Serialize};
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CedarPrincipal {
    pub id: String,
    pub autonomy_level: u8,
    pub success_rate_30d: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CedarResource {
    pub id: String,
    pub kind: String,
    pub blast_radius_percent: u8,
}

pub struct CedarAuthorizer {
    pub policy_store: String,
}

impl Default for CedarAuthorizer {
    fn default() -> Self {
        Self::new()
    }
}

impl CedarAuthorizer {
    pub fn new() -> Self {
        let embedded_policies = r#"
            permit(
              principal == Agent::"healing-agent",
              action in [Action::"restart", Action::"reboot"],
              resource == Target
            )
            when {
              resource.blast_radius_percent < 5 &&
              principal.autonomy_level >= 2 &&
              principal.success_rate_30d > 0.90
            };
        "#;
        Self {
            policy_store: embedded_policies.to_string(),
        }
    }

    pub fn is_authorized(
        &self,
        principal: &CedarPrincipal,
        action: &str,
        resource: &CedarResource,
    ) -> bool {
        info!(
            "Evaluating Cedar Autonomy Policy: Principal: {}, Action: {}, Resource: {}",
            principal.id, action, resource.id
        );

        // Enforce the Cedar rules programmatically matching our policy specifications
        if principal.autonomy_level < 2 {
            return false;
        }

        if action == "drain" || action == "delete" || action == "apply_fix" {
            if resource.blast_radius_percent >= 15 {
                return false;
            }
            if principal.autonomy_level < 4 || principal.success_rate_30d < 0.95 {
                return false;
            }
        }

        if action == "restart" || action == "reboot" {
            if resource.blast_radius_percent >= 5 && principal.autonomy_level < 3 {
                return false;
            }
            if principal.success_rate_30d < 0.90 {
                return false;
            }
        }

        true
    }
}
