//! Enterprise-grade Agent Harness for LLM and tool executions.
//!
//! Provides retries, exponential backoff, circuit breakers, and span tracing
//! around multi-provider completions to guarantee highly resilient agent operations.

use indrajala_model_router::{Provider, RoutedCompletion, Router, RouterError};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tracing::{info_span, Instrument};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CircuitState {
    Closed,
    Open { opened_at: Instant },
    HalfOpen,
}

#[derive(Debug, Clone)]
pub struct CircuitBreaker {
    pub state: CircuitState,
    pub consecutive_failures: usize,
    pub failure_threshold: usize,
    pub cooldown: Duration,
}

impl CircuitBreaker {
    pub fn new(failure_threshold: usize, cooldown: Duration) -> Self {
        Self {
            state: CircuitState::Closed,
            consecutive_failures: 0,
            failure_threshold,
            cooldown,
        }
    }

    pub fn allow_request(&mut self) -> bool {
        match self.state {
            CircuitState::Closed => true,
            CircuitState::Open { opened_at } => {
                if opened_at.elapsed() >= self.cooldown {
                    self.state = CircuitState::HalfOpen;
                    true
                } else {
                    false
                }
            }
            CircuitState::HalfOpen => true,
        }
    }

    pub fn record_success(&mut self) {
        self.state = CircuitState::Closed;
        self.consecutive_failures = 0;
    }

    pub fn record_failure(&mut self) {
        self.consecutive_failures += 1;
        if self.consecutive_failures >= self.failure_threshold {
            self.state = CircuitState::Open {
                opened_at: Instant::now(),
            };
            tracing::warn!(
                threshold = self.failure_threshold,
                "Circuit breaker tripped to OPEN state!"
            );
        }
    }
}

pub struct Harness {
    router: Arc<Router>,
    breakers: Arc<Mutex<HashMap<Provider, CircuitBreaker>>>,
    max_retries: usize,
    initial_backoff: Duration,
}

impl Harness {
    /// Creates a new Harness wrapping a router, with configurable retry and circuit breaker policies.
    pub fn new(router: Arc<Router>) -> Self {
        Self {
            router,
            breakers: Arc::new(Mutex::new(HashMap::new())),
            max_retries: 3,
            initial_backoff: Duration::from_millis(500),
        }
    }

    /// Builder to configure max retries.
    pub fn with_max_retries(mut self, retries: usize) -> Self {
        self.max_retries = retries;
        self
    }

    /// Builder to configure initial backoff delay.
    pub fn with_initial_backoff(mut self, delay: Duration) -> Self {
        self.initial_backoff = delay;
        self
    }

    /// Classifies an error string as either retryable or terminal.
    pub fn is_retryable(&self, err_msg: &str) -> bool {
        let lower = err_msg.to_lowercase();
        // Client failures, API key errors, or unauthorized states are terminal
        if lower.contains("unauthorized")
            || lower.contains("forbidden")
            || lower.contains("api key")
            || lower.contains("401")
            || lower.contains("403")
            || lower.contains("invalid_request")
            || lower.contains("bad request")
            || lower.contains("400")
        {
            false
        } else {
            true // Rate limit (429), timeouts, server errors (5xx) are retryable
        }
    }

    /// Execute a completion query through the resilient harness.
    pub async fn execute(
        &self,
        query: &str,
        system: &str,
        min_context_tokens: u32,
    ) -> Result<RoutedCompletion, anyhow::Error> {
        // Step 1: Pre-execution classification & routing decision
        let decision = indrajala_model_router::route_query(query, min_context_tokens);
        let primary_provider = decision.primary.provider;

        // Step 2: Check primary provider circuit breaker
        {
            let mut breakers = self.breakers.lock().unwrap();
            let breaker = breakers
                .entry(primary_provider)
                .or_insert_with(|| CircuitBreaker::new(3, Duration::from_secs(30)));

            if !breaker.allow_request() {
                tracing::error!(
                    provider = ?primary_provider,
                    "Short-circuiting request: provider's circuit breaker is OPEN!"
                );
                return Err(anyhow::anyhow!(
                    "Provider {:?} circuit breaker is OPEN",
                    primary_provider
                ));
            }
        }

        let mut backoff = self.initial_backoff;
        let mut last_error = None;

        for attempt in 1..=self.max_retries {
            let span = info_span!(
                "agent_completion_attempt",
                attempt = attempt,
                provider = ?primary_provider,
                model = %decision.primary.model
            );

            let result = async {
                self.router
                    .complete(query, system, min_context_tokens)
                    .await
            }
            .instrument(span)
            .await;

            match result {
                Ok(completion) => {
                    // Success: reset circuit breaker
                    {
                        let mut breakers = self.breakers.lock().unwrap();
                        if let Some(breaker) = breakers.get_mut(&primary_provider) {
                            breaker.record_success();
                        }
                    }
                    tracing::info!(
                        attempt = attempt,
                        provider = ?completion.response.provider,
                        model = %completion.response.model,
                        "Harness: completion succeeded."
                    );
                    return Ok(completion);
                }
                Err(err) => {
                    let err_msg = err.to_string();
                    tracing::warn!(
                        attempt = attempt,
                        error = %err_msg,
                        "Harness: attempt failed."
                    );

                    // Record failure on circuit breaker
                    {
                        let mut breakers = self.breakers.lock().unwrap();
                        if let Some(breaker) = breakers.get_mut(&primary_provider) {
                            breaker.record_failure();
                        }
                    }

                    if !self.is_retryable(&err_msg) || attempt == self.max_retries {
                        last_error = Some(err);
                        break;
                    }

                    // Retryable error: apply backoff delay
                    tokio::time::sleep(backoff).await;
                    backoff *= 2;
                }
            }
        }

        let final_err = last_error.unwrap_or(RouterError::NoCandidate);
        tracing::error!(error = %final_err, "Harness: all attempts exhausted.");
        Err(anyhow::anyhow!(final_err))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_error_classification() {
        let router = Arc::new(Router::from_env());
        let harness = Harness::new(router);
        assert!(!harness.is_retryable("unauthorized: missing API key"));
        assert!(!harness.is_retryable("403 Forbidden"));
        assert!(harness.is_retryable("429 Too Many Requests"));
        assert!(harness.is_retryable("502 Bad Gateway"));
    }

    #[tokio::test]
    async fn test_circuit_breaker_flow() {
        let mut breaker = CircuitBreaker::new(2, Duration::from_millis(50));
        assert!(breaker.allow_request());

        // Record first failure
        breaker.record_failure();
        assert!(breaker.allow_request());

        // Record second failure (reaches threshold)
        breaker.record_failure();
        assert!(!breaker.allow_request()); // Breaker is OPEN

        // Wait for cooldown
        tokio::time::sleep(Duration::from_millis(60)).await;
        assert!(breaker.allow_request()); // Breaker is HALF-OPEN

        // Record success
        breaker.record_success();
        assert_eq!(breaker.state, CircuitState::Closed);
        assert_eq!(breaker.consecutive_failures, 0);
    }
}
