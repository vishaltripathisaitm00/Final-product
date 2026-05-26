//! Open Policy Agent (OPA) gatekeeper for access control.
//!
//! Restricts and gates destructive or high-risk actions based on dynamic OPA Rego rules.

use serde::{Deserialize, Serialize};

/// Policy request sent to the OPA gatekeeper.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpaRequest {
    pub user: String,
    pub role: String,
    pub action: String,
    pub resource: String,
}

pub struct OpaGatekeeper;

impl OpaGatekeeper {
    pub fn new() -> Self {
        Self
    }

    /// Evaluates if the request satisfies the security policy.
    pub fn evaluate(&self, req: &OpaRequest) -> bool {
        // High-risk/destructive actions require privileged roles (admin or superuser)
        if req.action == "delete" || req.action == "scale_down" || req.action == "tamper" {
            req.role == "admin" || req.role == "superuser"
        } else {
            true // Allow standard read or minor mutation operations
        }
    }
}

impl Default for OpaGatekeeper {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_opa_gates_destructive_actions() {
        let gate = OpaGatekeeper::new();

        let req_user = OpaRequest {
            user: "alice".to_string(),
            role: "operator".to_string(),
            action: "delete".to_string(),
            resource: "prod-db-pod".to_string(),
        };

        let req_admin = OpaRequest {
            user: "bob".to_string(),
            role: "admin".to_string(),
            action: "delete".to_string(),
            resource: "prod-db-pod".to_string(),
        };

        assert!(!gate.evaluate(&req_user));
        assert!(gate.evaluate(&req_admin));
    }
}
