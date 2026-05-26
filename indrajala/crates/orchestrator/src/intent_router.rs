//! crates/orchestrator/src/intent_router.rs — Intent Detection & Routing
//!
//! Based on Section 7 & 32 of `indrajala_master_implementation_prompt.md`.
//! Maps user messages to operational intents.
//!
//! Supported intents from Section 5:
//! - Explain: "Why is X broken?"
//! - Debug: "What's happening with Y?"
//! - Remediate: "Fix the issue"
//! - RootCauseAnalysis: "What caused this?"
//! - GenerateCommand: "Show me the command"
//! - SummarizeIncident: "Summarize what happened"
//! - CreateRunbook: "Create a playbook"
//! - CompareDeployments: "Compare versions"
//! - Rollback: "Undo the change"
//! - InvestigateAlert: "Check the alert"
//! - CreateTicket: "Make a ticket"
//! - Unknown: Fallback

use indrajala_core::Intent;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IntentMatch {
    pub intent: Intent,
    pub confidence: f32,
    pub reason: String,
}

/// Intent router that classifies user messages to operational intents
#[derive(Debug, Clone)]
pub struct IntentRouter {
    explain_keywords: Vec<&'static str>,
    debug_keywords: Vec<&'static str>,
    remediate_keywords: Vec<&'static str>,
    rca_keywords: Vec<&'static str>,
    command_keywords: Vec<&'static str>,
    summarize_keywords: Vec<&'static str>,
    runbook_keywords: Vec<&'static str>,
    compare_keywords: Vec<&'static str>,
    rollback_keywords: Vec<&'static str>,
    investigate_keywords: Vec<&'static str>,
    ticket_keywords: Vec<&'static str>,
}

impl IntentRouter {
    pub fn new() -> Self {
        Self {
            explain_keywords: vec![
                "why", "how", "explain", "what's happening", "issue", "problem",
                "tell me about", "describe", "give me context", "understand"
            ],
            debug_keywords: vec![
                "debug", "troubleshoot", "investigate", "check", "what's wrong",
                "why failed", "why down", "why broken", "what's the issue"
            ],
            remediate_keywords: vec![
                "remediate", "fix", "resolve", "restart", "scale", "heal", "recover",
                "do something", "action", "what should i do", "help me fix",
                "tell me what to do", "take action"
            ],
            rca_keywords: vec![
                "root cause", "rca", "why did this happen", "what caused",
                "analysis", "post-mortem", "incident report", "what led to"
            ],
            command_keywords: vec![
                "command", "show me the command", "give me the command",
                "what command", "how do i", "kubectl", "cli", "shell"
            ],
            summarize_keywords: vec![
                "summarize", "summary", "what happened", "recap", "overview",
                "timeline", "incident summary", "give me the summary"
            ],
            runbook_keywords: vec![
                "runbook", "playbook", "procedure", "steps", "create runbook",
                "generate runbook", "playbook for", "how to handle"
            ],
            compare_keywords: vec![
                "compare", "difference", "vs", "between", "release notes",
                "version diff", "what changed", "compare versions"
            ],
            rollback_keywords: vec![
                "rollback", "undo", "revert", "go back", "previous version",
                "roll back", "undo change"
            ],
            investigate_keywords: vec![
                "investigate", "alert", "check alert", "look at alert",
                "what's the alert", "alert status"
            ],
            ticket_keywords: vec![
                "ticket", "jira", "create ticket", "create issue", "open ticket",
                "report", "create incident"
            ],
        }
    }

    /// Detect intent from user message
    pub fn detect(&self, message: &str) -> IntentMatch {
        let message_lower = message.to_lowercase();

        // Check each intent in priority order
        if let Some(confidence) = self.check_intent(&message_lower, &self.remediate_keywords) {
            return IntentMatch {
                intent: Intent::Remediate,
                confidence,
                reason: "Message contains action/fix keywords".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.rca_keywords) {
            return IntentMatch {
                intent: Intent::RootCauseAnalysis,
                confidence,
                reason: "Message asks for root cause analysis".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.rollback_keywords) {
            return IntentMatch {
                intent: Intent::Rollback,
                confidence,
                reason: "Message requests rollback".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.runbook_keywords) {
            return IntentMatch {
                intent: Intent::CreateRunbook,
                confidence,
                reason: "Message requests runbook creation".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.summarize_keywords) {
            return IntentMatch {
                intent: Intent::SummarizeIncident,
                confidence,
                reason: "Message requests incident summary".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.command_keywords) {
            return IntentMatch {
                intent: Intent::GenerateCommand,
                confidence,
                reason: "Message requests command generation".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.ticket_keywords) {
            return IntentMatch {
                intent: Intent::CreateTicket,
                confidence,
                reason: "Message requests ticket creation".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.compare_keywords) {
            return IntentMatch {
                intent: Intent::CompareDeployments,
                confidence,
                reason: "Message requests comparison".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.investigate_keywords) {
            return IntentMatch {
                intent: Intent::InvestigateAlert,
                confidence,
                reason: "Message requests alert investigation".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.debug_keywords) {
            return IntentMatch {
                intent: Intent::Debug,
                confidence,
                reason: "Message requests debugging".to_string(),
            };
        }

        if let Some(confidence) = self.check_intent(&message_lower, &self.explain_keywords) {
            return IntentMatch {
                intent: Intent::Explain,
                confidence,
                reason: "Message requests explanation".to_string(),
            };
        }

        // Default to Unknown
        IntentMatch {
            intent: Intent::Unknown,
            confidence: 0.5,
            reason: "No intent keywords matched".to_string(),
        }
    }

    /// Check if message contains keywords for an intent
    fn check_intent(&self, message: &str, keywords: &[&str]) -> Option<f32> {
        let mut count = 0;
        for keyword in keywords {
            if message.contains(keyword) {
                count += 1;
            }
        }

        if count == 0 {
            return None;
        }

        // Confidence increases with keyword matches
        let base = 0.65;
        let additional = (count - 1) as f32 * 0.05;
        let confidence = (base + additional).min(0.95);
        Some(confidence)
    }
}

impl Default for IntentRouter {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_remediate_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("fix the payment service");
        assert_eq!(match_result.intent, Intent::Remediate);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_debug_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("debug the pod crash");
        assert_eq!(match_result.intent, Intent::Debug);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_rca_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("what's the root cause of the outage");
        assert_eq!(match_result.intent, Intent::RootCauseAnalysis);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_rollback_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("rollback the deployment");
        assert_eq!(match_result.intent, Intent::Rollback);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_runbook_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("create a runbook for this issue");
        assert_eq!(match_result.intent, Intent::CreateRunbook);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_summarize_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("summarize what happened");
        assert_eq!(match_result.intent, Intent::SummarizeIncident);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_command_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("show me the kubectl command");
        assert_eq!(match_result.intent, Intent::GenerateCommand);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_ticket_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("create a jira ticket");
        assert_eq!(match_result.intent, Intent::CreateTicket);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_compare_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("compare the releases");
        assert_eq!(match_result.intent, Intent::CompareDeployments);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_investigate_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("investigate the alert");
        assert_eq!(match_result.intent, Intent::InvestigateAlert);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn detects_explain_intent() {
        let router = IntentRouter::new();
        let match_result = router.detect("explain why it's down");
        assert_eq!(match_result.intent, Intent::Explain);
        assert!(match_result.confidence > 0.5);
    }

    #[test]
    fn fallback_to_unknown() {
        let router = IntentRouter::new();
        let match_result = router.detect("tell me a joke");
        assert_eq!(match_result.intent, Intent::Unknown);
    }

    #[test]
    fn confidence_increases_with_matches() {
        let router = IntentRouter::new();
        let match1 = router.detect("fix it");
        let match2 = router.detect("fix this issue and resolve the problem and take action");
        assert!(match2.confidence > match1.confidence);
    }
}
