//! MCP tool-call RBAC & governance (Neural.md Phase 5).
//!
//! Ports the resource-typed authorization model from agentgateway's
//! `crates/agentgateway/src/mcp/rbac.rs`. agentgateway's real module is bound
//! to its CEL policy engine and its full 12-crate proxy, so INDRAJĀLA embeds
//! the *model* — typed resources plus per-principal allow rules over MCP tool
//! calls — rather than vendoring the whole gateway. Every tool call routed
//! through [`crate::McpRegistry::call_tool_as`] is checked here, so a healing
//! agent can be granted `apply_fix` while other agents cannot.

/// The kind of MCP resource an authorization rule covers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ResourceType {
    /// An executable tool.
    Tool,
    /// A prompt template.
    Prompt,
    /// A static resource.
    Resource,
}

/// The outcome of an authorization check.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AccessDecision {
    /// The principal may proceed.
    Allow,
    /// The principal is refused.
    Deny,
}

impl AccessDecision {
    /// True when the call is permitted.
    pub fn is_allowed(self) -> bool {
        matches!(self, AccessDecision::Allow)
    }
}

/// One allow-rule: a principal may use resources matching these patterns.
#[derive(Debug, Clone)]
pub struct RbacRule {
    /// Principal — an agent id, a role, or `"*"` for any.
    pub principal: String,
    /// Resource type this rule covers.
    pub resource: ResourceType,
    /// Name patterns granted: an exact name, a trailing-`*` prefix, or `"*"`.
    pub allowed: Vec<String>,
}

/// `*` matches anything; a trailing `*` is a prefix match; otherwise exact.
fn pattern_matches(pattern: &str, name: &str) -> bool {
    if pattern == "*" {
        return true;
    }
    if let Some(prefix) = pattern.strip_suffix('*') {
        return name.starts_with(prefix);
    }
    pattern == name
}

/// RBAC gate over MCP tool calls.
#[derive(Debug, Clone, Default)]
pub struct ToolGovernor {
    rules: Vec<RbacRule>,
    default_allow: bool,
}

impl ToolGovernor {
    /// A deny-by-default governor — only explicitly granted calls are allowed.
    pub fn new() -> Self {
        Self::default()
    }

    /// An allow-by-default governor (rules become observational only).
    pub fn permissive() -> Self {
        Self {
            rules: Vec::new(),
            default_allow: true,
        }
    }

    /// Grant `principal` access to the given tool-name patterns.
    pub fn allow_tools(mut self, principal: impl Into<String>, tools: &[&str]) -> Self {
        self.rules.push(RbacRule {
            principal: principal.into(),
            resource: ResourceType::Tool,
            allowed: tools.iter().map(|t| t.to_string()).collect(),
        });
        self
    }

    /// Whether `agent_id` may call the tool `tool_name`.
    pub fn authorize(&self, agent_id: &str, tool_name: &str) -> AccessDecision {
        let granted = self
            .rules
            .iter()
            .filter(|rule| rule.resource == ResourceType::Tool)
            .filter(|rule| rule.principal == "*" || rule.principal == agent_id)
            .any(|rule| {
                rule.allowed
                    .iter()
                    .any(|pattern| pattern_matches(pattern, tool_name))
            });
        if granted || self.default_allow {
            AccessDecision::Allow
        } else {
            AccessDecision::Deny
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deny_by_default_blocks_ungranted_agents() {
        let governor = ToolGovernor::new();
        assert_eq!(
            governor.authorize("any-agent", "k8s.apply_manifest"),
            AccessDecision::Deny
        );
    }

    #[test]
    fn only_the_granted_agent_may_call_the_tool() {
        let governor =
            ToolGovernor::new().allow_tools("healing-agent", &["k8s.apply_manifest", "k8s.*"]);
        assert!(governor
            .authorize("healing-agent", "k8s.apply_manifest")
            .is_allowed());
        assert!(governor
            .authorize("healing-agent", "k8s.list_pods")
            .is_allowed());
        assert!(!governor
            .authorize("research-agent", "k8s.apply_manifest")
            .is_allowed());
    }

    #[test]
    fn wildcard_principal_grants_every_agent() {
        let governor = ToolGovernor::new().allow_tools("*", &["k8s.list_pods"]);
        assert!(governor.authorize("anyone", "k8s.list_pods").is_allowed());
        assert!(!governor
            .authorize("anyone", "k8s.apply_manifest")
            .is_allowed());
    }

    #[test]
    fn permissive_governor_allows_everything() {
        let governor = ToolGovernor::permissive();
        assert!(governor.authorize("unknown", "anything").is_allowed());
    }
}
