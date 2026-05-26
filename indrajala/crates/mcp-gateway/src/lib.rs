use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::BTreeMap;

pub mod rbac;
pub mod server;
pub use rbac::{AccessDecision, RbacRule, ResourceType, ToolGovernor};
pub use server::{serve_stdio, IndrajalaMcpServer};

#[derive(Debug, thiserror::Error)]
pub enum McpGatewayError {
    #[error("tool `{0}` is not registered")]
    UnknownTool(String),
    #[error("invalid JSON-RPC method `{0}`")]
    InvalidMethod(String),
    #[error("agent `{agent}` is not authorized to call tool `{tool}`")]
    Unauthorized { agent: String, tool: String },
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct McpTool {
    pub name: String,
    pub description: String,
    pub input_schema: Value,
    pub internal: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct McpCallResult {
    pub tool_name: String,
    pub ok: bool,
    pub content: Value,
}

#[derive(Debug, Clone, Default)]
pub struct McpRegistry {
    tools: BTreeMap<String, McpTool>,
    governor: ToolGovernor,
}

impl McpRegistry {
    pub fn register(&mut self, tool: McpTool) {
        self.tools.insert(tool.name.clone(), tool);
    }

    /// Attach an RBAC governor; tool calls made through [`Self::call_tool_as`]
    /// are then checked against it (Neural.md Phase 5).
    pub fn with_governor(mut self, governor: ToolGovernor) -> Self {
        self.governor = governor;
        self
    }

    /// The RBAC governor gating agent tool calls.
    pub fn governor(&self) -> &ToolGovernor {
        &self.governor
    }

    /// Call a tool *as a named agent*, enforcing the RBAC governor first.
    ///
    /// Unlike [`Self::call_tool`] (the anonymous path), this rejects the call
    /// when the governor does not grant `agent_id` access to `name`.
    pub fn call_tool_as(
        &self,
        agent_id: &str,
        name: &str,
        arguments: Value,
    ) -> Result<McpCallResult, McpGatewayError> {
        if !self.governor.authorize(agent_id, name).is_allowed() {
            return Err(McpGatewayError::Unauthorized {
                agent: agent_id.to_string(),
                tool: name.to_string(),
            });
        }
        self.call_tool(name, arguments)
    }

    pub fn list_public_tools(&self) -> Vec<McpTool> {
        self.tools
            .values()
            .filter(|tool| !tool.internal)
            .cloned()
            .collect()
    }

    pub fn call_tool(
        &self,
        name: &str,
        arguments: Value,
    ) -> Result<McpCallResult, McpGatewayError> {
        let tool = self
            .tools
            .get(name)
            .filter(|tool| !tool.internal)
            .ok_or_else(|| McpGatewayError::UnknownTool(name.to_string()))?;
        Ok(McpCallResult {
            tool_name: tool.name.clone(),
            ok: true,
            content: json!({
                "accepted": true,
                "tool": tool.name,
                "arguments": arguments,
                "gateway": "indrajala-mcp-compatible",
            }),
        })
    }
}

pub fn handle_json_rpc(registry: &McpRegistry, request: &Value) -> Value {
    let id = request.get("id").cloned().unwrap_or(Value::Null);
    let method = request.get("method").and_then(Value::as_str).unwrap_or("");
    let result = match method {
        "tools/list" => Ok(json!({ "tools": registry.list_public_tools() })),
        "tools/call" => {
            let params = request.get("params").cloned().unwrap_or_else(|| json!({}));
            let name = params.get("name").and_then(Value::as_str).unwrap_or("");
            let arguments = params
                .get("arguments")
                .cloned()
                .unwrap_or_else(|| json!({}));
            registry
                .call_tool(name, arguments)
                .map(|result| json!(result))
        }
        other => Err(McpGatewayError::InvalidMethod(other.to_string())),
    };
    match result {
        Ok(value) => json!({ "jsonrpc": "2.0", "id": id, "result": value }),
        Err(error) => {
            json!({ "jsonrpc": "2.0", "id": id, "error": { "code": -32601, "message": error.to_string() } })
        }
    }
}

pub fn default_registry() -> McpRegistry {
    let mut registry = McpRegistry::default();
    registry.register(McpTool {
        name: "k8s.list_pods".to_string(),
        description: "List Kubernetes pods in a namespace.".to_string(),
        input_schema: json!({"type":"object","required":["namespace"],"properties":{"namespace":{"type":"string"}}}),
        internal: false,
    });
    registry.register(McpTool {
        name: "k8s.apply_manifest".to_string(),
        description: "Apply a manifest through server-side dry-run unless approved.".to_string(),
        input_schema: json!({"type":"object","required":["manifest","dry_run"],"properties":{"manifest":{"type":"string"},"dry_run":{"type":"boolean"}}}),
        internal: false,
    });
    registry.register(McpTool {
        name: "internal.audit.replay".to_string(),
        description: "Internal audit replay tool.".to_string(),
        input_schema: json!({"type":"object"}),
        internal: true,
    });
    registry
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tools_list_excludes_internal_tools() {
        let registry = default_registry();
        let response = handle_json_rpc(
            &registry,
            &json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}),
        );
        let tools = response["result"]["tools"].as_array().unwrap();
        assert!(tools.iter().any(|tool| tool["name"] == "k8s.list_pods"));
        assert!(!tools
            .iter()
            .any(|tool| tool["name"] == "internal.audit.replay"));
    }

    #[test]
    fn governed_registry_enforces_agent_authorization() {
        let registry = default_registry()
            .with_governor(ToolGovernor::new().allow_tools("healing-agent", &["k8s.*"]));
        // The healing agent is granted the k8s.* tools.
        assert!(registry
            .call_tool_as(
                "healing-agent",
                "k8s.list_pods",
                json!({"namespace": "web"})
            )
            .is_ok());
        // Any other agent is refused.
        let denied = registry.call_tool_as("research-agent", "k8s.list_pods", json!({}));
        assert!(matches!(denied, Err(McpGatewayError::Unauthorized { .. })));
    }

    #[test]
    fn tool_call_roundtrip_is_structured() {
        let registry = default_registry();
        let response = handle_json_rpc(
            &registry,
            &json!({"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"k8s.list_pods","arguments":{"namespace":"web"}}}),
        );
        assert_eq!(response["result"]["ok"], true);
        assert_eq!(
            response["result"]["content"]["arguments"]["namespace"],
            "web"
        );
    }
}
