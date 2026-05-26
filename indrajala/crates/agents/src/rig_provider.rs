//! Unified LLM provider layer (Neural.md Phase 1).
//!
//! Wraps the vendored `rig` framework's provider clients behind one
//! INDRAJĀLA-native registry. Cloud providers are only marked available when
//! their API key is present in the environment; the local provider (Ollama
//! serving GGUF models) is *always* available so the agent loop keeps working
//! fully air-gapped.
//!
//! `rig`'s provider clients are each a distinct concrete type, so a registry
//! cannot hold them in one uniform collection. Instead this layer records
//! *availability* per provider and the actual client is constructed on demand
//! in [`crate::unified_agent`].

use std::collections::BTreeMap;

/// Every LLM backend INDRAJĀLA can route an agent prompt to.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum ProviderKind {
    /// OpenAI hosted API.
    OpenAi,
    /// Anthropic hosted API.
    Anthropic,
    /// Groq hosted API (fast inference).
    Groq,
    /// OpenRouter hosted aggregator API.
    OpenRouter,
    /// Local Ollama runtime (GGUF) — air-gapped safe, always available.
    Local,
}

impl ProviderKind {
    /// Stable lowercase identifier used in config and the API surface.
    pub fn as_str(self) -> &'static str {
        match self {
            ProviderKind::OpenAi => "openai",
            ProviderKind::Anthropic => "anthropic",
            ProviderKind::Groq => "groq",
            ProviderKind::OpenRouter => "openrouter",
            ProviderKind::Local => "local",
        }
    }

    /// Environment variable holding this provider's API key (`None` for local).
    pub fn api_key_env(self) -> Option<&'static str> {
        match self {
            ProviderKind::OpenAi => Some("OPENAI_API_KEY"),
            ProviderKind::Anthropic => Some("ANTHROPIC_API_KEY"),
            ProviderKind::Groq => Some("GROQ_API_KEY"),
            ProviderKind::OpenRouter => Some("OPENROUTER_API_KEY"),
            ProviderKind::Local => None,
        }
    }

    /// True when this backend needs no network — safe in an air-gapped deployment.
    pub fn is_air_gapped(self) -> bool {
        matches!(self, ProviderKind::Local)
    }

    /// Every provider, in default fallback preference order (cloud first, local last).
    pub fn fallback_order() -> [ProviderKind; 5] {
        [
            ProviderKind::OpenAi,
            ProviderKind::Anthropic,
            ProviderKind::Groq,
            ProviderKind::OpenRouter,
            ProviderKind::Local,
        ]
    }
}

impl std::fmt::Display for ProviderKind {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

/// Which LLM providers are usable in the current environment.
#[derive(Debug, Clone)]
pub struct ProviderRegistry {
    available: BTreeMap<ProviderKind, bool>,
}

impl ProviderRegistry {
    /// Build the registry from process environment variables.
    ///
    /// A cloud provider is available iff its API-key env var is set and
    /// non-empty. The local provider is always available — INDRAJĀLA must keep
    /// reasoning even with every network cut.
    pub fn from_env() -> Self {
        let mut available = BTreeMap::new();
        for kind in ProviderKind::fallback_order() {
            let ok = match kind.api_key_env() {
                Some(var) => std::env::var(var)
                    .map(|v| !v.trim().is_empty())
                    .unwrap_or(false),
                None => true,
            };
            available.insert(kind, ok);
        }
        Self { available }
    }

    /// Alias matching the `Neural.md` blueprint name.
    pub fn from_config() -> Self {
        Self::from_env()
    }

    /// Build a registry with an explicit set of available cloud providers.
    ///
    /// The local provider is always added. Primarily for tests and for
    /// callers that resolve credentials outside the process environment.
    pub fn from_available(cloud: impl IntoIterator<Item = ProviderKind>) -> Self {
        let mut available: BTreeMap<ProviderKind, bool> = ProviderKind::fallback_order()
            .into_iter()
            .map(|k| (k, k.is_air_gapped()))
            .collect();
        for kind in cloud {
            available.insert(kind, true);
        }
        Self { available }
    }

    /// Whether a specific provider can be used right now.
    pub fn is_available(&self, kind: ProviderKind) -> bool {
        self.available.get(&kind).copied().unwrap_or(false)
    }

    /// Every available provider, in fallback preference order.
    pub fn available(&self) -> Vec<ProviderKind> {
        ProviderKind::fallback_order()
            .into_iter()
            .filter(|k| self.is_available(*k))
            .collect()
    }

    /// True when no cloud provider is reachable — the agent runs local-only.
    pub fn air_gapped(&self) -> bool {
        !self.available().iter().any(|k| !k.is_air_gapped())
    }

    /// The provider to use by default: first available in fallback order.
    ///
    /// Always resolves — the local provider is the guaranteed floor.
    pub fn preferred(&self) -> ProviderKind {
        self.available()
            .into_iter()
            .next()
            .unwrap_or(ProviderKind::Local)
    }
}

impl Default for ProviderRegistry {
    fn default() -> Self {
        Self::from_env()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn local_provider_is_always_available() {
        let registry = ProviderRegistry::from_available([]);
        assert!(registry.is_available(ProviderKind::Local));
        assert_eq!(registry.preferred(), ProviderKind::Local);
        assert!(registry.air_gapped());
    }

    #[test]
    fn cloud_provider_is_preferred_over_local() {
        let registry = ProviderRegistry::from_available([ProviderKind::Anthropic]);
        assert!(registry.is_available(ProviderKind::Anthropic));
        assert!(!registry.is_available(ProviderKind::OpenAi));
        assert_eq!(registry.preferred(), ProviderKind::Anthropic);
        assert!(!registry.air_gapped());
    }

    #[test]
    fn fallback_order_is_cloud_first_local_last() {
        let order = ProviderKind::fallback_order();
        assert_eq!(order[0], ProviderKind::OpenAi);
        assert_eq!(order[4], ProviderKind::Local);
        assert!(ProviderKind::Local.is_air_gapped());
        assert!(!ProviderKind::OpenAi.is_air_gapped());
    }
}
