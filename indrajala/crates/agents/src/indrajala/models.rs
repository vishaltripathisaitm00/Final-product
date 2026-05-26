// src/indrajala/models.rs - Indrajala (c)

//! Serializable request, response, and runtime state models.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::str::FromStr;

use crate::indrajala::error::IndrjalaError;

/// A single OpenAI-compatible chat message.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    /// Message role such as `system`, `user`, or `assistant`.
    pub role: String,
    /// Message content.
    pub content: String,
}

/// OpenAI-compatible chat completion request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatRequest {
    /// Provider-specific model identifier.
    pub model: String,
    /// Ordered chat messages.
    pub messages: Vec<ChatMessage>,
    /// Sampling temperature.
    pub temperature: f32,
    /// Maximum output token budget.
    pub max_tokens: u32,
    /// Streaming is intentionally disabled for deterministic fallback behavior.
    pub stream: bool,
}

/// OpenAI-compatible chat completion response.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatResponse {
    /// Returned choices.
    pub choices: Vec<ChatChoice>,
}

/// One model choice in an OpenAI-compatible response.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatChoice {
    /// Assistant message.
    pub message: ChatMessage,
}

/// Kubernetes platform families supported by the connected inference engine.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Default)]
#[serde(rename_all = "lowercase")]
pub enum KubePlatform {
    /// Google Kubernetes Engine.
    Gke,
    /// Amazon Elastic Kubernetes Service.
    Eks,
    /// Azure Kubernetes Service.
    Aks,
    /// Vanilla upstream Kubernetes.
    #[default]
    Kubernetes,
    /// Red Hat OpenShift.
    Openshift,
}

impl KubePlatform {
    /// Stable lowercase key used by API payloads.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Gke => "gke",
            Self::Eks => "eks",
            Self::Aks => "aks",
            Self::Kubernetes => "kubernetes",
            Self::Openshift => "openshift",
        }
    }

    /// Human-readable platform label.
    pub fn display_name(self) -> &'static str {
        match self {
            Self::Gke => "GKE",
            Self::Eks => "EKS",
            Self::Aks => "AKS",
            Self::Kubernetes => "Kubernetes",
            Self::Openshift => "OpenShift",
        }
    }

    /// Environment variable containing the kubeconfig path for this platform.
    pub fn kubeconfig_env(self) -> &'static str {
        match self {
            Self::Gke => "GKE_KUBECONFIG_PATH",
            Self::Eks => "EKS_KUBECONFIG_PATH",
            Self::Aks => "AKS_KUBECONFIG_PATH",
            Self::Kubernetes => "K8S_KUBECONFIG_PATH",
            Self::Openshift => "OPENSHIFT_KUBECONFIG_PATH",
        }
    }
}

impl FromStr for KubePlatform {
    type Err = IndrjalaError;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        match value.trim().to_ascii_lowercase().as_str() {
            "gke" | "google" | "google-kubernetes-engine" => Ok(Self::Gke),
            "eks" | "aws" | "amazon-eks" => Ok(Self::Eks),
            "aks" | "azure" | "azure-kubernetes-service" => Ok(Self::Aks),
            "k8s" | "kubernetes" | "vanilla" => Ok(Self::Kubernetes),
            "openshift" | "ocp" | "rosa" | "aro" => Ok(Self::Openshift),
            other => Err(IndrjalaError::ConfigError(format!(
                "unsupported kube platform '{other}'"
            ))),
        }
    }
}

/// Fixed AI pipeline phase.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "lowercase")]
pub enum Phase {
    /// Log watchdog and anomaly extraction.
    See,
    /// Root-cause reasoning.
    Predict,
    /// Remediation command and patch generation.
    Heal,
}

impl Phase {
    /// Stable lowercase key used by status APIs.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::See => "see",
            Self::Predict => "predict",
            Self::Heal => "heal",
        }
    }

    /// Default model for this phase and provider.
    pub fn model_for(self, platform: &str) -> &'static str {
        let platform = platform.to_ascii_lowercase();
        match (self, platform.as_str()) {
            (Self::See, "groq") => "llama-3.1-8b-instant",
            (Self::See, "cerebras") => "gpt-oss-120b",
            (Self::See, "sambanova") => "Meta-Llama-3.3-70B-Instruct",
            (Self::Predict, "groq") => "llama-3.3-70b-versatile",
            (Self::Predict, "cerebras") => "gpt-oss-120b",
            (Self::Predict, "sambanova") => "gpt-oss-120b",
            (Self::Heal, "groq") => "llama-3.3-70b-versatile",
            (Self::Heal, "cerebras") => "gpt-oss-120b",
            (Self::Heal, "sambanova") => "gpt-oss-120b",
            (Self::See, _) => "llama-3.1-8b-instant",
            (Self::Predict, _) => "llama-3.3-70b-versatile",
            (Self::Heal, _) => "llama-3.3-70b-versatile",
        }
    }

    /// Per-phase timeout in milliseconds.
    pub fn timeout_ms(self) -> u64 {
        match self {
            Self::See => 8_000,
            Self::Predict => 20_000,
            Self::Heal => 15_000,
        }
    }

    /// Per-phase output token budget.
    pub fn max_tokens(self) -> u32 {
        match self {
            Self::See => 2_048,
            Self::Predict | Self::Heal => 4_096,
        }
    }

    /// Global (non-platform-specific) model override for this phase, if any.
    pub fn global_override(self, overrides: &ModelOverrides) -> Option<&str> {
        match self {
            Self::See => overrides.see_model.as_deref(),
            Self::Predict => overrides.predict_model.as_deref(),
            Self::Heal => overrides.heal_model.as_deref(),
        }
        .map(str::trim)
        .filter(|value| !value.is_empty())
    }

    /// Configured model override for this phase, if any.
    /// Delegates to `global_override` for backward compatibility.
    pub fn override_model(self, overrides: &ModelOverrides) -> Option<&str> {
        self.global_override(overrides)
    }
}

/// Models that served each pipeline phase.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PlatformUsed {
    /// Provider used for SEE.
    pub see: String,
    /// Provider used for PREDICT.
    pub predict: String,
    /// Provider used for HEAL.
    pub heal: String,
}

/// Milliseconds spent in each pipeline phase.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PhaseDuration {
    /// SEE duration.
    pub see: u64,
    /// PREDICT duration.
    pub predict: u64,
    /// HEAL duration.
    pub heal: u64,
}

/// Full SEE -> PREDICT -> HEAL output returned to the GUI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipelineOutput {
    /// Anomaly extraction result.
    pub anomaly_summary: String,
    /// Root-cause and remediation plan.
    pub remediation_plan: String,
    /// Raw executable remediation blocks.
    pub executable_fix: String,
    /// Providers that served each phase.
    pub platform_used: PlatformUsed,
    /// Phase durations.
    pub duration_ms: PhaseDuration,
}

/// Provider and key availability surfaced to the GUI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformSelection {
    /// Whether Groq is enabled.
    pub groq_enabled: bool,
    /// Whether Cerebras is enabled.
    pub cerebras_enabled: bool,
    /// Whether SambaNova is enabled.
    pub sambanova_enabled: bool,
    /// Whether `GROQ_API_KEY` is present.
    pub groq_api_key_set: bool,
    /// Whether `CEREBRAS_API_KEY` is present.
    pub cerebras_api_key_set: bool,
    /// Whether `SAMBANOVA_API_KEY` is present.
    pub sambanova_api_key_set: bool,
}

/// Runtime provider key update request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderKeyRequest {
    /// Raw API key. It is accepted only in requests and is never returned by status APIs.
    pub api_key: String,
    /// Optional runtime enablement override.
    #[serde(default)]
    pub enabled: Option<bool>,
}

/// Safe provider status returned to the GUI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderKeyStatus {
    /// Provider key, such as `groq`, `cerebras`, or `sambanova`.
    pub provider: String,
    /// Provider display label.
    pub label: String,
    /// Whether this provider is enabled for fallback.
    pub enabled: bool,
    /// Whether a key is present.
    pub api_key_set: bool,
    /// Masked key fingerprint.
    pub masked_key: Option<String>,
    /// SEE phase model on this provider.
    pub see_model: String,
    /// PREDICT phase model on this provider.
    pub predict_model: String,
    /// HEAL phase model on this provider.
    pub heal_model: String,
}

/// Provider test request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderTestRequest {
    /// Phase to test. Defaults to SEE for fast validation.
    #[serde(default)]
    pub phase: Option<Phase>,
    /// Optional test prompt.
    #[serde(default)]
    pub prompt: Option<String>,
}

/// Provider test response.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProviderTestResponse {
    /// Provider key.
    pub provider: String,
    /// Provider display label.
    pub label: String,
    /// Tested phase.
    pub phase: Phase,
    /// Model used by the provider for the phase.
    pub model: String,
    /// Whether the test call succeeded.
    pub ok: bool,
    /// Latency in milliseconds.
    pub latency_ms: u64,
    /// Small bounded response preview.
    pub response_preview: String,
}

/// GUI-controlled phase model overrides.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct ModelOverrides {
    /// Optional global SEE model override (applies when no per-platform override matches).
    pub see_model: Option<String>,
    /// Optional global PREDICT model override.
    pub predict_model: Option<String>,
    /// Optional global HEAL model override.
    pub heal_model: Option<String>,
    /// Per-platform per-phase model overrides.
    /// Key format: `"<provider_lowercase>:<phase>"` e.g. `"groq:see"`, `"cerebras:predict"`.
    /// Takes priority over global overrides.
    #[serde(default)]
    pub platform_models: HashMap<String, String>,
}

impl ModelOverrides {
    /// Resolve the effective model for a specific platform and phase.
    /// Priority: per-platform override → global phase override → built-in default.
    pub fn effective_model(&self, provider: &str, phase: Phase) -> Option<String> {
        let key = format!("{}:{}", provider.to_ascii_lowercase(), phase.as_str());
        // Per-platform override takes priority
        if let Some(model) = self.platform_models.get(&key) {
            let trimmed = model.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
        // Fall back to global phase override
        phase.global_override(self).map(str::to_string)
    }
}

/// Per-platform model override request sent from the GUI.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformModelOverride {
    /// Provider key: `"groq"`, `"cerebras"`, or `"sambanova"`.
    pub provider: String,
    /// Phase key: `"see"`, `"predict"`, or `"heal"`.
    pub phase: String,
    /// Custom model name. Empty string clears the override.
    pub model: String,
}

/// Current GUI-facing inference configuration.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GuiConfig {
    /// Provider and key availability.
    pub platforms: PlatformSelection,
    /// Active Kubernetes platform key.
    pub active_kube_platform: String,
    /// Current model overrides.
    pub model_overrides: ModelOverrides,
}

/// Request to update the active Kubernetes platform.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformUpdateRequest {
    /// Active platform key.
    pub active: String,
}

/// Response after updating the active Kubernetes platform.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformUpdateResponse {
    /// Active platform key.
    pub active: String,
    /// Whether the platform-specific kubeconfig path or generic kubeconfig is set.
    pub kubeconfig_set: bool,
}

/// Pipeline run request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunRequest {
    /// Namespace to inspect.
    pub namespace: String,
    /// Optional raw logs for offline or uploaded-report execution.
    #[serde(default)]
    pub logs: Option<String>,
}

/// Accepted async run response.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RunAcceptedResponse {
    /// Durable in-memory job id.
    pub job_id: String,
    /// Current job state.
    pub status: JobState,
}

/// Job lifecycle state.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum JobState {
    /// Job is running.
    Running,
    /// Job completed with a pipeline output.
    Complete,
    /// Job failed with an error.
    Failed,
}

/// Async pipeline job status.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct JobStatus {
    /// Job id.
    pub job_id: String,
    /// Lifecycle state.
    pub status: JobState,
    /// Currently active phase, if any.
    pub current_phase: Option<String>,
    /// Currently active provider badge value.
    pub active_engine: Option<String>,
    /// Final pipeline result when complete.
    pub result: Option<PipelineOutput>,
    /// Failure detail when failed.
    pub error: Option<String>,
    /// Submission time.
    pub started_at: DateTime<Utc>,
    /// Last update time.
    pub updated_at: DateTime<Utc>,
}

impl JobStatus {
    /// Create a new running job status.
    pub fn running(job_id: String) -> Self {
        let now = Utc::now();
        Self {
            job_id,
            status: JobState::Running,
            current_phase: Some(Phase::See.as_str().to_string()),
            active_engine: None,
            result: None,
            error: None,
            started_at: now,
            updated_at: now,
        }
    }
}

/// Last successful engine for a phase.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct EnginePhaseStatus {
    /// Provider badge value.
    pub engine: Option<String>,
    /// Last latency in milliseconds.
    pub latency_ms: Option<u64>,
    /// Update timestamp.
    pub updated_at: Option<DateTime<Utc>>,
}

/// Engine status map returned to GUI badges.
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct EngineStatusMap {
    /// SEE provider status.
    pub see: EnginePhaseStatus,
    /// PREDICT provider status.
    pub predict: EnginePhaseStatus,
    /// HEAL provider status.
    pub heal: EnginePhaseStatus,
}
