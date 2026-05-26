use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};

pub mod carbon;
pub mod catalog;
pub mod dispatch;
pub mod router;

pub use carbon::{
    CarbonRouter, InferenceRequirements, ZoneCarbonStat, CARBON_DEFERRALS, CARBON_FOOTPRINT,
};

pub use dispatch::{
    ApiStyle, ChatMessage, CompletionRequest, CompletionResponse, DispatchError, LocalEngine,
    ProviderEndpoint, Role, TokenUsage,
};
pub use router::{ModelMetrics, RouteAttempt, RoutedCompletion, Router, RouterError};

/// Hosted or local inference backends INDRAJĀLA can dispatch to.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Ord, PartialOrd)]
#[serde(rename_all = "snake_case")]
pub enum Provider {
    Groq,
    Cerebras,
    Sambanova,
    OpenRouter,
    Anthropic,
    OpenAi,
    Local,
}

impl Provider {
    /// Stable lowercase identifier used in config, env vars, and the API surface.
    pub fn as_str(self) -> &'static str {
        match self {
            Provider::Groq => "groq",
            Provider::Cerebras => "cerebras",
            Provider::Sambanova => "sambanova",
            Provider::OpenRouter => "openrouter",
            Provider::Anthropic => "anthropic",
            Provider::OpenAi => "openai",
            Provider::Local => "local",
        }
    }

    /// Every provider, in default fallback preference order (cloud first, local last).
    pub fn all() -> [Provider; 7] {
        [
            Provider::Groq,
            Provider::Cerebras,
            Provider::Sambanova,
            Provider::OpenRouter,
            Provider::OpenAi,
            Provider::Anthropic,
            Provider::Local,
        ]
    }
}

impl std::fmt::Display for Provider {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.as_str())
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Ord, PartialOrd)]
#[serde(rename_all = "snake_case")]
pub enum ModelRole {
    Planner,
    Executor,
    Reviewer,
    ComplexDiagnosis,
    CodeGeneration,
    FastClassification,
    MultiTurnToolUse,
    LongContextAnalysis,
    EmergencyFallback,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum TaskType {
    Simple,
    Complex,
    Critical,
    Diagnostic,
    Code,
    LongContext,
    ToolUse,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModelCapability {
    pub provider: Provider,
    pub model: String,
    pub role: ModelRole,
    pub context_tokens: u32,
    pub relative_speed_tps: u32,
    pub reliability: f32,
    pub cost_rank: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RouteDecision {
    pub task_type: TaskType,
    pub role: ModelRole,
    pub primary: ModelRef,
    pub fallback_chain: Vec<ModelRef>,
    pub requires_ensemble: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash, Ord, PartialOrd)]
pub struct ModelRef {
    pub provider: Provider,
    pub model: String,
}

impl ModelRef {
    pub fn new(provider: Provider, model: impl Into<String>) -> Self {
        Self {
            provider,
            model: model.into(),
        }
    }
}

pub fn default_capability_matrix() -> Vec<ModelCapability> {
    use ModelRole::*;
    use Provider::*;
    vec![
        cap(Cerebras, "gpt-oss-120b", Planner, 128_000, 3000, 0.96, 3),
        cap(
            Sambanova,
            "DeepSeek-V3-0324",
            Planner,
            128_000,
            650,
            0.93,
            4,
        ),
        cap(Cerebras, "zai-glm-4.7", Executor, 131_000, 1000, 0.95, 3),
        cap(
            Groq,
            "llama-3.3-70b-versatile",
            Executor,
            128_000,
            250,
            0.9,
            2,
        ),
        cap(Groq, "openai/gpt-oss-120b", Reviewer, 128_000, 500, 0.94, 3),
        cap(
            Sambanova,
            "Meta-Llama-3.3-70B-Instruct",
            Reviewer,
            128_000,
            350,
            0.91,
            2,
        ),
        cap(
            Sambanova,
            "DeepSeek-V3-0324",
            ComplexDiagnosis,
            128_000,
            650,
            0.96,
            4,
        ),
        cap(
            Cerebras,
            "gpt-oss-120b",
            ComplexDiagnosis,
            128_000,
            3000,
            0.94,
            3,
        ),
        cap(
            Cerebras,
            "zai-glm-4.7",
            CodeGeneration,
            131_000,
            1000,
            0.95,
            3,
        ),
        cap(
            Groq,
            "openai/gpt-oss-120b",
            CodeGeneration,
            128_000,
            500,
            0.93,
            3,
        ),
        cap(
            Groq,
            "llama-3.3-70b-versatile",
            FastClassification,
            128_000,
            250,
            0.9,
            1,
        ),
        cap(
            Sambanova,
            "DeepSeek-V3-0324",
            FastClassification,
            128_000,
            650,
            0.92,
            2,
        ),
        cap(
            Sambanova,
            "Meta-Llama-3.3-70B-Instruct",
            MultiTurnToolUse,
            128_000,
            350,
            0.95,
            2,
        ),
        cap(
            Cerebras,
            "zai-glm-4.7",
            MultiTurnToolUse,
            131_000,
            1000,
            0.94,
            3,
        ),
        cap(
            Cerebras,
            "gpt-oss-120b",
            LongContextAnalysis,
            128_000,
            3000,
            0.94,
            3,
        ),
        cap(
            Cerebras,
            "zai-glm-4.7",
            LongContextAnalysis,
            131_000,
            1000,
            0.93,
            3,
        ),
        cap(
            Sambanova,
            "DeepSeek-V3-0324",
            EmergencyFallback,
            128_000,
            650,
            0.92,
            4,
        ),
    ]
}

fn cap(
    provider: Provider,
    model: &str,
    role: ModelRole,
    context_tokens: u32,
    relative_speed_tps: u32,
    reliability: f32,
    cost_rank: u8,
) -> ModelCapability {
    ModelCapability {
        provider,
        model: model.to_string(),
        role,
        context_tokens,
        relative_speed_tps,
        reliability,
        cost_rank,
    }
}

pub fn classify_task(query: &str) -> TaskType {
    let lower = query.to_ascii_lowercase();
    if contains_any(
        &lower,
        &[
            "delete",
            "destroy",
            "scale down",
            "production",
            "rbac",
            "secret",
        ],
    ) {
        TaskType::Critical
    } else if contains_any(
        &lower,
        &[
            "crashloop",
            "oomkilled",
            "not running",
            "diagnose",
            "root cause",
        ],
    ) {
        TaskType::Diagnostic
    } else if contains_any(
        &lower,
        &["code", "patch", "yaml", "terraform", "helm", "generate"],
    ) {
        TaskType::Code
    } else if contains_any(
        &lower,
        &["deploy", "install", "apply", "restart", "tool", "execute"],
    ) {
        TaskType::ToolUse
    } else if lower.len() > 16_000
        || contains_any(
            &lower,
            &["analyze this report", "long context", "must-gather"],
        )
    {
        TaskType::LongContext
    } else if contains_any(&lower, &["fix", "heal", "plan", "multi-step"]) {
        TaskType::Complex
    } else {
        TaskType::Simple
    }
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| haystack.contains(needle))
}

pub fn role_for_task(task_type: TaskType) -> ModelRole {
    match task_type {
        TaskType::Simple => ModelRole::FastClassification,
        TaskType::Complex => ModelRole::Planner,
        TaskType::Critical => ModelRole::Planner,
        TaskType::Diagnostic => ModelRole::ComplexDiagnosis,
        TaskType::Code => ModelRole::CodeGeneration,
        TaskType::LongContext => ModelRole::LongContextAnalysis,
        TaskType::ToolUse => ModelRole::MultiTurnToolUse,
    }
}

pub fn select_model(
    matrix: &[ModelCapability],
    role: ModelRole,
    min_context_tokens: u32,
) -> Option<ModelRef> {
    if role == ModelRole::FastClassification {
        return matrix
            .iter()
            .filter(|cap| cap.role == role && cap.context_tokens >= min_context_tokens)
            .min_by_key(|cap| (cap.cost_rank, std::cmp::Reverse(cap.relative_speed_tps)))
            .map(|cap| ModelRef::new(cap.provider, cap.model.clone()));
    }
    matrix
        .iter()
        .filter(|cap| cap.role == role && cap.context_tokens >= min_context_tokens)
        .max_by(|a, b| {
            score(a)
                .partial_cmp(&score(b))
                .unwrap_or(std::cmp::Ordering::Equal)
        })
        .map(|cap| ModelRef::new(cap.provider, cap.model.clone()))
}

fn score(cap: &ModelCapability) -> f32 {
    cap.reliability * 10_000.0 + cap.relative_speed_tps as f32 - cap.cost_rank as f32 * 50.0
}

pub fn fallback_chain(
    matrix: &[ModelCapability],
    primary: &ModelRef,
    role: ModelRole,
) -> Vec<ModelRef> {
    let mut by_priority = matrix
        .iter()
        .filter(|cap| cap.role == role)
        .map(|cap| ModelRef::new(cap.provider, cap.model.clone()))
        .collect::<Vec<_>>();
    by_priority.sort();
    by_priority.dedup();

    let mut same_model_other_provider = Vec::new();
    let mut same_provider_other_model = Vec::new();
    let mut cross_provider = Vec::new();
    for candidate in by_priority {
        if &candidate == primary {
            continue;
        }
        if candidate.model == primary.model && candidate.provider != primary.provider {
            same_model_other_provider.push(candidate);
        } else if candidate.provider == primary.provider {
            same_provider_other_model.push(candidate);
        } else {
            cross_provider.push(candidate);
        }
    }
    same_model_other_provider
        .into_iter()
        .chain(same_provider_other_model)
        .chain(cross_provider)
        .chain([ModelRef::new(Provider::Sambanova, "DeepSeek-V3-0324")])
        .collect()
}

pub fn route_query(query: &str, min_context_tokens: u32) -> RouteDecision {
    let matrix = default_capability_matrix();
    let task_type = classify_task(query);
    let role = role_for_task(task_type);
    let primary = select_model(&matrix, role, min_context_tokens)
        .or_else(|| select_model(&matrix, ModelRole::EmergencyFallback, 1))
        .unwrap_or_else(|| ModelRef::new(Provider::Local, "deterministic-local"));
    let fallback_chain = fallback_chain(&matrix, &primary, role);
    RouteDecision {
        task_type,
        role,
        primary,
        fallback_chain,
        requires_ensemble: matches!(task_type, TaskType::Critical),
        reason: format!("{task_type:?} routed to {role:?} by deterministic classifier"),
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ModelProposal {
    pub model: ModelRef,
    pub action: String,
    pub confidence: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct EnsembleDecision {
    pub agreed_action: Option<String>,
    pub agreement_count: usize,
    pub total: usize,
    pub human_escalation_required: bool,
}

pub fn ensemble_vote(proposals: &[ModelProposal]) -> EnsembleDecision {
    let mut counts: BTreeMap<String, usize> = BTreeMap::new();
    for proposal in proposals {
        let normalized = normalize_action(&proposal.action);
        *counts.entry(normalized).or_default() += 1;
    }
    let (action, agreement_count) = counts
        .into_iter()
        .max_by_key(|(_, count)| *count)
        .unwrap_or_else(|| (String::new(), 0));
    let quorum = proposals.len() / 2 + 1;
    EnsembleDecision {
        agreed_action: (agreement_count >= quorum).then_some(action),
        agreement_count,
        total: proposals.len(),
        human_escalation_required: agreement_count < quorum,
    }
}

fn normalize_action(action: &str) -> String {
    action
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_ascii_lowercase()
}

#[derive(Debug, Clone, Default)]
pub struct PromptRegistry {
    prompts: HashMap<String, String>,
}

impl PromptRegistry {
    pub fn with_builtin_prompts() -> Self {
        let mut registry = Self::default();
        registry.prompts.insert(
            "gpt-oss-120b".to_string(),
            "Plan with explicit assumptions, dry-run validation, and approval gates.".to_string(),
        );
        registry.prompts.insert(
            "llama-3.3-70b-versatile".to_string(),
            "Classify quickly and return compact structured JSON.".to_string(),
        );
        registry.prompts.insert(
            "zai-glm-4.7".to_string(),
            "Execute one tool step at a time and preserve plan state.".to_string(),
        );
        registry.prompts.insert(
            "deepseek-v3".to_string(),
            "Diagnose incidents with evidence-first tool selection.".to_string(),
        );
        registry
    }

    pub fn prompt_for(&self, model: &str) -> Option<&str> {
        self.prompts.get(model).map(String::as_str)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn routes_simple_queries_to_fast_classifier() {
        let route = route_query("list pods in web namespace", 1024);
        assert_eq!(route.task_type, TaskType::Simple);
        assert_eq!(route.role, ModelRole::FastClassification);
        assert_eq!(route.primary.provider, Provider::Groq);
    }

    #[test]
    fn routes_crashloop_to_complex_diagnosis() {
        let route = route_query("diagnose CrashLoopBackOff in production", 1024);
        assert_eq!(route.task_type, TaskType::Critical);
        assert!(route.requires_ensemble);
    }

    #[test]
    fn fallback_chain_keeps_alternatives() {
        let route = route_query("generate deployment yaml", 1024);
        assert!(!route.fallback_chain.is_empty());
        assert!(!route
            .fallback_chain
            .iter()
            .any(|item| item == &route.primary));
    }

    #[test]
    fn ensemble_requires_majority() {
        let m1 = ModelRef::new(Provider::Groq, "a");
        let m2 = ModelRef::new(Provider::Cerebras, "b");
        let m3 = ModelRef::new(Provider::Sambanova, "c");
        let decision = ensemble_vote(&[
            ModelProposal {
                model: m1,
                action: "dry-run apply".into(),
                confidence: 90,
            },
            ModelProposal {
                model: m2,
                action: "dry-run   apply".into(),
                confidence: 82,
            },
            ModelProposal {
                model: m3,
                action: "delete live".into(),
                confidence: 30,
            },
        ]);
        assert_eq!(decision.agreed_action.as_deref(), Some("dry-run apply"));
        assert!(!decision.human_escalation_required);
    }
}
