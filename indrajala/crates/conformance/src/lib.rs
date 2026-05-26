use indrajala_mcp_gateway::{default_registry, handle_json_rpc};
use serde::{Deserialize, Serialize};
use serde_json::json;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CheckResult {
    pub name: String,
    pub passed: bool,
    pub detail: String,
}

pub fn run_mcp_conformance() -> Vec<CheckResult> {
    let registry = default_registry();
    let list = handle_json_rpc(
        &registry,
        &json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}),
    );
    let call = handle_json_rpc(
        &registry,
        &json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"k8s.list_pods","arguments":{"namespace":"default"}}}),
    );
    vec![
        CheckResult {
            name: "mcp.tools_list".to_string(),
            passed: list
                .get("result")
                .and_then(|value| value.get("tools"))
                .is_some(),
            detail: "tools/list returns a tools array".to_string(),
        },
        CheckResult {
            name: "mcp.tools_call".to_string(),
            passed: call["result"]["ok"] == true,
            detail: "tools/call roundtrip returns structured content".to_string(),
        },
    ]
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct A2aAgentCard {
    pub name: String,
    pub capabilities: Vec<String>,
    pub endpoint: String,
}

pub fn validate_a2a_card(card: &A2aAgentCard) -> CheckResult {
    let passed = !card.name.trim().is_empty()
        && !card.endpoint.trim().is_empty()
        && !card.capabilities.is_empty();
    CheckResult {
        name: "a2a.agent_card".to_string(),
        passed,
        detail: "agent card must include name, endpoint, and at least one capability".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mcp_conformance_checks_pass() {
        assert!(run_mcp_conformance().into_iter().all(|item| item.passed));
    }

    #[test]
    fn a2a_card_requires_capabilities() {
        let card = A2aAgentCard {
            name: "indrajala".to_string(),
            capabilities: vec!["heal".to_string()],
            endpoint: "https://localhost/a2a".to_string(),
        };
        assert!(validate_a2a_card(&card).passed);
    }
}
