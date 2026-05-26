// crates/core/src/agent_models.rs — INDRAJĀLA
//! Agent Runtime Trait and Task Models
//!
//! Based on Section 8 of `indrajala_master_implementation_prompt.md`.
//! Defines the `Agent` trait, agent task/result structures, and handoff protocol.

use super::{AiRequest, EvidenceItem, RiskLevel, UserPreference, AgentKind, OpsContext, Intent, SuggestedCommand};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

/// Agent runtime trait for all cognitive operators
/// 
/// An Agent is a specialized cognitive module that handles a specific domain
/// (Kubernetes, SRE, RCA, Runbook, etc.) and executes tasks within its expertise.
#[async_trait::async_trait]
pub trait Agent: Send + Sync {
    /// Returns the kind/type of this agent
    fn kind(&self) -> AgentKind;
    
    /// Human-readable name
    fn name(&self) -> &'static str;
    
    /// Maximum risk level this agent is allowed to propose
    fn max_risk(&self) -> RiskLevel;
    
    /// Main agent execution entry point
    async fn run(&self, task: AgentTask) -> anyhow::Result<AgentResult>;
}

/// Input structure for an agent task
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentTask {
    /// Unique ID for this agent run
    pub run_id: Uuid,
    
    /// Original user request
    pub request: AiRequest,
    
    /// Detected intent from orchestrator
    pub intent: Intent,
    
    /// Operational context collected by orchestrator
    pub context: OpsContext,
    
    /// User's formatting and preference options
    pub user_preference: UserPreference,
    
    /// Optional handoff context from previous agent
    pub handoff_context: Option<String>,
}

/// Result returned by an agent after task completion
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentResult {
    /// Which agent produced this result
    pub agent: AgentKind,
    
    /// Draft answer/explanation (before safety filtering)
    pub answer_draft: String,
    
    /// Evidence that grounds the answer
    pub evidence: Vec<EvidenceItem>,
    
    /// Suggested commands/actions for the user
    pub suggested_commands: Vec<SuggestedCommand>,
    
    /// AI confidence in this answer (0.0-1.0)
    pub confidence: f32,
    
    /// Optional handoff request to another agent
    pub handoff: Option<AgentHandoff>,
}

/// Protocol for handing off a task between agents
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentHandoff {
    /// Which agent is handing off
    pub from_agent: AgentKind,
    
    /// Which agent should handle next
    pub to_agent: AgentKind,
    
    /// Why the handoff is necessary
    pub reason: String,
    
    /// Summarized context to pass to the next agent
    pub context_summary: String,
}

/// Registry for managing available agents
pub struct AgentRegistry {
    agents: std::collections::HashMap<AgentKind, std::sync::Arc<dyn Agent>>,
}

impl AgentRegistry {
    /// Create a new empty agent registry
    pub fn new() -> Self {
        Self {
            agents: std::collections::HashMap::new(),
        }
    }
    
    /// Register an agent in the registry
    pub fn register(&mut self, agent: std::sync::Arc<dyn Agent>) {
        self.agents.insert(agent.kind(), agent);
    }
    
    /// Get an agent by kind
    pub fn get(&self, kind: &AgentKind) -> Option<std::sync::Arc<dyn Agent>> {
        self.agents.get(kind).cloned()
    }
    
    /// Get all registered agent kinds
    pub fn list_kinds(&self) -> Vec<AgentKind> {
        self.agents.keys().cloned().collect()
    }
}

impl Default for AgentRegistry {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    
    #[test]
    fn test_agent_task_creation() {
        let request = AiRequest::new("tenant-abc", "user-123", "debug pod");
        let task = AgentTask {
            run_id: Uuid::new_v4(),
            request,
            intent: Intent::Debug,
            context: OpsContext::default(),
            user_preference: UserPreference::default(),
            handoff_context: None,
        };
        assert_eq!(task.intent, Intent::Debug);
    }
    
    #[test]
    fn test_agent_registry() {
        let mut registry = AgentRegistry::new();
        assert_eq!(registry.list_kinds().len(), 0);
    }
}
