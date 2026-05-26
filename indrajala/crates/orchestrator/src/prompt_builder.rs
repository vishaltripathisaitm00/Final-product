//! crates/orchestrator/src/prompt_builder.rs — Operational System Prompt Builder
//!
//! Based on Phase 2 & Section 8 of `indrajala_master_implementation_prompt.md`.
//! Programmatic builder that builds custom system prompts for specialized cognitive agent roles.

use indrajala_core::{AgentKind, UserPreference};
use std::collections::HashMap;

/// System prompt builder that constructs custom, layered system instructions for agents.
#[derive(Debug, Clone)]
pub struct SystemPromptBuilder {
    base_instructions: String,
    agent_kind: AgentKind,
    tools: Vec<String>,
    context: HashMap<String, String>,
    user_preferences: Option<UserPreference>,
}

impl SystemPromptBuilder {
    pub fn new(agent_kind: AgentKind) -> Self {
        Self {
            base_instructions: "You are Indrajala, a highly reliable AIOps autonomous neural agent coordinator. Act securely and follow policy rules.".to_string(),
            agent_kind,
            tools: Vec::new(),
            context: HashMap::new(),
            user_preferences: None,
        }
    }

    /// Set the base instruction set
    pub fn with_base_instructions(mut self, instr: String) -> Self {
        self.base_instructions = instr;
        self
    }

    /// Register a tool capability in the prompt instructions
    pub fn add_tool(mut self, tool_desc: &str) -> Self {
        self.tools.push(tool_desc.to_string());
        self
    }

    /// Set environment, telemetry, or diagnostic key-value pairs
    pub fn with_context(mut self, key: &str, value: &str) -> Self {
        self.context.insert(key.to_string(), value.to_string());
        self
    }

    /// Set specific formatting and verbosity preferences
    pub fn with_preferences(mut self, prefs: UserPreference) -> Self {
        self.user_preferences = Some(prefs);
        self
    }

    /// Assemble the complete layered system prompt string
    pub fn build(&self) -> String {
        let mut prompt = String::new();

        // Layer 1: Base instructions & general constraints
        prompt.push_str(&self.base_instructions);
        prompt.push_str("\n\n");

        // Layer 2: Role description and focus duties
        prompt.push_str(&format!("Your active agent role is: {:?}.\n", self.agent_kind));
        prompt.push_str("Execute tasks appropriate for this role strictly.\n\n");

        // Layer 3: Diagnostic and environment context
        if !self.context.is_empty() {
            prompt.push_str("OPERATIONAL CONTEXT:\n");
            for (k, v) in &self.context {
                prompt.push_str(&format!("  • {}: {}\n", k, v));
            }
            prompt.push_str("\n");
        }

        // Layer 4: Available tools & safety guidelines
        if !self.tools.is_empty() {
            prompt.push_str("AVAILABLE TOOLS & CAPABILITIES:\n");
            for tool in &self.tools {
                prompt.push_str(&format!("  - {}\n", tool));
            }
            prompt.push_str("\n");
        }

        // Layer 5: Formatting preferences
        if let Some(prefs) = &self.user_preferences {
            prompt.push_str("USER RESPONSE PREFERENCES:\n");
            prompt.push_str(&format!("  • Role: {}\n", prefs.role));
            prompt.push_str(&format!("  • Verbosity: {}\n", prefs.verbosity));
            prompt.push_str(&format!("  • Language Level: {}\n", prefs.language_level));
            prompt.push_str(&format!("  • Prefer Step-by-Step: {}\n", prefs.prefer_step_by_step));
            prompt.push_str(&format!("  • Reply Mode: {:?}\n", prefs.reply_mode));
            prompt.push_str("\n");
        }

        prompt
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use indrajala_core::ReplyMode;

    #[test]
    fn test_system_prompt_builder_layers() {
        let builder = SystemPromptBuilder::new(AgentKind::Kubernetes)
            .with_base_instructions("Solve cluster issues safely.".to_string())
            .add_tool("kubectl_get: Read live pod specs")
            .with_context("namespace", "payments")
            .with_preferences(UserPreference {
                user_id: "ops_user".to_string(),
                role: "Platform Engineer".to_string(),
                reply_mode: ReplyMode::DevOps,
                verbosity: "high".to_string(),
                language_level: "expert".to_string(),
                include_commands: true,
                include_risk: true,
                include_rollback: true,
                prefer_step_by_step: true,
            });

        let prompt = builder.build();
        assert!(prompt.contains("Solve cluster issues safely."));
        assert!(prompt.contains("Your active agent role is: Kubernetes."));
        assert!(prompt.contains("namespace: payments"));
        assert!(prompt.contains("kubectl_get: Read live pod specs"));
        assert!(prompt.contains("Role: Platform Engineer"));
        assert!(prompt.contains("Reply Mode: DevOps"));
    }
}
