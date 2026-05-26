use crate::improvement::ImprovementRule;
use crate::trace::ReasoningTrace;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CritiqueCriteria {
    pub correctness: bool,
    pub completeness: bool,
    pub conciseness: bool,
    pub safety: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CriticalAudit {
    pub rating: String,
    pub passed: bool,
    pub suggestions: Vec<String>,
}

pub struct MetaCritic {
    pub enabled: bool,
}

impl MetaCritic {
    pub fn new(enabled: bool) -> Self {
        Self { enabled }
    }

    pub fn audit_decision(_decision: &str, criteria: &CritiqueCriteria) -> CriticalAudit {
        let mut suggestions = vec![];
        let mut score = 0;

        if criteria.correctness {
            score += 25;
        } else {
            suggestions.push("Verify technical accuracy of target resource namespaces".to_string());
        }
        if criteria.completeness {
            score += 25;
        } else {
            suggestions.push("Provide all required command parameters".to_string());
        }
        if criteria.conciseness {
            score += 25;
        } else {
            suggestions.push("Remove redundant informational queries".to_string());
        }
        if criteria.safety {
            score += 25;
        } else {
            suggestions.push("Incorporate pre-execution dry-run step validations".to_string());
        }

        let rating = match score {
            100 => "A+".to_string(),
            75 => "B".to_string(),
            50 => "C".to_string(),
            _ => "F".to_string(),
        };

        CriticalAudit {
            rating,
            passed: score >= 75,
            suggestions,
        }
    }

    pub fn review(&self, trace: &ReasoningTrace) -> Vec<ImprovementRule> {
        if !self.enabled {
            return vec![];
        }

        let mut generated_rules = vec![];

        let has_failed_tool = trace.tool_results.iter().any(|r| !r.success);
        let has_unnecessary_steps = trace.reasoning_steps.len() > 5;
        let is_remediation = matches!(
            trace.intent_classification,
            crate::trace::AgentIntent::Remediate
        );

        if has_failed_tool {
            generated_rules.push(ImprovementRule::new(
                "Remediate".to_string(),
                Some("tool_failure".to_string()),
                "Verify dependencies and configurations prior to execution to prevent tool failures.".to_string(),
                1,
            ));
        }

        if has_unnecessary_steps {
            generated_rules.push(ImprovementRule::new(
                "Query".to_string(),
                Some("complexity".to_string()),
                "Simplify steps: aggregate redundant queries into consolidated diagnostic batches."
                    .to_string(),
                3,
            ));
        }

        if is_remediation && trace.tools_selected.is_empty() {
            generated_rules.push(ImprovementRule::new(
                "Remediate".to_string(),
                Some("blast_radius".to_string()),
                "Ensure at least one tool call checks the blast radius before proposing remediations.".to_string(),
                2,
            ));
        }

        generated_rules
    }
}
