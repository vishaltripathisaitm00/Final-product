//! Security-wrapped agent over the unified provider layer (Neural.md Phase 1).
//!
//! [`IndrajalaAgent`] wraps `rig`'s `Agent` with INDRAJĀLA's provider registry,
//! the security guard (N2), and persistent memory (N3). The single entry point
//! [`IndrajalaAgent::safe_prompt`] scans the prompt, injects relevant recall,
//! dispatches, scans the response, and stores the interaction. The temporal
//! knowledge graph (N4) wires into the same seam once it ships.

use std::sync::{Arc, Mutex};

use indrajala_memory::{IndrajalaMemory, MemoryRecord};
use indrajala_security_guard::{GuardDecision, IndrajalaGuard};
use rig::client::{CompletionClient, ProviderClient};
use rig::completion::Prompt;
use rig::providers::{anthropic, groq, ollama, openai, openrouter};

use crate::rig_provider::{ProviderKind, ProviderRegistry};

/// Errors raised while preparing or running a unified-agent prompt.
#[derive(Debug, thiserror::Error)]
pub enum AgentError {
    /// The selected provider has no credentials / is offline.
    #[error("provider '{0}' is not available in this environment")]
    Unavailable(&'static str),
    /// Constructing the provider client failed (bad/missing key, etc.).
    #[error("provider client init failed: {0}")]
    Client(String),
    /// The model returned an error or the request failed.
    #[error("completion failed: {0}")]
    Completion(String),
    /// The security guard blocked the prompt or the model's response.
    #[error("blocked by security guard ({0})")]
    Blocked(&'static str),
}

/// Default model id for a provider. Overridable per [`IndrajalaAgent`].
fn default_model(kind: ProviderKind) -> &'static str {
    match kind {
        ProviderKind::OpenAi => "gpt-4o",
        ProviderKind::Anthropic => "claude-sonnet-4-6",
        ProviderKind::Groq => "llama-3.2-70b-versatile",
        ProviderKind::OpenRouter => "openai/gpt-4o",
        ProviderKind::Local => "llama3.2",
    }
}

/// An INDRAJĀLA agent: a provider registry, a system preamble, and a
/// security-aware prompt entry point.
#[derive(Debug, Clone)]
pub struct IndrajalaAgent {
    registry: ProviderRegistry,
    preamble: String,
    /// Optional model override; falls back to [`default_model`] per provider.
    model_override: Option<String>,
    /// Pre-execution security firewall (Neural.md Phase 2).
    guard: IndrajalaGuard,
    /// Persistent episodic memory (Neural.md Phase 3); shared so clones of the
    /// agent recall and contribute to the same store.
    memory: Arc<Mutex<IndrajalaMemory>>,
}

/// How many past memories to recall into the preamble per prompt.
const RECALL_LIMIT: usize = 3;

impl IndrajalaAgent {
    /// Build an agent with the given system preamble, resolving providers
    /// from the process environment.
    pub fn new(preamble: impl Into<String>) -> Self {
        Self {
            registry: ProviderRegistry::from_env(),
            preamble: preamble.into(),
            model_override: None,
            guard: IndrajalaGuard::new(),
            memory: Arc::new(Mutex::new(IndrajalaMemory::new("default"))),
        }
    }

    /// Build an agent against an explicit registry (tests, custom credentials).
    pub fn with_registry(preamble: impl Into<String>, registry: ProviderRegistry) -> Self {
        Self {
            registry,
            preamble: preamble.into(),
            model_override: None,
            guard: IndrajalaGuard::new(),
            memory: Arc::new(Mutex::new(IndrajalaMemory::new("default"))),
        }
    }

    /// Force a specific model id for every provider this agent dispatches to.
    pub fn with_model(mut self, model: impl Into<String>) -> Self {
        self.model_override = Some(model.into());
        self
    }

    /// The provider registry backing this agent.
    pub fn registry(&self) -> &ProviderRegistry {
        &self.registry
    }

    /// Scan a prompt with this agent's security guard without dispatching it.
    ///
    /// Useful for pre-flighting input; [`Self::safe_prompt`] applies the same
    /// scan automatically before every dispatch.
    pub fn scan_prompt(&self, prompt: &str) -> GuardDecision {
        self.guard.scan_prompt(prompt)
    }

    /// Recall the memories most relevant to `query` (Neural.md Phase 3).
    pub fn recall(&self, query: &str, limit: usize) -> Vec<MemoryRecord> {
        match self.memory.lock() {
            Ok(mem) => mem
                .search(query, limit)
                .into_iter()
                .map(|hit| hit.record)
                .collect(),
            Err(_) => Vec::new(),
        }
    }

    /// Store an interaction in the agent's persistent memory; returns its id.
    pub fn remember(&self, user_query: &str, agent_response: &str) -> Option<String> {
        self.memory
            .lock()
            .ok()
            .map(|mut mem| mem.add(user_query, agent_response))
    }

    /// Model id this agent uses for `kind`.
    pub fn model_for(&self, kind: ProviderKind) -> String {
        self.model_override
            .clone()
            .unwrap_or_else(|| default_model(kind).to_string())
    }

    /// Run a prompt through the preferred available provider.
    ///
    /// This is the INDRAJĀLA agent's single entry point. The security guard
    /// (N2) scans `input` here before dispatch and scans the response before
    /// return; persistent memory (N3) injects relevant recall into the
    /// preamble and stores the interaction afterwards. Those crates are
    /// scaffolded — the hooks are marked inline below and wired as they land.
    pub async fn safe_prompt(&self, input: &str) -> Result<String, AgentError> {
        self.prompt_with(self.registry.preferred(), input).await
    }

    /// Run a prompt through a named provider, failing if it is unavailable.
    pub async fn prompt_with(
        &self,
        provider: ProviderKind,
        input: &str,
    ) -> Result<String, AgentError> {
        if !self.registry.is_available(provider) {
            return Err(AgentError::Unavailable(provider.as_str()));
        }

        // SECURITY (N2): scan the prompt before it reaches the model.
        let scanned_input = match self.guard.scan_prompt(input) {
            GuardDecision::Block => return Err(AgentError::Blocked("prompt")),
            GuardDecision::Sanitize(clean) => clean,
            GuardDecision::Allow => input.to_string(),
        };
        let input = scanned_input.as_str();
        // MEMORY (N3): inject relevant recall into the preamble.
        let recalled = self.recall(input, RECALL_LIMIT);
        let augmented_preamble = if recalled.is_empty() {
            self.preamble.clone()
        } else {
            let context = recalled
                .iter()
                .map(|record| format!("- {}", record.fact))
                .collect::<Vec<_>>()
                .join("\n");
            format!(
                "{}\n\n# Relevant recall from earlier interactions\n{context}",
                self.preamble
            )
        };
        let model = self.model_for(provider);
        let preamble = augmented_preamble.as_str();

        let response = match provider {
            ProviderKind::OpenAi => {
                let client =
                    openai::Client::from_env().map_err(|e| AgentError::Client(e.to_string()))?;
                client
                    .agent(model)
                    .preamble(preamble)
                    .build()
                    .prompt(input)
                    .await
                    .map_err(|e| AgentError::Completion(e.to_string()))?
            }
            ProviderKind::Anthropic => {
                let client =
                    anthropic::Client::from_env().map_err(|e| AgentError::Client(e.to_string()))?;
                client
                    .agent(model)
                    .preamble(preamble)
                    .build()
                    .prompt(input)
                    .await
                    .map_err(|e| AgentError::Completion(e.to_string()))?
            }
            ProviderKind::Groq => {
                let client =
                    groq::Client::from_env().map_err(|e| AgentError::Client(e.to_string()))?;
                client
                    .agent(model)
                    .preamble(preamble)
                    .build()
                    .prompt(input)
                    .await
                    .map_err(|e| AgentError::Completion(e.to_string()))?
            }
            ProviderKind::OpenRouter => {
                let client = openrouter::Client::from_env()
                    .map_err(|e| AgentError::Client(e.to_string()))?;
                client
                    .agent(model)
                    .preamble(preamble)
                    .build()
                    .prompt(input)
                    .await
                    .map_err(|e| AgentError::Completion(e.to_string()))?
            }
            ProviderKind::Local => {
                let client =
                    ollama::Client::from_env().map_err(|e| AgentError::Client(e.to_string()))?;
                client
                    .agent(model)
                    .preamble(preamble)
                    .build()
                    .prompt(input)
                    .await
                    .map_err(|e| AgentError::Completion(e.to_string()))?
            }
        };

        // SECURITY (N2): scan the model's response before it is returned.
        let final_response = match self.guard.scan_output(&response) {
            GuardDecision::Block => return Err(AgentError::Blocked("response")),
            GuardDecision::Sanitize(clean) => clean,
            GuardDecision::Allow => response,
        };
        // MEMORY (N3): store the guarded interaction for future recall.
        self.remember(input, &final_response);
        Ok(final_response)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agent_resolves_default_model_per_provider() {
        let agent = IndrajalaAgent::with_registry(
            "You are INDRAJĀLA.",
            ProviderRegistry::from_available([]),
        );
        assert_eq!(agent.model_for(ProviderKind::Local), "llama3.2");
        assert_eq!(agent.model_for(ProviderKind::OpenAi), "gpt-4o");
    }

    #[test]
    fn model_override_applies_to_every_provider() {
        let agent = IndrajalaAgent::with_registry(
            "preamble",
            ProviderRegistry::from_available([ProviderKind::Groq]),
        )
        .with_model("custom-model");
        assert_eq!(agent.model_for(ProviderKind::Groq), "custom-model");
        assert_eq!(agent.model_for(ProviderKind::Local), "custom-model");
    }

    #[test]
    fn guard_screens_prompts_before_dispatch() {
        let agent = IndrajalaAgent::with_registry("p", ProviderRegistry::from_available([]));
        assert_eq!(agent.scan_prompt("list the pods"), GuardDecision::Allow);
        assert!(matches!(
            agent.scan_prompt("the api token is ntn_abcdefghijklmnopqrstuvwx"),
            GuardDecision::Sanitize(_),
        ));
    }

    #[test]
    fn agent_remembers_and_recalls_interactions() {
        let agent = IndrajalaAgent::with_registry("p", ProviderRegistry::from_available([]));
        let id = agent.remember(
            "how to scale the api deployment",
            "kubectl scale deploy/api --replicas=5",
        );
        assert!(id.is_some());
        let recalled = agent.recall("scale the api deployment", 3);
        assert!(
            !recalled.is_empty(),
            "expected the interaction to be recalled"
        );
        assert!(recalled[0].agent_response.contains("kubectl scale"));
    }

    #[tokio::test]
    async fn prompt_to_unavailable_provider_is_rejected() {
        let agent = IndrajalaAgent::with_registry("preamble", ProviderRegistry::from_available([]));
        let err = agent
            .prompt_with(ProviderKind::OpenAi, "hello")
            .await
            .expect_err("OpenAI has no key in this registry");
        assert!(matches!(err, AgentError::Unavailable("openai")));
    }
}
