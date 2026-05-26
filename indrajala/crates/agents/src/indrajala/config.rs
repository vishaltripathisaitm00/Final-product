// src/indrajala/config.rs - Indrajala (c)

//! Environment-backed configuration for provider fallback and kube selection.

use std::env;

use crate::indrajala::models::{KubePlatform, ModelOverrides, PlatformSelection};

const GROQ_ENDPOINT: &str = "https://api.groq.com/openai/v1/chat/completions";
const CEREBRAS_ENDPOINT: &str = "https://api.cerebras.ai/v1/chat/completions";
const SAMBANOVA_ENDPOINT: &str = "https://api.sambanova.ai/v1/chat/completions";

/// One OpenAI-compatible provider configuration.
#[derive(Debug, Clone)]
pub struct PlatformConfig {
    /// Provider display name.
    pub name: &'static str,
    /// Chat completions endpoint.
    pub endpoint: &'static str,
    /// API key loaded from environment.
    pub api_key: String,
    /// Whether this provider can be attempted.
    pub enabled: bool,
}

impl PlatformConfig {
    /// Build a provider from environment without exposing secrets.
    pub fn from_env(
        name: &'static str,
        endpoint: &'static str,
        key_env: &'static str,
        enabled_env: &'static str,
    ) -> Self {
        let api_key = env::var(key_env).unwrap_or_default();
        let enabled_by_flag = env_bool(enabled_env, true);
        let enabled = enabled_by_flag && !api_key.trim().is_empty();
        Self {
            name,
            endpoint,
            api_key,
            enabled,
        }
    }

    /// Whether an API key is present.
    pub fn api_key_set(&self) -> bool {
        !self.api_key.trim().is_empty()
    }
}

/// Complete runtime configuration for the connected inference engine.
#[derive(Debug, Clone)]
pub struct AppConfig {
    /// Providers in fixed fallback order: Groq, Cerebras, SambaNova.
    pub platforms: [PlatformConfig; 3],
    /// Active Kubernetes platform.
    pub active_kube_platform: KubePlatform,
    /// Phase model overrides.
    pub model_overrides: ModelOverrides,
    /// Maximum concurrent pipeline jobs.
    pub max_concurrent_jobs: usize,
    /// Whether local deterministic rules are allowed after hosted providers are exhausted.
    pub offline_rules_fallback: bool,
}

impl AppConfig {
    /// Load runtime configuration from process environment.
    pub fn from_env() -> Self {
        let active_kube_platform = env::var("INDRAJALA_ACTIVE_KUBE_PLATFORM")
            .or_else(|_| env::var("KUBE_PLATFORM"))
            .ok()
            .and_then(|value| value.parse::<KubePlatform>().ok())
            .unwrap_or_default();

        let model_overrides = ModelOverrides {
            see_model: optional_env("INDRAJALA_SEE_MODEL"),
            predict_model: optional_env("INDRAJALA_PREDICT_MODEL"),
            heal_model: optional_env("INDRAJALA_HEAL_MODEL"),
            platform_models: std::collections::HashMap::new(),
        };

        let max_concurrent_jobs = env::var("INDRAJALA_AI_ENGINE_MAX_JOBS")
            .ok()
            .and_then(|value| value.parse::<usize>().ok())
            .filter(|value| *value > 0)
            .unwrap_or(8);

        Self {
            platforms: [
                PlatformConfig::from_env(
                    "Groq",
                    GROQ_ENDPOINT,
                    "GROQ_API_KEY",
                    "INDRAJALA_GROQ_ENABLED",
                ),
                PlatformConfig::from_env(
                    "Cerebras",
                    CEREBRAS_ENDPOINT,
                    "CEREBRAS_API_KEY",
                    "INDRAJALA_CEREBRAS_ENABLED",
                ),
                PlatformConfig::from_env(
                    "SambaNova",
                    SAMBANOVA_ENDPOINT,
                    "SAMBANOVA_API_KEY",
                    "INDRAJALA_SAMBANOVA_ENABLED",
                ),
            ],
            active_kube_platform,
            model_overrides,
            max_concurrent_jobs,
            offline_rules_fallback: env_bool("INDRAJALA_OFFLINE_RULES_FALLBACK", true),
        }
    }

    /// Provider visibility values safe for the GUI.
    pub fn platform_selection(&self) -> PlatformSelection {
        PlatformSelection {
            groq_enabled: self.platforms[0].enabled,
            cerebras_enabled: self.platforms[1].enabled,
            sambanova_enabled: self.platforms[2].enabled,
            groq_api_key_set: self.platforms[0].api_key_set(),
            cerebras_api_key_set: self.platforms[1].api_key_set(),
            sambanova_api_key_set: self.platforms[2].api_key_set(),
        }
    }
}

fn optional_env(key: &str) -> Option<String> {
    env::var(key)
        .ok()
        .map(|value| value.trim().to_string())
        .filter(|value| !value.is_empty())
}

fn env_bool(key: &str, default: bool) -> bool {
    match env::var(key) {
        Ok(value) => match value.trim().to_ascii_lowercase().as_str() {
            "1" | "true" | "yes" | "on" => true,
            "0" | "false" | "no" | "off" => false,
            _ => default,
        },
        Err(_) => default,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{Mutex, OnceLock};

    fn env_lock() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        LOCK.get_or_init(|| Mutex::new(()))
            .lock()
            .expect("env lock")
    }

    #[test]
    fn env_bool_parses_truthy_values() {
        let _g = env_lock();
        for val in &["1", "true", "yes", "on", "TRUE", "YES"] {
            env::set_var("TEST_BOOL_FLAG", val);
            assert!(env_bool("TEST_BOOL_FLAG", false), "expected true for {val}");
        }
        env::remove_var("TEST_BOOL_FLAG");
    }

    #[test]
    fn env_bool_parses_falsy_values() {
        let _g = env_lock();
        for val in &["0", "false", "no", "off", "FALSE"] {
            env::set_var("TEST_BOOL_FLAG", val);
            assert!(
                !env_bool("TEST_BOOL_FLAG", true),
                "expected false for {val}"
            );
        }
        env::remove_var("TEST_BOOL_FLAG");
    }

    #[test]
    fn env_bool_uses_default_when_unset() {
        let _g = env_lock();
        env::remove_var("INDRAJALA_TEST_MISSING_BOOL");
        assert!(env_bool("INDRAJALA_TEST_MISSING_BOOL", true));
        assert!(!env_bool("INDRAJALA_TEST_MISSING_BOOL", false));
    }

    #[test]
    fn env_bool_uses_default_for_unrecognized_value() {
        let _g = env_lock();
        env::set_var("INDRAJALA_TEST_BOOL_UNKNOWN", "maybe");
        assert!(env_bool("INDRAJALA_TEST_BOOL_UNKNOWN", true));
        assert!(!env_bool("INDRAJALA_TEST_BOOL_UNKNOWN", false));
        env::remove_var("INDRAJALA_TEST_BOOL_UNKNOWN");
    }

    #[test]
    fn optional_env_returns_none_for_unset_var() {
        let _g = env_lock();
        env::remove_var("INDRAJALA_TEST_OPTIONAL_MISSING");
        assert!(optional_env("INDRAJALA_TEST_OPTIONAL_MISSING").is_none());
    }

    #[test]
    fn optional_env_returns_none_for_empty_or_whitespace() {
        let _g = env_lock();
        env::set_var("INDRAJALA_TEST_OPTIONAL_EMPTY", "   ");
        assert!(optional_env("INDRAJALA_TEST_OPTIONAL_EMPTY").is_none());
        env::remove_var("INDRAJALA_TEST_OPTIONAL_EMPTY");
    }

    #[test]
    fn optional_env_returns_trimmed_value() {
        let _g = env_lock();
        env::set_var("INDRAJALA_TEST_OPTIONAL_VALUE", "  my-model  ");
        assert_eq!(
            optional_env("INDRAJALA_TEST_OPTIONAL_VALUE"),
            Some("my-model".to_string())
        );
        env::remove_var("INDRAJALA_TEST_OPTIONAL_VALUE");
    }

    #[test]
    fn platform_config_api_key_set_false_when_empty() {
        let cfg = PlatformConfig {
            name: "groq",
            endpoint: GROQ_ENDPOINT,
            api_key: "".to_string(),
            enabled: false,
        };
        assert!(!cfg.api_key_set());
    }

    #[test]
    fn platform_config_api_key_set_true_when_nonempty() {
        let cfg = PlatformConfig {
            name: "cerebras",
            endpoint: CEREBRAS_ENDPOINT,
            api_key: "csk-abc123".to_string(),
            enabled: true,
        };
        assert!(cfg.api_key_set());
    }

    #[test]
    fn endpoint_constants_are_valid_https_urls() {
        for url in &[GROQ_ENDPOINT, CEREBRAS_ENDPOINT, SAMBANOVA_ENDPOINT] {
            assert!(url.starts_with("https://"), "expected https URL: {url}");
        }
    }

    #[test]
    fn app_config_from_env_constructs_three_platforms() {
        let _g = env_lock();
        let config = AppConfig::from_env();
        assert_eq!(config.platforms.len(), 3);
        assert!(config.max_concurrent_jobs > 0);
    }
}
