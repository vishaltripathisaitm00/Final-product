// crates/core/src/ops_models.rs — INDRAJĀLA
//! Core AIOps Domain Models and Safety Primitives
//!
//! Based on Section 5 & Section 10 of `indrajala_master_implementation_prompt.md`.
//! Provides strict type definitions and serialization boundaries for the Indrajala Neural Engine.

use serde::{Deserialize, Serialize};
use uuid::Uuid;
use chrono::{DateTime, Utc};

/// Infrastructure and execution environments
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Environment {
    Dev,
    Test,
    Stage,
    Prod,
    Unknown,
}

impl Default for Environment {
    fn default() -> Self {
        Self::Unknown
    }
}

/// Operational and troubleshooting query intents
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum Intent {
    Explain,
    Debug,
    Remediate,
    RootCauseAnalysis,
    GenerateCommand,
    SummarizeIncident,
    CreateRunbook,
    CompareDeployments,
    Rollback,
    InvestigateAlert,
    CreateTicket,
    Unknown,
}

impl Default for Intent {
    fn default() -> Self {
        Self::Unknown
    }
}

/// Specialized cognitive agent roles
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum AgentKind {
    MasterOrchestrator,
    Sre,
    Kubernetes,
    OpenShift,
    Cloud,
    Security,
    Network,
    Storage,
    Database,
    Cicd,
    Rca,
    Runbook,
    Cost,
    Compliance,
    ReleaseRisk,
    IncidentCommander,
}

impl Default for AgentKind {
    fn default() -> Self {
        Self::MasterOrchestrator
    }
}

/// Dynamic risk classification levels for infrastructure tasks
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum RiskLevel {
    L0ReadOnly,
    L1SafeNonProd,
    L2LowRiskProd,
    L3MediumRiskProd,
    L4HighRiskInfra,
    L5CriticalForbidden,
}

impl Default for RiskLevel {
    fn default() -> Self {
        Self::L0ReadOnly
    }
}

/// Formatting modes for ChatGPT-like adaptive answers
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum ReplyMode {
    Beginner,
    DevOps,
    Sre,
    IncidentCommander,
    Executive,
    Developer,
    Security,
    CommandsOnly,
}

impl Default for ReplyMode {
    fn default() -> Self {
        Self::Sre
    }
}

/// Core AI orchestration input payload
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiRequest {
    pub request_id: Uuid,
    pub tenant_id: String,
    pub user_id: String,
    pub message: String,
    pub cluster: Option<String>,
    pub namespace: Option<String>,
    pub service: Option<String>,
    pub environment: Environment,
    pub conversation_id: Option<Uuid>,
    pub incident_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl AiRequest {
    pub fn new(tenant_id: impl Into<String>, user_id: impl Into<String>, message: impl Into<String>) -> Self {
        Self {
            request_id: Uuid::new_v4(),
            tenant_id: tenant_id.into(),
            user_id: user_id.into(),
            message: message.into(),
            cluster: None,
            namespace: None,
            service: None,
            environment: Environment::Unknown,
            conversation_id: None,
            incident_id: None,
            created_at: Utc::now(),
        }
    }
}

/// User preference options for formatting Aether UI outputs
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct UserPreference {
    pub user_id: String,
    pub role: String,
    pub reply_mode: ReplyMode,
    pub verbosity: String,
    pub language_level: String,
    pub include_commands: bool,
    pub include_risk: bool,
    pub include_rollback: bool,
    pub prefer_step_by_step: bool,
}

impl Default for UserPreference {
    fn default() -> Self {
        Self {
            user_id: "anonymous".to_string(),
            role: "SRE".to_string(),
            reply_mode: ReplyMode::Sre,
            verbosity: "normal".to_string(),
            language_level: "expert".to_string(),
            include_commands: true,
            include_risk: true,
            include_rollback: true,
            prefer_step_by_step: true,
        }
    }
}

/// Infrastructure context and evidence collected during incident troubleshooting
#[derive(Debug, Clone, Serialize, Deserialize, Default, PartialEq)]
pub struct OpsContext {
    pub active_alerts: Vec<EvidenceItem>,
    pub logs: Vec<EvidenceItem>,
    pub metrics: Vec<EvidenceItem>,
    pub traces: Vec<EvidenceItem>,
    pub k8s_events: Vec<EvidenceItem>,
    pub deployments: Vec<EvidenceItem>,
    pub runbook_matches: Vec<EvidenceItem>,
    pub past_incidents: Vec<EvidenceItem>,
    pub topology: Vec<EvidenceItem>,
}

/// Isolated point of operational truth/context
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EvidenceItem {
    pub source: String,
    pub summary: String,
    pub raw_ref: Option<String>,
    pub confidence: f32,
    pub timestamp: Option<DateTime<Utc>>,
    #[serde(default)]
    pub staleness_warning: Option<String>,
    #[serde(default)]
    pub citation: Option<String>,
}

impl EvidenceItem {
    pub fn new(source: impl Into<String>, summary: impl Into<String>, confidence: f32) -> Self {
        Self {
            source: source.into(),
            summary: summary.into(),
            raw_ref: None,
            confidence,
            timestamp: Some(Utc::now()),
            staleness_warning: None,
            citation: None,
        }
    }
}

/// Fully generated AI cognitive response
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct AiResponse {
    pub request_id: Uuid,
    pub summary: String,
    pub answer: String,
    pub confidence: f32,
    pub risk_level: RiskLevel,
    pub requires_approval: bool,
    pub suggested_commands: Vec<SuggestedCommand>,
    pub evidence: Vec<EvidenceItem>,
    pub next_actions: Vec<String>,
}

/// Shell command or API mutation recommended by the SRE engine
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SuggestedCommand {
    pub command: String,
    pub purpose: String,
    pub risk_level: RiskLevel,
    pub requires_approval: bool,
    pub rollback: Option<String>,
}

/// Dynamic human approval evaluator (from Section 10 of prompt)
/// Evaluates whether an execution proposal requires safety validation.
pub fn requires_approval(risk: RiskLevel, env: Environment, confidence: f32) -> bool {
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_requires_approval_rules() {
        // Read-only is always safe, regardless of environment
        assert!(!requires_approval(RiskLevel::L0ReadOnly, Environment::Prod, 0.99));
        assert!(!requires_approval(RiskLevel::L0ReadOnly, Environment::Dev, 0.50));

        // Non-prod is safe for low risk in Dev, but not in Prod
        assert!(!requires_approval(RiskLevel::L1SafeNonProd, Environment::Dev, 0.90));
        assert!(requires_approval(RiskLevel::L1SafeNonProd, Environment::Prod, 0.90));

        // Low-risk prod mutations require approval
        assert!(requires_approval(RiskLevel::L2LowRiskProd, Environment::Prod, 0.95));

        // Critical actions always require approval
        assert!(requires_approval(RiskLevel::L5CriticalForbidden, Environment::Dev, 0.99));
        assert!(requires_approval(RiskLevel::L5CriticalForbidden, Environment::Prod, 0.99));

        // Low confidence on Prod always triggers approval
        assert!(requires_approval(RiskLevel::L0ReadOnly, Environment::Prod, 0.70));
    }

    #[test]
    fn test_domain_model_serde_roundtrip() {
        let request = AiRequest::new("tenant-abc", "user-123", "explain pod health");
        let serialized = serde_json::to_string(&request).unwrap();
        let deserialized: AiRequest = serde_json::from_str(&serialized).unwrap();
        assert_eq!(request.tenant_id, deserialized.tenant_id);
        assert_eq!(request.message, deserialized.message);
    }
}
