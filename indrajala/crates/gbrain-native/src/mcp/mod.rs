use serde_json::Value;
use std::collections::HashMap;

pub struct McpToolGateway {
    pub registered_tools: HashMap<String, String>,
}

impl McpToolGateway {
    pub fn new() -> Self {
        let mut gateway = Self {
            registered_tools: HashMap::new(),
        };
        gateway.register_mcp_tools();
        gateway
    }

    fn register_mcp_tools(&mut self) {
        let tools = vec![
            // Core Page CRUD Tools
            ("gbrain_page_create", "Creates a new brain page"),
            ("gbrain_page_get", "Gets an existing page"),
            ("gbrain_page_update", "Updates page contents"),
            ("gbrain_page_delete", "Deletes a page"),
            ("gbrain_page_search", "Performs search on pages"),
            // Core Search & Graph Tools
            ("gbrain_search", "Keyword page search"),
            ("gbrain_hybrid_search", "6-mode hybrid EdgeQuake search"),
            ("gbrain_graph_query", "Query graph status"),
            ("gbrain_graph_traverse", "10-depthtemporal graph traverser"),
            ("gbrain_graph_stats", "Returns total counts and metrics"),
            // Sync & Sync watch Tools
            ("gbrain_sync", "Forces watcher sync to SurrealDB"),
            // NEW Enhancement Tools
            ("gbrain_utility_score", "CraniMem score calculator"),
            ("gbrain_episodic_query", "Episodic buffer queries"),
            ("gbrain_intents_list", "CogniFold list intents"),
            ("gbrain_intents_acknowledge", "Acknowledge emerged intent"),
            ("gbrain_graph_version_diff", "Mnem DAG diff output"),
            (
                "gbrain_graph_version_rollback",
                "Rollback graph to version hash",
            ),
            ("gbrain_concept_extract", "Trigger GAAMA concept compile"),
            (
                "gbrain_feedback_report",
                "SAGE loop adjustments status report",
            ),
        ];

        for (name, desc) in tools {
            self.registered_tools
                .insert(name.to_string(), desc.to_string());
        }
    }

    /// Simulate execution of an MCP tool call from the agent gateway
    pub fn call_tool(&self, name: &str, _args: Value) -> Result<String, String> {
        if self.registered_tools.contains_key(name) {
            Ok(format!("Success executing tool '{}'!", name))
        } else {
            Err(format!("MCP tool '{}' not registered in gateway.", name))
        }
    }
}

impl Default for McpToolGateway {
    fn default() -> Self {
        Self::new()
    }
}
