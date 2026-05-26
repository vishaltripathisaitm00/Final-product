use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SymRef {
    pub name: String,
    pub value_type: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCallNode {
    pub id: String,
    pub tool_name: String,
    pub arguments: serde_json::Value,
    pub requires_symbols: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkflowPlan {
    pub nodes: Vec<ToolCallNode>,
    pub symbols: Vec<SymRef>,
}

pub struct PlanVerifier {
    pub allowlist: Vec<String>,
    pub strict_verification: bool,
}

impl PlanVerifier {
    pub fn new(strict_verification: bool) -> Self {
        Self {
            allowlist: vec![
                "kubectl_get_pods".to_string(),
                "kubectl_describe".to_string(),
                "kubectl_logs".to_string(),
                "kubectl_apply".to_string(),
                "kubectl_scale".to_string(),
                "kubectl_delete".to_string(),
                "web_access".to_string(),
                "defer".to_string(),
            ],
            strict_verification,
        }
    }

    pub fn verify_plan(&self, plan: &WorkflowPlan) -> Result<(), String> {
        if !self.strict_verification {
            return Ok(());
        }

        // 1. All tools in the allowlist
        for node in &plan.nodes {
            if !self.allowlist.contains(&node.tool_name) {
                return Err(format!(
                    "Security Violation: tool `{}` is not allowed by policy.",
                    node.tool_name
                ));
            }
        }

        // 2. Symbolic references are in scope
        let active_symbols: std::collections::HashSet<String> =
            plan.symbols.iter().map(|s| s.name.clone()).collect();
        for node in &plan.nodes {
            for required in &node.requires_symbols {
                if !active_symbols.contains(required) {
                    return Err(format!(
                        "Scope Violation: node `{}` requires missing symbolic reference `{}`.",
                        node.id, required
                    ));
                }
            }
        }

        // 3. No tainted data / safety checks (e.g. destructive operations target a symbolic prod ref directly)
        for node in &plan.nodes {
            if node.tool_name == "kubectl_delete" {
                if let Some(name_val) = node.arguments.get("name") {
                    if let Some(name_str) = name_val.as_str() {
                        if name_str.contains("production") || name_str.contains("prod") {
                            return Err(format!("Policy Violation: destructive operation `{}` targets production environment directly.", node.id));
                        }
                    }
                }
            }
        }

        Ok(())
    }
}
