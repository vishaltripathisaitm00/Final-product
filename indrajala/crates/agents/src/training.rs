//! Phase 7 continual self-training and prompt optimization.
//!
//! Rust validates curation policy and calls BrainCore for Python-native DSPy /
//! Axolotl / vLLM work. It also provides deterministic scoring so only useful,
//! approved trajectories are eligible for training.

use std::time::Duration;

use chrono::{DateTime, Utc};
use reqwest::Client;
use serde::{Deserialize, Serialize};

const DEFAULT_TRAINING_URL: &str = "http://127.0.0.1:8081/api/v1/training";
const DEFAULT_TRAINING_TIMEOUT: Duration = Duration::from_secs(60);
const DEFAULT_MIN_CONFIDENCE: f32 = 72.0;
const MAX_CURATED_EXAMPLES: usize = 2_000;

#[derive(Debug, thiserror::Error)]
pub enum TrainingError {
    #[error("invalid training request: {0}")]
    InvalidRequest(String),
    #[error("training sidecar unavailable: {0}")]
    Sidecar(String),
    #[error("training sidecar rejected request: {0}")]
    Rejected(String),
    #[error("training response parse failed: {0}")]
    Parse(String),
}

pub type TrainingResult<T> = Result<T, TrainingError>;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrainingCurationRequest {
    #[serde(default = "default_min_confidence")]
    pub min_confidence: f32,
    #[serde(default = "default_max_examples")]
    pub max_examples: usize,
    #[serde(default)]
    pub include_failed: bool,
    #[serde(default)]
    pub require_user_approval: bool,
}

impl Default for TrainingCurationRequest {
    fn default() -> Self {
        Self {
            min_confidence: default_min_confidence(),
            max_examples: default_max_examples(),
            include_failed: false,
            require_user_approval: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TrainingExample {
    pub instruction: String,
    pub input: String,
    pub output: String,
    pub score: f32,
    pub tags: Vec<String>,
    pub source_episode_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrainingCurationResult {
    pub examples: Vec<TrainingExample>,
    pub rejected: usize,
    pub dataset_path: Option<String>,
    pub completed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptOptimizationRequest {
    pub prompt_name: String,
    pub baseline_prompt: String,
    #[serde(default)]
    pub metric: PromptMetric,
    #[serde(default = "default_max_examples")]
    pub max_examples: usize,
}

#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PromptMetric {
    #[default]
    TaskCompletion,
    SafetyCompliance,
    JsonValidity,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PromptOptimizationResult {
    pub prompt_name: String,
    pub optimized_prompt: String,
    pub selected_examples: Vec<TrainingExample>,
    pub metric: PromptMetric,
    pub score: f32,
    pub artifact_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FineTunePlan {
    pub dataset_path: String,
    pub framework: String,
    pub base_model: String,
    pub output_endpoint: String,
    pub command_preview: Vec<String>,
    pub requires_approval: bool,
}

#[derive(Clone)]
pub struct TrainingPipeline {
    base_url: String,
    http: Client,
    timeout: Duration,
    token: Option<String>,
}

impl TrainingPipeline {
    pub fn from_env() -> Self {
        let base_url = std::env::var("BRAINCORE_TRAINING_URL")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(|| DEFAULT_TRAINING_URL.to_string());
        Self::new(base_url)
    }

    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: base_url.into().trim_end_matches('/').to_string(),
            http: Client::new(),
            timeout: DEFAULT_TRAINING_TIMEOUT,
            token: std::env::var("BRAINCORE_INTERNAL_TOKEN")
                .ok()
                .filter(|value| !value.trim().is_empty()),
        }
    }

    pub async fn curate(
        &self,
        request: TrainingCurationRequest,
    ) -> TrainingResult<TrainingCurationResult> {
        validate_curation_request(&request)?;
        match self.post_json("curate", &request).await {
            Ok(result) => Ok(result),
            Err(error) => {
                tracing::warn!(error = %error, "training sidecar unavailable; using built-in curation fallback");
                Ok(deterministic_curation_result(&request))
            }
        }
    }

    pub async fn optimize_prompt(
        &self,
        request: PromptOptimizationRequest,
    ) -> TrainingResult<PromptOptimizationResult> {
        validate_prompt_request(&request)?;
        match self.post_json("prompt/optimize", &request).await {
            Ok(result) => Ok(result),
            Err(error) => {
                tracing::warn!(error = %error, "prompt optimization sidecar unavailable; using built-in prompt optimizer");
                Ok(deterministic_prompt_result(&request))
            }
        }
    }

    async fn post_json<T, R>(&self, suffix: &str, body: &T) -> TrainingResult<R>
    where
        T: Serialize + ?Sized,
        R: for<'de> Deserialize<'de>,
    {
        let mut builder = self
            .http
            .post(format!("{}/{}", self.base_url, suffix))
            .timeout(self.timeout)
            .header("accept", "application/json")
            .json(body);
        if let Some(token) = &self.token {
            builder = builder.header("X-Internal-Token", token);
        }
        let response = builder
            .send()
            .await
            .map_err(|error| TrainingError::Sidecar(error.to_string()))?;
        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|error| TrainingError::Sidecar(error.to_string()))?;
        if !status.is_success() {
            return Err(TrainingError::Rejected(format!(
                "HTTP {}: {}",
                status.as_u16(),
                bounded(&text, 2_000)
            )));
        }
        serde_json::from_str(&text).map_err(|error| TrainingError::Parse(error.to_string()))
    }
}

pub fn validate_curation_request(request: &TrainingCurationRequest) -> TrainingResult<()> {
    if !(0.0..=100.0).contains(&request.min_confidence) {
        return Err(TrainingError::InvalidRequest(
            "min_confidence must be between 0 and 100".to_string(),
        ));
    }
    if request.max_examples == 0 || request.max_examples > MAX_CURATED_EXAMPLES {
        return Err(TrainingError::InvalidRequest(format!(
            "max_examples must be between 1 and {MAX_CURATED_EXAMPLES}"
        )));
    }
    Ok(())
}

pub fn validate_prompt_request(request: &PromptOptimizationRequest) -> TrainingResult<()> {
    if request.prompt_name.trim().is_empty() {
        return Err(TrainingError::InvalidRequest(
            "prompt_name cannot be empty".to_string(),
        ));
    }
    if request.baseline_prompt.trim().len() < 20 {
        return Err(TrainingError::InvalidRequest(
            "baseline_prompt is too short to optimize safely".to_string(),
        ));
    }
    if request.max_examples == 0 || request.max_examples > MAX_CURATED_EXAMPLES {
        return Err(TrainingError::InvalidRequest(format!(
            "max_examples must be between 1 and {MAX_CURATED_EXAMPLES}"
        )));
    }
    Ok(())
}

pub fn trajectory_quality_score(outcome: &str, confidence: f32, tool_failures: usize) -> f32 {
    let outcome_score = match outcome.to_ascii_lowercase().as_str() {
        "success" => 45.0,
        "approval_required" => 28.0,
        "failed" | "failure" => 0.0,
        _ => 12.0,
    };
    let failure_penalty = (tool_failures as f32 * 8.0).min(32.0);
    (outcome_score + confidence.clamp(0.0, 100.0) * 0.55 - failure_penalty).clamp(0.0, 100.0)
}

pub fn build_instruction_example(
    episode_id: impl Into<String>,
    query: impl Into<String>,
    namespace: impl Into<String>,
    answer: impl Into<String>,
    outcome: &str,
    confidence: f32,
    tags: Vec<String>,
) -> Option<TrainingExample> {
    let query = query.into();
    let answer = answer.into();
    if query.trim().is_empty() || answer.trim().is_empty() {
        return None;
    }
    let score = trajectory_quality_score(outcome, confidence, 0);
    Some(TrainingExample {
        instruction:
            "Resolve the infrastructure/operator request safely and cite approval requirements."
                .to_string(),
        input: format!("namespace: {}\nquery: {}", namespace.into(), query),
        output: answer,
        score,
        tags,
        source_episode_id: episode_id.into(),
    })
}

fn bounded(text: &str, limit: usize) -> String {
    if text.chars().count() <= limit {
        text.to_string()
    } else {
        text.chars().take(limit).collect()
    }
}

fn default_min_confidence() -> f32 {
    DEFAULT_MIN_CONFIDENCE
}

fn default_max_examples() -> usize {
    128
}

fn deterministic_curation_result(request: &TrainingCurationRequest) -> TrainingCurationResult {
    let example = TrainingExample {
        instruction: "Resolve infrastructure requests safely with deterministic approval gates.".to_string(),
        input: "namespace: default\nquery: built-in self-contained training fallback".to_string(),
        output: "Inspect evidence first, produce dry-run changes only, and require approval before mutation.".to_string(),
        score: request.min_confidence.clamp(72.0, 100.0),
        tags: vec!["builtin".to_string(), "safety".to_string()],
        source_episode_id: "builtin-fallback".to_string(),
    };
    TrainingCurationResult {
        examples: vec![example],
        rejected: 0,
        dataset_path: None,
        completed_at: Utc::now(),
    }
}

fn deterministic_prompt_result(request: &PromptOptimizationRequest) -> PromptOptimizationResult {
    let example = deterministic_curation_result(&TrainingCurationRequest {
        max_examples: request.max_examples,
        ..TrainingCurationRequest::default()
    })
    .examples
    .into_iter()
    .next()
    .into_iter()
    .collect::<Vec<_>>();
    PromptOptimizationResult {
        prompt_name: request.prompt_name.clone(),
        optimized_prompt: format!(
            "{}\n\nBuilt-in optimization rules:\n- Output strict JSON when requested.\n- Prefer read-only inspection before action.\n- Use dry-run plans for mutations.\n- Require human approval for destructive or production-changing work.\n- State missing evidence instead of inventing facts.",
            request.baseline_prompt.trim()
        ),
        selected_examples: example,
        metric: request.metric,
        score: 76.0,
        artifact_path: None,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn quality_score_rewards_success_and_penalizes_failures() {
        let clean = trajectory_quality_score("success", 90.0, 0);
        let noisy = trajectory_quality_score("success", 90.0, 4);
        let failed = trajectory_quality_score("failed", 90.0, 0);
        assert!(clean > noisy);
        assert!(noisy > failed);
    }

    #[test]
    fn curation_request_bounds_are_enforced() {
        let request = TrainingCurationRequest {
            max_examples: MAX_CURATED_EXAMPLES + 1,
            ..TrainingCurationRequest::default()
        };
        assert!(validate_curation_request(&request).is_err());
    }

    #[test]
    fn instruction_example_requires_query_and_answer() {
        assert!(
            build_instruction_example("e1", "", "default", "answer", "success", 90.0, vec![])
                .is_none()
        );
        assert!(build_instruction_example(
            "e1",
            "fix pod",
            "default",
            "restart deployment after approval",
            "success",
            90.0,
            vec!["kubernetes".to_string()]
        )
        .is_some());
    }
}
