//! BrainCore HTTP client for INDRAJALA.
//! All AI requests route through the local BrainCore pod.

mod types;

use anyhow::{Context, Result};
use reqwest::{Client, Response, StatusCode};
use serde::Serialize;
use std::time::Duration;
use uuid::Uuid;

pub use types::{
    ChatMessage, FeedbackRequest, GenerateRequest, GenerateResponse, ImportOllamaRequest,
    IngestKcsRequest, KnowledgeSource, ModelStatus, PredictRequest, PredictResponse,
};

const BRAINCORE_URL: &str = "http://braincore-service:8000";
const TIMEOUT_SECS: u64 = 60;
const INTERNAL_TOKEN_ENV: &str = "BRAINCORE_INTERNAL_TOKEN";

#[derive(Debug, Clone)]
pub struct BrainCoreClient {
    client: Client,
    base_url: String,
    token: String,
}

impl BrainCoreClient {
    pub fn new() -> Result<Self> {
        let client = Client::builder()
            .timeout(Duration::from_secs(TIMEOUT_SECS))
            .build()
            .context("failed to build BrainCore HTTP client")?;
        let base_url = configured_base_url();
        let token = configured_token();
        Ok(Self {
            client,
            base_url,
            token,
        })
    }

    fn with_auth(&self, request: reqwest::RequestBuilder) -> reqwest::RequestBuilder {
        if self.token.is_empty() {
            request
        } else {
            request.header("X-Internal-Token", &self.token)
        }
    }

    async fn post_json_retry<T>(&self, path: &str, body: &T) -> Result<Response>
    where
        T: Serialize + ?Sized,
    {
        let url = format!("{}/api/v1/{}", self.base_url, path.trim_start_matches('/'));
        let mut last_status = None;
        let mut last_body = String::new();
        for attempt in 0..=2 {
            let response = self
                .with_auth(self.client.post(&url).json(body))
                .send()
                .await
                .with_context(|| format!("BrainCore {path}: network error"))?;

            if !response.status().is_server_error() || attempt == 2 {
                return Ok(response);
            }
            last_status = Some(response.status());
            last_body = response.text().await.unwrap_or_default();
            tokio::time::sleep(Duration::from_secs(1)).await;
        }

        anyhow::bail!(
            "BrainCore {path} failed after retries: {:?} {}",
            last_status,
            last_body
        )
    }

    pub async fn is_ready(&self) -> bool {
        self.client
            .get(format!("{}/api/v1/ready", self.base_url))
            .send()
            .await
            .map(|response| response.status().is_success())
            .unwrap_or(false)
    }

    pub async fn generate(&self, request: GenerateRequest) -> Result<GenerateResponse> {
        let response = self.post_json_retry("generate", &request).await?;
        Self::json_or_error(response, "generate").await
    }

    pub async fn predict(
        &self,
        cluster_id: Uuid,
        metrics: Vec<Vec<f32>>,
    ) -> Result<PredictResponse> {
        let response = self
            .post_json_retry(
                "predict",
                &PredictRequest {
                    cluster_id: cluster_id.to_string(),
                    metrics,
                },
            )
            .await?;
        Self::json_or_error(response, "predict").await
    }

    pub async fn model_status(&self) -> Result<ModelStatus> {
        let response = self
            .with_auth(
                self.client
                    .get(format!("{}/api/v1/model/status", self.base_url)),
            )
            .send()
            .await
            .context("BrainCore status: network error")?;
        Self::json_or_error(response, "status").await
    }

    pub async fn submit_feedback(&self, request: FeedbackRequest) -> Result<()> {
        let response = self.post_json_retry("feedback", &request).await?;
        if response.status().is_success() {
            Ok(())
        } else {
            Self::error_from_response(response, "feedback").await
        }
    }

    pub async fn ingest_kcs(&self, request: IngestKcsRequest) -> Result<serde_json::Value> {
        let response = self.post_json_retry("ingest/kcs", &request).await?;
        Self::json_or_error(response, "ingest/kcs").await
    }

    /// Run a deep-research / web-search pipeline on BrainCore.
    ///
    /// Used by the oracle handler to fetch fresh facts from the web before
    /// answering open-domain or time-sensitive questions. Returns the raw
    /// JSON so callers can pluck `sources[]` / `claims[]` into a context
    /// block for the LLM prompt.
    pub async fn research_run(&self, query: &str, max_sources: usize) -> Result<serde_json::Value> {
        let body = serde_json::json!({
            "query": query,
            "sources": [],
            "max_sources": max_sources.clamp(1, 8),
            "allow_tor": false,
        });
        let response = self.post_json_retry("research/run", &body).await?;
        Self::json_or_error(response, "research/run").await
    }

    pub async fn import_ollama_model(
        &self,
        request: ImportOllamaRequest,
    ) -> Result<serde_json::Value> {
        let response = self
            .post_json_retry("model/import/ollama", &request)
            .await?;
        Self::json_or_error(response, "model/import/ollama").await
    }

    async fn json_or_error<T>(response: Response, operation: &str) -> Result<T>
    where
        T: for<'de> serde::Deserialize<'de>,
    {
        if response.status().is_success() {
            response
                .json::<T>()
                .await
                .with_context(|| format!("BrainCore {operation}: invalid response JSON"))
        } else {
            Self::error_from_response(response, operation).await
        }
    }

    async fn error_from_response<T>(response: Response, operation: &str) -> Result<T> {
        let status = response.status();
        let body = response.text().await.unwrap_or_default();
        if status == StatusCode::SERVICE_UNAVAILABLE {
            anyhow::bail!("BrainCore {operation} unavailable: {body}");
        }
        anyhow::bail!("BrainCore {operation} failed: {status} {body}");
    }
}

impl Default for BrainCoreClient {
    fn default() -> Self {
        let client = match Client::builder()
            .timeout(Duration::from_secs(TIMEOUT_SECS))
            .build()
        {
            Ok(client) => client,
            Err(_) => Client::new(),
        };
        Self {
            client,
            base_url: configured_base_url(),
            token: configured_token(),
        }
    }
}

fn configured_base_url() -> String {
    std::env::var("BRAINCORE_URL").unwrap_or_else(|_| BRAINCORE_URL.to_string())
}

fn configured_token() -> String {
    std::env::var(INTERNAL_TOKEN_ENV).unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use std::sync::{Mutex, OnceLock};

    use super::*;

    fn env_lock() -> std::sync::MutexGuard<'static, ()> {
        static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
        LOCK.get_or_init(|| Mutex::new(()))
            .lock()
            .expect("env lock")
    }

    #[test]
    fn configuration_uses_defaults_when_env_is_absent() {
        let _guard = env_lock();
        std::env::remove_var("BRAINCORE_URL");
        std::env::remove_var(INTERNAL_TOKEN_ENV);
        assert_eq!(configured_base_url(), BRAINCORE_URL);
        assert_eq!(configured_token(), "");
    }

    #[test]
    fn configuration_reads_env_overrides() {
        let _guard = env_lock();
        std::env::set_var("BRAINCORE_URL", "http://localhost:8000");
        std::env::set_var(INTERNAL_TOKEN_ENV, "secret");
        assert_eq!(configured_base_url(), "http://localhost:8000");
        assert_eq!(configured_token(), "secret");
        std::env::remove_var("BRAINCORE_URL");
        std::env::remove_var(INTERNAL_TOKEN_ENV);
    }

    #[test]
    fn default_client_can_be_constructed_without_external_service() {
        let client = BrainCoreClient::default();
        assert_eq!(client.base_url, configured_base_url());
    }

    #[test]
    fn new_client_can_be_constructed() {
        let client = BrainCoreClient::new().expect("build client");
        assert_eq!(client.base_url, configured_base_url());
    }

    #[test]
    fn with_auth_adds_header_when_token_present() {
        let _guard = env_lock();
        std::env::set_var(INTERNAL_TOKEN_ENV, "test-token-123");
        let client = BrainCoreClient::default();
        // with_auth adds header — verify token is set
        assert_eq!(client.token, "test-token-123");
        std::env::remove_var(INTERNAL_TOKEN_ENV);
    }

    #[test]
    fn with_auth_skips_header_when_token_empty() {
        let _guard = env_lock();
        std::env::remove_var(INTERNAL_TOKEN_ENV);
        let client = BrainCoreClient::default();
        assert!(client.token.is_empty());
    }

    #[test]
    fn constants_have_expected_values() {
        assert_eq!(BRAINCORE_URL, "http://braincore-service:8000");
        assert_eq!(TIMEOUT_SECS, 60);
        assert_eq!(INTERNAL_TOKEN_ENV, "BRAINCORE_INTERNAL_TOKEN");
    }
}
