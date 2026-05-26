// src/indrajala/fallback.rs - Indrajala (c)

//! Provider fallback engine for the fixed 3-model x 3-platform pipeline.

use std::sync::Arc;
use std::time::Duration;

use reqwest::Client;
use tokio::sync::RwLock;
use tokio::time::{timeout, Instant};
use tracing::{error, info, warn};

use crate::indrajala::{
    client::{chat_request, send_request},
    config::{AppConfig, PlatformConfig},
    error::{IndrjalaError, IndrjalaResult},
    models::{
        ModelOverrides, Phase, PlatformModelOverride, PlatformSelection, ProviderKeyStatus,
        ProviderTestResponse,
    },
};

/// Attempts Groq, Cerebras, then SambaNova with per-phase deadlines.
pub struct FallbackEngine {
    platforms: Arc<RwLock<[PlatformConfig; 3]>>,
    http: Client,
    overrides: Arc<RwLock<ModelOverrides>>,
}

impl FallbackEngine {
    /// Load provider configuration from environment.
    pub fn new(overrides: &ModelOverrides) -> Self {
        Self::from_config(AppConfig {
            model_overrides: overrides.clone(),
            ..AppConfig::from_env()
        })
    }

    /// Build an engine from an explicit configuration.
    pub fn from_config(config: AppConfig) -> Self {
        let http = match Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
        {
            Ok(client) => client,
            Err(error) => {
                warn!(%error, "falling back to reqwest default client");
                Client::new()
            }
        };

        Self {
            platforms: Arc::new(RwLock::new(config.platforms)),
            http,
            overrides: Arc::new(RwLock::new(config.model_overrides)),
        }
    }

    /// Replace phase model overrides.
    pub async fn update_overrides(&self, overrides: ModelOverrides) {
        let mut guard = self.overrides.write().await;
        *guard = overrides;
    }

    /// Current model overrides.
    pub async fn model_overrides(&self) -> ModelOverrides {
        self.overrides.read().await.clone()
    }

    /// Provider visibility values safe for the GUI.
    pub async fn platform_selection(&self) -> PlatformSelection {
        let platforms = self.platforms.read().await;
        PlatformSelection {
            groq_enabled: platforms[0].enabled,
            cerebras_enabled: platforms[1].enabled,
            sambanova_enabled: platforms[2].enabled,
            groq_api_key_set: platforms[0].api_key_set(),
            cerebras_api_key_set: platforms[1].api_key_set(),
            sambanova_api_key_set: platforms[2].api_key_set(),
        }
    }

    /// Return all provider statuses without exposing raw keys.
    pub async fn provider_statuses(&self) -> Vec<ProviderKeyStatus> {
        let platforms = self.platforms.read().await;
        let overrides = self.overrides.read().await.clone();
        platforms
            .iter()
            .map(|platform| provider_status_with_overrides(platform, &overrides))
            .collect()
    }

    /// Save or replace one runtime provider key.
    pub async fn set_provider_key(
        &self,
        provider: &str,
        api_key: String,
        enabled: Option<bool>,
    ) -> IndrjalaResult<ProviderKeyStatus> {
        let key = api_key.trim().to_string();
        let index = {
            let platforms = self.platforms.read().await;
            platforms
                .iter()
                .position(|p| p.name.eq_ignore_ascii_case(provider))
                .ok_or_else(|| {
                    IndrjalaError::ConfigError(format!("unsupported AI provider '{provider}'"))
                })?
        };
        {
            let mut platforms = self.platforms.write().await;
            platforms[index].api_key = key;
            platforms[index].enabled = enabled.unwrap_or_else(|| platforms[index].api_key_set());
        }
        let platforms = self.platforms.read().await;
        let overrides = self.overrides.read().await.clone();
        Ok(provider_status_with_overrides(
            &platforms[index],
            &overrides,
        ))
    }

    /// Set or clear a per-platform model override.
    pub async fn set_platform_model_override(
        &self,
        request: &PlatformModelOverride,
    ) -> IndrjalaResult<()> {
        let provider = request.provider.trim().to_ascii_lowercase();
        let phase_key = request.phase.trim().to_ascii_lowercase();
        // Validate provider
        let _ = {
            let platforms = self.platforms.read().await;
            platforms
                .iter()
                .position(|p| p.name.eq_ignore_ascii_case(&provider))
                .ok_or_else(|| {
                    IndrjalaError::ConfigError(format!("unsupported AI provider '{provider}'"))
                })?
        };
        // Validate phase
        if !matches!(phase_key.as_str(), "see" | "predict" | "heal") {
            return Err(IndrjalaError::ConfigError(format!(
                "unsupported phase '{}'",
                request.phase
            )));
        }
        let key = format!("{}:{}", provider, phase_key);
        let mut overrides = self.overrides.write().await;
        let model = request.model.trim();
        if model.is_empty() {
            overrides.platform_models.remove(&key);
        } else {
            overrides.platform_models.insert(key, model.to_string());
        }
        Ok(())
    }

    /// Test a single provider/model without falling through to another provider.
    pub async fn test_provider(
        &self,
        provider: &str,
        phase: Phase,
        prompt: Option<String>,
    ) -> IndrjalaResult<ProviderTestResponse> {
        let platform = {
            let platforms = self.platforms.read().await;
            let index = platforms
                .iter()
                .position(|p| p.name.eq_ignore_ascii_case(provider))
                .ok_or_else(|| {
                    IndrjalaError::ConfigError(format!("unsupported AI provider '{provider}'"))
                })?;
            platforms[index].clone()
        };

        if !platform.api_key_set() {
            return Err(IndrjalaError::MissingApiKey(platform.name.to_string()));
        }

        let overrides = self.overrides.read().await.clone();
        let model = overrides
            .effective_model(platform.name, phase)
            .unwrap_or_else(|| phase.model_for(platform.name).to_string());
        let input = prompt.unwrap_or_else(|| {
            "Provider connectivity test. Reply with one short sentence confirming readiness."
                .to_string()
        });
        let request = chat_request(
            phase,
            model.clone(),
            "You are an Indrajala provider health check. Keep the response short.",
            &input,
        );
        let started = Instant::now();
        let content = timeout(
            Duration::from_millis(phase.timeout_ms()),
            send_request(&self.http, &platform, &request),
        )
        .await
        .map_err(|_| IndrjalaError::Timeout(platform.name.to_string(), phase.timeout_ms()))??;

        Ok(ProviderTestResponse {
            provider: platform.name.to_lowercase(),
            label: platform.name.to_string(),
            phase,
            model,
            ok: true,
            latency_ms: started.elapsed().as_millis() as u64,
            response_preview: content.chars().take(320).collect(),
        })
    }

    /// Run one phase on a specific provider without fallback.
    pub async fn run_with_provider(
        &self,
        provider: &str,
        phase: Phase,
        system_prompt: &str,
        user_input: &str,
    ) -> IndrjalaResult<(String, String, String, u64)> {
        let platform = {
            let platforms = self.platforms.read().await;
            let index = platforms
                .iter()
                .position(|p| p.name.eq_ignore_ascii_case(provider))
                .ok_or_else(|| {
                    IndrjalaError::ConfigError(format!("unsupported AI provider '{provider}'"))
                })?;
            platforms[index].clone()
        };

        if !platform.api_key_set() {
            return Err(IndrjalaError::MissingApiKey(platform.name.to_string()));
        }

        let overrides = self.overrides.read().await.clone();
        let model = overrides
            .effective_model(platform.name, phase)
            .unwrap_or_else(|| phase.model_for(platform.name).to_string());
        let request = chat_request(phase, model.clone(), system_prompt, user_input);
        let started = Instant::now();
        let content = timeout(
            Duration::from_millis(phase.timeout_ms()),
            send_request(&self.http, &platform, &request),
        )
        .await
        .map_err(|_| IndrjalaError::Timeout(platform.name.to_string(), phase.timeout_ms()))??;

        Ok((
            content,
            platform.name.to_string(),
            model,
            started.elapsed().as_millis() as u64,
        ))
    }

    /// Run one phase using indrajala-model-router for smart fallback
    pub async fn run_with_fallback(
        &self,
        phase: Phase,
        system_prompt: &str,
        user_input: &str,
    ) -> IndrjalaResult<(String, String, u64)> {
        use indrajala_model_router::{Provider, ProviderEndpoint, Router};

        let mut endpoints = std::collections::HashMap::new();
        let platforms = self.platforms.read().await;

        // Map legacy config to Router endpoints
        for platform in platforms.iter() {
            let provider = match platform.name.to_lowercase().as_str() {
                "groq" => Provider::Groq,
                "cerebras" => Provider::Cerebras,
                "sambanova" | "samba_nova" | "samba-nova" => Provider::Sambanova,
                _ => continue,
            };
            let mut ep = ProviderEndpoint::defaults_for(provider);
            if platform.enabled {
                ep.api_key = platform.api_key.clone();
            }
            endpoints.insert(provider, ep);
        }

        // Also enable local burn fallback (the web/cli crate injects LocalEngine)
        // Router will handle fallback chain automatically.
        let router = Router::with_endpoints(endpoints)
            .with_timeout(Duration::from_millis(phase.timeout_ms()));

        let min_context = 4096; // Safe default

        // Execute through Router
        let completion = router
            .complete(user_input, system_prompt, min_context)
            .await
            .map_err(|e| {
                error!("[{:?}] Router exhausted: {:?}", phase, e);
                IndrjalaError::AllExhausted(vec![e.to_string()])
            })?;

        info!(
            "[{:?}] Router success provider={} model={} duration={}ms",
            phase,
            completion.response.provider,
            completion.response.model,
            completion.response.latency_ms
        );

        Ok((
            completion.response.content,
            completion.response.provider.to_string(),
            completion.response.latency_ms,
        ))
    }
}

fn provider_status_with_overrides(
    platform: &PlatformConfig,
    overrides: &ModelOverrides,
) -> ProviderKeyStatus {
    ProviderKeyStatus {
        provider: platform.name.to_lowercase(),
        label: platform.name.to_string(),
        enabled: platform.enabled,
        api_key_set: platform.api_key_set(),
        masked_key: mask_key(&platform.api_key),
        see_model: overrides
            .effective_model(platform.name, Phase::See)
            .unwrap_or_else(|| Phase::See.model_for(platform.name).to_string()),
        predict_model: overrides
            .effective_model(platform.name, Phase::Predict)
            .unwrap_or_else(|| Phase::Predict.model_for(platform.name).to_string()),
        heal_model: overrides
            .effective_model(platform.name, Phase::Heal)
            .unwrap_or_else(|| Phase::Heal.model_for(platform.name).to_string()),
    }
}

fn mask_key(key: &str) -> Option<String> {
    let trimmed = key.trim();
    if trimmed.is_empty() {
        return None;
    }
    Some("set".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    // `provider_index` / `provider_key` were removed when the fixed 3-provider
    // routing was replaced by model-router delegation; their tests went with them.

    #[test]
    fn mask_key_returns_none_for_empty_key() {
        assert!(mask_key("").is_none());
        assert!(mask_key("   ").is_none());
    }

    #[test]
    fn mask_key_returns_set_for_nonempty_key() {
        assert_eq!(mask_key("sk-abc123"), Some("set".to_string()));
        assert_eq!(mask_key("  secret  "), Some("set".to_string()));
    }
}
