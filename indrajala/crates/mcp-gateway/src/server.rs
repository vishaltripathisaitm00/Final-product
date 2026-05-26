//! INDRAJĀLA MCP server.
//!
//! Exposes platform capabilities over the Model Context Protocol so external
//! AI clients (Claude Desktop, IDE agents, …) can drive INDRAJĀLA's tools.
//! Built on the official `rmcp` SDK (vendored in `github-repo/`).
//!
//! Tools are wired to real INDRAJĀLA crates — the native manifest scanner
//! (`indrajala-sandbox`) and the model router (`indrajala-model-router`) — so
//! this is a working server, not a contract stub.

use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{
    CallToolResult, Content, Implementation, ProtocolVersion, ServerCapabilities, ServerInfo,
};
use rmcp::{schemars, tool, tool_handler, tool_router, ErrorData as McpError, ServerHandler};

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct ScanManifestArgs {
    /// Raw Kubernetes manifest YAML — one or many `---`-separated documents.
    pub manifest_yaml: String,
}

#[derive(Debug, serde::Deserialize, schemars::JsonSchema)]
pub struct ClassifyArgs {
    /// A natural-language operations request to classify and route.
    pub query: String,
}

/// The INDRAJĀLA MCP server handler.
#[derive(Clone)]
pub struct IndrajalaMcpServer {
    tool_router: ToolRouter<IndrajalaMcpServer>,
}

impl Default for IndrajalaMcpServer {
    fn default() -> Self {
        Self::new()
    }
}

#[tool_router]
impl IndrajalaMcpServer {
    pub fn new() -> Self {
        Self {
            tool_router: Self::tool_router(),
        }
    }

    #[tool(
        description = "Scan a Kubernetes manifest for security misconfigurations — \
        privileged containers, host-namespace sharing, root execution, missing \
        resource limits, dangerous Linux capabilities, floating image tags. \
        Returns a structured findings report with severities."
    )]
    async fn scan_manifest(
        &self,
        Parameters(args): Parameters<ScanManifestArgs>,
    ) -> Result<CallToolResult, McpError> {
        let report = indrajala_sandbox::scan_manifests(&args.manifest_yaml);
        let json = serde_json::to_string_pretty(&report).unwrap_or_else(|_| "{}".to_string());
        Ok(CallToolResult::success(vec![Content::text(json)]))
    }

    #[tool(
        description = "Classify an operations request and show how INDRAJĀLA's model \
        router would handle it — task type, model role, primary model, and the \
        fallback chain down to local inference."
    )]
    async fn classify_task(
        &self,
        Parameters(args): Parameters<ClassifyArgs>,
    ) -> Result<CallToolResult, McpError> {
        let route = indrajala_model_router::route_query(&args.query, 4096);
        let json = serde_json::to_string_pretty(&route).unwrap_or_else(|_| "{}".to_string());
        Ok(CallToolResult::success(vec![Content::text(json)]))
    }

    #[tool(description = "List the INDRAJĀLA capability domains exposed over MCP.")]
    async fn gateway_capabilities(&self) -> Result<CallToolResult, McpError> {
        Ok(CallToolResult::success(vec![Content::text(
            "manifest-scan, task-routing, diagnostics, knowledge, sandbox, healing",
        )]))
    }
}

// Point the handler at the router built once in `new()` rather than the
// macro default (`Self::tool_router()`, which rebuilds it on every call).
#[tool_handler(router = self.tool_router)]
impl ServerHandler for IndrajalaMcpServer {
    fn get_info(&self) -> ServerInfo {
        ServerInfo::new(ServerCapabilities::builder().enable_tools().build())
            .with_server_info(Implementation::from_build_env())
            .with_protocol_version(ProtocolVersion::V_2024_11_05)
            .with_instructions(
                "INDRAJĀLA platform tools over the Model Context Protocol.".to_string(),
            )
    }
}

/// Serve the MCP server over stdio — the standard transport for desktop MCP
/// clients. Blocks until the client disconnects.
pub async fn serve_stdio() -> anyhow::Result<()> {
    use rmcp::transport::stdio;
    use rmcp::ServiceExt;

    let service = IndrajalaMcpServer::new().serve(stdio()).await?;
    service.waiting().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_advertises_three_tools() {
        let server = IndrajalaMcpServer::new();
        assert_eq!(server.tool_router.list_all().len(), 3);
    }

    #[test]
    fn get_info_enables_tools() {
        let info = IndrajalaMcpServer::new().get_info();
        assert!(info.capabilities.tools.is_some());
    }
}
