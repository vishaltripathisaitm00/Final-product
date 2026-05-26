use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum CircuitBreakerState {
    Closed,
    Open { opened_at: DateTime<Utc> },
    HalfOpen,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CircuitBreakerConfig {
    pub failure_threshold: u32,
    pub recovery_timeout_ms: u64,
    pub success_threshold: u32,
    pub failure_window_ms: u64,
}

impl Default for CircuitBreakerConfig {
    fn default() -> Self {
        Self {
            failure_threshold: 3,
            recovery_timeout_ms: 30000, // 30 seconds
            success_threshold: 1,       // 1 success transitions from HalfOpen to Closed
            failure_window_ms: 60000,   // 60 seconds
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CircuitBreaker {
    pub config: CircuitBreakerConfig,
    pub state: CircuitBreakerState,
    pub failure_count: u32,
    pub success_count: u32,
    pub last_failure: Option<DateTime<Utc>>,
    pub failures_timestamps: Vec<DateTime<Utc>>,
}

impl CircuitBreaker {
    pub fn new(config: CircuitBreakerConfig) -> Self {
        Self {
            config,
            state: CircuitBreakerState::Closed,
            failure_count: 0,
            success_count: 0,
            last_failure: None,
            failures_timestamps: Vec::new(),
        }
    }

    pub fn should_allow_request(&mut self) -> bool {
        let now = Utc::now();

        // Clean up old failures outside the window
        let window_start =
            now - chrono::Duration::milliseconds(self.config.failure_window_ms as i64);
        self.failures_timestamps.retain(|&ts| ts >= window_start);
        self.failure_count = self.failures_timestamps.len() as u32;

        match self.state {
            CircuitBreakerState::Closed => true,
            CircuitBreakerState::Open { opened_at } => {
                let elapsed = now.signed_duration_since(opened_at).num_milliseconds() as u64;
                if elapsed >= self.config.recovery_timeout_ms {
                    self.state = CircuitBreakerState::HalfOpen;
                    self.success_count = 0;
                    true
                } else {
                    false
                }
            }
            CircuitBreakerState::HalfOpen => true,
        }
    }

    pub fn record_success(&mut self) {
        match self.state {
            CircuitBreakerState::Closed => {
                self.failure_count = 0;
                self.failures_timestamps.clear();
            }
            CircuitBreakerState::HalfOpen => {
                self.success_count += 1;
                if self.success_count >= self.config.success_threshold {
                    self.state = CircuitBreakerState::Closed;
                    self.failure_count = 0;
                    self.success_count = 0;
                    self.failures_timestamps.clear();
                }
            }
            CircuitBreakerState::Open { .. } => {
                self.failure_count = 0;
                self.success_count = 0;
                self.failures_timestamps.clear();
            }
        }
    }

    pub fn record_failure(&mut self) {
        let now = Utc::now();
        self.last_failure = Some(now);
        self.failures_timestamps.push(now);

        // Clean up old failures outside the window
        let window_start =
            now - chrono::Duration::milliseconds(self.config.failure_window_ms as i64);
        self.failures_timestamps.retain(|&ts| ts >= window_start);
        self.failure_count = self.failures_timestamps.len() as u32;

        match self.state {
            CircuitBreakerState::Closed => {
                if self.failure_count >= self.config.failure_threshold {
                    self.state = CircuitBreakerState::Open { opened_at: now };
                }
            }
            CircuitBreakerState::HalfOpen => {
                self.state = CircuitBreakerState::Open { opened_at: now };
                self.failure_count = 1;
                self.success_count = 0;
                self.failures_timestamps = vec![now];
            }
            CircuitBreakerState::Open { .. } => {}
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RetryConfig {
    pub max_attempts: u32,
    pub initial_delay_ms: u64,
    pub backoff_multiplier: f64,
    pub max_delay_ms: u64,
    pub jitter_factor: f64,
}

impl Default for RetryConfig {
    fn default() -> Self {
        Self {
            max_attempts: 3,
            initial_delay_ms: 1000,
            backoff_multiplier: 2.0,
            max_delay_ms: 10000,
            jitter_factor: 0.1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeExecutionResult {
    pub success: bool,
    pub output: serde_json::Value,
    pub error: Option<String>,
    pub metadata: HashMap<String, serde_json::Value>,
    pub duration_ms: u64,
    pub started_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
    pub retry_count: u32,
    pub node_id: Uuid,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum FailureClassification {
    Retryable,
    Fatal,
}

impl FailureClassification {
    pub fn classify(error: &str) -> Self {
        let err = error.to_lowercase();
        if err.contains("auth")
            || err.contains("permission")
            || err.contains("invalid")
            || err.contains("missing")
            || err.contains("not found")
        {
            Self::Fatal
        } else {
            Self::Retryable
        }
    }
}
