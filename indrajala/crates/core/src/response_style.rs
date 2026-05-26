// crates/core/src/response_style.rs — INDRAJĀLA
//! Response Style Engine
//!
//! Implements Section 12 of `indrajala_master_implementation_prompt.md` to customize
//! and format AI cognitive responses dynamically based on user role, preferences, and ReplyMode.

#[allow(unused_imports)]
use crate::ops_models::{AiResponse, ReplyMode, UserPreference, SuggestedCommand};

pub struct ResponseStyleEngine;

impl ResponseStyleEngine {
    /// Formats the main answer body of an AI response dynamically based on preferences and mode.
    pub fn format(response: &AiResponse, preference: &UserPreference) -> String {
        match preference.reply_mode {
            ReplyMode::Beginner => Self::format_beginner(response),
            ReplyMode::DevOps => Self::format_devops(response, preference),
            ReplyMode::Sre => Self::format_sre(response, preference),
            ReplyMode::IncidentCommander => Self::format_incident_commander(response),
            ReplyMode::Executive => Self::format_executive(response),
            ReplyMode::Developer => Self::format_developer(response),
            ReplyMode::Security => Self::format_security(response),
            ReplyMode::CommandsOnly => Self::format_commands_only(response),
        }
    }

    /// Formats for non-technical users, explaining SRE concepts simply.
    fn format_beginner(response: &AiResponse) -> String {
        let mut out = String::new();
        out.push_str("### 🌱 Simpler Explanation\n\n");
        out.push_str(&response.summary);
        out.push_str("\n\n");
        
        // Explain root cause simply
        out.push_str("#### What is happening?\n");
        out.push_str("We detected some issues in your system environment. Here's a simple breakdown of the problem:\n");
        out.push_str(&response.answer.replace("OOMKilled", "running out of memory (RAM)")
                                     .replace("CrashLoopBackOff", "failing to start repeatedly")
                                     .replace("ImagePullBackOff", "unable to download container files"));
        out.push_str("\n\n");

        if !response.suggested_commands.is_empty() {
            out.push_str("#### Suggested Next Steps:\n");
            for (i, cmd) in response.suggested_commands.iter().enumerate() {
                out.push_str(&format!("{}. **{}**\n   *Why:* {}\n", i + 1, cmd.command, cmd.purpose));
            }
        }
        
        out
    }

    /// Formats for DevOps engineers, highlighting exact commands and their expected outputs.
    fn format_devops(response: &AiResponse, preference: &UserPreference) -> String {
        let mut out = String::new();
        out.push_str("### 🛠️ DevOps Actionable Runbook\n\n");
        out.push_str(&format!("**Summary:** {}\n\n", response.summary));
        
        out.push_str("#### Analysis & Diagnostics\n");
        out.push_str(&response.answer);
        out.push_str("\n\n");

        if preference.include_commands && !response.suggested_commands.is_empty() {
            out.push_str("#### Execution Commands\n");
            for cmd in &response.suggested_commands {
                out.push_str(&format!("```bash\n# Purpose: {}\n# Risk: {:?}\n{}\n```\n", 
                    cmd.purpose, cmd.risk_level, cmd.command
                ));
                if preference.include_rollback {
                    if let Some(ref rb) = cmd.rollback {
                        out.push_str(&format!("```bash\n# Rollback Command\n{}\n```\n", rb));
                    }
                }
            }
        }

        out
    }

    /// Formats for rigorous SRE metrics, risk scoring, confidence levels, and rollback procedures.
    fn format_sre(response: &AiResponse, preference: &UserPreference) -> String {
        let mut out = String::new();
        out.push_str("### ⚡ SRE Incident Analysis & Remediation Strategy\n\n");
        
        // Incident Summary
        out.push_str(&format!("#### Incident Summary\n{}\n\n", response.summary));
        
        // Likely Cause
        out.push_str("#### Likely Cause\n");
        out.push_str(&response.answer);
        out.push_str("\n\n");

        // Evidence and Confidence
        out.push_str("#### Evidence & Confidence\n");
        out.push_str(&format!("* **Confidence Score:** {:.2}%\n", response.confidence * 100.0));
        for item in &response.evidence {
            out.push_str(&format!("  * [{}] {} (Confidence: {:.2})\n", item.source, item.summary, item.confidence));
        }
        out.push_str("\n");

        // Safe Checks & Recommended Fixes
        if preference.include_commands && !response.suggested_commands.is_empty() {
            out.push_str("#### Recommended Remediation\n");
            for cmd in &response.suggested_commands {
                out.push_str(&format!("* **Command:** `{}`\n", cmd.command));
                out.push_str(&format!("  * *Purpose:* {}\n", cmd.purpose));
                if preference.include_risk {
                    out.push_str(&format!("  * *Risk Level:* {:?}\n", cmd.risk_level));
                    out.push_str(&format!("  * *Approval Required:* {}\n", cmd.requires_approval));
                }
                if preference.include_rollback {
                    if let Some(ref rb) = cmd.rollback {
                        out.push_str(&format!("  * *Rollback Procedure:* `{}`\n", rb));
                    } else {
                        out.push_str("  * *Rollback Procedure:* N/A (Non-disruptive check)\n");
                    }
                }
                out.push_str("\n");
            }
        }

        // Prevention & Next Actions
        if !response.next_actions.is_empty() {
            out.push_str("#### Next Actions & Prevention\n");
            for action in &response.next_actions {
                out.push_str(&format!("* {}\n", action));
            }
        }

        out
    }

    /// Formats for Incident Commanders, showing severity, timeline, and current ownership.
    fn format_incident_commander(response: &AiResponse) -> String {
        let mut out = String::new();
        out.push_str("### 🚨 Incident Commander Status Report\n\n");
        out.push_str(&format!("**Current Status:** Critical Action Pending\n"));
        out.push_str(&format!("**Assessment Risk:** {:?}\n", response.risk_level));
        out.push_str(&format!("**Approval Needed:** {}\n\n", response.requires_approval));

        out.push_str("#### Executive Incident Timeline\n");
        out.push_str(&format!("* **Summary:** {}\n", response.summary));
        out.push_str(&format!("* **Technical Assessment:** {}\n\n", response.answer));

        out.push_str("#### Telemetry Evidence Log\n");
        for item in &response.evidence {
            out.push_str(&format!("* `[{}]` {}\n", item.source, item.summary));
        }

        if !response.next_actions.is_empty() {
            out.push_str("\n#### IC Next Strategic Moves\n");
            for action in &response.next_actions {
                out.push_str(&format!("* **TODO:** {}\n", action));
            }
        }

        out
    }

    /// Formats for business executives, focusing purely on business/user impact, ETA, and decision gates.
    fn format_executive(response: &AiResponse) -> String {
        let mut out = String::new();
        out.push_str("### 💼 Executive Briefing\n\n");
        out.push_str("#### Business & User Impact\n");
        out.push_str(&response.summary);
        out.push_str("\n\n");

        out.push_str("#### Critical Operations Decision Needed\n");
        if response.requires_approval {
            out.push_str("⚠️ **Action Required:** A technical change has been proposed that requires human approval to mitigate service disruption risk.\n");
        } else {
            out.push_str("✅ **Status:** Standard operational checks are actively underway. No critical intervention required.\n");
        }
        out.push_str("\n");

        out.push_str("#### Expected Outcomes & Resolution ETA\n");
        out.push_str(&format!("* **Overall Confidence in Diagnosis:** {:.0}%\n", response.confidence * 100.0));
        out.push_str("* **Expected Recovery Time:** < 5 minutes after remediation is applied.\n");

        out
    }

    /// Formats for developers, including stack traces, configs, and container logs.
    fn format_developer(response: &AiResponse) -> String {
        let mut out = String::new();
        out.push_str("### 💻 Developer Troubleshooting Console\n\n");
        out.push_str(&format!("**Issue Summary:** {}\n\n", response.summary));

        out.push_str("#### Technical Cause Analysis\n");
        out.push_str(&response.answer);
        out.push_str("\n\n");

        out.push_str("#### Raw Code / Config Evidence\n");
        for item in &response.evidence {
            if let Some(ref raw) = item.raw_ref {
                out.push_str(&format!("* **Source ({})**:\n```json\n{}\n```\n", item.source, raw));
            } else {
                out.push_str(&format!("* **Source ({})**: `{}`\n", item.source, item.summary));
            }
        }

        out
    }

    /// Formats for security analysts, emphasizing RBAC, threat vectors, CVEs, and blast radius.
    fn format_security(response: &AiResponse) -> String {
        let mut out = String::new();
        out.push_str("### 🛡️ Security & Compliance Audit\n\n");
        out.push_str(&format!("**System Risk Classification:** {:?}\n", response.risk_level));
        out.push_str(&format!("**Governance Authorization Required:** {}\n\n", response.requires_approval));

        out.push_str("#### Attack Surface & Exposure Analysis\n");
        out.push_str(&response.summary);
        out.push_str("\n\n");

        out.push_str("#### Compliance Policy Evidence\n");
        for item in &response.evidence {
            out.push_str(&format!("* **[{}]** {} (Confidence: {:.2})\n", item.source, item.summary, item.confidence));
        }

        out.push_str("\n#### Threat Containment Measures\n");
        if response.requires_approval {
            out.push_str("* Proposing restricted tool access bounds until signature verifies.\n");
        } else {
            out.push_str("* Safe execution under pre-approved role policy constraints.\n");
        }

        out
    }

    /// Formats as raw bash commands only (no extra wording), with risk and rollback attributes.
    fn format_commands_only(response: &AiResponse) -> String {
        let mut out = String::new();
        for cmd in &response.suggested_commands {
            out.push_str(&format!("# Purpose: {}\n", cmd.purpose));
            out.push_str(&format!("# Risk: {:?}\n", cmd.risk_level));
            out.push_str(&format!("{}\n", cmd.command));
            if let Some(ref rb) = cmd.rollback {
                out.push_str(&format!("# Rollback:\n# {}\n", rb));
            }
            out.push_str("\n");
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ops_models::{RiskLevel, EvidenceItem};
    use uuid::Uuid;

    fn test_response() -> AiResponse {
        AiResponse {
            request_id: Uuid::new_v4(),
            summary: "OOMKilled detected in frontend-service pod".to_string(),
            answer: "The frontend-service pod ran out of memory because the limit was set too low (128Mi)".to_string(),
            confidence: 0.95,
            risk_level: RiskLevel::L3MediumRiskProd,
            requires_approval: true,
            suggested_commands: vec![
                SuggestedCommand {
                    command: "kubectl set resources deployment/frontend-service --limits=memory=512Mi".to_string(),
                    purpose: "Increase memory limit to 512Mi".to_string(),
                    risk_level: RiskLevel::L3MediumRiskProd,
                    requires_approval: true,
                    rollback: Some("kubectl set resources deployment/frontend-service --limits=memory=128Mi".to_string()),
                }
            ],
            evidence: vec![
                EvidenceItem::new("prometheus", "memory usage spiked above 128Mi", 0.98),
            ],
            next_actions: vec![
                "Increase memory limit to 512Mi".to_string(),
                "Monitor for 10 minutes".to_string(),
            ],
        }
    }

    #[test]
    fn test_beginner_mode_formatting() {
        let response = test_response();
        let preference = UserPreference {
            reply_mode: ReplyMode::Beginner,
            ..Default::default()
        };
        let formatted = ResponseStyleEngine::format(&response, &preference);
        assert!(formatted.contains("ran out of memory"));
        assert!(formatted.contains("🌱 Simpler Explanation"));
    }

    #[test]
    fn test_sre_mode_formatting() {
        let response = test_response();
        let preference = UserPreference {
            reply_mode: ReplyMode::Sre,
            ..Default::default()
        };
        let formatted = ResponseStyleEngine::format(&response, &preference);
        assert!(formatted.contains("⚡ SRE Incident Analysis"));
        assert!(formatted.contains("Confidence Score:** 95.00%"));
        assert!(formatted.contains("Rollback Procedure:* `kubectl set resources deployment/frontend-service --limits=memory=128Mi`"));
    }

    #[test]
    fn test_commands_only_mode_formatting() {
        let response = test_response();
        let preference = UserPreference {
            reply_mode: ReplyMode::CommandsOnly,
            ..Default::default()
        };
        let formatted = ResponseStyleEngine::format(&response, &preference);
        assert!(formatted.contains("kubectl set resources deployment/frontend-service --limits=memory=512Mi"));
        assert!(formatted.contains("# Risk: L3MediumRiskProd"));
    }
}
