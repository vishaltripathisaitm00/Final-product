// crates/core/src/intent_router.rs — INDRAJĀLA
//! Advanced Intent Classification, Environment Parsing, and Sensitivity Vetting Router.
//!
//! Grounded in Section 7 & Section 13 of the `indrajala_master_implementation_prompt.md`.

use serde::{Deserialize, Serialize};
use crate::ops_models::{Environment, Intent};

/// Outcome of routing user messages through the intent classification engine.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IntentRoute {
    pub intent: Intent,
    pub confidence: f32,
    pub environment: Environment,
    pub is_sensitive: bool,
    pub classified_keywords: Vec<String>,
}

pub struct IntentRouter;

impl IntentRouter {
    /// Inspects and classifies the incoming user message to route it to the best specialist agent.
    pub fn route(message: &str) -> IntentRoute {
        let msg = message.to_lowercase();
        let mut classified_keywords = Vec::new();

        // 1. Detect Sensitivity
        let mut is_sensitive = false;
        let sensitive_triggers = [
            "secret", "password", "token", "key", "cert", "credential",
            "auth", "bearer", "jwt", "private", "ssh-key", "ntn_", "ghp_", "sk-",
        ];
        for trigger in &sensitive_triggers {
            if msg.contains(trigger) {
                is_sensitive = true;
                classified_keywords.push((*trigger).to_string());
                break;
            }
        }

        // 2. Detect Environment
        let mut environment = Environment::Unknown;
        if msg.contains("prod") || msg.contains("production") || msg.contains("live") || msg.contains("main") {
            environment = Environment::Prod;
            classified_keywords.push("production".to_string());
        } else if msg.contains("stage") || msg.contains("staging") || msg.contains("preprod") {
            environment = Environment::Stage;
            classified_keywords.push("stage".to_string());
        } else if msg.contains("test") || msg.contains("testing") || msg.contains("qa") {
            environment = Environment::Test;
            classified_keywords.push("test".to_string());
        } else if msg.contains("dev") || msg.contains("development") || msg.contains("local") {
            environment = Environment::Dev;
            classified_keywords.push("dev".to_string());
        }

        // 3. Detect Intent via high-accuracy regex/keyword classification
        let (intent, confidence) = if msg.contains("rollback") || msg.contains("revert") || msg.contains("undo") {
            classified_keywords.push("rollback".to_string());
            (Intent::Rollback, 0.95)
        } else if msg.contains("remediate") || msg.contains("fix") || msg.contains("repair") || msg.contains("heal") || msg.contains("recover") {
            classified_keywords.push("remediate".to_string());
            (Intent::Remediate, 0.90)
        } else if msg.contains("rca") || msg.contains("root cause") || msg.contains("postmortem") || msg.contains("why did it fail") {
            classified_keywords.push("rca".to_string());
            (Intent::RootCauseAnalysis, 0.88)
        } else if msg.contains("create ticket") || msg.contains("jira") || msg.contains("servicenow") || msg.contains("ticket") || msg.contains("open issue") {
            classified_keywords.push("ticket".to_string());
            (Intent::CreateTicket, 0.92)
        } else if msg.contains("create runbook") || msg.contains("write sop") || msg.contains("runbook template") || msg.contains("sop") {
            classified_keywords.push("runbook".to_string());
            (Intent::CreateRunbook, 0.90)
        } else if msg.contains("summarize") || msg.contains("incident summary") || msg.contains("briefing") {
            classified_keywords.push("summary".to_string());
            (Intent::SummarizeIncident, 0.85)
        } else if msg.contains("compare deployments") || msg.contains("diff") || msg.contains("what changed") || msg.contains("discrepancy") {
            classified_keywords.push("compare".to_string());
            (Intent::CompareDeployments, 0.88)
        } else if msg.contains("investigate alert") || msg.contains("alert trigger") || msg.contains("alertmanager") {
            classified_keywords.push("alert".to_string());
            (Intent::InvestigateAlert, 0.90)
        } else if msg.contains("generate command") || msg.contains("how to run") || msg.contains("cli command") || msg.contains("kubectl command") {
            classified_keywords.push("command".to_string());
            (Intent::GenerateCommand, 0.85)
        } else if msg.contains("debug") || msg.contains("why is") || msg.contains("troubleshoot") || msg.contains("crashloop") || msg.contains("oom") || msg.contains("error") {
            classified_keywords.push("debug".to_string());
            (Intent::Debug, 0.85)
        } else if msg.starts_with("what is") || msg.starts_with("explain") || msg.starts_with("describe") || msg.starts_with("how does") {
            classified_keywords.push("explain".to_string());
            (Intent::Explain, 0.80)
        } else {
            (Intent::Unknown, 0.50)
        };

        IntentRoute {
            intent,
            confidence,
            environment,
            is_sensitive,
            classified_keywords,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_intent_routing_scenarios() {
        // Rollback
        let route = IntentRouter::route("Please rollback the payment deployment on prod");
        assert_eq!(route.intent, Intent::Rollback);
        assert_eq!(route.environment, Environment::Prod);
        assert!(!route.is_sensitive);
        assert!(route.confidence > 0.9);

        // Remediate
        let route = IntentRouter::route("Fix the broken ingress controller in staging");
        assert_eq!(route.intent, Intent::Remediate);
        assert_eq!(route.environment, Environment::Stage);

        // Debug / Sensitive
        let route = IntentRouter::route("Debug why the database is failing to auth using jwt");
        assert_eq!(route.intent, Intent::Debug);
        assert!(route.is_sensitive);

        // RCA
        let route = IntentRouter::route("Generate an RCA postmortem for yesterday's outage");
        assert_eq!(route.intent, Intent::RootCauseAnalysis);

        // Ticket
        let route = IntentRouter::route("Create a Jira ticket for NodePressure alert");
        assert_eq!(route.intent, Intent::CreateTicket);

        // Runbook
        let route = IntentRouter::route("Write a runbook SOP for service degradation");
        assert_eq!(route.intent, Intent::CreateRunbook);

        // Summarize
        let route = IntentRouter::route("Summarize the incident involving OOMKilled pods");
        assert_eq!(route.intent, Intent::SummarizeIncident);

        // Compare
        let route = IntentRouter::route("Compare deployments across dev and staging");
        assert_eq!(route.intent, Intent::CompareDeployments);
        assert_eq!(route.environment, Environment::Stage); // Stage matched after dev

        // Investigate alert
        let route = IntentRouter::route("Investigate alert NodeNotReady");
        assert_eq!(route.intent, Intent::InvestigateAlert);

        // Generate command
        let route = IntentRouter::route("Generate command to list all PVCs");
        assert_eq!(route.intent, Intent::GenerateCommand);

        // Explain
        let route = IntentRouter::route("Explain how the safety policy gates operate");
        assert_eq!(route.intent, Intent::Explain);

        // Unknown
        let route = IntentRouter::route("Hello, how are you today?");
        assert_eq!(route.intent, Intent::Unknown);
    }
}
