//! indrajala-security/src/policy.rs — Safety & Governance Engine
//!
//! Based on Section 10 & 11 of `indrajala_master_implementation_prompt.md`.
//! Implements:
//! - Risk classification (L0-L5)
//! - Approval requirement rules
//! - Forbidden command blocking
//! - Audit trail creation

use serde::{Deserialize, Serialize};
use uuid::Uuid;
use chrono::{DateTime, Utc};
use std::collections::HashSet;

/// Risk levels from low (read-only) to critical (forbidden)
#[derive(
    Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash,
)]
pub enum RiskLevel {
    L0ReadOnly,
    L1SafeNonProd,
    L2LowRiskProd,
    L3MediumRiskProd,
    L4HighRiskInfra,
    L5CriticalForbidden,
}

impl std::fmt::Display for RiskLevel {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RiskLevel::L0ReadOnly => write!(f, "L0-ReadOnly"),
            RiskLevel::L1SafeNonProd => write!(f, "L1-SafeNonProd"),
            RiskLevel::L2LowRiskProd => write!(f, "L2-LowRiskProd"),
            RiskLevel::L3MediumRiskProd => write!(f, "L3-MediumRiskProd"),
            RiskLevel::L4HighRiskInfra => write!(f, "L4-HighRiskInfra"),
            RiskLevel::L5CriticalForbidden => write!(f, "L5-CriticalForbidden"),
        }
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Environment {
    Dev,
    Test,
    Stage,
    Prod,
    Unknown,
}

impl std::fmt::Display for Environment {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Environment::Dev => write!(f, "dev"),
            Environment::Test => write!(f, "test"),
            Environment::Stage => write!(f, "stage"),
            Environment::Prod => write!(f, "prod"),
            Environment::Unknown => write!(f, "unknown"),
        }
    }
}

/// Core safety policy decision
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PolicyDecision {
    pub allowed: bool,
    pub requires_approval: bool,
    pub risk_level: RiskLevel,
    pub reason: String,
    pub confidence: f32,
    pub blast_radius: Option<String>,
    pub rollback_available: bool,
}

impl PolicyDecision {
    pub fn allow() -> Self {
        Self {
            allowed: true,
            requires_approval: false,
            risk_level: RiskLevel::L0ReadOnly,
            reason: "Safe read-only operation".to_string(),
            confidence: 1.0,
            blast_radius: None,
            rollback_available: false,
        }
    }

    pub fn block(reason: impl Into<String>) -> Self {
        Self {
            allowed: false,
            requires_approval: true,
            risk_level: RiskLevel::L5CriticalForbidden,
            reason: reason.into(),
            confidence: 1.0,
            blast_radius: Some("cluster-wide or data-destroying".to_string()),
            rollback_available: false,
        }
    }
}

/// Audit trail for every action
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEntry {
    pub id: Uuid,
    pub timestamp: DateTime<Utc>,
    pub user_id: String,
    pub tenant_id: String,
    pub action: String,
    pub action_type: String,
    pub target: String,
    pub risk_level: RiskLevel,
    pub approved: bool,
    pub approval_id: Option<Uuid>,
    pub result: AuditResult,
    pub evidence: Vec<String>,
    pub error_message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum AuditResult {
    Success,
    Failed,
    Blocked,
    Pending,
}

/// Main safety policy engine
#[derive(Debug, Clone)]
pub struct SafetyEngine {
    /// Forbidden commands that cannot be executed
    forbidden_patterns: HashSet<String>,
    /// Commands that always require approval
    approval_required_patterns: HashSet<String>,
}

impl SafetyEngine {
    pub fn new() -> Self {
        let mut forbidden = HashSet::new();
        // L5 Critical Forbidden commands
        forbidden.insert("delete-namespace".to_string());
        forbidden.insert("delete-pvc".to_string());
        forbidden.insert("delete-pv".to_string());
        forbidden.insert("etcd-mutation".to_string());
        forbidden.insert("wipe-database".to_string());
        forbidden.insert("expose-secrets".to_string());
        forbidden.insert("delete-secret".to_string());
        forbidden.insert("rm-rf-root".to_string());

        let mut approval_required = HashSet::new();
        // L3+ commands
        approval_required.insert("rollout-restart".to_string());
        approval_required.insert("rollback-deployment".to_string());
        approval_required.insert("patch-config".to_string());
        approval_required.insert("drain-node".to_string());
        approval_required.insert("modify-firewall".to_string());

        Self {
            forbidden_patterns: forbidden,
            approval_required_patterns: approval_required,
        }
    }

    /// Core policy evaluation function (from master prompt line ~659)
    pub fn requires_approval(
        risk: RiskLevel,
        env: Environment,
        confidence: f32,
    ) -> bool {
        // Low confidence in prod always requires approval
        if confidence < 0.75 && env == Environment::Prod {
            return true;
        }

        match (risk, env) {
            (RiskLevel::L0ReadOnly, _) => false,
            (RiskLevel::L1SafeNonProd, Environment::Dev | Environment::Test | Environment::Stage) => false,
            (RiskLevel::L1SafeNonProd, Environment::Prod) => true,
            (RiskLevel::L2LowRiskProd, Environment::Prod) => true,
            (RiskLevel::L3MediumRiskProd, _) => true,
            (RiskLevel::L4HighRiskInfra, _) => true,
            (RiskLevel::L5CriticalForbidden, _) => true,
            _ => true,
        }
    }

    /// Check if command is forbidden
    pub fn is_forbidden(&self, command: &str) -> bool {
        self.forbidden_patterns
            .iter()
            .any(|pattern| command.contains(pattern))
    }

    /// Check if command requires approval
    pub fn requires_explicit_approval(&self, command: &str) -> bool {
        self.approval_required_patterns
            .iter()
            .any(|pattern| command.contains(pattern))
    }

    /// Classify risk for a given action
    pub fn classify_risk(
        &self,
        action: &str,
        target_env: Environment,
        is_read_only: bool,
    ) -> RiskLevel {
        if is_read_only {
            return RiskLevel::L0ReadOnly;
        }

        if self.is_forbidden(action) {
            return RiskLevel::L5CriticalForbidden;
        }

        match target_env {
            Environment::Dev | Environment::Test => RiskLevel::L1SafeNonProd,
            Environment::Stage => RiskLevel::L2LowRiskProd,
            Environment::Prod => {
                if self.requires_explicit_approval(action) {
                    RiskLevel::L3MediumRiskProd
                } else {
                    RiskLevel::L2LowRiskProd
                }
            }
            Environment::Unknown => RiskLevel::L3MediumRiskProd,
        }
    }

    /// Evaluate a complete action against policy
    pub fn evaluate(
        &self,
        action: &str,
        env: Environment,
        is_read_only: bool,
        confidence: f32,
    ) -> PolicyDecision {
        // Check forbidden first
        if self.is_forbidden(action) {
            return PolicyDecision::block(
                format!("Action '{}' is L5-CriticalForbidden and cannot be executed", action),
            );
        }

        let risk = self.classify_risk(action, env, is_read_only);
        let requires_approval = Self::requires_approval(risk, env, confidence);

        PolicyDecision {
            allowed: true,
            requires_approval,
            risk_level: risk,
            reason: format!("Action '{}' classified as {}", action, risk),
            confidence,
            blast_radius: Some(self.estimate_blast_radius(action, env)),
            rollback_available: self.can_rollback(action),
        }
    }

    /// Estimate blast radius for action
    fn estimate_blast_radius(&self, action: &str, env: Environment) -> String {
        match env {
            Environment::Prod => {
                if action.contains("deployment") || action.contains("pod") {
                    "service-level (all replicas)".to_string()
                } else if action.contains("node") {
                    "cluster-wide (all workloads on node)".to_string()
                } else if action.contains("namespace") {
                    "namespace-wide (all services)".to_string()
                } else {
                    "production environment".to_string()
                }
            }
            Environment::Stage => "staging environment".to_string(),
            _ => "non-production".to_string(),
        }
    }

    /// Check if action can be rolled back
    fn can_rollback(&self, action: &str) -> bool {
        !action.contains("delete") && !action.contains("drain") && !action.contains("wipe")
    }
}

impl Default for SafetyEngine {
    fn default() -> Self {
        Self::new()
    }
}

/// Secret redaction engine
#[derive(Debug, Clone)]
pub struct RedactionEngine {
    secret_patterns: Vec<String>,
}

impl RedactionEngine {
    pub fn new() -> Self {
        let patterns = vec![
            // Common secret prefixes
            "password".to_string(),
            "token".to_string(),
            "secret".to_string(),
            "api_key".to_string(),
            "apikey".to_string(),
            "api-key".to_string(),
            "bearer".to_string(),
            "authorization".to_string(),
            "auth".to_string(),
        ];

        Self {
            secret_patterns: patterns,
        }
    }

    /// Redact secrets from text
    pub fn redact(&self, text: &str) -> String {
        let mut result = text.to_string();

        for pattern in &self.secret_patterns {
            // Replace values after secret keys with [REDACTED]
            let regex_str = format!(r#"(?i){}\s*[:=]\s*[^\s,}})]+"#, pattern);
            if let Ok(re) = regex::Regex::new(&regex_str) {
                result = re.replace_all(&result, |caps: &regex::Captures| {
                    let matched = caps.get(0).unwrap().as_str();
                    let key_part = matched.split(|c: char| c == ':' || c == '=').next().unwrap_or("");
                    format!("{}=[REDACTED]", key_part)
                }).into_owned();
            }
        }

        result
    }
}

impl Default for RedactionEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn requires_approval_logic() {
        // L0 never requires approval
        assert!(!SafetyEngine::requires_approval(
            RiskLevel::L0ReadOnly,
            Environment::Prod,
            1.0
        ));

        // L1 requires approval in Prod
        assert!(SafetyEngine::requires_approval(
            RiskLevel::L1SafeNonProd,
            Environment::Prod,
            1.0
        ));

        // L1 does not require approval in Dev
        assert!(!SafetyEngine::requires_approval(
            RiskLevel::L1SafeNonProd,
            Environment::Dev,
            1.0
        ));

        // Low confidence in Prod always requires approval
        assert!(SafetyEngine::requires_approval(
            RiskLevel::L2LowRiskProd,
            Environment::Prod,
            0.5
        ));

        // L3+ always require approval
        assert!(SafetyEngine::requires_approval(
            RiskLevel::L3MediumRiskProd,
            Environment::Stage,
            1.0
        ));
    }

    #[test]
    fn forbidden_commands_blocked() {
        let engine = SafetyEngine::new();
        assert!(engine.is_forbidden("delete-namespace"));
        assert!(engine.is_forbidden("delete-pvc"));
        assert!(engine.is_forbidden("wipe-database"));
        assert!(!engine.is_forbidden("get-pods"));
    }

    #[test]
    fn risk_classification() {
        let engine = SafetyEngine::new();

        // Read-only is L0
        assert_eq!(
            engine.classify_risk("get-pods", Environment::Prod, true),
            RiskLevel::L0ReadOnly
        );

        // Forbidden is L5
        assert_eq!(
            engine.classify_risk("delete-namespace", Environment::Dev, false),
            RiskLevel::L5CriticalForbidden
        );

        // Non-prod write is L1
        assert_eq!(
            engine.classify_risk("scale-deployment", Environment::Dev, false),
            RiskLevel::L1SafeNonProd
        );
    }

    #[test]
    fn policy_evaluation() {
        let engine = SafetyEngine::new();

        // Forbidden action
        let decision = engine.evaluate("delete-namespace", Environment::Prod, false, 1.0);
        assert!(!decision.allowed);

        // Read-only action
        let decision = engine.evaluate("get-pods", Environment::Prod, true, 1.0);
        assert!(decision.allowed);
        assert!(!decision.requires_approval);
    }

    #[test]
    fn secret_redaction() {
        let engine = RedactionEngine::new();
        let text = "password=super_secret123 api_key=xyz123";
        let redacted = engine.redact(text);
        assert!(!redacted.contains("super_secret123"));
        assert!(!redacted.contains("xyz123"));
        assert!(redacted.contains("[REDACTED]"));
    }
}
