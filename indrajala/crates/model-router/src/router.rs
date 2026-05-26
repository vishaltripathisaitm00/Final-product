//! The unified multi-provider router.
//!
//! [`Router`] ties the capability matrix (task classification + model selection,
//! see crate root) to live dispatch. A call is classified, routed to a primary
//! model, and — on failure, rate limit, or a missing key — walked down the
//! fallback chain, ending at [`Provider::Local`] so a degraded but offline
//! answer is always reachable. Latency, token, and cost metrics are recorded
//! per model for the dashboard and cost dashboards.

use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde::Serialize;
use tracing::{debug, warn};

use futures::{Stream, StreamExt};

use crate::dispatch::{
    dispatch_once, dispatch_stream, CompletionRequest, CompletionResponse, DispatchError,
    LocalEngine, ProviderEndpoint,
};
use crate::{route_query, ModelRef, Provider, RouteDecision, TaskType};

/// Default per-call wall-clock budget before a provider is abandoned.
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(45);

/// Model name used for the always-present local fallback candidate.
const LOCAL_MODEL: &str = "local-gguf";

/// Running totals for one model, exposed to the cost/latency dashboard.
#[derive(Debug, Clone, Default, Serialize)]
pub struct ModelMetrics {
    pub calls: u64,
    pub failures: u64,
    pub total_latency_ms: u64,
    pub prompt_tokens: u64,
    pub completion_tokens: u64,
    pub estimated_cost_usd: f64,
}

impl ModelMetrics {
    /// Mean latency across successful + failed calls, in milliseconds.
    pub fn avg_latency_ms(&self) -> u64 {
        self.total_latency_ms.checked_div(self.calls).unwrap_or(0)
    }
}

/// One provider attempt inside a routed completion — kept so the ReAct trace
/// and the dashboard can show exactly why a fallback happened.
#[derive(Debug, Clone, Serialize)]
pub struct RouteAttempt {
    pub model: ModelRef,
    pub ok: bool,
    pub latency_ms: u64,
    pub error: Option<String>,
}

/// The result of a fully routed completion.
#[derive(Debug, Clone)]
pub struct RoutedCompletion {
    pub decision: RouteDecision,
    pub response: CompletionResponse,
    pub attempts: Vec<RouteAttempt>,
}

impl RoutedCompletion {
    /// True when every cloud candidate failed and the local engine answered.
    pub fn served_locally(&self) -> bool {
        self.response.provider == Provider::Local
    }
}

/// Errors surfaced by the router after exhausting every candidate.
#[derive(Debug, thiserror::Error)]
pub enum RouterError {
    #[error("all candidate models failed: {0:?}")]
    Exhausted(Vec<String>),
    #[error("no candidate model satisfied the request")]
    NoCandidate,
}

/// Multi-provider router with fallback and per-model accounting.
pub struct Router {
    http: reqwest::Client,
    endpoints: HashMap<Provider, ProviderEndpoint>,
    metrics: Mutex<HashMap<ModelRef, ModelMetrics>>,
    local: Option<Arc<dyn LocalEngine>>,
    timeout: Duration,
}

impl Router {
    /// Build a router whose cloud keys are read from the standard environment
    /// variables (`GROQ_API_KEY`, `ANTHROPIC_API_KEY`, …). Providers without a
    /// key stay registered but are skipped at dispatch time.
    pub fn from_env() -> Self {
        let mut endpoints = HashMap::new();
        for provider in Provider::all() {
            let mut endpoint = ProviderEndpoint::defaults_for(provider);
            let env = ProviderEndpoint::env_key(provider);
            if !env.is_empty() {
                if let Ok(key) = std::env::var(env) {
                    endpoint.api_key = key.trim().to_string();
                }
            }
            endpoints.insert(provider, endpoint);
        }
        Self::with_endpoints(endpoints)
    }

    /// Build a router from an explicit endpoint registry (used by tests and by
    /// the `web` crate when keys come from the encrypted config rather than env).
    pub fn with_endpoints(endpoints: HashMap<Provider, ProviderEndpoint>) -> Self {
        let http = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(5))
            .pool_idle_timeout(Duration::from_secs(30))
            .build()
            .unwrap_or_default();
        Self {
            http,
            endpoints,
            metrics: Mutex::new(HashMap::new()),
            local: None,
            timeout: DEFAULT_TIMEOUT,
        }
    }

    /// Register the in-process GGUF engine used for [`Provider::Local`].
    pub fn with_local(mut self, engine: Arc<dyn LocalEngine>) -> Self {
        self.local = Some(engine);
        self
    }

    /// Override the per-call timeout.
    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    /// Replace or set one provider's API key at runtime (e.g. from Settings).
    pub fn set_api_key(&mut self, provider: Provider, key: impl Into<String>) {
        if let Some(endpoint) = self.endpoints.get_mut(&provider) {
            endpoint.api_key = key.into().trim().to_string();
        }
    }

    /// Providers that currently have a usable key (local is always usable when
    /// an engine is registered).
    pub fn ready_providers(&self) -> Vec<Provider> {
        self.endpoints
            .values()
            .filter(|e| e.has_key() && (e.provider != Provider::Local || self.local.is_some()))
            .map(|e| e.provider)
            .collect()
    }

    /// Classify `query`, route it, and execute — walking the fallback chain
    /// until a provider answers. The local engine is always the final candidate.
    pub async fn complete(
        &self,
        query: &str,
        system: &str,
        min_context_tokens: u32,
    ) -> Result<RoutedCompletion, RouterError> {
        let decision = route_query(query, min_context_tokens);
        let request = CompletionRequest::single(system, query, max_tokens_for(decision.task_type));

        let mut attempts = Vec::new();
        let mut errors = Vec::new();

        for model in self.candidate_chain(&decision) {
            match self.try_model(&model, &request).await {
                Ok(response) => {
                    attempts.push(RouteAttempt {
                        model: model.clone(),
                        ok: true,
                        latency_ms: response.latency_ms,
                        error: None,
                    });
                    return Ok(RoutedCompletion {
                        decision,
                        response,
                        attempts,
                    });
                }
                Err((latency_ms, err)) => {
                    warn!(model = %model.model, provider = %model.provider, %err, "router candidate failed");
                    attempts.push(RouteAttempt {
                        model: model.clone(),
                        ok: false,
                        latency_ms,
                        error: Some(err.to_string()),
                    });
                    errors.push(format!("{}/{}: {err}", model.provider, model.model));
                }
            }
        }
        Err(RouterError::Exhausted(errors))
    }

    /// Dispatch a fully formed request to one specific model, recording metrics.
    pub async fn complete_with(
        &self,
        model: &ModelRef,
        request: &CompletionRequest,
    ) -> Result<CompletionResponse, RouterError> {
        self.try_model(model, request)
            .await
            .map_err(|(_, err)| RouterError::Exhausted(vec![err.to_string()]))
    }

    /// Route `query` and stream completion tokens from the primary model as
    /// they are generated. Streaming covers the OpenAI-compatible providers;
    /// if the routed primary is Anthropic or local, the returned `Err` tells
    /// the caller to fall back to the non-streaming [`Router::complete`].
    pub async fn complete_stream(
        &self,
        query: &str,
        system: &str,
        min_context_tokens: u32,
    ) -> Result<
        (
            RouteDecision,
            impl Stream<Item = Result<String, RouterError>>,
        ),
        RouterError,
    > {
        let decision = route_query(query, min_context_tokens);
        let request = CompletionRequest::single(system, query, max_tokens_for(decision.task_type));
        let primary = decision.primary.clone();
        let endpoint = self
            .endpoints
            .get(&primary.provider)
            .ok_or(RouterError::NoCandidate)?;
        let raw = dispatch_stream(&self.http, endpoint, &primary.model, &request, self.timeout)
            .await
            .map_err(|err| RouterError::Exhausted(vec![err.to_string()]))?;
        let stream =
            raw.map(|item| item.map_err(|err| RouterError::Exhausted(vec![err.to_string()])));
        Ok((decision, stream))
    }

    /// The ordered candidate list: routed primary, its fallback chain, then the
    /// local engine as a guaranteed terminal candidate.
    fn candidate_chain(&self, decision: &RouteDecision) -> Vec<ModelRef> {
        let mut chain = Vec::with_capacity(decision.fallback_chain.len() + 2);
        chain.push(decision.primary.clone());
        for model in &decision.fallback_chain {
            if !chain.contains(model) {
                chain.push(model.clone());
            }
        }
        let local = ModelRef::new(Provider::Local, LOCAL_MODEL);
        if !chain.iter().any(|m| m.provider == Provider::Local) {
            chain.push(local);
        }
        chain
    }

    /// Execute one model; on success and failure alike, fold the call into the
    /// per-model metrics. `Err` carries the measured latency for the trace.
    async fn try_model(
        &self,
        model: &ModelRef,
        request: &CompletionRequest,
    ) -> Result<CompletionResponse, (u64, DispatchError)> {
        let endpoint = match self.endpoints.get(&model.provider) {
            Some(endpoint) => endpoint,
            None => {
                return Err((0, DispatchError::MissingApiKey(model.provider)));
            }
        };

        let started = Instant::now();
        let outcome = dispatch_once(
            &self.http,
            endpoint,
            &model.model,
            request,
            self.timeout,
            self.local.as_deref(),
        )
        .await;
        let latency_ms = started.elapsed().as_millis() as u64;

        match outcome {
            Ok((content, usage)) => {
                debug!(model = %model.model, latency_ms, "router candidate succeeded");
                self.record(
                    model,
                    latency_ms,
                    true,
                    usage.prompt_tokens,
                    usage.completion_tokens,
                );
                Ok(CompletionResponse {
                    content,
                    provider: model.provider,
                    model: model.model.clone(),
                    usage,
                    latency_ms,
                })
            }
            Err(err) => {
                self.record(model, latency_ms, false, 0, 0);
                Err((latency_ms, err))
            }
        }
    }

    fn record(&self, model: &ModelRef, latency_ms: u64, ok: bool, prompt: u32, completion: u32) {
        let mut guard = match self.metrics.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        let entry = guard.entry(model.clone()).or_default();
        entry.calls += 1;
        entry.total_latency_ms += latency_ms;
        if !ok {
            entry.failures += 1;
        }
        entry.prompt_tokens += u64::from(prompt);
        entry.completion_tokens += u64::from(completion);
        let (in_rate, out_rate) = cost_per_million(model.provider, &model.model);
        entry.estimated_cost_usd +=
            (f64::from(prompt) * in_rate + f64::from(completion) * out_rate) / 1_000_000.0;
    }

    /// Per-model running totals, sorted by model for stable display.
    pub fn metrics_snapshot(&self) -> Vec<(ModelRef, ModelMetrics)> {
        let guard = match self.metrics.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        let mut rows: Vec<_> = guard.iter().map(|(k, v)| (k.clone(), v.clone())).collect();
        rows.sort_by(|a, b| a.0.cmp(&b.0));
        rows
    }

    /// Total estimated spend across every model since the router was created.
    pub fn total_cost_usd(&self) -> f64 {
        let guard = match self.metrics.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        guard.values().map(|m| m.estimated_cost_usd).sum()
    }
}

/// Token ceiling per task class — keeps fast classification cheap and gives
/// long-context analysis room to work.
fn max_tokens_for(task: TaskType) -> u32 {
    match task {
        TaskType::Simple => 512,
        TaskType::ToolUse => 1_024,
        TaskType::Complex | TaskType::Critical | TaskType::Diagnostic => 2_048,
        TaskType::Code => 3_072,
        TaskType::LongContext => 4_096,
    }
}

/// Approximate USD cost per million (input, output) tokens.
///
/// Figures track public free/standard tiers as of 2026-05; local inference is
/// free. They exist for relative cost ranking and budget alerts, not billing.
fn cost_per_million(provider: Provider, model: &str) -> (f64, f64) {
    match provider {
        Provider::Local => (0.0, 0.0),
        Provider::Groq | Provider::Cerebras | Provider::Sambanova => (0.10, 0.30),
        Provider::OpenRouter => (0.50, 1.50),
        Provider::OpenAi => {
            if model.contains("mini") {
                (0.15, 0.60)
            } else {
                (2.50, 10.0)
            }
        }
        Provider::Anthropic => {
            if model.contains("haiku") {
                (0.80, 4.0)
            } else {
                (3.0, 15.0)
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dispatch::ProviderEndpoint;

    fn keyless_router() -> Router {
        let mut endpoints = HashMap::new();
        for provider in Provider::all() {
            endpoints.insert(provider, ProviderEndpoint::defaults_for(provider));
        }
        Router::with_endpoints(endpoints)
    }

    #[test]
    fn candidate_chain_always_ends_at_local() {
        let router = keyless_router();
        let decision = route_query("list pods", 1024);
        let chain = router.candidate_chain(&decision);
        assert_eq!(chain.last().unwrap().provider, Provider::Local);
    }

    #[test]
    fn candidate_chain_has_no_duplicates() {
        let router = keyless_router();
        let decision = route_query("diagnose CrashLoopBackOff", 1024);
        let chain = router.candidate_chain(&decision);
        let mut seen = chain.clone();
        seen.sort();
        seen.dedup();
        assert_eq!(seen.len(), chain.len());
    }

    #[tokio::test]
    async fn exhausts_when_no_keys_and_no_local_engine() {
        let router = keyless_router();
        let result = router.complete("list pods", "be terse", 1024).await;
        let err = result.expect_err("no keys, no local engine -> exhausted");
        assert!(matches!(err, RouterError::Exhausted(_)));
    }

    #[tokio::test]
    async fn falls_back_to_local_engine() {
        struct Stub;
        #[async_trait::async_trait]
        impl LocalEngine for Stub {
            async fn complete(&self, _: &CompletionRequest) -> anyhow::Result<String> {
                Ok("local degraded answer".to_string())
            }
        }
        let router = keyless_router().with_local(Arc::new(Stub));
        let routed = router
            .complete("list pods", "be terse", 1024)
            .await
            .expect("local engine answers");
        assert!(routed.served_locally());
        assert_eq!(routed.response.content, "local degraded answer");
        // every cloud candidate recorded a failed attempt before local won
        assert!(routed.attempts.iter().filter(|a| !a.ok).count() >= 1);
    }

    #[tokio::test]
    async fn metrics_track_calls_and_cost() {
        struct Stub;
        #[async_trait::async_trait]
        impl LocalEngine for Stub {
            async fn complete(&self, _: &CompletionRequest) -> anyhow::Result<String> {
                Ok("ok".to_string())
            }
        }
        let router = keyless_router().with_local(Arc::new(Stub));
        router
            .complete("list pods", "be terse", 1024)
            .await
            .unwrap();
        let snapshot = router.metrics_snapshot();
        assert!(!snapshot.is_empty());
        // local inference must never accrue cost
        let local = snapshot.iter().find(|(m, _)| m.provider == Provider::Local);
        assert_eq!(local.unwrap().1.estimated_cost_usd, 0.0);
    }

    #[test]
    fn local_inference_is_free() {
        assert_eq!(cost_per_million(Provider::Local, "local-gguf"), (0.0, 0.0));
    }
}
