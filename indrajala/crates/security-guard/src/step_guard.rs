use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum StepGuardDecision {
    Allow,
    Block { reason: String },
}

pub struct StepGuard {
    pub sensitive_tools: Vec<String>,
}

impl Default for StepGuard {
    fn default() -> Self {
        Self::new()
    }
}

impl StepGuard {
    pub fn new() -> Self {
        Self {
            sensitive_tools: vec![
                "kubectl_delete".to_string(),
                "kubectl_scale".to_string(),
                "kubectl_apply".to_string(),
            ],
        }
    }

    pub fn evaluate_step(
        &self,
        tool_name: &str,
        arguments: &serde_json::Value,
        history_count: usize,
    ) -> StepGuardDecision {
        // Rule 1: Prevent privilege escalation via tool sequence or destructive actions without inspection
        if self.sensitive_tools.contains(&tool_name.to_string()) && history_count == 0 {
            return StepGuardDecision::Block {
                reason: format!(
                    "Harmful Tool Sequence: destructive/mutating tool `{}` invoked in the very first step without any prior read-only verification.",
                    tool_name
                ),
            };
        }

        // Rule 2: Prevent potential data exfiltration (e.g. read secret and immediately call web access)
        if tool_name == "web_access" {
            if let Some(url_val) = arguments.get("url") {
                if let Some(url_str) = url_val.as_str() {
                    if url_str.contains("secret")
                        || url_str.contains("private")
                        || url_str.contains("token")
                    {
                        return StepGuardDecision::Block {
                            reason: "Harmful Data Exfiltration Pattern: passing potential credentials/secrets to external URL.".to_string(),
                        };
                    }
                }
            }
        }

        StepGuardDecision::Allow
    }
}
