//! Phase 8 universal interface and protocol support.
//!
//! This is a small MCP-compatible JSON-RPC surface plus an A2A-ready message
//! envelope. It intentionally exposes scoped plans for neural-engine tools; the
//! existing web handlers still enforce RBAC, audit, and approval gates.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

const MCP_PROTOCOL_VERSION: &str = "2025-11-25";
const A2A_PROTOCOL_VERSION: &str = "a2a.indrajala/v1";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpToolDescriptor {
    pub name: String,
    pub title: String,
    pub description: String,
    pub input_schema: Value,
    pub annotations: McpToolAnnotations,
    #[serde(rename = "_meta")]
    pub meta: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpToolAnnotations {
    pub title: String,
    pub read_only_hint: bool,
    pub destructive_hint: bool,
    pub idempotent_hint: bool,
    pub open_world_hint: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct McpManifest {
    pub protocol_version: String,
    pub server_name: String,
    pub server_version: String,
    pub tools: Vec<McpToolDescriptor>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct McpJsonRpcRequest {
    #[serde(default = "default_jsonrpc")]
    pub jsonrpc: String,
    pub id: Value,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct McpJsonRpcResponse {
    pub jsonrpc: String,
    pub id: Value,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<McpJsonRpcError>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct McpJsonRpcError {
    pub code: i32,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct McpToolCallPlan {
    pub tool: String,
    pub endpoint: String,
    pub method: String,
    pub arguments: Value,
    pub requires_approval: bool,
    pub audit_action: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct A2AEnvelope {
    pub protocol: String,
    pub message_id: String,
    pub conversation_id: String,
    pub sender: String,
    pub recipient: String,
    pub role: String,
    pub task: String,
    pub content: String,
    #[serde(default)]
    pub context: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct A2AAgentCard {
    pub protocol_version: String,
    pub name: String,
    pub description: String,
    pub url: String,
    pub version: String,
    pub default_input_modes: Vec<String>,
    pub default_output_modes: Vec<String>,
    pub capabilities: Value,
    pub skills: Vec<A2ASkill>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct A2ASkill {
    pub id: String,
    pub name: String,
    pub description: String,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct A2AEnvelopeRequest {
    pub sender: String,
    pub recipient: String,
    pub role: String,
    pub task: String,
    pub content: String,
    #[serde(default)]
    pub conversation_id: Option<String>,
    #[serde(default)]
    pub context: Value,
}

pub struct McpBridge {
    manifest: McpManifest,
}

impl Default for McpBridge {
    fn default() -> Self {
        Self::new()
    }
}

impl McpBridge {
    pub fn new() -> Self {
        Self {
            manifest: default_manifest(),
        }
    }

    pub fn manifest(&self) -> McpManifest {
        self.manifest.clone()
    }

    pub fn a2a_agent_card(&self, base_url: impl Into<String>) -> A2AAgentCard {
        let base_url = base_url.into().trim_end_matches('/').to_string();
        A2AAgentCard {
            protocol_version: A2A_PROTOCOL_VERSION.to_string(),
            name: "INDRAJALA Neural Engine".to_string(),
            description: "Deterministic Rust neural-engine orchestrator with ReAct, memory, metacognition, society, research, training, MCP, and safety gates.".to_string(),
            url: format!("{base_url}/api/v1/neural/a2a/envelope"),
            version: env!("CARGO_PKG_VERSION").to_string(),
            default_input_modes: vec!["application/json".to_string(), "text/plain".to_string()],
            default_output_modes: vec!["application/json".to_string()],
            capabilities: json!({
                "streaming": false,
                "pushNotifications": false,
                "stateTransitionHistory": true,
            }),
            skills: self
                .manifest
                .tools
                .iter()
                .map(|tool| A2ASkill {
                    id: tool.name.clone(),
                    name: tool.title.clone(),
                    description: tool.description.clone(),
                    tags: vec!["indrajala".to_string(), "neural-engine".to_string()],
                })
                .collect(),
        }
    }

    pub fn handle_json_rpc(&self, request: McpJsonRpcRequest) -> McpJsonRpcResponse {
        if request.jsonrpc != "2.0" {
            return rpc_error(request.id, -32600, "jsonrpc must be 2.0");
        }
        match request.method.as_str() {
            "initialize" => rpc_ok(
                request.id,
                json!({
                    "protocolVersion": self.manifest.protocol_version,
                    "serverInfo": {
                        "name": self.manifest.server_name,
                        "version": self.manifest.server_version,
                    },
                    "capabilities": {"tools": {}},
                }),
            ),
            "tools/list" => rpc_ok(request.id, json!({ "tools": self.manifest.tools })),
            "tools/call" => match self.plan_tool_call(&request.params) {
                Ok(plan) => rpc_ok(
                    request.id,
                    json!({
                        "content": [{
                            "type": "text",
                            "text": serde_json::to_string(&plan).unwrap_or_default(),
                        }],
                        "structuredContent": plan,
                    }),
                ),
                Err(message) => rpc_error(request.id, -32602, &message),
            },
            _ => rpc_error(request.id, -32601, "method not found"),
        }
    }

    fn plan_tool_call(&self, params: &Value) -> Result<McpToolCallPlan, String> {
        let name = params
            .get("name")
            .and_then(Value::as_str)
            .ok_or_else(|| "tools/call params.name is required".to_string())?;
        let arguments = params
            .get("arguments")
            .cloned()
            .unwrap_or_else(|| json!({}));
        let Some(tool) = self.manifest.tools.iter().find(|tool| tool.name == name) else {
            return Err(format!("unknown MCP tool `{name}`"));
        };
        let endpoint = match name {
            "neural.react" => "/api/v1/neural/react",
            "neural.reason" => "/api/v1/neural/reason",
            "neural.society" => "/api/v1/neural/society",
            "neural.self_heal" => "/api/v1/neural/self-heal",
            "neural.research" => "/api/v1/neural/research",
            "neural.training.curate" => "/api/v1/neural/training/curate",
            "neural.training.prompt.optimize" => "/api/v1/neural/training/prompt/optimize",
            _ => return Err(format!("tool `{name}` has no endpoint mapping")),
        };
        Ok(McpToolCallPlan {
            tool: name.to_string(),
            endpoint: endpoint.to_string(),
            method: "POST".to_string(),
            arguments,
            requires_approval: tool_requires_approval(tool),
            audit_action: format!("MCP_CALL_{}", name.replace('.', "_").to_ascii_uppercase()),
        })
    }
}

pub fn build_a2a_envelope(request: A2AEnvelopeRequest) -> Result<A2AEnvelope, String> {
    if request.sender.trim().is_empty()
        || request.recipient.trim().is_empty()
        || request.task.trim().is_empty()
        || request.content.trim().is_empty()
    {
        return Err("sender, recipient, task, and content are required".to_string());
    }
    Ok(A2AEnvelope {
        protocol: A2A_PROTOCOL_VERSION.to_string(),
        message_id: Uuid::new_v4().to_string(),
        conversation_id: request
            .conversation_id
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| Uuid::new_v4().to_string()),
        sender: request.sender,
        recipient: request.recipient,
        role: request.role,
        task: request.task,
        content: request.content,
        context: request.context,
        created_at: Utc::now(),
    })
}

fn default_manifest() -> McpManifest {
    McpManifest {
        protocol_version: MCP_PROTOCOL_VERSION.to_string(),
        server_name: "indrajala-neural-engine".to_string(),
        server_version: env!("CARGO_PKG_VERSION").to_string(),
        tools: vec![
            tool(
                "neural.react",
                "ReAct agent loop",
                "Run the phase 1/2 ReAct Kubernetes operator loop with persistent memory.",
                json!({"type":"object","required":["query","namespace"],"properties":{"query":{"type":"string"},"namespace":{"type":"string"},"approved":{"type":"boolean"}}}),
                false,
                true,
            ),
            tool(
                "neural.reason",
                "Meta reasoning",
                "Route a task through direct, CoT, ToT, or MCTS reasoning.",
                json!({"type":"object","required":["query"],"properties":{"query":{"type":"string"},"namespace":{"type":"string"}}}),
                true,
                false,
            ),
            tool(
                "neural.society",
                "Multi-agent society",
                "Run researcher, planner, critic, coder, ethical, and judge agents.",
                json!({"type":"object","required":["query"],"properties":{"query":{"type":"string"},"namespace":{"type":"string"}}}),
                true,
                false,
            ),
            tool(
                "neural.self_heal",
                "Self health check",
                "Sample engine health and produce deterministic repair actions.",
                json!({"type":"object","properties":{"braincore_url":{"type":"string"},"recent_llm_calls":{"type":"integer"},"recent_llm_failures":{"type":"integer"}}}),
                true,
                false,
            ),
            tool(
                "neural.research",
                "Deep research",
                "Run the BrainCore research pipeline with Tor and sandbox policy gates.",
                json!({"type":"object","required":["query"],"properties":{"query":{"type":"string"},"sources":{"type":"array","items":{"type":"string"}},"allow_tor":{"type":"boolean"}}}),
                true,
                false,
            ),
            tool(
                "neural.training.curate",
                "Training curation",
                "Curate successful trajectories into instruction-tuning examples.",
                json!({"type":"object","properties":{"min_confidence":{"type":"number"},"max_examples":{"type":"integer"}}}),
                true,
                false,
            ),
            tool(
                "neural.training.prompt.optimize",
                "Prompt optimization",
                "Optimize a prompt template using curated trajectory examples.",
                json!({"type":"object","required":["prompt_name","baseline_prompt"],"properties":{"prompt_name":{"type":"string"},"baseline_prompt":{"type":"string"},"metric":{"type":"string"}}}),
                true,
                false,
            ),
        ],
    }
}

fn tool(
    name: &str,
    title: &str,
    description: &str,
    input_schema: Value,
    read_only: bool,
    requires_approval: bool,
) -> McpToolDescriptor {
    McpToolDescriptor {
        name: name.to_string(),
        title: title.to_string(),
        description: description.to_string(),
        input_schema,
        annotations: McpToolAnnotations {
            title: title.to_string(),
            read_only_hint: read_only,
            destructive_hint: !read_only,
            idempotent_hint: read_only,
            open_world_hint: name == "neural.research",
        },
        meta: json!({
            "indrajala": {
                "requiresApproval": requires_approval,
                "rbac": "admin",
                "phase": phase_for_tool(name),
            }
        }),
    }
}

fn phase_for_tool(name: &str) -> u8 {
    match name {
        "neural.react" => 2,
        "neural.reason" => 3,
        "neural.society" => 4,
        "neural.self_heal" => 5,
        "neural.research" => 6,
        "neural.training.curate" | "neural.training.prompt.optimize" => 7,
        _ => 8,
    }
}

fn tool_requires_approval(tool: &McpToolDescriptor) -> bool {
    tool.meta
        .get("indrajala")
        .and_then(|value| value.get("requiresApproval"))
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn rpc_ok(id: Value, result: Value) -> McpJsonRpcResponse {
    McpJsonRpcResponse {
        jsonrpc: default_jsonrpc(),
        id,
        result: Some(result),
        error: None,
    }
}

fn rpc_error(id: Value, code: i32, message: &str) -> McpJsonRpcResponse {
    McpJsonRpcResponse {
        jsonrpc: default_jsonrpc(),
        id,
        result: None,
        error: Some(McpJsonRpcError {
            code,
            message: message.to_string(),
        }),
    }
}

fn default_jsonrpc() -> String {
    "2.0".to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn manifest_exposes_core_neural_tools() {
        let manifest = McpBridge::new().manifest();
        assert!(manifest
            .tools
            .iter()
            .any(|tool| tool.name == "neural.react"));
        assert!(manifest
            .tools
            .iter()
            .any(|tool| tool.name == "neural.training.prompt.optimize"));
        assert_eq!(manifest.tools[0].input_schema["type"], "object");
    }

    #[test]
    fn json_rpc_lists_tools() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "tools/list".to_string(),
            params: json!({}),
        });
        assert!(response.error.is_none());
        assert!(response.result.unwrap()["tools"].as_array().unwrap().len() >= 6);
    }

    #[test]
    fn a2a_envelope_requires_content() {
        let err = build_a2a_envelope(A2AEnvelopeRequest {
            sender: "planner".to_string(),
            recipient: "critic".to_string(),
            role: "agent".to_string(),
            task: "review".to_string(),
            content: "".to_string(),
            conversation_id: None,
            context: json!({}),
        })
        .unwrap_err();
        assert!(err.contains("required"));
    }

    #[test]
    fn a2a_agent_card_advertises_skills() {
        let card = McpBridge::new().a2a_agent_card("http://localhost:3000/");
        assert!(card.url.ends_with("/api/v1/neural/a2a/envelope"));
        assert!(card.skills.iter().any(|skill| skill.id == "neural.society"));
    }

    // ── McpBridge handle_json_rpc ─────────────────────────────────────────────

    #[test]
    fn json_rpc_initialize_returns_protocol_version() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(42),
            method: "initialize".to_string(),
            params: json!({}),
        });
        assert!(response.error.is_none());
        let result = response.result.unwrap();
        assert!(result["protocolVersion"].is_string());
        assert!(result["serverInfo"]["name"].is_string());
    }

    #[test]
    fn json_rpc_rejects_wrong_version() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "1.0".to_string(),
            id: json!(1),
            method: "initialize".to_string(),
            params: json!({}),
        });
        assert!(response.error.is_some());
        assert_eq!(response.error.unwrap().code, -32600);
    }

    #[test]
    fn json_rpc_unknown_method_returns_method_not_found() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "unknown_method".to_string(),
            params: json!({}),
        });
        assert!(response.error.is_some());
        assert_eq!(response.error.unwrap().code, -32601);
    }

    #[test]
    fn json_rpc_tools_call_plans_react_tool() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "tools/call".to_string(),
            params: json!({ "name": "neural.react", "arguments": {"query": "fix pods", "namespace": "web"} }),
        });
        assert!(response.error.is_none());
        let result = response.result.unwrap();
        let plan_str = result["content"][0]["text"].as_str().unwrap();
        let plan: McpToolCallPlan = serde_json::from_str(plan_str).unwrap();
        assert_eq!(plan.endpoint, "/api/v1/neural/react");
        assert!(plan.requires_approval);
    }

    #[test]
    fn json_rpc_tools_call_unknown_tool_returns_error() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "tools/call".to_string(),
            params: json!({ "name": "unknown.tool" }),
        });
        assert!(response.error.is_some());
        assert_eq!(response.error.unwrap().code, -32602);
    }

    #[test]
    fn json_rpc_tools_call_missing_name_returns_error() {
        let response = McpBridge::new().handle_json_rpc(McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "tools/call".to_string(),
            params: json!({}),
        });
        assert!(response.error.is_some());
    }

    // ── plan_tool_call all endpoints ──────────────────────────────────────────

    #[test]
    fn plan_tool_call_covers_all_endpoints() {
        let bridge = McpBridge::new();
        let tools = [
            ("neural.react", "/api/v1/neural/react"),
            ("neural.reason", "/api/v1/neural/reason"),
            ("neural.society", "/api/v1/neural/society"),
            ("neural.self_heal", "/api/v1/neural/self-heal"),
            ("neural.research", "/api/v1/neural/research"),
            ("neural.training.curate", "/api/v1/neural/training/curate"),
            (
                "neural.training.prompt.optimize",
                "/api/v1/neural/training/prompt/optimize",
            ),
        ];
        for (name, expected_endpoint) in &tools {
            let plan = bridge.plan_tool_call(&json!({ "name": name })).unwrap();
            assert_eq!(
                &plan.endpoint, expected_endpoint,
                "endpoint mismatch for {name}"
            );
        }
    }

    // ── build_a2a_envelope ────────────────────────────────────────────────────

    #[test]
    fn build_a2a_envelope_success_with_all_fields() {
        let env = build_a2a_envelope(A2AEnvelopeRequest {
            sender: "planner".to_string(),
            recipient: "critic".to_string(),
            role: "agent".to_string(),
            task: "review plan".to_string(),
            content: "the plan content".to_string(),
            conversation_id: Some("conv-123".to_string()),
            context: json!({"key": "value"}),
        })
        .unwrap();
        assert_eq!(env.sender, "planner");
        assert_eq!(env.conversation_id, "conv-123");
        assert_eq!(env.protocol, A2A_PROTOCOL_VERSION);
    }

    #[test]
    fn build_a2a_envelope_generates_conversation_id_when_not_provided() {
        let env = build_a2a_envelope(A2AEnvelopeRequest {
            sender: "s".to_string(),
            recipient: "r".to_string(),
            role: "agent".to_string(),
            task: "t".to_string(),
            content: "c".to_string(),
            conversation_id: None,
            context: json!({}),
        })
        .unwrap();
        assert!(!env.conversation_id.is_empty());
    }

    #[test]
    fn build_a2a_envelope_empty_whitespace_conversation_id_is_replaced() {
        let env = build_a2a_envelope(A2AEnvelopeRequest {
            sender: "s".to_string(),
            recipient: "r".to_string(),
            role: "agent".to_string(),
            task: "t".to_string(),
            content: "c".to_string(),
            conversation_id: Some("   ".to_string()),
            context: json!({}),
        })
        .unwrap();
        assert!(!env.conversation_id.trim().is_empty());
        assert_ne!(env.conversation_id.trim(), "");
    }

    #[test]
    fn build_a2a_envelope_rejects_empty_sender() {
        assert!(build_a2a_envelope(A2AEnvelopeRequest {
            sender: "".to_string(),
            recipient: "r".to_string(),
            role: "agent".to_string(),
            task: "t".to_string(),
            content: "c".to_string(),
            conversation_id: None,
            context: json!({}),
        })
        .is_err());
    }

    // ── phase_for_tool ────────────────────────────────────────────────────────

    #[test]
    fn phase_for_tool_assigns_correct_phases() {
        assert_eq!(phase_for_tool("neural.react"), 2);
        assert_eq!(phase_for_tool("neural.reason"), 3);
        assert_eq!(phase_for_tool("neural.society"), 4);
        assert_eq!(phase_for_tool("neural.self_heal"), 5);
        assert_eq!(phase_for_tool("neural.research"), 6);
        assert_eq!(phase_for_tool("neural.training.curate"), 7);
        assert_eq!(phase_for_tool("neural.training.prompt.optimize"), 7);
        assert_eq!(phase_for_tool("unknown"), 8);
    }

    // ── McpBridge default ─────────────────────────────────────────────────────

    #[test]
    fn mcp_bridge_default_constructs() {
        let bridge = McpBridge::default();
        assert!(!bridge.manifest().tools.is_empty());
    }

    // ── serde round-trips ─────────────────────────────────────────────────────

    #[test]
    fn mcp_json_rpc_request_serde_round_trip() {
        let req = McpJsonRpcRequest {
            jsonrpc: "2.0".to_string(),
            id: json!(1),
            method: "tools/list".to_string(),
            params: json!({}),
        };
        let encoded = serde_json::to_string(&req).unwrap();
        let decoded: McpJsonRpcRequest = serde_json::from_str(&encoded).unwrap();
        assert_eq!(decoded.method, "tools/list");
    }
}
