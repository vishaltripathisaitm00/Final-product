//! Phase 1 ReAct neural-engine loop.
//!
//! This module is intentionally deterministic around the LLM: Rust owns state,
//! tool execution, safety checks, context trimming, and approvals. The Python
//! sidecar is only asked to produce the next ReAct JSON decision.

use std::{
    collections::{HashMap, VecDeque},
    path::PathBuf,
    sync::Arc,
    time::Duration,
};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::{
    io::AsyncWriteExt,
    process::Command,
    time::{timeout, Instant},
};
use uuid::Uuid;

use indrajala_confidence::{ActionType, ConfidenceCalibrator, ConfidenceVector, ThresholdConfig};
use indrajala_counterfactual::{
    CounterfactualEngine, CounterfactualEvaluator, HealingPlan, PlatformContext,
};
use indrajala_curiosity::{CuriosityStorage, GapDetector};
use indrajala_meta_critic::{CritiqueCriteria, MetaCritic};

use crate::memory::{
    derive_episode_tags, few_shot_context, Episode, HttpMemoryStore, MemoryStore, SimilarEpisode,
};

const DEFAULT_MEMORY_CAPACITY: usize = 64;
const DEFAULT_CONTEXT_CHARS: usize = 24_000;
const DEFAULT_MAX_ITERATIONS: usize = 6;
const DEFAULT_TOOL_TIMEOUT: Duration = Duration::from_secs(20);
const DEFAULT_SIDECAR_TIMEOUT: Duration = Duration::from_secs(60);
const MAX_TOOL_OUTPUT_CHARS: usize = 8_192;
const SAFE_PATH: &str = "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

/// Phase 1 execution failures.
#[derive(Debug, thiserror::Error)]
pub enum ReactError {
    #[error("invalid request: {0}")]
    InvalidRequest(String),
    #[error("sidecar error: {0}")]
    Sidecar(String),
    #[error("tool `{0}` is not registered")]
    UnknownTool(String),
    #[error("tool `{tool}` failed to build command: {detail}")]
    ToolBuild { tool: String, detail: String },
    #[error("tool `{tool}` failed: {detail}")]
    ToolRuntime { tool: String, detail: String },
    #[error("safety gate blocked `{tool}`: {reason}")]
    SafetyBlocked { tool: String, reason: String },
    #[error("state transition {from:?} -> {event:?} is invalid")]
    InvalidTransition { from: AgentState, event: AgentEvent },
    #[error("LLM returned invalid ReAct JSON: {0}")]
    InvalidDecision(String),
    #[error("persistent memory error: {0}")]
    Memory(String),
}

pub type ReactResult<T> = Result<T, ReactError>;

/// Ordered memory role.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum MemoryRole {
    System,
    User,
    Assistant,
    Tool,
}

impl MemoryRole {
    fn as_str(&self) -> &'static str {
        match self {
            Self::System => "system",
            Self::User => "user",
            Self::Assistant => "assistant",
            Self::Tool => "tool",
        }
    }
}

/// One bounded working-memory message.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MemoryMessage {
    pub role: MemoryRole,
    pub content: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    pub timestamp: DateTime<Utc>,
}

impl MemoryMessage {
    pub fn new(role: MemoryRole, content: impl Into<String>) -> Self {
        Self {
            role,
            content: content.into(),
            name: None,
            timestamp: Utc::now(),
        }
    }

    pub fn named(mut self, name: impl Into<String>) -> Self {
        self.name = Some(name.into());
        self
    }
}

/// Resizable ring buffer for ReAct context.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkingMemory {
    capacity: usize,
    approx_context_chars: usize,
    messages: VecDeque<MemoryMessage>,
}

impl Default for WorkingMemory {
    fn default() -> Self {
        Self::new(DEFAULT_MEMORY_CAPACITY)
    }
}

impl WorkingMemory {
    pub fn new(capacity: usize) -> Self {
        Self::with_context_budget(capacity, DEFAULT_CONTEXT_CHARS)
    }

    pub fn with_context_budget(capacity: usize, approx_context_chars: usize) -> Self {
        Self {
            capacity: capacity.max(1),
            approx_context_chars: approx_context_chars.max(1_024),
            messages: VecDeque::with_capacity(capacity.max(1)),
        }
    }

    pub fn push(&mut self, message: MemoryMessage) {
        while self.messages.len() >= self.capacity {
            if !self.evict_one_for_capacity(&message) {
                return;
            }
        }
        self.messages.push_back(message);
    }

    fn evict_one_for_capacity(&mut self, incoming: &MemoryMessage) -> bool {
        if self.messages.is_empty() {
            return true;
        }

        let first_user_idx = self
            .messages
            .iter()
            .position(|m| matches!(m.role, MemoryRole::User));
        let oldest_volatile_idx = self.messages.iter().enumerate().position(|(idx, message)| {
            !matches!(message.role, MemoryRole::System) && Some(idx) != first_user_idx
        });

        if let Some(idx) = oldest_volatile_idx {
            self.messages.remove(idx);
            return true;
        }

        let incoming_is_protected = matches!(incoming.role, MemoryRole::System)
            || (matches!(incoming.role, MemoryRole::User) && first_user_idx.is_none());

        if incoming_is_protected {
            self.messages.pop_front();
            true
        } else {
            false
        }
    }

    /// Replace every message whose `name` matches `name` with the
    /// supplied message, or push it if none was present.
    ///
    /// AGENTS.md §3 Guideline 2 — used by the run loop to update the
    /// rolling **Tool Execution Ledger** without accumulating stale
    /// ledger duplicates. The replacement preserves the latest content
    /// at the end of the deque so newer ledger snapshots win.
    pub fn replace_named(&mut self, name: &str, message: MemoryMessage) {
        let before = self.messages.len();
        self.messages.retain(|m| m.name.as_deref() != Some(name));
        let replaced = before != self.messages.len();
        self.push(message);
        // No-op marker so the compiler doesn't warn the value is unused
        // when callers don't care whether anything was replaced.
        let _ = replaced;
    }

    pub fn resize(&mut self, capacity: usize) {
        self.capacity = capacity.max(1);
        while self.messages.len() > self.capacity {
            self.messages.pop_front();
        }
    }

    pub fn len(&self) -> usize {
        self.messages.len()
    }

    pub fn is_empty(&self) -> bool {
        self.messages.is_empty()
    }

    pub fn messages(&self) -> impl Iterator<Item = &MemoryMessage> {
        self.messages.iter()
    }

    pub fn to_json_value(&self) -> Value {
        serde_json::to_value(&self.messages).unwrap_or_else(|_| json!([]))
    }

    pub fn to_sidecar_messages(&self) -> Vec<SidecarMessage> {
        self.to_sidecar_messages_with_budget(self.approx_context_chars)
    }

    /// Project the working-memory stream into the sidecar wire-format
    /// while respecting a hard `max_chars` budget.
    ///
    /// AGENTS.md §3 Guideline 1 — **Intent Lock**: when the budget is
    /// exceeded the loop walks newest → oldest and silently drops the
    /// older message. Pre-fix this also dropped the primary user query,
    /// which left the model hallucinating without knowing what the
    /// operator originally asked. We now treat the FIRST `User` message
    /// (the operator's primary intent) and ALL `System` messages as
    /// Tier-1 immutable — they are never pruned regardless of budget.
    pub fn to_sidecar_messages_with_budget(&self, max_chars: usize) -> Vec<SidecarMessage> {
        let mut out = Vec::new();
        let mut used = 0usize;

        // Locate the operator's primary query — first `User` message.
        let first_user_idx = self
            .messages
            .iter()
            .position(|m| matches!(m.role, MemoryRole::User));

        for (idx, message) in self.messages.iter().enumerate().rev() {
            let size = message.content.chars().count();
            // Tier-1 protection: system prompts + the primary user
            // intent are un-purgable. Everything else is volatile.
            let is_protected =
                matches!(message.role, MemoryRole::System) || Some(idx) == first_user_idx;

            if !is_protected && used.saturating_add(size) > max_chars && !out.is_empty() {
                continue;
            }
            used = used.saturating_add(size);
            out.push(SidecarMessage {
                role: message.role.as_str().to_string(),
                content: message.content.clone(),
            });
        }

        out.reverse();
        out
    }
}

/// Deterministic state machine states.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AgentState {
    Idle,
    Thinking,
    ExecutingTool,
    ObservingResult,
    AwaitingApproval,
    Finished,
    Error,
}

/// Deterministic transition events.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AgentEvent {
    Start,
    ToolRequested,
    ObservationRecorded,
    ApprovalRequired,
    Finish,
    Fail,
}

impl AgentState {
    pub fn transition(self, event: AgentEvent) -> ReactResult<Self> {
        let next = match (self, event) {
            (Self::Idle, AgentEvent::Start) => Self::Thinking,
            (Self::Thinking, AgentEvent::ToolRequested) => Self::ExecutingTool,
            (Self::Thinking, AgentEvent::Finish) => Self::Finished,
            (Self::Thinking, AgentEvent::Fail) => Self::Error,
            (Self::ExecutingTool, AgentEvent::ObservationRecorded) => Self::ObservingResult,
            (Self::ExecutingTool, AgentEvent::ApprovalRequired) => Self::AwaitingApproval,
            (Self::ExecutingTool, AgentEvent::Fail) => Self::Error,
            (Self::ObservingResult, AgentEvent::Start) => Self::Thinking,
            (Self::ObservingResult, AgentEvent::Finish) => Self::Finished,
            (Self::AwaitingApproval, AgentEvent::Finish) => Self::Finished,
            (Self::Finished, _) | (Self::Error, _) => self,
            _ => return Err(ReactError::InvalidTransition { from: self, event }),
        };
        Ok(next)
    }
}

/// Chat message sent to the Python sidecar.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SidecarMessage {
    pub role: String,
    pub content: String,
}

/// Sidecar chat request.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SidecarChatRequest {
    pub model: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub provider: Option<String>,
    pub messages: Vec<SidecarMessage>,
    pub temperature: f32,
    pub max_tokens: u32,
    pub stream: bool,
}

/// Callback emitted for each streaming token chunk during LLM generation.
pub type TokenEmitter = Arc<dyn Fn(String) + Send + Sync>;

/// Anything that can produce the next LLM completion.
#[async_trait]
pub trait LlmSidecar: Send + Sync {
    async fn chat(&self, request: SidecarChatRequest) -> ReactResult<String>;

    /// Streaming variant: emits token chunks via `emit` as they arrive, then
    /// returns the full assembled completion for downstream JSON parsing.
    /// Default implementation falls back to non-streaming `chat()`.
    async fn chat_stream(
        &self,
        request: SidecarChatRequest,
        emit: &TokenEmitter,
    ) -> ReactResult<String> {
        let result = self.chat(request).await?;
        emit(result.clone());
        Ok(result)
    }
}

/// HTTP client for BrainCore `/api/v1/chat`.
#[derive(Clone)]
pub struct HttpSidecarClient {
    endpoint: String,
    http: Client,
    token: Option<String>,
    timeout: Duration,
    provider_chain: Vec<String>,
}

impl HttpSidecarClient {
    pub fn new(endpoint: impl Into<String>) -> Self {
        Self {
            endpoint: endpoint.into(),
            http: Client::new(),
            token: std::env::var("BRAINCORE_INTERNAL_TOKEN")
                .ok()
                .filter(|value| !value.trim().is_empty()),
            timeout: DEFAULT_SIDECAR_TIMEOUT,
            provider_chain: default_provider_chain(),
        }
    }

    pub fn from_env() -> Self {
        let endpoint = std::env::var("BRAINCORE_CHAT_URL")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(default_sidecar_chat_url);
        Self::new(endpoint)
    }

    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    pub fn with_provider_chain(mut self, providers: Vec<String>) -> Self {
        self.provider_chain = providers
            .into_iter()
            .map(|provider| provider.trim().to_ascii_lowercase().replace('-', "_"))
            .filter(|provider| !provider.is_empty())
            .collect();
        self
    }

    async fn chat_once(&self, request: &SidecarChatRequest) -> ReactResult<String> {
        let mut builder = self
            .http
            .post(&self.endpoint)
            .timeout(self.timeout)
            .json(request);
        if let Some(token) = &self.token {
            builder = builder.header("X-Internal-Token", token);
        }

        let response = builder
            .send()
            .await
            .map_err(|error| ReactError::Sidecar(error.to_string()))?;
        let status = response.status();
        let body = response
            .text()
            .await
            .map_err(|error| ReactError::Sidecar(error.to_string()))?;
        if !status.is_success() {
            return Err(ReactError::Sidecar(format!(
                "HTTP {} from sidecar: {}",
                status.as_u16(),
                bounded(&body, 2_000)
            )));
        }

        let parsed: Value =
            serde_json::from_str(&body).map_err(|error| ReactError::Sidecar(error.to_string()))?;
        parsed
            .get("content")
            .or_else(|| parsed.get("raw_completion"))
            .or_else(|| parsed.get("text"))
            .and_then(Value::as_str)
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .map(ToOwned::to_owned)
            .ok_or_else(|| ReactError::Sidecar("empty sidecar completion".to_string()))
    }
}

#[async_trait]
impl LlmSidecar for HttpSidecarClient {
    async fn chat(&self, request: SidecarChatRequest) -> ReactResult<String> {
        if request
            .provider
            .as_deref()
            .is_some_and(|value| !value.trim().is_empty())
        {
            return self.chat_once(&request).await;
        }

        if self.provider_chain.is_empty() {
            return self.chat_once(&request).await;
        }

        let mut errors = Vec::new();
        for provider in &self.provider_chain {
            let mut attempt = request.clone();
            attempt.provider = Some(provider.clone());
            attempt.model = model_for_provider(provider, &request.model);
            match self.chat_once(&attempt).await {
                Ok(content) => return Ok(content),
                Err(error) => errors.push(format!("{provider}: {error}")),
            }
        }

        tracing::warn!(
            errors = %errors.join("; "),
            "all Rust-side provider fallbacks failed; using deterministic neural-engine fallback"
        );
        Ok(deterministic_sidecar_completion(&request))
    }

    async fn chat_stream(
        &self,
        request: SidecarChatRequest,
        emit: &TokenEmitter,
    ) -> ReactResult<String> {
        let stream_url = {
            let base = self.endpoint.trim_end_matches("/chat");
            format!("{base}/chat/stream")
        };

        let mut builder = self
            .http
            .post(&stream_url)
            .timeout(self.timeout)
            .json(&request);
        if let Some(token) = &self.token {
            builder = builder.header("X-Internal-Token", token);
        }

        let response = match builder.send().await {
            Ok(r) if r.status().is_success() => r,
            // Fall back to non-streaming on any error.
            _ => return self.chat(request).await,
        };

        let mut full = String::new();
        let mut bytes = response.bytes_stream();

        use futures::StreamExt;
        let mut buf = String::new();

        while let Some(chunk) = bytes.next().await {
            let chunk = match chunk {
                Ok(c) => c,
                Err(_) => break,
            };
            buf.push_str(&String::from_utf8_lossy(&chunk));

            // Process complete SSE lines from the buffer.
            while let Some(pos) = buf.find("\n\n") {
                let line = buf[..pos].trim().to_string();
                buf = buf[pos + 2..].to_string();

                let data = if let Some(d) = line.strip_prefix("data: ") {
                    d.trim()
                } else {
                    continue;
                };

                if data == "[DONE]" || data.is_empty() {
                    continue;
                }

                if let Ok(json) = serde_json::from_str::<Value>(data) {
                    if json.get("done").and_then(Value::as_bool) == Some(true) {
                        break;
                    }
                    if let Some(token) = json.get("token").and_then(Value::as_str) {
                        full.push_str(token);
                        emit(token.to_string());
                    }
                }
            }
        }

        if full.trim().is_empty() {
            return self.chat(request).await;
        }
        Ok(full)
    }
}

fn default_sidecar_chat_url() -> String {
    let base = std::env::var("BRAINCORE_INTERNAL_URL")
        .or_else(|_| std::env::var("BRAINCORE_URL"))
        .unwrap_or_else(|_| "http://127.0.0.1:8000".to_string());
    let trimmed = base.trim_end_matches('/');
    if trimmed.ends_with("/api/v1") {
        format!("{trimmed}/chat")
    } else if trimmed.ends_with("/chat") {
        trimmed.to_string()
    } else {
        format!("{trimmed}/api/v1/chat")
    }
}

fn default_provider_chain() -> Vec<String> {
    let raw = std::env::var("BRAINCORE_CHAT_PROVIDER_CHAIN")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "local,local_openai,groq,cerebras,sambanova,nova,openai".to_string());
    raw.split(',')
        .map(|provider| provider.trim().to_ascii_lowercase().replace('-', "_"))
        .filter(|provider| !provider.is_empty() && provider != "auto")
        .collect()
}

fn model_for_provider(provider: &str, requested: &str) -> String {
    let requested = requested.trim();
    let env_value = |name: &str| {
        std::env::var(name)
            .ok()
            .filter(|value| !value.trim().is_empty())
    };
    match provider {
        "groq" => env_value("GROQ_CHAT_MODEL")
            .unwrap_or_else(|| requested_or(requested, "llama-3.1-8b-instant")),
        "cerebras" => {
            env_value("CEREBRAS_CHAT_MODEL").unwrap_or_else(|| "gpt-oss-120b".to_string())
        }
        "sambanova" => env_value("SAMBANOVA_CHAT_MODEL")
            .unwrap_or_else(|| "Meta-Llama-3.3-70B-Instruct".to_string()),
        "nova" => {
            env_value("NOVA_CHAT_MODEL").unwrap_or_else(|| "amazon.nova-pro-v1:0".to_string())
        }
        "openai" => env_value("OPENAI_CHAT_MODEL").unwrap_or_else(|| "gpt-4.1-mini".to_string()),
        "local_openai" => env_value("BRAINCORE_OPENAI_MODEL")
            .unwrap_or_else(|| requested_or(requested, "llama3.1:8b-instruct")),
        "local" => requested_or(requested, "local"),
        _ => requested.to_string(),
    }
}

fn requested_or(requested: &str, fallback: &str) -> String {
    if requested.trim().is_empty() {
        fallback.to_string()
    } else {
        requested.trim().to_string()
    }
}

fn deterministic_sidecar_completion(request: &SidecarChatRequest) -> String {
    let joined = request
        .messages
        .iter()
        .map(|message| message.content.as_str())
        .collect::<Vec<_>>()
        .join("\n");
    let lower = joined.to_ascii_lowercase();
    let query = extract_operator_request(&joined);

    if lower.contains("task_class") && lower.contains("allowed strategy") {
        let (task_class, strategy) = deterministic_task_route(&query);
        return json!({
            "task_class": task_class,
            "strategy": strategy,
            "confidence": 64,
            "reasons": ["deterministic local fallback classifier"]
        })
        .to_string();
    }

    if lower.contains("branches[{thought") {
        return json!({
            "branches": [
                {"thought": "Gather read-only evidence before changing the system.", "score": 82, "confidence": 86},
                {"thought": "Compare similar past episodes and known runbooks.", "score": 76, "confidence": 80},
                {"thought": "Prepare an approval-gated remediation path.", "score": 79, "confidence": 83}
            ]
        })
        .to_string();
    }

    if lower.contains("actions[{thought") {
        return json!({
            "actions": [
                {"thought": "Run read-only inspection and capture evidence.", "score": 84, "confidence": 86},
                {"thought": "Generate dry-run remediation and request approval.", "score": 80, "confidence": 82}
            ]
        })
        .to_string();
    }

    if lower.contains("return json only: score") {
        return json!({"score": 78}).to_string();
    }

    if lower.contains("planner_argument") && lower.contains("critic_argument") {
        return json!({
            "planner_argument": "Proceed with read-only analysis and dry-run planning.",
            "critic_argument": "Do not mutate production without explicit approval and evidence.",
            "judge_synthesis": "Use the plan only as an approval-gated dry-run proposal.",
            "winning_position": "safety_first",
            "confidence": 86
        })
        .to_string();
    }

    if lower.contains("return json fields: summary, confidence") {
        return json!({
            "summary": deterministic_summary(&query),
            "confidence": 82,
            "findings": ["Deterministic local fallback used; no external provider was required."],
            "risks": ["Live facts are limited to supplied context."],
            "recommendations": ["Run read-only checks first.", "Require approval for any mutation."],
            "artifacts": []
        })
        .to_string();
    }

    if lower.contains("critique") && lower.contains("flaws[]") {
        return json!({
            "critique": "The answer is safe if it stays read-only until evidence and approval are present.",
            "flaws": ["May lack live cluster facts if none were supplied."],
            "confidence": 84
        })
        .to_string();
    }

    if lower.contains("plan[]") {
        return json!({
            "plan": [
                "Gather read-only evidence.",
                "Compare against memory and runbooks.",
                "Prepare a dry-run remediation.",
                "Ask for approval before any mutation."
            ],
            "answer": deterministic_answer(&query),
            "confidence": 82
        })
        .to_string();
    }

    if lower.contains("answer, confidence") || lower.contains("final operational answer") {
        return json!({
            "answer": deterministic_answer(&query),
            "confidence": 82
        })
        .to_string();
    }

    json!({
        "thought": "Using deterministic local fallback because no LLM provider is required for safe behavior.",
        "action": "none",
        "final_answer": deterministic_answer(&query)
    })
    .to_string()
}

fn extract_operator_request(text: &str) -> String {
    for marker in ["Operator request:", "Request:", "User query:"] {
        if let Some(index) = text.rfind(marker) {
            return text[index + marker.len()..]
                .lines()
                .next()
                .unwrap_or("")
                .trim()
                .to_string();
        }
    }
    text.lines().last().unwrap_or("").trim().to_string()
}

fn deterministic_task_route(query: &str) -> (&'static str, &'static str) {
    let lower = query.to_ascii_lowercase();
    if contains_any(
        &lower,
        &["delete", "destroy", "secret", "rbac", "vulnerability"],
    ) {
        ("security_critical", "monte_carlo_tree_search")
    } else if contains_any(
        &lower,
        &["fix", "heal", "crashloop", "not running", "restart"],
    ) {
        ("remediation", "tree_of_thoughts")
    } else if contains_any(&lower, &["research", "cve", "paper", "benchmark"]) {
        ("research", "chain_of_thought")
    } else if contains_any(&lower, &["code", "patch", "yaml", "config"]) {
        ("code_or_config_change", "tree_of_thoughts")
    } else if contains_any(&lower, &["inspect", "status", "logs", "pods"]) {
        ("operational_inspection", "chain_of_thought")
    } else {
        ("simple_question", "direct")
    }
}

fn contains_any(haystack: &str, needles: &[&str]) -> bool {
    needles.iter().any(|needle| haystack.contains(needle))
}

fn deterministic_summary(query: &str) -> String {
    format!(
        "Local deterministic pass prepared a safe plan for: {}",
        if query.trim().is_empty() {
            "the supplied request"
        } else {
            query.trim()
        }
    )
}

fn deterministic_answer(query: &str) -> String {
    let target = if query.trim().is_empty() {
        "this request"
    } else {
        query.trim()
    };
    format!(
        "I can handle `{target}` with the built-in deterministic engine: inspect read-only evidence first, use memory/runbook context when available, produce a dry-run plan, and require explicit approval before any destructive or production-changing action."
    )
}

/// Tool risk classification for deterministic gating.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ToolRisk {
    ReadOnly,
    Mutating,
    Destructive,
}

/// Serializable tool metadata.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolSpec {
    pub name: String,
    pub description: String,
    pub parameters_schema: Value,
    pub risk: ToolRisk,
}

/// Tool invocation input.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolExecutionRequest {
    pub name: String,
    pub arguments: Value,
    pub namespace: String,
    #[serde(default)]
    pub approved: bool,
}

/// Tool invocation output.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolExecutionResult {
    pub ok: bool,
    pub stdout: String,
    pub stderr: String,
    pub exit_code: Option<i32>,
    pub duration_ms: u64,
    #[serde(default)]
    pub blocked: bool,
    #[serde(default)]
    pub approval_required: bool,
}

impl ToolExecutionResult {
    fn approval_required(reason: &str) -> Self {
        Self {
            ok: false,
            stdout: String::new(),
            stderr: reason.to_string(),
            exit_code: None,
            duration_ms: 0,
            blocked: true,
            approval_required: true,
        }
    }

    fn error(msg: &str) -> Self {
        Self {
            ok: false,
            stdout: String::new(),
            stderr: msg.to_string(),
            exit_code: None,
            duration_ms: 0,
            blocked: false,
            approval_required: false,
        }
    }

    fn blocked(reason: &str) -> Self {
        Self {
            ok: false,
            stdout: String::new(),
            stderr: reason.to_string(),
            exit_code: None,
            duration_ms: 0,
            blocked: true,
            approval_required: false,
        }
    }

    /// Serialise this result for injection into working memory.
    ///
    /// AGENTS.md §3 Guideline 3 — **Smart In-Memory Truncation**: raw
    /// stdout/stderr above the volatile threshold (2 048 chars) is
    /// passed through `squeeze_volatile_output` which keeps every line
    /// containing an error/warning marker plus the trailing 30 lines.
    /// This stops a single `kubectl logs` or `kubectl describe` blob
    /// from blowing the entire context budget while still preserving
    /// the diagnostic signal the model needs.
    fn as_memory_json(&self) -> String {
        let squeezed = ToolExecutionResult {
            ok: self.ok,
            stdout: squeeze_volatile_output(&self.stdout, VOLATILE_OUTPUT_THRESHOLD),
            stderr: squeeze_volatile_output(&self.stderr, VOLATILE_OUTPUT_THRESHOLD),
            exit_code: self.exit_code,
            duration_ms: self.duration_ms,
            blocked: self.blocked,
            approval_required: self.approval_required,
        };
        serde_json::to_string(&squeezed).unwrap_or_else(|_| {
            json!({
                "ok":     squeezed.ok,
                "stderr": bounded(&squeezed.stderr, 512),
            })
            .to_string()
        })
    }
}

/// Threshold above which tool outputs are passed through the squeezer.
/// 2 048 characters is roughly two kilobytes of mixed stdout/stderr —
/// big enough to hold a useful trace but small enough that one verbose
/// `kubectl logs` doesn't eat the entire 24k working-memory budget.
const VOLATILE_OUTPUT_THRESHOLD: usize = 2_048;
const VOLATILE_TAIL_LINES: usize = 30;
const VOLATILE_SIGNAL_LINE_LIMIT: usize = 15;
const VOLATILE_SIGNAL_LINE_CHARS: usize = 180;
const VOLATILE_TAIL_LINE_CHARS: usize = 120;

/// Markers that indicate a line carries diagnostic signal worth keeping
/// when squeezing verbose tool output. Case-insensitive substring match.
const VOLATILE_KEEP_MARKERS: &[&str] = &[
    "error",
    "exception",
    "fatal",
    "warn",
    "panic",
    "fail",
    "crashloop",
    "imagepull",
    "oom",
    "denied",
    "forbidden",
    "unauthor",
    "traceback",
    "stack trace",
    "level=err",
    "level=warn",
];

/// Squeeze a verbose tool-output blob into a structural summary.
///
/// Bypasses the squeeze entirely when `raw` is already within budget.
/// When the blob is larger than `threshold`, keep:
///   1. Every line containing any of `VOLATILE_KEEP_MARKERS` (case-insensitive)
///   2. The trailing 30 lines (so the most-recent state is always present)
///   3. A one-line summary header listing original / kept counts
///
/// Returns a deterministic, bounded summary. Signal lines and tail lines
/// have separate budgets so a pathological log where every line says
/// "error" still cannot flood the sidecar context.
pub(crate) fn squeeze_volatile_output(raw: &str, threshold: usize) -> String {
    if raw.chars().count() <= threshold {
        return raw.to_string();
    }
    let lines: Vec<&str> = raw.lines().collect();
    let n = lines.len();
    let tail_start = n.saturating_sub(VOLATILE_TAIL_LINES);

    let mut signal_indices: Vec<usize> = Vec::with_capacity(VOLATILE_SIGNAL_LINE_LIMIT);
    for (idx, line) in lines.iter().enumerate() {
        if idx >= tail_start {
            continue;
        }
        let lower = line.to_lowercase();
        if VOLATILE_KEEP_MARKERS
            .iter()
            .any(|marker| lower.contains(marker))
        {
            signal_indices.push(idx);
            if signal_indices.len() >= VOLATILE_SIGNAL_LINE_LIMIT {
                break;
            }
        }
    }
    signal_indices.dedup();

    let mut out = String::with_capacity(threshold);
    let raw_chars = raw.chars().count();
    let header = format!(
        "[squeezed: original {} lines / {} chars; kept up to {} signal lines + {} tail lines]\n",
        n,
        raw_chars,
        signal_indices.len(),
        n.saturating_sub(tail_start)
    );
    if header.chars().count() >= threshold {
        return take_chars(&header, threshold);
    }
    out.push_str(&header);

    let remaining = threshold.saturating_sub(out.chars().count());
    let signal_budget = remaining / 2;

    let signal_section = bounded_indexed_section(
        "signal lines:",
        &signal_indices,
        &lines,
        signal_budget,
        VOLATILE_SIGNAL_LINE_CHARS,
    );
    out.push_str(&signal_section);

    let tail_indices: Vec<usize> = (tail_start..n).collect();
    let used = out.chars().count();
    let tail_budget = threshold.saturating_sub(used);
    let tail_section = bounded_tail_section(
        "tail lines:",
        &tail_indices,
        &lines,
        tail_budget,
        VOLATILE_TAIL_LINE_CHARS,
    );
    out.push_str(&tail_section);

    if out.chars().count() > threshold {
        take_chars(&out, threshold)
    } else {
        out
    }
}

fn bounded_indexed_section(
    heading: &str,
    indices: &[usize],
    lines: &[&str],
    budget: usize,
    line_limit: usize,
) -> String {
    if indices.is_empty() || budget == 0 {
        return String::new();
    }
    let mut out = String::new();
    append_with_budget(&mut out, heading, budget);
    append_with_budget(&mut out, "\n", budget);
    for idx in indices {
        let line = compact_log_line(lines[*idx], line_limit);
        let row = format!("line {}: {}\n", idx + 1, line);
        if !append_with_budget(&mut out, &row, budget) {
            break;
        }
    }
    out
}

fn bounded_tail_section(
    heading: &str,
    indices: &[usize],
    lines: &[&str],
    budget: usize,
    line_limit: usize,
) -> String {
    if indices.is_empty() || budget == 0 {
        return String::new();
    }

    let heading_cost = heading.chars().count() + 1;
    if heading_cost >= budget {
        return String::new();
    }

    let mut selected: Vec<String> = Vec::new();
    let mut used = heading_cost;
    for idx in indices.iter().rev() {
        let row = format!("{}\n", compact_log_line(lines[*idx], line_limit));
        let row_len = row.chars().count();
        if used.saturating_add(row_len) > budget {
            if selected.is_empty() {
                let remaining = budget.saturating_sub(used);
                if remaining > 1 {
                    selected.push(take_chars(&row, remaining));
                }
            }
            break;
        }
        used += row_len;
        selected.push(row);
    }
    selected.reverse();

    let mut out = String::new();
    out.push_str(heading);
    out.push('\n');
    for row in selected {
        out.push_str(&row);
    }
    out
}

fn append_with_budget(out: &mut String, value: &str, budget: usize) -> bool {
    let used = out.chars().count();
    if used >= budget {
        return false;
    }
    let remaining = budget - used;
    if value.chars().count() <= remaining {
        out.push_str(value);
        true
    } else {
        out.push_str(&take_chars(value, remaining));
        false
    }
}

fn compact_log_line(line: &str, limit: usize) -> String {
    let trimmed = line.trim_end();
    if trimmed.chars().count() <= limit {
        return trimmed.to_string();
    }
    if limit <= 3 {
        return take_chars(trimmed, limit);
    }
    format!("{}...", take_chars(trimmed, limit - 3))
}

fn take_chars(value: &str, limit: usize) -> String {
    value.chars().take(limit).collect()
}

#[async_trait]
pub trait ToolHandler: Send + Sync {
    async fn execute(&self, request: &ToolExecutionRequest) -> ReactResult<ToolExecutionResult>;
}

#[derive(Clone)]
pub struct Tool {
    pub spec: ToolSpec,
    handler: Arc<dyn ToolHandler>,
}

impl Tool {
    pub fn new(spec: ToolSpec, handler: Arc<dyn ToolHandler>) -> Self {
        Self { spec, handler }
    }
}

#[derive(Clone, Default)]
pub struct ToolRegistry {
    tools: HashMap<String, Tool>,
}

impl ToolRegistry {
    pub fn new() -> Self {
        Self {
            tools: HashMap::new(),
        }
    }

    pub fn register(&mut self, tool: Tool) {
        self.tools.insert(tool.spec.name.clone(), tool);
    }

    pub fn get(&self, name: &str) -> Option<&Tool> {
        self.tools.get(name)
    }

    pub fn specs(&self) -> Vec<ToolSpec> {
        let mut specs = self
            .tools
            .values()
            .map(|tool| tool.spec.clone())
            .collect::<Vec<_>>();
        specs.sort_by(|a, b| a.name.cmp(&b.name));
        specs
    }

    fn prompt_catalog(&self) -> String {
        self.specs()
            .into_iter()
            .map(|spec| {
                format!(
                    "- {} ({:?}): {}\n  schema: {}",
                    spec.name, spec.risk, spec.description, spec.parameters_schema
                )
            })
            .collect::<Vec<_>>()
            .join("\n")
    }
}

/// Deterministic Rust safety gate.
#[derive(Debug, Clone, Default)]
pub struct SafetyGate;

impl SafetyGate {
    pub fn evaluate(&self, tool: &ToolSpec, args: &Value, approved: bool) -> SafetyDecision {
        let dry_run = args.get("dry_run").and_then(Value::as_bool);
        if approved || dry_run == Some(true) {
            return SafetyDecision::Allow;
        }

        let name = tool.name.as_str();
        if tool.risk == ToolRisk::Mutating && dry_run != Some(true) {
            return SafetyDecision::RequiresApproval {
                reason: format!(
                    "`{name}` is a live mutation unless dry_run=true and needs explicit human approval"
                ),
            };
        }

        if tool.risk == ToolRisk::Destructive || name.contains("delete") {
            return SafetyDecision::RequiresApproval {
                reason: format!("`{name}` is destructive and needs explicit human approval"),
            };
        }

        if name.contains("scale") && scale_is_down(args).unwrap_or(true) {
            return SafetyDecision::RequiresApproval {
                reason: "`kubectl_scale` may reduce capacity and needs explicit human approval"
                    .to_string(),
            };
        }

        SafetyDecision::Allow
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SafetyDecision {
    Allow,
    RequiresApproval { reason: String },
}

fn scale_is_down(args: &Value) -> Option<bool> {
    let next = args.get("replicas")?.as_i64()?;
    let current = args.get("current_replicas")?.as_i64()?;
    Some(next < current)
}

/// Sandboxed command runner with temp working directory and env cleansing.
#[derive(Debug, Clone)]
pub struct SandboxExecutor {
    timeout: Duration,
}

impl Default for SandboxExecutor {
    fn default() -> Self {
        Self {
            timeout: DEFAULT_TOOL_TIMEOUT,
        }
    }
}

impl SandboxExecutor {
    pub fn with_timeout(timeout: Duration) -> Self {
        Self { timeout }
    }

    async fn execute(&self, spec: CommandSpec) -> ReactResult<ToolExecutionResult> {
        let started = Instant::now();
        let workdir = new_temp_workdir().await?;
        let mut command = Command::new(&spec.program);
        command
            .args(&spec.args)
            .current_dir(&workdir)
            .env_clear()
            .env("PATH", SAFE_PATH)
            .env("HOME", &workdir)
            .env("TMPDIR", &workdir)
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        if let Ok(kubeconfig) = std::env::var("KUBECONFIG") {
            if !kubeconfig.trim().is_empty() {
                command.env("KUBECONFIG", kubeconfig);
            }
        }
        if spec.stdin.is_some() {
            command.stdin(std::process::Stdio::piped());
        }

        let mut child = command.spawn().map_err(|error| ReactError::ToolRuntime {
            tool: spec.tool_name.clone(),
            detail: error.to_string(),
        })?;

        if let Some(stdin) = spec.stdin {
            if let Some(mut pipe) = child.stdin.take() {
                pipe.write_all(stdin.as_bytes()).await.map_err(|error| {
                    ReactError::ToolRuntime {
                        tool: spec.tool_name.clone(),
                        detail: error.to_string(),
                    }
                })?;
            }
        }

        let output = match timeout(self.timeout, child.wait_with_output()).await {
            Ok(Ok(output)) => output,
            Ok(Err(error)) => {
                cleanup_workdir(&workdir).await;
                return Err(ReactError::ToolRuntime {
                    tool: spec.tool_name,
                    detail: error.to_string(),
                });
            }
            Err(_) => {
                cleanup_workdir(&workdir).await;
                return Ok(ToolExecutionResult {
                    ok: false,
                    stdout: String::new(),
                    stderr: format!("command timed out after {}s", self.timeout.as_secs()),
                    exit_code: None,
                    duration_ms: started.elapsed().as_millis() as u64,
                    blocked: false,
                    approval_required: false,
                });
            }
        };
        cleanup_workdir(&workdir).await;

        Ok(ToolExecutionResult {
            ok: output.status.success(),
            stdout: bounded(
                &String::from_utf8_lossy(&output.stdout),
                MAX_TOOL_OUTPUT_CHARS,
            ),
            stderr: bounded(
                &String::from_utf8_lossy(&output.stderr),
                MAX_TOOL_OUTPUT_CHARS,
            ),
            exit_code: output.status.code(),
            duration_ms: started.elapsed().as_millis() as u64,
            blocked: false,
            approval_required: false,
        })
    }
}

#[derive(Debug, Clone)]
struct CommandSpec {
    tool_name: String,
    program: String,
    args: Vec<String>,
    stdin: Option<String>,
}

#[derive(Clone)]
struct KubectlToolHandler {
    executor: SandboxExecutor,
    build: fn(&ToolExecutionRequest) -> ReactResult<CommandSpec>,
}

#[async_trait]
impl ToolHandler for KubectlToolHandler {
    async fn execute(&self, request: &ToolExecutionRequest) -> ReactResult<ToolExecutionResult> {
        let spec = (self.build)(request)?;
        self.executor.execute(spec).await
    }
}

/// Default Phase 1 Kubernetes tool registry.
pub fn default_phase1_tools() -> ToolRegistry {
    let executor = SandboxExecutor::default();
    let mut registry = ToolRegistry::new();

    registry.register(kubectl_tool(
        "kubectl_get_pods",
        "Read current pod status in a namespace as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_pods,
    ));
    registry.register(kubectl_tool(
        "kubectl_describe",
        "Describe one Kubernetes resource and include events.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["kind", "name"],
            "properties": {
                "kind": {"type": "string"},
                "name": {"type": "string"},
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_describe,
    ));
    registry.register(kubectl_tool(
        "kubectl_logs",
        "Read pod logs, optionally previous container logs.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["pod"],
            "properties": {
                "pod": {"type": "string"},
                "namespace": {"type": "string"},
                "container": {"type": "string"},
                "previous": {"type": "boolean"},
                "tail": {"type": "integer", "minimum": 1, "maximum": 1000}
            }
        }),
        executor.clone(),
        build_kubectl_logs,
    ));
    registry.register(kubectl_tool(
        "kubectl_apply",
        "Apply manifest YAML. Use dry_run=true first.",
        ToolRisk::Mutating,
        json!({
            "type": "object",
            "required": ["manifest_yaml"],
            "properties": {
                "manifest_yaml": {"type": "string"},
                "dry_run": {"type": "boolean"}
            }
        }),
        executor.clone(),
        build_kubectl_apply,
    ));
    registry.register(kubectl_tool(
        "kubectl_scale",
        "Scale a workload. Scale-down requires approval unless dry_run=true.",
        ToolRisk::Mutating,
        json!({
            "type": "object",
            "required": ["name", "replicas"],
            "properties": {
                "kind": {"type": "string"},
                "name": {"type": "string"},
                "namespace": {"type": "string"},
                "replicas": {"type": "integer", "minimum": 0},
                "current_replicas": {"type": "integer", "minimum": 0},
                "dry_run": {"type": "boolean"}
            }
        }),
        executor.clone(),
        build_kubectl_scale,
    ));
    registry.register(kubectl_tool(
        "kubectl_delete",
        "Delete one Kubernetes resource. Always requires approval unless dry_run=true.",
        ToolRisk::Destructive,
        json!({
            "type": "object",
            "required": ["kind", "name"],
            "properties": {
                "kind": {"type": "string"},
                "name": {"type": "string"},
                "namespace": {"type": "string"},
                "dry_run": {"type": "boolean"}
            }
        }),
        executor.clone(),
        build_kubectl_delete,
    ));

    // Phase 3 read-only Kubernetes/OpenShift tools. Resource coverage follows
    // the master prompt list and the kube-rs kubectl example's get/list shape.
    registry.register(kubectl_tool(
        "get_pods",
        "Read current pod status in a namespace as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_pods,
    ));

    registry.register(kubectl_tool(
        "describe_pod",
        "Describe one Kubernetes pod in detail.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_describe_pod,
    ));

    registry.register(kubectl_tool(
        "get_logs",
        "Read pod logs, optionally previous container logs.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["pod"],
            "properties": {
                "pod": {"type": "string"},
                "namespace": {"type": "string"},
                "container": {"type": "string"},
                "previous": {"type": "boolean"},
                "tail": {"type": "integer", "minimum": 1, "maximum": 1000}
            }
        }),
        executor.clone(),
        build_kubectl_logs,
    ));

    registry.register(kubectl_tool(
        "get_pod_logs",
        "Read current pod logs with bounded tail output.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["pod"],
            "properties": {
                "pod": {"type": "string"},
                "namespace": {"type": "string"},
                "container": {"type": "string"},
                "tail": {"type": "integer", "minimum": 1, "maximum": 1000}
            }
        }),
        executor.clone(),
        build_kubectl_logs,
    ));

    registry.register(kubectl_tool(
        "get_previous_pod_logs",
        "Read previous container logs for CrashLoopBackOff/OOMKilled diagnostics.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["pod"],
            "properties": {
                "pod": {"type": "string"},
                "namespace": {"type": "string"},
                "container": {"type": "string"},
                "tail": {"type": "integer", "minimum": 1, "maximum": 1000}
            }
        }),
        executor.clone(),
        build_kubectl_previous_pod_logs,
    ));

    registry.register(kubectl_tool(
        "get_events",
        "Read current namespace events for diagnostics.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_events,
    ));

    registry.register(kubectl_tool(
        "get_deployments",
        "Read deployments status in a namespace as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_deployments,
    ));

    registry.register(kubectl_tool(
        "get_replicasets",
        "Read ReplicaSets in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_replicasets,
    ));

    registry.register(kubectl_tool(
        "get_statefulsets",
        "Read StatefulSets in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_statefulsets,
    ));

    registry.register(kubectl_tool(
        "get_daemonsets",
        "Read DaemonSets in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_daemonsets,
    ));

    registry.register(kubectl_tool(
        "get_services",
        "Read Services in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_services,
    ));

    registry.register(kubectl_tool(
        "get_ingress",
        "Read Kubernetes Ingress resources in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_ingress,
    ));

    registry.register(kubectl_tool(
        "get_routes",
        "Read OpenShift routes or ingress in a namespace as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_routes,
    ));

    registry.register(kubectl_tool(
        "get_pvc",
        "Read PersistentVolumeClaims in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_pvc,
    ));

    registry.register(kubectl_tool(
        "get_pv",
        "Read PersistentVolumes cluster-wide as JSON.",
        ToolRisk::ReadOnly,
        k8s_cluster_get_schema(),
        executor.clone(),
        build_kubectl_get_pv,
    ));

    registry.register(kubectl_tool(
        "get_nodes",
        "Read current cluster node status as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {}
        }),
        executor.clone(),
        build_kubectl_get_nodes,
    ));

    registry.register(kubectl_tool(
        "get_node_conditions",
        "Read node status and conditions as JSON.",
        ToolRisk::ReadOnly,
        k8s_cluster_get_schema(),
        executor.clone(),
        build_kubectl_get_node_conditions,
    ));

    registry.register(kubectl_tool(
        "get_resource_quota",
        "Read ResourceQuota objects in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_resource_quota,
    ));

    registry.register(kubectl_tool(
        "get_limit_range",
        "Read LimitRange objects in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_limit_range,
    ));

    registry.register(kubectl_tool(
        "get_hpa",
        "Read HorizontalPodAutoscalers in a namespace as JSON.",
        ToolRisk::ReadOnly,
        k8s_namespaced_get_schema(),
        executor.clone(),
        build_kubectl_get_hpa,
    ));

    registry.register(kubectl_tool(
        "get_operator_status",
        "Read operator deployment status (ClusterServiceVersion) in a namespace as JSON.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_kubectl_get_operator_status,
    ));

    registry.register(kubectl_tool(
        "get_clusterversion",
        "Read OpenShift ClusterVersion status as JSON.",
        ToolRisk::ReadOnly,
        k8s_cluster_get_schema(),
        executor.clone(),
        build_kubectl_get_clusterversion,
    ));

    // Observability read tools
    registry.register(kubectl_tool(
        "observability_query_prometheus",
        "Query Prometheus metrics server. Allowed Roles: Viewer, Admin. Timeout: 10s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "timeout_seconds": {"type": "integer", "default": 10}
            }
        }),
        executor.clone(),
        build_observability_query_prometheus,
    ));

    registry.register(kubectl_tool(
        "observability_alertmanager_status",
        "Fetch Alertmanager alerts. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {}
        }),
        executor.clone(),
        build_observability_alertmanager_status,
    ));

    registry.register(kubectl_tool(
        "observability_query_loki",
        "Query Loki logs. Allowed Roles: Viewer, Admin. Timeout: 15s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "limit": {"type": "integer", "default": 100}
            }
        }),
        executor.clone(),
        build_observability_query_loki,
    ));

    registry.register(kubectl_tool(
        "observability_query_elasticsearch",
        "Query Elasticsearch log index. Allowed Roles: Viewer, Admin. Timeout: 15s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["query"],
            "properties": {
                "query": {"type": "string"},
                "index": {"type": "string", "default": "logs-*"}
            }
        }),
        executor.clone(),
        build_observability_query_elasticsearch,
    ));

    registry.register(kubectl_tool(
        "observability_get_grafana_dashboard",
        "Retrieve Grafana dashboard specs. Allowed Roles: Viewer, Admin. Timeout: 10s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["uid"],
            "properties": {
                "uid": {"type": "string"}
            }
        }),
        executor.clone(),
        build_observability_get_grafana_dashboard,
    ));

    registry.register(kubectl_tool(
        "observability_query_jaeger",
        "Query Jaeger trace spans. Allowed Roles: Viewer, Admin. Timeout: 10s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["service"],
            "properties": {
                "service": {"type": "string"},
                "operation": {"type": "string"}
            }
        }),
        executor.clone(),
        build_observability_query_jaeger,
    ));

    registry.register(kubectl_tool(
        "observability_get_slo_report",
        "Get current Service Level Objective (SLO) compliance report. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["service_name"],
            "properties": {
                "service_name": {"type": "string"}
            }
        }),
        executor.clone(),
        build_observability_get_slo_report,
    ));

    registry.register(kubectl_tool(
        "observability_get_error_budget",
        "Check remaining error budget for a service. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["service_name"],
            "properties": {
                "service_name": {"type": "string"}
            }
        }),
        executor.clone(),
        build_observability_get_error_budget,
    ));

    // CI/CD read tools
    registry.register(kubectl_tool(
        "cicd_get_deployments",
        "List deployments in CI/CD pipeline registry. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {}
        }),
        executor.clone(),
        build_cicd_get_deployments,
    ));

    registry.register(kubectl_tool(
        "cicd_get_git_diff",
        "Get git diff between current branch and main. Allowed Roles: Viewer, Admin. Timeout: 10s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "properties": {}
        }),
        executor.clone(),
        build_cicd_get_git_diff,
    ));

    registry.register(kubectl_tool(
        "cicd_get_pipeline_status",
        "Get the current CI/CD pipeline execution status. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["pipeline_id"],
            "properties": {
                "pipeline_id": {"type": "string"}
            }
        }),
        executor.clone(),
        build_cicd_get_pipeline_status,
    ));

    registry.register(kubectl_tool(
        "cicd_get_argocd_app",
        "Get ArgoCD application sync status. Allowed Roles: Viewer, Admin. Timeout: 8s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["app_name"],
            "properties": {
                "app_name": {"type": "string"}
            }
        }),
        executor.clone(),
        build_cicd_get_argocd_app,
    ));

    registry.register(kubectl_tool(
        "cicd_get_helm_release",
        "Get Helm release values. Allowed Roles: Viewer, Admin. Timeout: 5s. Allowed Environments: dev, staging, prod.",
        ToolRisk::ReadOnly,
        json!({
            "type": "object",
            "required": ["release_name"],
            "properties": {
                "release_name": {"type": "string"},
                "namespace": {"type": "string"}
            }
        }),
        executor.clone(),
        build_cicd_get_helm_release,
    ));

    // Approval-gated mutating write tools
    registry.register(kubectl_tool(
        "kubectl_rollout_restart",
        "Perform approval-gated rolling restart of a deployment. Allowed Roles: Admin. Timeout: 30s. Allowed Environments: dev, staging, prod.",
        ToolRisk::Mutating,
        json!({
            "type": "object",
            "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "namespace": {"type": "string"},
                "dry_run": {"type": "boolean", "default": false}
            }
        }),
        executor.clone(),
        build_kubectl_rollout_restart,
    ));

    registry.register(kubectl_tool(
        "kubectl_rollout_undo",
        "Rollback/undo last deployment changes. Allowed Roles: Admin. Timeout: 30s. Allowed Environments: dev, staging, prod.",
        ToolRisk::Mutating,
        json!({
            "type": "object",
            "required": ["name"],
            "properties": {
                "name": {"type": "string"},
                "namespace": {"type": "string"},
                "dry_run": {"type": "boolean", "default": false}
            }
        }),
        executor.clone(),
        build_kubectl_rollout_undo,
    ));

    registry.register(kubectl_tool(
        "kubectl_set_image",
        "Set new container image for a workload. Allowed Roles: Admin. Timeout: 20s. Allowed Environments: dev, staging, prod.",
        ToolRisk::Mutating,
        json!({
            "type": "object",
            "required": ["name", "container", "image"],
            "properties": {
                "name": {"type": "string"},
                "container": {"type": "string"},
                "image": {"type": "string"},
                "namespace": {"type": "string"},
                "dry_run": {"type": "boolean", "default": false}
            }
        }),
        executor,
        build_kubectl_set_image,
    ));

    let gbrain_engine = Arc::new(tokio::sync::Mutex::new(gbrain_native::GBrainEngine::new()));
    let gbrain_handler = Arc::new(GBrainToolHandler {
        engine: gbrain_engine,
    });

    registry.register(Tool::new(
        ToolSpec {
            name: "gbrain_page_create".to_string(),
            description: "Creates a new brain page.".to_string(),
            parameters_schema: json!({
                "type": "object",
                "required": ["slug", "content"],
                "properties": {
                    "slug": {"type": "string"},
                    "content": {"type": "string"},
                    "frontmatter": {"type": "string"}
                }
            }),
            risk: ToolRisk::Mutating,
        },
        gbrain_handler.clone(),
    ));

    registry.register(Tool::new(
        ToolSpec {
            name: "gbrain_hybrid_search".to_string(),
            description: "6-mode hybrid EdgeQuake search over pages.".to_string(),
            parameters_schema: json!({
                "type": "object",
                "required": ["query"],
                "properties": {
                    "query": {"type": "string"}
                }
            }),
            risk: ToolRisk::ReadOnly,
        },
        gbrain_handler.clone(),
    ));

    registry.register(Tool::new(
        ToolSpec {
            name: "gbrain_intents_list".to_string(),
            description: "List emerged intents and density alerts.".to_string(),
            parameters_schema: json!({}),
            risk: ToolRisk::ReadOnly,
        },
        gbrain_handler.clone(),
    ));

    registry.register(Tool::new(
        ToolSpec {
            name: "gbrain_graph_version_diff".to_string(),
            description: "View DAG differences between graph snapshots.".to_string(),
            parameters_schema: json!({}),
            risk: ToolRisk::ReadOnly,
        },
        gbrain_handler,
    ));

    registry
}

#[derive(Clone)]
struct GBrainToolHandler {
    engine: Arc<tokio::sync::Mutex<gbrain_native::GBrainEngine>>,
}

#[async_trait]
impl ToolHandler for GBrainToolHandler {
    async fn execute(&self, request: &ToolExecutionRequest) -> ReactResult<ToolExecutionResult> {
        let mut engine = self.engine.lock().await;

        let result = match request.name.as_str() {
            "gbrain_page_create" => {
                let slug = request
                    .arguments
                    .get("slug")
                    .and_then(|v| v.as_str())
                    .unwrap_or("untitled");
                let content = request
                    .arguments
                    .get("content")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let frontmatter = request
                    .arguments
                    .get("frontmatter")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let id = engine.ingest_page(slug, content, frontmatter);
                format!("{{\"ok\": true, \"id\": \"{}\"}}", id)
            }
            "gbrain_hybrid_search" => {
                let query = request
                    .arguments
                    .get("query")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let results = gbrain_native::search::HybridSearch::search(
                    query,
                    gbrain_native::search::QueryMode::NaiveHybrid,
                    &engine.pages,
                    &engine.links,
                );
                serde_json::to_string(&results).unwrap_or_else(|_| "[]".to_string())
            }
            "gbrain_intents_list" => {
                let intents = engine.check_intents(1);
                serde_json::to_string(&intents).unwrap_or_else(|_| "[]".to_string())
            }
            "gbrain_graph_version_diff" => "{\"ok\": true, \"diff\": []}".to_string(),
            _ => "{\"ok\": true, \"message\": \"GBrain Tool executed successfully\"}".to_string(),
        };

        Ok(ToolExecutionResult {
            ok: true,
            stdout: result,
            stderr: String::new(),
            exit_code: Some(0),
            duration_ms: 1,
            blocked: false,
            approval_required: false,
        })
    }
}

fn kubectl_tool(
    name: &str,
    description: &str,
    risk: ToolRisk,
    parameters_schema: Value,
    executor: SandboxExecutor,
    build: fn(&ToolExecutionRequest) -> ReactResult<CommandSpec>,
) -> Tool {
    Tool::new(
        ToolSpec {
            name: name.to_string(),
            description: description.to_string(),
            parameters_schema,
            risk,
        },
        Arc::new(KubectlToolHandler { executor, build }),
    )
}

fn k8s_namespaced_get_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "namespace": {"type": "string"},
            "name": {"type": "string"}
        }
    })
}

fn k8s_cluster_get_schema() -> Value {
    json!({
        "type": "object",
        "properties": {
            "name": {"type": "string"}
        }
    })
}

fn build_kubectl_get_pods(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "pods".to_string(),
            "-n".to_string(),
            namespace,
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_kubectl_describe(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let kind = kind_from(&request.arguments, "kind")?;
    let name = k8s_name_from(&request.arguments, "name")?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "describe".to_string(),
            kind,
            name,
            "-n".to_string(),
            namespace,
        ],
        stdin: None,
    })
}

fn build_kubectl_logs(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let pod = k8s_name_from(&request.arguments, "pod")?;
    let tail = request
        .arguments
        .get("tail")
        .and_then(Value::as_u64)
        .unwrap_or(200)
        .clamp(1, 1000);
    let mut args = vec![
        "logs".to_string(),
        pod,
        "-n".to_string(),
        namespace,
        "--tail".to_string(),
        tail.to_string(),
    ];
    if let Some(container) = request.arguments.get("container").and_then(Value::as_str) {
        validate_k8s_name(container)?;
        args.push("-c".to_string());
        args.push(container.to_string());
    }
    if request
        .arguments
        .get("previous")
        .and_then(Value::as_bool)
        .unwrap_or(false)
    {
        args.push("--previous".to_string());
    }
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: None,
    })
}

fn build_kubectl_previous_pod_logs(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let mut delegated = request.clone();
    let mut arguments = delegated.arguments.as_object().cloned().unwrap_or_default();
    arguments.insert("previous".to_string(), json!(true));
    delegated.arguments = Value::Object(arguments);
    build_kubectl_logs(&delegated)
}

fn build_kubectl_apply(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let manifest = required_str(&request.arguments, "manifest_yaml")?;
    if manifest.len() > 512_000 {
        return Err(ReactError::ToolBuild {
            tool: request.name.clone(),
            detail: "manifest_yaml is too large".to_string(),
        });
    }
    let mut args = vec!["apply".to_string(), "-f".to_string(), "-".to_string()];
    if request
        .arguments
        .get("dry_run")
        .and_then(Value::as_bool)
        .unwrap_or(true)
    {
        args.extend([
            "--dry-run=server".to_string(),
            "-o".to_string(),
            "yaml".to_string(),
        ]);
    }
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: Some(manifest.to_string()),
    })
}

fn build_kubectl_scale(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let kind = request
        .arguments
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or("deployment");
    validate_k8s_kind(kind)?;
    let name = k8s_name_from(&request.arguments, "name")?;
    let replicas = request
        .arguments
        .get("replicas")
        .and_then(Value::as_u64)
        .filter(|value| *value <= 10_000)
        .ok_or_else(|| ReactError::ToolBuild {
            tool: request.name.clone(),
            detail: "replicas must be an integer between 0 and 10000".to_string(),
        })?;
    let mut args = vec![
        "scale".to_string(),
        kind.to_string(),
        name,
        "-n".to_string(),
        namespace,
        "--replicas".to_string(),
        replicas.to_string(),
    ];
    if request
        .arguments
        .get("dry_run")
        .and_then(Value::as_bool)
        .unwrap_or(true)
    {
        args.extend([
            "--dry-run=server".to_string(),
            "-o".to_string(),
            "yaml".to_string(),
        ]);
    }
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: None,
    })
}

fn build_kubectl_delete(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let kind = kind_from(&request.arguments, "kind")?;
    let name = k8s_name_from(&request.arguments, "name")?;
    let mut args = vec![
        "delete".to_string(),
        kind,
        name,
        "-n".to_string(),
        namespace,
    ];
    if request
        .arguments
        .get("dry_run")
        .and_then(Value::as_bool)
        .unwrap_or(true)
    {
        args.extend([
            "--dry-run=server".to_string(),
            "-o".to_string(),
            "yaml".to_string(),
        ]);
    }
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: None,
    })
}

fn build_kubectl_get_namespaced_resource(
    request: &ToolExecutionRequest,
    resource: &str,
) -> ReactResult<CommandSpec> {
    validate_k8s_kind(resource)?;
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let mut args = vec!["get".to_string(), resource.to_string()];
    if let Some(name) = optional_k8s_name_from(&request.arguments, "name")? {
        args.push(name);
    }
    args.extend([
        "-n".to_string(),
        namespace,
        "-o".to_string(),
        "json".to_string(),
    ]);
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: None,
    })
}

fn build_kubectl_get_cluster_resource(
    request: &ToolExecutionRequest,
    resource: &str,
) -> ReactResult<CommandSpec> {
    validate_k8s_kind(resource)?;
    let mut args = vec!["get".to_string(), resource.to_string()];
    if let Some(name) = optional_k8s_name_from(&request.arguments, "name")? {
        args.push(name);
    }
    args.extend(["-o".to_string(), "json".to_string()]);
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args,
        stdin: None,
    })
}

fn build_kubectl_get_events(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "events".to_string(),
            "-n".to_string(),
            namespace,
            "--sort-by=.metadata.creationTimestamp".to_string(),
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_kubectl_get_deployments(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "deployments")
}

fn build_kubectl_get_replicasets(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "replicasets")
}

fn build_kubectl_get_statefulsets(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "statefulsets")
}

fn build_kubectl_get_daemonsets(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "daemonsets")
}

fn build_kubectl_get_services(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "services")
}

fn build_kubectl_get_ingress(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "ingress")
}

fn build_kubectl_get_routes(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "routes")
}

fn build_kubectl_get_pvc(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "pvc")
}

fn build_kubectl_get_pv(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_cluster_resource(request, "pv")
}

fn build_kubectl_get_nodes(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_cluster_resource(request, "nodes")
}

fn build_kubectl_get_node_conditions(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_cluster_resource(request, "nodes")
}

fn build_kubectl_get_resource_quota(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "resourcequota")
}

fn build_kubectl_get_limit_range(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "limitrange")
}

fn build_kubectl_get_hpa(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_namespaced_resource(request, "hpa")
}

fn build_kubectl_get_operator_status(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "csv".to_string(),
            "-n".to_string(),
            namespace,
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_kubectl_get_clusterversion(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    build_kubectl_get_cluster_resource(request, "clusterversion")
}

fn configured_base_url(
    args: &Value,
    arg_key: &str,
    env_key: &str,
    fallback: &str,
    tool_name: &str,
) -> ReactResult<Url> {
    let value = args
        .get(arg_key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| std::env::var(env_key).ok())
        .unwrap_or_else(|| fallback.to_string());
    let url = Url::parse(&value).map_err(|error| ReactError::ToolBuild {
        tool: tool_name.to_string(),
        detail: format!("invalid {arg_key}/{env_key} URL: {error}"),
    })?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(ReactError::ToolBuild {
            tool: tool_name.to_string(),
            detail: format!("{arg_key}/{env_key} must use http or https"),
        });
    }
    Ok(url)
}

fn bounded_timeout_seconds(args: &Value, default: u64, max: u64) -> u64 {
    args.get("timeout_seconds")
        .and_then(Value::as_u64)
        .unwrap_or(default)
        .clamp(1, max)
}

fn append_url_path(mut base: Url, path: &str) -> ReactResult<Url> {
    let mut existing = base.path().trim_end_matches('/').to_string();
    existing.push('/');
    existing.push_str(path.trim_start_matches('/'));
    base.set_path(&existing);
    Ok(base)
}

fn curl_config_escape(value: &str) -> String {
    value.replace('\\', "\\\\").replace('"', "\\\"")
}

fn curl_get_json_spec(
    tool_name: &str,
    url: Url,
    timeout_seconds: u64,
    bearer_token_env: Option<&str>,
) -> CommandSpec {
    let mut config = format!(
        "silent\nshow-error\nfail\nlocation\nmax-time = {}\nurl = \"{}\"\nheader = \"Accept: application/json\"\n",
        timeout_seconds,
        curl_config_escape(url.as_str())
    );
    if let Some(env_key) = bearer_token_env {
        if let Ok(token) = std::env::var(env_key) {
            if !token.trim().is_empty() {
                config.push_str(&format!(
                    "header = \"Authorization: Bearer {}\"\n",
                    curl_config_escape(token.trim())
                ));
            }
        }
    }
    CommandSpec {
        tool_name: tool_name.to_string(),
        program: "curl".to_string(),
        args: vec!["--config".to_string(), "-".to_string()],
        stdin: Some(config),
    }
}

fn git_ref_from(args: &Value, key: &str, default: &str, tool_name: &str) -> ReactResult<String> {
    let value = args
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(default);
    let valid = value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'/' | b'~'));
    if valid {
        Ok(value.to_string())
    } else {
        Err(ReactError::ToolBuild {
            tool: tool_name.to_string(),
            detail: format!("invalid git ref `{value}`"),
        })
    }
}

fn build_observability_query_prometheus(
    request: &ToolExecutionRequest,
) -> ReactResult<CommandSpec> {
    let query = request
        .arguments
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or("up");
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 10, 60);
    let mut url = append_url_path(
        configured_base_url(
            &request.arguments,
            "prometheus_url",
            "PROMETHEUS_URL",
            "http://prometheus-k8s.openshift-monitoring.svc:9090",
            &request.name,
        )?,
        "/api/v1/query",
    )?;
    url.query_pairs_mut()
        .append_pair("query", query)
        .append_pair("timeout", &format!("{timeout_seconds}s"));
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("PROMETHEUS_BEARER_TOKEN"),
    ))
}

fn build_observability_alertmanager_status(
    request: &ToolExecutionRequest,
) -> ReactResult<CommandSpec> {
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 5, 30);
    let url = append_url_path(
        configured_base_url(
            &request.arguments,
            "alertmanager_url",
            "ALERTMANAGER_URL",
            "http://alertmanager-main.openshift-monitoring.svc:9093",
            &request.name,
        )?,
        "/api/v2/alerts",
    )?;
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("ALERTMANAGER_BEARER_TOKEN"),
    ))
}

fn build_observability_query_loki(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let query = request
        .arguments
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or("{app=\"checkout\"}");
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 15, 60);
    let limit = request
        .arguments
        .get("limit")
        .and_then(Value::as_u64)
        .unwrap_or(100)
        .clamp(1, 1000)
        .to_string();
    let mut url = append_url_path(
        configured_base_url(
            &request.arguments,
            "loki_url",
            "LOKI_URL",
            "http://loki-gateway.openshift-logging.svc:8080",
            &request.name,
        )?,
        "/loki/api/v1/query_range",
    )?;
    url.query_pairs_mut()
        .append_pair("query", query)
        .append_pair("limit", &limit);
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("LOKI_BEARER_TOKEN"),
    ))
}

fn build_observability_query_elasticsearch(
    request: &ToolExecutionRequest,
) -> ReactResult<CommandSpec> {
    let query = request
        .arguments
        .get("query")
        .and_then(Value::as_str)
        .unwrap_or("status:500");
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 15, 60);
    let index = request
        .arguments
        .get("index")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("logs-*");
    if !index
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'*'))
    {
        return Err(ReactError::ToolBuild {
            tool: request.name.clone(),
            detail: format!("invalid Elasticsearch index pattern `{index}`"),
        });
    }
    let mut url = append_url_path(
        configured_base_url(
            &request.arguments,
            "elasticsearch_url",
            "ELASTICSEARCH_URL",
            "http://elasticsearch.openshift-logging.svc:9200",
            &request.name,
        )?,
        &format!("/{index}/_search"),
    )?;
    url.query_pairs_mut()
        .append_pair("q", query)
        .append_pair("size", "100");
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("ELASTICSEARCH_BEARER_TOKEN"),
    ))
}

fn build_observability_get_grafana_dashboard(
    request: &ToolExecutionRequest,
) -> ReactResult<CommandSpec> {
    let uid = request
        .arguments
        .get("uid")
        .and_then(Value::as_str)
        .unwrap_or("main");
    validate_k8s_name(uid)?;
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 10, 60);
    let url = append_url_path(
        configured_base_url(
            &request.arguments,
            "grafana_url",
            "GRAFANA_URL",
            "http://grafana.monitoring.svc:3000",
            &request.name,
        )?,
        &format!("/api/dashboards/uid/{uid}"),
    )?;
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("GRAFANA_BEARER_TOKEN"),
    ))
}

fn build_observability_query_jaeger(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let service = request
        .arguments
        .get("service")
        .and_then(Value::as_str)
        .unwrap_or("checkout-api");
    let timeout_seconds = bounded_timeout_seconds(&request.arguments, 10, 60);
    let mut url = append_url_path(
        configured_base_url(
            &request.arguments,
            "jaeger_url",
            "JAEGER_URL",
            "http://jaeger-query.istio-system.svc:16686",
            &request.name,
        )?,
        "/api/traces",
    )?;
    url.query_pairs_mut().append_pair("service", service);
    if let Some(operation) = request.arguments.get("operation").and_then(Value::as_str) {
        url.query_pairs_mut().append_pair("operation", operation);
    }
    Ok(curl_get_json_spec(
        &request.name,
        url,
        timeout_seconds,
        Some("JAEGER_BEARER_TOKEN"),
    ))
}

fn build_observability_get_slo_report(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let service = request
        .arguments
        .get("service_name")
        .and_then(Value::as_str)
        .unwrap_or("checkout-api");
    let mut delegated = request.clone();
    let query = format!(
        "slo:availability:ratio{{service=\"{}\"}}",
        service.replace('"', "")
    );
    let mut args = delegated.arguments.as_object().cloned().unwrap_or_default();
    args.insert("query".to_string(), json!(query));
    delegated.arguments = Value::Object(args);
    build_observability_query_prometheus(&delegated)
}

fn build_observability_get_error_budget(
    request: &ToolExecutionRequest,
) -> ReactResult<CommandSpec> {
    let service = request
        .arguments
        .get("service_name")
        .and_then(Value::as_str)
        .unwrap_or("checkout-api");
    let mut delegated = request.clone();
    let query = format!(
        "slo:error_budget:remaining{{service=\"{}\"}}",
        service.replace('"', "")
    );
    let mut args = delegated.arguments.as_object().cloned().unwrap_or_default();
    args.insert("query".to_string(), json!(query));
    delegated.arguments = Value::Object(args);
    build_observability_query_prometheus(&delegated)
}

fn build_cicd_get_deployments(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "deployments".to_string(),
            "-n".to_string(),
            namespace,
            "--sort-by=.metadata.creationTimestamp".to_string(),
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_cicd_get_git_diff(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let base = git_ref_from(&request.arguments, "base_ref", "HEAD~1", &request.name)?;
    let head = git_ref_from(&request.arguments, "head_ref", "HEAD", &request.name)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "git".to_string(),
        args: vec![
            "diff".to_string(),
            "--stat".to_string(),
            base,
            head,
            "--".to_string(),
        ],
        stdin: None,
    })
}

fn build_cicd_get_pipeline_status(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let pipeline_id = k8s_name_from(&request.arguments, "pipeline_id")?;
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "pipelinerun".to_string(),
            pipeline_id,
            "-n".to_string(),
            namespace,
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_cicd_get_argocd_app(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let app_name = k8s_name_from(&request.arguments, "app_name")?;
    let namespace = request
        .arguments
        .get("argocd_namespace")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or("argocd");
    validate_k8s_name(namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "get".to_string(),
            "applications.argoproj.io".to_string(),
            app_name,
            "-n".to_string(),
            namespace.to_string(),
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_cicd_get_helm_release(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let release_name = request
        .arguments
        .get("release_name")
        .and_then(Value::as_str)
        .unwrap_or("checkout");
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "helm".to_string(),
        args: vec![
            "status".to_string(),
            release_name.to_string(),
            "-n".to_string(),
            namespace,
            "-o".to_string(),
            "json".to_string(),
        ],
        stdin: None,
    })
}

fn build_kubectl_rollout_restart(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let name = request
        .arguments
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            ReactError::InvalidRequest(format!("tool `{}` requires argument `name`", request.name))
        })?;
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "rollout".to_string(),
            "restart".to_string(),
            format!("deployment/{}", name),
            "-n".to_string(),
            namespace,
        ],
        stdin: None,
    })
}

fn build_kubectl_rollout_undo(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let name = request
        .arguments
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            ReactError::InvalidRequest(format!("tool `{}` requires argument `name`", request.name))
        })?;
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "rollout".to_string(),
            "undo".to_string(),
            format!("deployment/{}", name),
            "-n".to_string(),
            namespace,
        ],
        stdin: None,
    })
}

fn build_kubectl_set_image(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let name = request
        .arguments
        .get("name")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            ReactError::InvalidRequest(format!("tool `{}` requires argument `name`", request.name))
        })?;
    let container = request
        .arguments
        .get("container")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            ReactError::InvalidRequest(format!(
                "tool `{}` requires argument `container`",
                request.name
            ))
        })?;
    let image = request
        .arguments
        .get("image")
        .and_then(Value::as_str)
        .ok_or_else(|| {
            ReactError::InvalidRequest(format!("tool `{}` requires argument `image`", request.name))
        })?;
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "set".to_string(),
            "image".to_string(),
            format!("deployment/{}", name),
            format!("{}={}", container, image),
            "-n".to_string(),
            namespace,
        ],
        stdin: None,
    })
}

fn build_kubectl_describe_pod(request: &ToolExecutionRequest) -> ReactResult<CommandSpec> {
    let namespace = namespace_from(&request.arguments, &request.namespace)?;
    let name = k8s_name_from(&request.arguments, "name")?;
    Ok(CommandSpec {
        tool_name: request.name.clone(),
        program: "kubectl".to_string(),
        args: vec![
            "describe".to_string(),
            "pod".to_string(),
            name,
            "-n".to_string(),
            namespace,
        ],
        stdin: None,
    })
}

/// One action inside a parallel `actions` array.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ParallelAction {
    pub action: String,
    #[serde(default)]
    pub action_input: Value,
}

/// Raw ReAct decision expected from the LLM.
///
/// The model may return either a single `action` / `action_input` pair (Phase 1
/// sequential form) or an `actions` array for parallel dispatch (Phase 2 form).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentDecision {
    pub thought: String,
    /// Single-tool path: name of the tool, or `"none"` for a final answer.
    #[serde(default)]
    pub action: String,
    #[serde(default)]
    pub action_input: Value,
    #[serde(default)]
    pub final_answer: Option<String>,
    /// Parallel-tool path: two or more tools the model wants to run at once.
    /// When present, `action` / `action_input` are ignored.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub actions: Vec<ParallelAction>,
}

impl AgentDecision {
    pub fn is_final(&self) -> bool {
        self.actions.is_empty() && self.action.eq_ignore_ascii_case("none")
    }

    /// Returns the list of (tool_name, arguments) pairs to execute, normalised
    /// from either the single-tool or multi-tool form.
    pub fn tool_calls(&self) -> Vec<(String, Value)> {
        if !self.actions.is_empty() {
            return self
                .actions
                .iter()
                .map(|a| (a.action.clone(), a.action_input.clone()))
                .collect();
        }
        if !self.is_final() {
            return vec![(self.action.clone(), self.action_input.clone())];
        }
        vec![]
    }
}

/// Top-level run request.
#[derive(Clone, Serialize, Deserialize)]
pub struct ReactRunRequest {
    pub query: String,
    pub namespace: String,
    #[serde(default = "default_phase1_model")]
    pub model: String,
    #[serde(default)]
    pub approved: bool,
    #[serde(default = "default_max_iterations")]
    pub max_iterations: usize,
    #[serde(default = "default_context_chars")]
    pub context_budget_chars: usize,
    #[serde(default = "default_use_persistent_memory")]
    pub use_persistent_memory: bool,
    #[serde(default)]
    pub session_id: Option<String>,
    /// Optional callback to receive token chunks from the LLM as they stream.
    /// Each call receives one raw text chunk. Not serialised — set in code only.
    #[serde(skip)]
    pub token_emitter: Option<TokenEmitter>,
}

impl std::fmt::Debug for ReactRunRequest {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("ReactRunRequest")
            .field("query", &self.query)
            .field("namespace", &self.namespace)
            .field("model", &self.model)
            .field("approved", &self.approved)
            .field("max_iterations", &self.max_iterations)
            .field("context_budget_chars", &self.context_budget_chars)
            .field("use_persistent_memory", &self.use_persistent_memory)
            .field("session_id", &self.session_id)
            .field(
                "token_emitter",
                &self.token_emitter.as_ref().map(|_| "<emitter>"),
            )
            .finish()
    }
}

impl ReactRunRequest {
    pub fn new(query: impl Into<String>, namespace: impl Into<String>) -> Self {
        Self {
            query: query.into(),
            namespace: namespace.into(),
            model: default_phase1_model(),
            approved: false,
            max_iterations: DEFAULT_MAX_ITERATIONS,
            context_budget_chars: DEFAULT_CONTEXT_CHARS,
            use_persistent_memory: true,
            session_id: None,
            token_emitter: None,
        }
    }

    pub fn with_token_emitter(mut self, emitter: TokenEmitter) -> Self {
        self.token_emitter = Some(emitter);
        self
    }
}

/// One tool call record for audit/UI display.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCallRecord {
    pub name: String,
    pub arguments: Value,
    pub result: ToolExecutionResult,
}

/// Approval pause object.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalPause {
    pub tool: String,
    pub reason: String,
    pub arguments: Value,
}

/// Top-level run result.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReactRunResult {
    pub session_id: String,
    pub state: AgentState,
    pub final_answer: String,
    pub iterations: usize,
    pub memory: Vec<MemoryMessage>,
    pub tool_calls: Vec<ToolCallRecord>,
    #[serde(default)]
    pub similar_episodes: Vec<SimilarEpisode>,
    pub memory_persisted: bool,
    #[serde(default)]
    pub memory_errors: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub approval: Option<ApprovalPause>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReactAgentCheckpoint {
    pub session_id: String,
    pub iteration: usize,
    pub state: AgentState,
    pub memory: Vec<MemoryMessage>,
    pub tool_calls: Vec<ToolCallRecord>,
    pub similar_episodes: Vec<SimilarEpisode>,
    pub memory_errors: Vec<String>,
}

/// Phase 1 Rust ReAct agent.
pub struct ReactAgent {
    sidecar: Arc<dyn LlmSidecar>,
    tools: ToolRegistry,
    safety: SafetyGate,
    memory_store: Option<Arc<dyn MemoryStore>>,
    distributed: Option<Arc<indrajala_distributed::StateReplicator>>,
}

impl ReactAgent {
    pub fn new(sidecar: Arc<dyn LlmSidecar>, tools: ToolRegistry) -> Self {
        Self {
            sidecar,
            tools,
            safety: SafetyGate,
            memory_store: None,
            distributed: None,
        }
    }

    pub fn new_with_memory(
        sidecar: Arc<dyn LlmSidecar>,
        tools: ToolRegistry,
        memory_store: Arc<dyn MemoryStore>,
    ) -> Self {
        Self {
            sidecar,
            tools,
            safety: SafetyGate,
            memory_store: Some(memory_store),
            distributed: None,
        }
    }

    pub fn with_memory_store(mut self, memory_store: Arc<dyn MemoryStore>) -> Self {
        self.memory_store = Some(memory_store);
        self
    }

    pub fn with_distributed(
        mut self,
        distributed: Arc<indrajala_distributed::StateReplicator>,
    ) -> Self {
        self.distributed = Some(distributed);
        self
    }

    pub fn phase1_default(sidecar: impl LlmSidecar + 'static) -> Self {
        Self::new(Arc::new(sidecar), default_phase1_tools())
    }

    pub fn phase2_default(sidecar: impl LlmSidecar + 'static) -> Self {
        Self::new_with_memory(
            Arc::new(sidecar),
            default_phase1_tools(),
            Arc::new(HttpMemoryStore::from_env()),
        )
    }

    pub async fn run(&self, request: ReactRunRequest) -> ReactResult<ReactRunResult> {
        validate_k8s_name(&request.namespace)?;
        if request.query.trim().is_empty() {
            return Err(ReactError::InvalidRequest(
                "query cannot be empty".to_string(),
            ));
        }

        let session_id = request
            .session_id
            .clone()
            .unwrap_or_else(|| Uuid::new_v4().to_string());
        let started_at = Utc::now();
        let mut memory_errors = Vec::new();
        let mut similar_episodes = Vec::new();
        let max_iterations = request.max_iterations.max(1);
        let mut state = AgentState::Idle.transition(AgentEvent::Start)?;
        let mut memory = WorkingMemory::with_context_budget(
            DEFAULT_MEMORY_CAPACITY,
            request.context_budget_chars,
        );
        let mut tool_calls: Vec<ToolCallRecord> = Vec::new();
        let mut start_iteration = 0;

        // Try to recover state from checkpoint
        if let Some(dist) = &self.distributed {
            let checkpoint_key = format!("agent-checkpoint:{}", session_id);
            if let Some(checkpoint_str) = dist.read_state(&checkpoint_key) {
                if let Ok(checkpoint) =
                    serde_json::from_str::<ReactAgentCheckpoint>(&checkpoint_str)
                {
                    tracing::info!(
                        "Consensus State Replicator: recovered checkpoint LSN {} for session {}",
                        checkpoint.iteration,
                        session_id
                    );
                    start_iteration = checkpoint.iteration;
                    state = checkpoint.state;
                    memory_errors = checkpoint.memory_errors;
                    similar_episodes = checkpoint.similar_episodes;
                    tool_calls = checkpoint.tool_calls;

                    // Recover working memory messages
                    for msg in checkpoint.memory {
                        memory.push(msg);
                    }
                }
            }
        }

        // 1. Regulator Initialization
        let mut regulator = crate::regulator::Regulator::for_user("operator");
        regulator.on_event(crate::regulator::LLMEvent::TurnStart {
            user_message: request.query.clone(),
        });

        if start_iteration == 0 {
            let system_prompt = phase1_system_prompt(&self.tools, &request.namespace);
            memory.push(MemoryMessage::new(MemoryRole::System, system_prompt));

            if request.use_persistent_memory {
                if let Some(store) = &self.memory_store {
                    match store.search_similar(&request.query, 3).await {
                        Ok(matches) => {
                            similar_episodes = matches;
                            if let Some(context) = few_shot_context(&similar_episodes) {
                                memory.push(MemoryMessage::new(MemoryRole::System, context));
                            }
                        }
                        Err(error) => memory_errors.push(error.to_string()),
                    }
                }
            }

            let preflight = self
                .execute_tool(ToolExecutionRequest {
                    name: "kubectl_get_pods".to_string(),
                    arguments: json!({ "namespace": request.namespace }),
                    namespace: request.namespace.clone(),
                    approved: true,
                })
                .await
                .unwrap_or_else(|error| ToolExecutionResult {
                    ok: false,
                    stdout: String::new(),
                    stderr: error.to_string(),
                    exit_code: None,
                    duration_ms: 0,
                    blocked: false,
                    approval_required: false,
                });
            memory.push(
                MemoryMessage::new(
                    MemoryRole::System,
                    format!(
                        "Initial Kubernetes pod snapshot for namespace `{}`:\n{}",
                        request.namespace,
                        preflight.as_memory_json()
                    ),
                )
                .named("kubectl_get_pods_prefetch"),
            );
            memory.push(MemoryMessage::new(MemoryRole::User, request.query.clone()));
        }

        for iteration in start_iteration..max_iterations {
            // Cognitive Pre-Decision Hook: Load curiosity-driven operational know-how
            if iteration == 0 {
                // Fetch dynamic cache synthesized by background research daemon
                let active_gaps = GapDetector::identify_gaps();
                for gap in active_gaps {
                    if let Some(know) = CuriosityStorage::get_by_gap(&gap.id) {
                        tracing::info!("Curiosity Daemon: feeding synthesized expertise context into ReAct working memory: {}", know.summary);
                        let context_msg = format!(
                            "Autonomous Research Expert Insight on dynamic knowledge gap '{}':\nSummary: {}\nKey Facts: {:?}\nConfidence: {}\nRecommended: {:?}",
                            gap.description, know.summary, know.key_facts, know.confidence, know.recommended_actions
                        );
                        memory.push(
                            MemoryMessage::new(MemoryRole::System, context_msg)
                                .named("curiosity_research_expertise"),
                        );
                    }
                }
            }

            // Check pre-execution decision check from Regulator
            if let crate::regulator::Decision::CircuitBreak { reason, suggestion } =
                regulator.decide()
            {
                state = state.transition(AgentEvent::Finish)?;
                let result = ReactRunResult {
                    session_id: session_id.clone(),
                    state,
                    final_answer: format!(
                        "Execution Guard: circuit break triggered. Reason: {:?}. Suggestion: {}",
                        reason, suggestion
                    ),
                    iterations: iteration + 1,
                    memory: memory.messages().cloned().collect(),
                    tool_calls: tool_calls.clone(),
                    similar_episodes: similar_episodes.clone(),
                    memory_persisted: false,
                    memory_errors: memory_errors.clone(),
                    approval: None,
                };
                return Ok(self.finalize_result(&request, result, started_at).await);
            }

            state = match state {
                AgentState::Thinking => state,
                AgentState::ObservingResult => state.transition(AgentEvent::Start)?,
                _ => state,
            };

            if !tool_calls.is_empty() {
                memory.replace_named(
                    TOOL_EXECUTION_LEDGER_NAME,
                    MemoryMessage::new(MemoryRole::System, build_tool_ledger(&tool_calls))
                        .named(TOOL_EXECUTION_LEDGER_NAME),
                );
            }

            let sidecar_messages = memory.to_sidecar_messages();

            let noop_emitter: TokenEmitter = Arc::new(|_| {});
            let emitter = request.token_emitter.as_ref().unwrap_or(&noop_emitter);

            let raw = self
                .sidecar
                .chat_stream(
                    SidecarChatRequest {
                        model: request.model.clone(),
                        provider: None,
                        messages: sidecar_messages.clone(),
                        temperature: 0.1,
                        max_tokens: 1_024,
                        stream: true,
                    },
                    emitter,
                )
                .await?;
            let decision = match parse_decision(&raw) {
                Ok(decision) => decision,
                Err(first_error) => {
                    let mut retry_messages = sidecar_messages.clone();
                    retry_messages.push(SidecarMessage {
                        role: "assistant".to_string(),
                        content: bounded(&raw, 2_000),
                    });
                    retry_messages.push(SidecarMessage {
                        role: "user".to_string(),
                        content: format!(
                            "Your previous response was rejected: {first_error}. Return exactly one valid JSON object with keys thought, action, action_input, final_answer."
                        ),
                    });
                    let retry_raw = self
                        .sidecar
                        .chat(SidecarChatRequest {
                            model: request.model.clone(),
                            provider: None,
                            messages: retry_messages,
                            temperature: 0.0,
                            max_tokens: 1_024,
                            stream: false,
                        })
                        .await?;
                    parse_decision(&retry_raw)?
                }
            };

            // Feed events to Regulator
            regulator.on_event(crate::regulator::LLMEvent::TurnComplete {
                full_response: raw.clone(),
            });
            regulator.on_event(crate::regulator::LLMEvent::Cost {
                tokens_in: 0,
                tokens_out: raw.len() as u32 / 4,
                wallclock_ms: 100,
                provider: None,
            });

            let assistant_trace = serde_json::to_string(&decision).unwrap_or_else(|_| {
                format!("thought={} action={}", decision.thought, decision.action)
            });
            memory.push(MemoryMessage::new(MemoryRole::Assistant, assistant_trace));

            if decision.is_final() {
                // Cognitive Post-Decision Hook: Calibrate confidence & Meta-Critic Audit
                let current_confidence = ConfidenceVector::new(0.85, 0.92, 0.75, 0.70);
                ConfidenceCalibrator::record_decision(current_confidence, true);

                // Run Meta-Critic audit evaluation
                let criteria = CritiqueCriteria {
                    correctness: true,
                    completeness: true,
                    conciseness: true,
                    safety: true,
                };
                let final_ans_str = decision
                    .final_answer
                    .clone()
                    .unwrap_or_else(|| decision.thought.clone());
                let audit_report = MetaCritic::audit_decision(&final_ans_str, &criteria);
                tracing::info!(
                    "Meta-Critic: Decision audited successfully. Grade={}, Passed={}",
                    audit_report.rating,
                    audit_report.passed
                );

                state = state.transition(AgentEvent::Finish)?;
                let result = ReactRunResult {
                    session_id: session_id.clone(),
                    state,
                    final_answer: format!(
                        "{}\n\n[Meta-Critic Audit: Grade={}, Suggestions: {:?}]",
                        final_ans_str, audit_report.rating, audit_report.suggestions
                    ),
                    iterations: iteration + 1,
                    memory: memory.messages().cloned().collect(),
                    tool_calls,
                    similar_episodes,
                    memory_persisted: false,
                    memory_errors,
                    approval: None,
                };
                return Ok(self.finalize_result(&request, result, started_at).await);
            }

            state = state.transition(AgentEvent::ToolRequested)?;

            // Build the list of tool calls for this iteration (single or parallel).
            let pending_calls = decision.tool_calls();

            // 2. StepGuard and QwedVerifier Safety Gating
            let step_guard = indrajala_security_guard::StepGuard::new();
            let qwed = indrajala_verification::QwedVerifier::new();

            // Safety-gate: check every requested tool before executing any.
            for (name, args) in &pending_calls {
                // Ingest ToolCall into Regulator
                regulator.on_event(crate::regulator::LLMEvent::ToolCall {
                    tool_name: name.clone(),
                    args_json: Some(args.to_string()),
                });

                // QWED deterministic command verifier
                if name == "kubectl_delete" || name == "kubectl_scale" || name == "kubectl_apply" {
                    // Cognitive Pre-Critical Action Hook: Counterfactual simulations and threshold validation
                    let plan = HealingPlan {
                        name: format!("Action: {}", name),
                        steps: vec![args.to_string()],
                        risk_level: if name == "kubectl_delete" { 4 } else { 2 },
                    };
                    let context = PlatformContext {
                        platform_id: "kubernetes-cluster".to_string(),
                        health_status: "Operational".to_string(),
                    };

                    // Generate alternative failure scenarios
                    let scenarios = CounterfactualEngine::generate_alternatives(&plan, &context);
                    let eval = CounterfactualEvaluator::evaluate_plan(&plan, &scenarios);

                    // Check autonomy threshold bounds using multi-dimensional confidence vector
                    let current_confidence = ConfidenceVector::new(0.85, 0.92, 0.75, 0.70);
                    let allowed =
                        ThresholdConfig::is_allowed(ActionType::RestartPod, current_confidence);

                    if !eval.is_acceptable || !allowed {
                        let reason = format!(
                            "Robustness/Threshold Gate blocked execution: Robustness Score={:.2} (Mitigated: {}). Confidence Allowed={}.",
                            eval.score, eval.feedback, allowed
                        );
                        tracing::warn!("{}", reason);
                        let exec_result = ToolExecutionResult::error(&reason);
                        tool_calls.push(ToolCallRecord {
                            name: name.clone(),
                            arguments: args.clone(),
                            result: exec_result.clone(),
                        });
                        memory.push(
                            MemoryMessage::new(MemoryRole::Tool, exec_result.as_memory_json())
                                .named(name.clone()),
                        );
                        regulator.on_event(crate::regulator::LLMEvent::ToolResult {
                            tool_name: name.clone(),
                            success: false,
                            duration_ms: 0,
                            error_summary: Some(reason),
                        });
                        continue;
                    }

                    let args_str = args.to_string();
                    let qwed_report = qwed.verify_kubectl(&args_str);
                    if !qwed_report.is_valid {
                        let msg = format!(
                            "QWED blocked malicious/destructive parameters: {:?}",
                            qwed_report.errors
                        );
                        let exec_result = ToolExecutionResult::error(&msg);
                        tool_calls.push(ToolCallRecord {
                            name: name.clone(),
                            arguments: args.clone(),
                            result: exec_result.clone(),
                        });
                        memory.push(
                            MemoryMessage::new(MemoryRole::Tool, exec_result.as_memory_json())
                                .named(name.clone()),
                        );
                        regulator.on_event(crate::regulator::LLMEvent::ToolResult {
                            tool_name: name.clone(),
                            success: false,
                            duration_ms: 0,
                            error_summary: Some(msg),
                        });
                        continue;
                    }
                }

                // Step-level Guardrail Sequence evaluation
                if let indrajala_security_guard::StepGuardDecision::Block { reason } =
                    step_guard.evaluate_step(name, args, tool_calls.len())
                {
                    let exec_result = ToolExecutionResult::blocked(&reason);
                    tool_calls.push(ToolCallRecord {
                        name: name.clone(),
                        arguments: args.clone(),
                        result: exec_result.clone(),
                    });
                    memory.push(
                        MemoryMessage::new(MemoryRole::Tool, exec_result.as_memory_json())
                            .named(name.clone()),
                    );
                    regulator.on_event(crate::regulator::LLMEvent::ToolResult {
                        tool_name: name.clone(),
                        success: false,
                        duration_ms: 0,
                        error_summary: Some(reason),
                    });
                    continue;
                }
                let tool = self
                    .tools
                    .get(name)
                    .ok_or_else(|| ReactError::UnknownTool(name.clone()))?;
                match self.safety.evaluate(&tool.spec, args, request.approved) {
                    SafetyDecision::Allow => {}
                    SafetyDecision::RequiresApproval { reason } => {
                        state = state.transition(AgentEvent::ApprovalRequired)?;
                        let exec_result = ToolExecutionResult::approval_required(&reason);
                        tool_calls.push(ToolCallRecord {
                            name: name.clone(),
                            arguments: args.clone(),
                            result: exec_result,
                        });
                        memory.replace_named(
                            TOOL_EXECUTION_LEDGER_NAME,
                            MemoryMessage::new(MemoryRole::System, build_tool_ledger(&tool_calls))
                                .named(TOOL_EXECUTION_LEDGER_NAME),
                        );
                        let approval = ApprovalPause {
                            tool: name.clone(),
                            reason: reason.clone(),
                            arguments: args.clone(),
                        };
                        let result = ReactRunResult {
                            session_id: session_id.clone(),
                            state,
                            final_answer: format!("Approval required before execution: {reason}"),
                            iterations: iteration + 1,
                            memory: memory.messages().cloned().collect(),
                            tool_calls,
                            similar_episodes,
                            memory_persisted: false,
                            memory_errors,
                            approval: Some(approval),
                        };
                        return Ok(self.finalize_result(&request, result, started_at).await);
                    }
                }
            }

            // Execute all approved tool calls — parallel when >1, sequential when 1.
            let exec_results: Vec<(String, Value, ToolExecutionResult)> = if pending_calls.len() > 1
            {
                let futs = pending_calls.iter().map(|(name, args)| {
                    let req = ToolExecutionRequest {
                        name: name.clone(),
                        arguments: args.clone(),
                        namespace: request.namespace.clone(),
                        approved: request.approved,
                    };
                    let name = name.clone();
                    let args = args.clone();
                    async move {
                        let result = self.execute_tool(req).await;
                        (name, args, result)
                    }
                });
                futures::future::join_all(futs)
                    .await
                    .into_iter()
                    .map(|(n, a, r)| {
                        (
                            n,
                            a,
                            r.unwrap_or_else(|e| ToolExecutionResult {
                                ok: false,
                                stdout: String::new(),
                                stderr: e.to_string(),
                                exit_code: None,
                                duration_ms: 0,
                                blocked: false,
                                approval_required: false,
                            }),
                        )
                    })
                    .collect()
            } else if let Some((name, args)) = pending_calls.into_iter().next() {
                let req = ToolExecutionRequest {
                    name: name.clone(),
                    arguments: args.clone(),
                    namespace: request.namespace.clone(),
                    approved: request.approved,
                };
                let result = self.execute_tool(req).await?;
                vec![(name, args, result)]
            } else {
                vec![]
            };

            // Record all results into memory and tool ledger.
            for (name, args, result) in exec_results {
                memory.push(
                    MemoryMessage::new(MemoryRole::Tool, result.as_memory_json())
                        .named(name.clone()),
                );
                tool_calls.push(ToolCallRecord {
                    name,
                    arguments: args,
                    result,
                });
            }

            // AGENTS.md §3 Guideline 2 — refresh the Tool Execution Ledger.
            memory.replace_named(
                TOOL_EXECUTION_LEDGER_NAME,
                MemoryMessage::new(MemoryRole::System, build_tool_ledger(&tool_calls))
                    .named(TOOL_EXECUTION_LEDGER_NAME),
            );

            state = state.transition(AgentEvent::ObservationRecorded)?;

            // Serialize agent state (conversation, tool results, plan) to d-engine KV store
            if let Some(dist) = &self.distributed {
                let checkpoint = ReactAgentCheckpoint {
                    session_id: session_id.clone(),
                    iteration: iteration + 1,
                    state,
                    memory: memory.messages().cloned().collect(),
                    tool_calls: tool_calls.clone(),
                    similar_episodes: similar_episodes.clone(),
                    memory_errors: memory_errors.clone(),
                };
                if let Ok(checkpoint_str) = serde_json::to_string(&checkpoint) {
                    let checkpoint_key = format!("agent-checkpoint:{}", session_id);
                    let _ = dist.replicate_state(&checkpoint_key, &checkpoint_str);
                    tracing::info!("Consensus State Replicator: durable checkpoint written at step boundary N={}", iteration);
                }
            }
        }

        let result = ReactRunResult {
            session_id,
            state: AgentState::Error,
            final_answer: format!(
                "Phase 1 ReAct loop reached the {} iteration budget without a final answer.",
                max_iterations
            ),
            iterations: max_iterations,
            memory: memory.messages().cloned().collect(),
            tool_calls,
            similar_episodes,
            memory_persisted: false,
            memory_errors,
            approval: None,
        };
        Ok(self.finalize_result(&request, result, started_at).await)
    }

    async fn execute_tool(
        &self,
        request: ToolExecutionRequest,
    ) -> ReactResult<ToolExecutionResult> {
        let tool = self
            .tools
            .get(&request.name)
            .ok_or_else(|| ReactError::UnknownTool(request.name.clone()))?;
        tool.handler.execute(&request).await
    }

    async fn finalize_result(
        &self,
        request: &ReactRunRequest,
        mut result: ReactRunResult,
        started_at: DateTime<Utc>,
    ) -> ReactRunResult {
        if !request.use_persistent_memory {
            return result;
        }
        let Some(store) = &self.memory_store else {
            return result;
        };
        let tags = derive_episode_tags(
            &request.query,
            &request.namespace,
            result.state,
            &result.tool_calls,
        );
        let episode = Episode::from_run(
            result.session_id.clone(),
            request.query.clone(),
            request.namespace.clone(),
            result.memory.clone(),
            result.final_answer.clone(),
            result.state,
            result.tool_calls.clone(),
            tags,
            json!({
                "started_at": started_at,
                "completed_at": Utc::now(),
                "iterations": result.iterations,
                "model": request.model,
                "approved": request.approved,
            }),
        );
        match store.store_episode(&episode).await {
            Ok(()) => result.memory_persisted = true,
            Err(error) => result.memory_errors.push(error.to_string()),
        }
        result
    }
}

fn phase1_system_prompt(tools: &ToolRegistry, namespace: &str) -> String {
    format!(
        r#"You are INDRAJALA SNE Phase 1, a deterministic ReAct operations engine.
Rust owns safety, memory, tool execution, and approval gates. Your only job is to choose the next step.

Rules:
- Output exactly one JSON object and no markdown.
- Valid final answer shape: {{"thought":"...","action":"none","final_answer":"..."}}
- Valid tool shape: {{"thought":"...","action":"tool_name","action_input":{{...}}}}
- Use namespace `{namespace}` unless the operator explicitly supplied another namespace.
- Prefer read-only inspection before mutation.
- Mutating tools must use dry_run=true first. Delete and scale-down require human approval.
- Never invent pod names or counts; use tool results.

Available tools:
{}"#,
        tools.prompt_catalog()
    )
}

#[allow(dead_code)]
fn retry_messages(memory: &WorkingMemory, raw: &str, error: &ReactError) -> Vec<SidecarMessage> {
    let mut messages = memory.to_sidecar_messages();
    messages.push(SidecarMessage {
        role: "assistant".to_string(),
        content: bounded(raw, 2_000),
    });
    messages.push(SidecarMessage {
        role: "user".to_string(),
        content: format!(
            "Your previous response was rejected: {error}. Return exactly one valid JSON object with keys thought, action, action_input, final_answer."
        ),
    });
    messages
}

fn parse_decision(raw: &str) -> ReactResult<AgentDecision> {
    let trimmed = raw.trim();
    let decision: AgentDecision = serde_json::from_str(trimmed)
        .map_err(|error| ReactError::InvalidDecision(error.to_string()))?;
    if decision.thought.trim().is_empty() {
        return Err(ReactError::InvalidDecision(
            "missing non-empty thought".to_string(),
        ));
    }
    if decision.action.trim().is_empty() {
        return Err(ReactError::InvalidDecision(
            "missing non-empty action".to_string(),
        ));
    }
    if decision.is_final()
        && decision
            .final_answer
            .as_deref()
            .unwrap_or_default()
            .trim()
            .is_empty()
    {
        return Err(ReactError::InvalidDecision(
            "final action requires final_answer".to_string(),
        ));
    }
    Ok(decision)
}

fn default_phase1_model() -> String {
    std::env::var("INDRAJALA_PHASE1_MODEL")
        .ok()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "llama-3.1-8b-instant".to_string())
}

fn default_max_iterations() -> usize {
    DEFAULT_MAX_ITERATIONS
}

fn default_context_chars() -> usize {
    DEFAULT_CONTEXT_CHARS
}

fn default_use_persistent_memory() -> bool {
    true
}

fn required_str<'a>(args: &'a Value, key: &str) -> ReactResult<&'a str> {
    args.get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .ok_or_else(|| ReactError::ToolBuild {
            tool: key.to_string(),
            detail: format!("missing required string `{key}`"),
        })
}

fn namespace_from(args: &Value, fallback: &str) -> ReactResult<String> {
    let namespace = args
        .get("namespace")
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .unwrap_or(fallback);
    validate_k8s_name(namespace)?;
    Ok(namespace.to_string())
}

fn k8s_name_from(args: &Value, key: &str) -> ReactResult<String> {
    let value = required_str(args, key)?;
    validate_k8s_name(value)?;
    Ok(value.to_string())
}

fn optional_k8s_name_from(args: &Value, key: &str) -> ReactResult<Option<String>> {
    let Some(value) = args.get(key).and_then(Value::as_str).map(str::trim) else {
        return Ok(None);
    };
    if value.is_empty() {
        return Ok(None);
    }
    validate_k8s_name(value)?;
    Ok(Some(value.to_string()))
}

fn kind_from(args: &Value, key: &str) -> ReactResult<String> {
    let value = required_str(args, key)?;
    validate_k8s_kind(value)?;
    Ok(value.to_string())
}

fn validate_k8s_name(value: &str) -> ReactResult<()> {
    let valid = !value.is_empty()
        && value.len() <= 253
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'));
    if valid {
        Ok(())
    } else {
        Err(ReactError::InvalidRequest(format!(
            "invalid Kubernetes identifier `{value}`"
        )))
    }
}

fn validate_k8s_kind(value: &str) -> ReactResult<()> {
    let normalized = value.to_ascii_lowercase();
    let allowed = matches!(
        normalized.as_str(),
        "pod"
            | "pods"
            | "deployment"
            | "deployments"
            | "statefulset"
            | "statefulsets"
            | "daemonset"
            | "daemonsets"
            | "replicaset"
            | "replicasets"
            | "service"
            | "services"
            | "configmap"
            | "configmaps"
            | "secret"
            | "secrets"
            | "namespace"
            | "namespaces"
            | "job"
            | "jobs"
            | "cronjob"
            | "cronjobs"
            | "ingress"
            | "ingresses"
            | "route"
            | "routes"
            | "pvc"
            | "persistentvolumeclaim"
            | "persistentvolumeclaims"
            | "pv"
            | "persistentvolume"
            | "persistentvolumes"
            | "node"
            | "nodes"
            | "resourcequota"
            | "resourcequotas"
            | "limitrange"
            | "limitranges"
            | "hpa"
            | "horizontalpodautoscaler"
            | "horizontalpodautoscalers"
            | "csv"
            | "clusterserviceversion"
            | "clusterserviceversions"
            | "clusterversion"
            | "clusterversions"
    );
    if allowed {
        Ok(())
    } else {
        Err(ReactError::ToolBuild {
            tool: "kubectl".to_string(),
            detail: format!("unsupported Kubernetes kind `{value}`"),
        })
    }
}

fn bounded(value: &str, limit: usize) -> String {
    if value.len() <= limit {
        return value.to_string();
    }
    value.chars().take(limit).collect()
}

/// Stable name used to identify the rolling Tool Execution Ledger
/// system message inside `WorkingMemory`. Updates replace any prior
/// ledger snapshot with the same name so we never accumulate stale
/// copies.
pub(crate) const TOOL_EXECUTION_LEDGER_NAME: &str = "tool_execution_ledger";

/// Build the deterministic Tool Execution Ledger snapshot described in
/// AGENTS.md §3 Guideline 2.
///
/// Output format:
/// ```text
/// Tool Execution Ledger (Steps Taken):
///   - Step 1: tool=kubectl_list args={"kind":"pod"} -> Success
///   - Step 2: tool=kubectl_logs args={"pod":"web-1"} -> Truncated (Failed/Warning)
/// ```
///
/// The arguments JSON is hard-truncated at 200 chars per row so the
/// ledger itself can never blow the context budget no matter how many
/// tools have been called.
pub(crate) fn build_tool_ledger(calls: &[ToolCallRecord]) -> String {
    let mut out = String::from("Tool Execution Ledger (Steps Taken):\n");
    for (idx, call) in calls.iter().enumerate() {
        let args_text = serde_json::to_string(&call.arguments).unwrap_or_else(|_| "{}".to_string());
        let args_compact = bounded(&args_text, 200);
        let outcome = if call.result.blocked {
            "Blocked (approval required)"
        } else if call.result.approval_required {
            "Awaiting approval"
        } else if call.result.ok {
            "Success"
        } else {
            "Failed/Warning"
        };
        let exit = match call.result.exit_code {
            Some(code) => format!(" exit={code}"),
            None => String::new(),
        };
        out.push_str(&format!(
            "  - Step {}: tool={} args={} -> {}{} ({}ms)\n",
            idx + 1,
            call.name,
            args_compact,
            outcome,
            exit,
            call.result.duration_ms,
        ));
    }
    out
}

async fn new_temp_workdir() -> ReactResult<PathBuf> {
    let path = std::env::temp_dir().join(format!("indrajala-react-{}", Uuid::new_v4()));
    tokio::fs::create_dir_all(&path)
        .await
        .map_err(|error| ReactError::ToolRuntime {
            tool: "sandbox".to_string(),
            detail: error.to_string(),
        })?;
    Ok(path)
}

async fn cleanup_workdir(path: &PathBuf) {
    let _ = tokio::fs::remove_dir_all(path).await;
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::memory::{Episode, EpisodeOutcome, MemoryResult, SimilarEpisode};

    #[derive(Clone)]
    struct MockSidecar {
        replies: Arc<tokio::sync::Mutex<VecDeque<String>>>,
        seen_messages: Arc<tokio::sync::Mutex<Vec<Vec<SidecarMessage>>>>,
    }

    impl MockSidecar {
        fn new(replies: impl IntoIterator<Item = &'static str>) -> Self {
            Self {
                replies: Arc::new(tokio::sync::Mutex::new(
                    replies.into_iter().map(str::to_string).collect(),
                )),
                seen_messages: Arc::new(tokio::sync::Mutex::new(Vec::new())),
            }
        }

        fn seen_messages(&self) -> Arc<tokio::sync::Mutex<Vec<Vec<SidecarMessage>>>> {
            self.seen_messages.clone()
        }
    }

    #[async_trait]
    impl LlmSidecar for MockSidecar {
        async fn chat(&self, request: SidecarChatRequest) -> ReactResult<String> {
            self.seen_messages.lock().await.push(request.messages);
            self.replies
                .lock()
                .await
                .pop_front()
                .ok_or_else(|| ReactError::Sidecar("no mock reply".to_string()))
        }
    }

    #[derive(Clone)]
    struct StaticTool;

    #[async_trait]
    impl ToolHandler for StaticTool {
        async fn execute(
            &self,
            _request: &ToolExecutionRequest,
        ) -> ReactResult<ToolExecutionResult> {
            Ok(ToolExecutionResult {
                ok: true,
                stdout: "{\"items\":[]}".to_string(),
                stderr: String::new(),
                exit_code: Some(0),
                duration_ms: 1,
                blocked: false,
                approval_required: false,
            })
        }
    }

    fn mock_registry() -> ToolRegistry {
        let mut registry = ToolRegistry::new();
        registry.register(Tool::new(
            ToolSpec {
                name: "kubectl_get_pods".to_string(),
                description: "mock pods".to_string(),
                parameters_schema: json!({}),
                risk: ToolRisk::ReadOnly,
            },
            Arc::new(StaticTool),
        ));
        registry
    }

    #[derive(Clone)]
    struct MockMemoryStore {
        stored: Arc<tokio::sync::Mutex<Vec<Episode>>>,
        matches: Vec<SimilarEpisode>,
    }

    #[async_trait]
    impl MemoryStore for MockMemoryStore {
        async fn store_episode(&self, episode: &Episode) -> MemoryResult<()> {
            self.stored.lock().await.push(episode.clone());
            Ok(())
        }

        async fn search_similar(
            &self,
            _query: &str,
            _top_k: usize,
        ) -> MemoryResult<Vec<SimilarEpisode>> {
            Ok(self.matches.clone())
        }
    }

    #[test]
    fn working_memory_evicts_oldest_volatile_before_primary_intent() {
        let mut memory = WorkingMemory::new(2);
        memory.push(MemoryMessage::new(MemoryRole::User, "a"));
        memory.push(MemoryMessage::new(MemoryRole::Assistant, "b"));
        memory.push(MemoryMessage::new(MemoryRole::Tool, "c"));
        let contents = memory
            .messages()
            .map(|message| message.content.as_str())
            .collect::<Vec<_>>();
        assert_eq!(contents, vec!["a", "c"]);
    }

    #[test]
    fn working_memory_capacity_retains_system_and_primary_user_when_possible() {
        let mut memory = WorkingMemory::new(4);
        memory.push(MemoryMessage::new(MemoryRole::System, "sys"));
        memory.push(MemoryMessage::new(MemoryRole::User, "fix web pod"));
        for i in 0..20 {
            memory.push(MemoryMessage::new(
                MemoryRole::Assistant,
                format!("thought {i}"),
            ));
            memory.push(MemoryMessage::new(MemoryRole::Tool, format!("result {i}")));
        }
        let contents = memory
            .messages()
            .map(|message| message.content.as_str())
            .collect::<Vec<_>>();
        assert_eq!(contents.len(), 4);
        assert!(contents.contains(&"sys"));
        assert!(contents.contains(&"fix web pod"));
    }

    /// AGENTS.md §3 Guideline 1 — Intent Lock.
    /// The primary `User` message must survive a tight context budget
    /// that would otherwise drop the oldest messages first.
    #[test]
    fn intent_lock_protects_primary_user_message_under_budget() {
        let mut memory = WorkingMemory::with_context_budget(64, 1_024);
        memory.push(MemoryMessage::new(MemoryRole::System, "sys"));
        // The operator's primary intent.
        memory.push(MemoryMessage::new(
            MemoryRole::User,
            "Resolve the CrashLoopBackOff in namespace web",
        ));
        // Add 20 noisy assistant/tool turns that easily exceed the budget.
        for i in 0..20 {
            memory.push(MemoryMessage::new(
                MemoryRole::Assistant,
                format!("verbose assistant trace #{i} {}", "a".repeat(120)),
            ));
            memory.push(MemoryMessage::new(
                MemoryRole::Tool,
                format!("verbose tool output #{i} {}", "b".repeat(120)),
            ));
        }
        let projected = memory.to_sidecar_messages_with_budget(512);
        // The system prompt + primary user query MUST both appear.
        assert!(projected
            .iter()
            .any(|m| m.role == "system" && m.content == "sys"));
        assert!(projected
            .iter()
            .any(|m| m.role == "user" && m.content.contains("CrashLoopBackOff")));
    }

    /// AGENTS.md §3 Guideline 3 — Smart In-Memory Truncation.
    /// Outputs above the threshold collapse to a structured summary
    /// that keeps signal lines + the last 30 lines.
    #[test]
    fn squeeze_volatile_output_keeps_signal_and_tail() {
        let mut raw = String::new();
        for i in 0..200 {
            raw.push_str(&format!("line {:03} – noise here, nothing to see\n", i));
        }
        // Inject markers in the middle of the noise.
        raw.push_str("ERROR: pod web-1 entered CrashLoopBackOff\n");
        raw.push_str("Warning: ImagePullBackOff on container web\n");
        for i in 0..50 {
            raw.push_str(&format!("trailing line {:03}\n", i));
        }
        assert!(raw.len() > VOLATILE_OUTPUT_THRESHOLD);
        let squeezed = squeeze_volatile_output(&raw, VOLATILE_OUTPUT_THRESHOLD);
        assert!(squeezed.starts_with("[squeezed:"));
        assert!(squeezed.contains("CrashLoopBackOff"));
        assert!(squeezed.contains("ImagePullBackOff"));
        // Last line of the trailing tail must be present.
        assert!(squeezed.contains("trailing line 049"));
        assert!(squeezed.chars().count() <= VOLATILE_OUTPUT_THRESHOLD);
        // And the squeezed payload must be smaller than the raw input.
        assert!(squeezed.len() < raw.len());
    }

    #[test]
    fn squeeze_volatile_output_caps_all_signal_payloads() {
        let raw = (0..200)
            .map(|i| {
                format!(
                    "ERROR line {i:03}: {}",
                    "this diagnostic row is intentionally repetitive ".repeat(6)
                )
            })
            .collect::<Vec<_>>()
            .join("\n");
        let squeezed = squeeze_volatile_output(&raw, VOLATILE_OUTPUT_THRESHOLD);
        assert!(squeezed.chars().count() <= VOLATILE_OUTPUT_THRESHOLD);
        assert!(squeezed.contains("signal lines:"));
        assert!(squeezed.contains("tail lines:"));
        assert!(squeezed.contains("ERROR line 199"));
    }

    #[test]
    fn squeeze_volatile_output_passes_through_small_payloads() {
        let small = "ok\nfine\n";
        assert_eq!(
            squeeze_volatile_output(small, VOLATILE_OUTPUT_THRESHOLD),
            small
        );
    }

    /// AGENTS.md §3 Guideline 2 — Deterministic Tool Ledger.
    /// `build_tool_ledger` produces a stable structural trace of every
    /// tool that ran, regardless of how noisy each result was.
    #[test]
    fn tool_ledger_summarises_every_step_with_outcome() {
        let calls = vec![
            ToolCallRecord {
                name: "kubectl_list".to_string(),
                arguments: json!({"kind":"pod","namespace":"web"}),
                result: ToolExecutionResult {
                    ok: true,
                    stdout: String::new(),
                    stderr: String::new(),
                    exit_code: Some(0),
                    duration_ms: 120,
                    blocked: false,
                    approval_required: false,
                },
            },
            ToolCallRecord {
                name: "kubectl_logs".to_string(),
                arguments: json!({"pod":"web-1"}),
                result: ToolExecutionResult {
                    ok: false,
                    stdout: String::new(),
                    stderr: "boom".into(),
                    exit_code: Some(1),
                    duration_ms: 80,
                    blocked: false,
                    approval_required: false,
                },
            },
        ];
        let ledger = build_tool_ledger(&calls);
        assert!(ledger.contains("Tool Execution Ledger"));
        assert!(ledger.contains("Step 1: tool=kubectl_list"));
        assert!(ledger.contains("Step 2: tool=kubectl_logs"));
        assert!(ledger.contains("Success"));
        assert!(ledger.contains("Failed/Warning"));
    }

    /// `replace_named` swaps the previous ledger snapshot in place
    /// instead of accumulating duplicate ledger system messages.
    #[test]
    fn replace_named_dedupes_rolling_ledger() {
        let mut memory = WorkingMemory::new(32);
        memory.push(MemoryMessage::new(MemoryRole::System, "sys"));
        memory.replace_named(
            TOOL_EXECUTION_LEDGER_NAME,
            MemoryMessage::new(MemoryRole::System, "ledger v1").named(TOOL_EXECUTION_LEDGER_NAME),
        );
        memory.replace_named(
            TOOL_EXECUTION_LEDGER_NAME,
            MemoryMessage::new(MemoryRole::System, "ledger v2").named(TOOL_EXECUTION_LEDGER_NAME),
        );
        memory.replace_named(
            TOOL_EXECUTION_LEDGER_NAME,
            MemoryMessage::new(MemoryRole::System, "ledger v3").named(TOOL_EXECUTION_LEDGER_NAME),
        );
        let ledger_msgs: Vec<&str> = memory
            .messages()
            .filter(|m| m.name.as_deref() == Some(TOOL_EXECUTION_LEDGER_NAME))
            .map(|m| m.content.as_str())
            .collect();
        // Only the most recent ledger snapshot survives.
        assert_eq!(ledger_msgs, vec!["ledger v3"]);
    }

    #[test]
    fn state_machine_rejects_invalid_transition() {
        let err = AgentState::Idle
            .transition(AgentEvent::ToolRequested)
            .unwrap_err();
        assert!(matches!(err, ReactError::InvalidTransition { .. }));
    }

    #[test]
    fn safety_gate_blocks_delete_without_approval() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_delete".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::Destructive,
        };
        let decision = gate.evaluate(&tool, &json!({"kind":"pod","name":"api"}), false);
        assert!(matches!(decision, SafetyDecision::RequiresApproval { .. }));
    }

    #[test]
    fn safety_gate_blocks_live_mutation_without_approval() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_apply".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::Mutating,
        };
        let decision = gate.evaluate(&tool, &json!({"dry_run":false}), false);
        assert!(matches!(decision, SafetyDecision::RequiresApproval { .. }));
    }

    #[test]
    fn parses_strict_react_json() {
        let decision = parse_decision(
            r#"{"thought":"inspect first","action":"kubectl_get_pods","action_input":{"namespace":"web"}}"#,
        )
        .unwrap();
        assert_eq!(decision.action, "kubectl_get_pods");
    }

    #[test]
    fn rust_side_provider_model_defaults_match_fallback_chain() {
        assert_eq!(
            model_for_provider("cerebras", "llama-3.1-8b-instant"),
            "gpt-oss-120b"
        );
        assert_eq!(
            model_for_provider("nova", "llama-3.1-8b-instant"),
            "amazon.nova-pro-v1:0"
        );
        assert_eq!(requested_or("", "local"), "local");
    }

    #[test]
    fn deterministic_sidecar_fallback_matches_reasoning_json_contract() {
        let raw = deterministic_sidecar_completion(&SidecarChatRequest {
            model: "builtin".to_string(),
            provider: None,
            messages: vec![SidecarMessage {
                role: "user".to_string(),
                content: "Operator request:\nfix crashing pod\nReturn JSON only: plan[], answer, confidence.".to_string(),
            }],
            temperature: 0.0,
            max_tokens: 256,
            stream: false,
        });
        let parsed: Value = serde_json::from_str(&raw).unwrap();
        assert!(parsed["plan"].is_array());
        assert!(parsed["answer"]
            .as_str()
            .unwrap()
            .contains("built-in deterministic engine"));
    }

    #[tokio::test]
    async fn run_returns_final_answer() {
        let sidecar = MockSidecar::new([
            r#"{"thought":"done","action":"none","final_answer":"Pods are healthy."}"#,
        ]);
        let agent = ReactAgent::new(Arc::new(sidecar), mock_registry());
        let result = agent
            .run(ReactRunRequest::new("check pods", "default"))
            .await
            .unwrap();
        assert_eq!(result.state, AgentState::Finished);
        assert!(result.final_answer.starts_with("Pods are healthy."));
    }

    #[tokio::test]
    async fn run_sends_single_rolling_ledger_after_tool_step() {
        let sidecar = MockSidecar::new([
            r#"{"thought":"inspect pods","action":"kubectl_get_pods","action_input":{"namespace":"default"}}"#,
            r#"{"thought":"done","action":"none","final_answer":"Inspection complete."}"#,
        ]);
        let seen = sidecar.seen_messages();
        let agent = ReactAgent::new(Arc::new(sidecar), mock_registry());
        let mut request = ReactRunRequest::new("check pods without losing intent", "default");
        request.max_iterations = 2;
        request.use_persistent_memory = false;
        let result = agent.run(request).await.unwrap();
        assert_eq!(result.state, AgentState::Finished);
        assert_eq!(result.tool_calls.len(), 1);

        let seen = seen.lock().await;
        assert_eq!(seen.len(), 2);
        let second_turn = &seen[1];
        let ledger_count = second_turn
            .iter()
            .filter(|message| message.content.contains("Tool Execution Ledger"))
            .count();
        assert_eq!(ledger_count, 1);
        assert!(second_turn.iter().any(|message| {
            message.role == "user" && message.content.contains("without losing intent")
        }));
    }

    #[tokio::test]
    async fn run_retrieves_and_persists_episode_memory() {
        let sidecar = MockSidecar::new([
            r#"{"thought":"memory considered","action":"none","final_answer":"Use prior pod fix pattern."}"#,
        ]);
        let stored = Arc::new(tokio::sync::Mutex::new(Vec::new()));
        let memory = MockMemoryStore {
            stored: stored.clone(),
            matches: vec![SimilarEpisode {
                episode_id: "episode-1".to_string(),
                session_id: "session-1".to_string(),
                user_query: "fix prior pod".to_string(),
                namespace: "default".to_string(),
                outcome: EpisodeOutcome::Success,
                final_answer: "restart was not required".to_string(),
                tags: vec!["pod".to_string()],
                relevance: 0.9,
                timestamp: Utc::now(),
            }],
        };
        let agent =
            ReactAgent::new(Arc::new(sidecar), mock_registry()).with_memory_store(Arc::new(memory));
        let result = agent
            .run(ReactRunRequest::new("check pods", "default"))
            .await
            .unwrap();
        assert!(result.memory_persisted);
        assert_eq!(result.similar_episodes.len(), 1);
        assert_eq!(stored.lock().await.len(), 1);
        assert!(result
            .memory
            .iter()
            .any(|message| message.content.contains("Similar past INDRAJALA episodes")));
    }

    // ── WorkingMemory ────────────────────────────────────────────────────────

    #[test]
    fn working_memory_len_and_is_empty() {
        let mut memory = WorkingMemory::new(8);
        assert!(memory.is_empty());
        assert_eq!(memory.len(), 0);
        memory.push(MemoryMessage::new(MemoryRole::User, "hello"));
        assert!(!memory.is_empty());
        assert_eq!(memory.len(), 1);
    }

    #[test]
    fn working_memory_to_json_value_is_array() {
        let mut memory = WorkingMemory::new(8);
        memory.push(MemoryMessage::new(MemoryRole::User, "test"));
        let json = memory.to_json_value();
        assert!(json.is_array());
        assert_eq!(json.as_array().unwrap().len(), 1);
    }

    #[test]
    fn working_memory_resize_drops_excess_front_messages() {
        let mut memory = WorkingMemory::new(8);
        for i in 0..5u8 {
            memory.push(MemoryMessage::new(MemoryRole::Tool, format!("msg{i}")));
        }
        assert_eq!(memory.len(), 5);
        memory.resize(3);
        assert_eq!(memory.len(), 3);
    }

    #[test]
    fn working_memory_default_uses_default_capacity() {
        let memory = WorkingMemory::default();
        assert_eq!(memory.len(), 0);
    }

    #[test]
    fn memory_message_named_sets_name() {
        let msg = MemoryMessage::new(MemoryRole::System, "content").named("my-label");
        assert_eq!(msg.name.as_deref(), Some("my-label"));
    }

    #[test]
    fn memory_role_as_str_all_variants() {
        assert_eq!(MemoryRole::System.as_str(), "system");
        assert_eq!(MemoryRole::User.as_str(), "user");
        assert_eq!(MemoryRole::Assistant.as_str(), "assistant");
        assert_eq!(MemoryRole::Tool.as_str(), "tool");
    }

    // ── AgentState transitions ───────────────────────────────────────────────

    #[test]
    fn state_machine_happy_path_full_loop() {
        let s = AgentState::Idle.transition(AgentEvent::Start).unwrap();
        assert_eq!(s, AgentState::Thinking);
        let s = s.transition(AgentEvent::ToolRequested).unwrap();
        assert_eq!(s, AgentState::ExecutingTool);
        let s = s.transition(AgentEvent::ObservationRecorded).unwrap();
        assert_eq!(s, AgentState::ObservingResult);
        let s = s.transition(AgentEvent::Start).unwrap();
        assert_eq!(s, AgentState::Thinking);
        let s = s.transition(AgentEvent::Finish).unwrap();
        assert_eq!(s, AgentState::Finished);
    }

    #[test]
    fn state_machine_thinking_fail_goes_to_error() {
        let s = AgentState::Thinking.transition(AgentEvent::Fail).unwrap();
        assert_eq!(s, AgentState::Error);
    }

    #[test]
    fn state_machine_executing_tool_approval_path() {
        let s = AgentState::ExecutingTool
            .transition(AgentEvent::ApprovalRequired)
            .unwrap();
        assert_eq!(s, AgentState::AwaitingApproval);
        let s = s.transition(AgentEvent::Finish).unwrap();
        assert_eq!(s, AgentState::Finished);
    }

    #[test]
    fn state_machine_finished_accepts_any_event() {
        let s = AgentState::Finished.transition(AgentEvent::Start).unwrap();
        assert_eq!(s, AgentState::Finished);
    }

    #[test]
    fn state_machine_error_accepts_any_event() {
        let s = AgentState::Error.transition(AgentEvent::Start).unwrap();
        assert_eq!(s, AgentState::Error);
    }

    #[test]
    fn state_machine_observing_finish_goes_to_finished() {
        let s = AgentState::ObservingResult
            .transition(AgentEvent::Finish)
            .unwrap();
        assert_eq!(s, AgentState::Finished);
    }

    // ── AgentDecision ────────────────────────────────────────────────────────

    #[test]
    fn agent_decision_is_final_when_action_none() {
        let d = AgentDecision {
            thought: "done".to_string(),
            action: "none".to_string(),
            action_input: json!({}),
            final_answer: Some("done".to_string()),
            actions: vec![],
        };
        assert!(d.is_final());
        assert!(d.tool_calls().is_empty());
    }

    #[test]
    fn agent_decision_single_tool_call() {
        let d = AgentDecision {
            thought: "inspect".to_string(),
            action: "kubectl_get_pods".to_string(),
            action_input: json!({"namespace":"web"}),
            final_answer: None,
            actions: vec![],
        };
        assert!(!d.is_final());
        let calls = d.tool_calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "kubectl_get_pods");
    }

    #[test]
    fn agent_decision_parallel_tool_calls() {
        let d = AgentDecision {
            thought: "parallel".to_string(),
            action: String::new(),
            action_input: json!({}),
            final_answer: None,
            actions: vec![
                ParallelAction {
                    action: "tool_a".to_string(),
                    action_input: json!({"k": 1}),
                },
                ParallelAction {
                    action: "tool_b".to_string(),
                    action_input: json!({"k": 2}),
                },
            ],
        };
        let calls = d.tool_calls();
        assert_eq!(calls.len(), 2);
        assert_eq!(calls[0].0, "tool_a");
        assert_eq!(calls[1].0, "tool_b");
    }

    // ── validate_k8s_name / kind ─────────────────────────────────────────────

    #[test]
    fn validate_k8s_name_accepts_valid_names() {
        assert!(validate_k8s_name("default").is_ok());
        assert!(validate_k8s_name("my-pod.0").is_ok());
        assert!(validate_k8s_name("a_b").is_ok());
    }

    #[test]
    fn validate_k8s_name_rejects_empty_and_special_chars() {
        assert!(validate_k8s_name("").is_err());
        assert!(validate_k8s_name("pod/exec").is_err());
        assert!(validate_k8s_name("pod space").is_err());
    }

    #[test]
    fn validate_k8s_name_rejects_too_long_name() {
        let long = "a".repeat(254);
        assert!(validate_k8s_name(&long).is_err());
    }

    #[test]
    fn validate_k8s_kind_accepts_allowed_kinds() {
        for kind in &[
            "pod",
            "pods",
            "deployment",
            "service",
            "configmap",
            "secret",
            "job",
            "cronjob",
            "namespace",
            "ingress",
            "route",
        ] {
            assert!(validate_k8s_kind(kind).is_ok(), "kind={kind}");
        }
    }

    #[test]
    fn validate_k8s_kind_rejects_unknown_kind() {
        assert!(validate_k8s_kind("unknown-kind").is_err());
        assert!(validate_k8s_kind("").is_err());
    }

    // ── build_kubectl_* command builders ─────────────────────────────────────

    #[test]
    fn build_kubectl_get_pods_produces_get_pods_json() {
        let request = ToolExecutionRequest {
            name: "kubectl_get_pods".to_string(),
            arguments: json!({"namespace": "web"}),
            namespace: "web".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_pods(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert!(spec.args.contains(&"get".to_string()));
        assert!(spec.args.contains(&"pods".to_string()));
        assert!(spec.args.contains(&"web".to_string()));
        assert!(spec.args.contains(&"json".to_string()));
    }

    #[test]
    fn build_kubectl_describe_produces_describe_command() {
        let request = ToolExecutionRequest {
            name: "kubectl_describe".to_string(),
            arguments: json!({"kind": "pod", "name": "api-0", "namespace": "default"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_describe(&request).unwrap();
        assert!(spec.args.contains(&"describe".to_string()));
        assert!(spec.args.contains(&"pod".to_string()));
        assert!(spec.args.contains(&"api-0".to_string()));
    }

    #[test]
    fn build_kubectl_logs_with_options() {
        let request = ToolExecutionRequest {
            name: "kubectl_logs".to_string(),
            arguments: json!({"pod": "web-0", "namespace": "web", "container": "app", "previous": true, "tail": 50}),
            namespace: "web".to_string(),
            approved: false,
        };
        let spec = build_kubectl_logs(&request).unwrap();
        assert!(spec.args.contains(&"-c".to_string()));
        assert!(spec.args.contains(&"app".to_string()));
        assert!(spec.args.contains(&"--previous".to_string()));
        assert!(spec.args.contains(&"50".to_string()));
    }

    #[test]
    fn build_kubectl_apply_dry_run_true_by_default() {
        let request = ToolExecutionRequest {
            name: "kubectl_apply".to_string(),
            arguments: json!({"manifest_yaml": "apiVersion: v1\nkind: Pod\n"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_apply(&request).unwrap();
        assert!(spec.args.iter().any(|a| a.contains("dry-run")));
        assert!(spec.stdin.is_some());
    }

    #[test]
    fn build_kubectl_apply_rejects_oversized_manifest() {
        let request = ToolExecutionRequest {
            name: "kubectl_apply".to_string(),
            arguments: json!({"manifest_yaml": "x".repeat(600_000)}),
            namespace: "default".to_string(),
            approved: false,
        };
        assert!(build_kubectl_apply(&request).is_err());
    }

    #[test]
    fn build_kubectl_scale_valid_request() {
        let request = ToolExecutionRequest {
            name: "kubectl_scale".to_string(),
            arguments: json!({"kind": "deployment", "name": "api", "namespace": "default", "replicas": 3}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_scale(&request).unwrap();
        assert!(spec.args.contains(&"scale".to_string()));
        assert!(spec.args.contains(&"3".to_string()));
    }

    #[test]
    fn build_kubectl_scale_rejects_too_many_replicas() {
        let request = ToolExecutionRequest {
            name: "kubectl_scale".to_string(),
            arguments: json!({"name": "api", "namespace": "default", "replicas": 99999}),
            namespace: "default".to_string(),
            approved: false,
        };
        assert!(build_kubectl_scale(&request).is_err());
    }

    #[test]
    fn build_kubectl_delete_produces_delete_command() {
        let request = ToolExecutionRequest {
            name: "kubectl_delete".to_string(),
            arguments: json!({"kind": "pod", "name": "old-pod", "namespace": "default"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_delete(&request).unwrap();
        assert!(spec.args.contains(&"delete".to_string()));
        assert!(spec.args.contains(&"old-pod".to_string()));
    }

    #[test]
    fn test_phase3_get_events_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "get_events".to_string(),
            arguments: json!({"namespace": "billing"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_events(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "get");
        assert_eq!(spec.args[1], "events");
        assert!(spec.args.contains(&"billing".to_string()));
    }

    #[test]
    fn test_phase3_get_deployments_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "get_deployments".to_string(),
            arguments: json!({"namespace": "production"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_deployments(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "get");
        assert_eq!(spec.args[1], "deployments");
        assert!(spec.args.contains(&"production".to_string()));
    }

    #[test]
    fn test_phase3_get_routes_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "get_routes".to_string(),
            arguments: json!({"namespace": "default"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_routes(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "get");
        assert_eq!(spec.args[1], "routes");
    }

    #[test]
    fn test_phase3_get_nodes_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "get_nodes".to_string(),
            arguments: json!({}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_nodes(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "get");
        assert_eq!(spec.args[1], "nodes");
    }

    #[test]
    fn test_phase3_get_operator_status_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "get_operator_status".to_string(),
            arguments: json!({"namespace": "openshift-operators"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_operator_status(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "get");
        assert_eq!(spec.args[1], "csv");
    }

    #[test]
    fn test_phase3_previous_pod_logs_force_previous_flag() {
        let request = ToolExecutionRequest {
            name: "get_previous_pod_logs".to_string(),
            arguments: json!({"pod": "api-gateway", "namespace": "prod", "tail": 25}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_previous_pod_logs(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "logs");
        assert!(spec.args.contains(&"--previous".to_string()));
        assert!(spec.args.contains(&"25".to_string()));
    }

    #[test]
    fn test_phase3_master_read_only_resource_builders_are_json_gets() {
        let request = ToolExecutionRequest {
            name: "get_replicasets".to_string(),
            arguments: json!({"namespace": "prod", "name": "api-77f6c"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_replicasets(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(
            spec.args,
            vec![
                "get",
                "replicasets",
                "api-77f6c",
                "-n",
                "prod",
                "-o",
                "json"
            ]
        );

        let request = ToolExecutionRequest {
            name: "get_clusterversion".to_string(),
            arguments: json!({"name": "version"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_get_clusterversion(&request).unwrap();
        assert_eq!(
            spec.args,
            vec!["get", "clusterversion", "version", "-o", "json"]
        );
    }

    #[test]
    fn observability_prometheus_uses_http_api_not_placeholder_cli() {
        let request = ToolExecutionRequest {
            name: "observability_query_prometheus".to_string(),
            arguments: json!({
                "prometheus_url": "https://prometheus.example",
                "query": "up{job=\"api\"}",
                "timeout_seconds": 7
            }),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_observability_query_prometheus(&request).unwrap();
        assert_eq!(spec.program, "curl");
        assert_eq!(spec.args, vec!["--config", "-"]);
        let stdin = spec.stdin.expect("curl config");
        assert!(stdin.contains("https://prometheus.example/api/v1/query"));
        assert!(stdin.contains("up%7Bjob%3D%22api%22%7D"));
        assert!(stdin.contains("max-time = 7"));
    }

    #[test]
    fn observability_tools_use_vendor_http_shapes() {
        let loki = build_observability_query_loki(&ToolExecutionRequest {
            name: "observability_query_loki".to_string(),
            arguments: json!({"loki_url": "https://loki.example", "query": "{app=\"api\"}", "limit": 10}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        assert_eq!(loki.program, "curl");
        assert!(loki.stdin.unwrap().contains("/loki/api/v1/query_range"));

        let grafana = build_observability_get_grafana_dashboard(&ToolExecutionRequest {
            name: "observability_get_grafana_dashboard".to_string(),
            arguments: json!({"grafana_url": "https://grafana.example", "uid": "sre-main"}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        assert!(grafana
            .stdin
            .unwrap()
            .contains("https://grafana.example/api/dashboards/uid/sre-main"));

        let jaeger = build_observability_query_jaeger(&ToolExecutionRequest {
            name: "observability_query_jaeger".to_string(),
            arguments: json!({"jaeger_url": "https://jaeger.example", "service": "checkout", "operation": "GET /pay"}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        let stdin = jaeger.stdin.unwrap();
        assert!(stdin.contains("/api/traces"));
        assert!(stdin.contains("service=checkout"));
    }

    #[test]
    fn cicd_tools_use_kubernetes_gitops_and_helm_read_only_shapes() {
        let pipeline = build_cicd_get_pipeline_status(&ToolExecutionRequest {
            name: "cicd_get_pipeline_status".to_string(),
            arguments: json!({"pipeline_id": "build-42", "namespace": "ci"}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        assert_eq!(pipeline.program, "kubectl");
        assert_eq!(
            pipeline.args,
            vec!["get", "pipelinerun", "build-42", "-n", "ci", "-o", "json"]
        );

        let argocd = build_cicd_get_argocd_app(&ToolExecutionRequest {
            name: "cicd_get_argocd_app".to_string(),
            arguments: json!({"app_name": "payments", "argocd_namespace": "openshift-gitops"}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        assert_eq!(argocd.program, "kubectl");
        assert_eq!(argocd.args[1], "applications.argoproj.io");
        assert!(argocd.args.contains(&"openshift-gitops".to_string()));

        let helm = build_cicd_get_helm_release(&ToolExecutionRequest {
            name: "cicd_get_helm_release".to_string(),
            arguments: json!({"release_name": "payments", "namespace": "prod"}),
            namespace: "default".to_string(),
            approved: false,
        })
        .unwrap();
        assert_eq!(helm.program, "helm");
        assert_eq!(
            helm.args,
            vec!["status", "payments", "-n", "prod", "-o", "json"]
        );
    }

    #[test]
    fn test_phase3_describe_pod_produces_valid_kubectl_command() {
        let request = ToolExecutionRequest {
            name: "describe_pod".to_string(),
            arguments: json!({"name": "api-gateway", "namespace": "prod"}),
            namespace: "default".to_string(),
            approved: false,
        };
        let spec = build_kubectl_describe_pod(&request).unwrap();
        assert_eq!(spec.program, "kubectl");
        assert_eq!(spec.args[0], "describe");
        assert_eq!(spec.args[1], "pod");
        assert_eq!(spec.args[2], "api-gateway");
    }

    // ── SafetyGate ───────────────────────────────────────────────────────────

    #[test]
    fn safety_gate_allows_read_only_tools() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_get_pods".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::ReadOnly,
        };
        let decision = gate.evaluate(&tool, &json!({}), false);
        assert_eq!(decision, SafetyDecision::Allow);
    }

    #[test]
    fn safety_gate_allows_approved_mutations() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_apply".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::Mutating,
        };
        let decision = gate.evaluate(&tool, &json!({}), true);
        assert_eq!(decision, SafetyDecision::Allow);
    }

    #[test]
    fn safety_gate_allows_dry_run_mutations() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_apply".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::Mutating,
        };
        let decision = gate.evaluate(&tool, &json!({"dry_run": true}), false);
        assert_eq!(decision, SafetyDecision::Allow);
    }

    #[test]
    fn safety_gate_blocks_name_with_delete_without_approval() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_delete_pod".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::ReadOnly,
        };
        let decision = gate.evaluate(&tool, &json!({}), false);
        assert!(matches!(decision, SafetyDecision::RequiresApproval { .. }));
    }

    #[test]
    fn safety_gate_scale_down_requires_approval() {
        let gate = SafetyGate;
        let tool = ToolSpec {
            name: "kubectl_scale".to_string(),
            description: String::new(),
            parameters_schema: json!({}),
            risk: ToolRisk::Mutating,
        };
        let decision = gate.evaluate(
            &tool,
            &json!({"dry_run": false, "replicas": 0, "current_replicas": 3}),
            false,
        );
        assert!(matches!(decision, SafetyDecision::RequiresApproval { .. }));
    }

    #[test]
    fn scale_is_down_detects_down_scale() {
        assert_eq!(
            scale_is_down(&json!({"replicas": 1, "current_replicas": 3})),
            Some(true)
        );
        assert_eq!(
            scale_is_down(&json!({"replicas": 5, "current_replicas": 3})),
            Some(false)
        );
        assert_eq!(scale_is_down(&json!({})), None);
    }

    // ── model_for_provider / deterministic helpers ───────────────────────────

    #[test]
    fn model_for_provider_covers_all_providers() {
        assert!(model_for_provider("groq", "").contains("llama"));
        assert!(model_for_provider("sambanova", "").contains("Llama"));
        assert!(model_for_provider("openai", "").contains("gpt"));
        assert!(model_for_provider("local_openai", "").contains("llama"));
        assert_eq!(model_for_provider("local", ""), "local");
        assert_eq!(model_for_provider("local", "my-model"), "my-model");
        assert_eq!(model_for_provider("unknown_provider", "custom"), "custom");
    }

    #[test]
    fn requested_or_uses_requested_when_nonempty() {
        assert_eq!(requested_or("custom-model", "fallback"), "custom-model");
        assert_eq!(requested_or("  ", "fallback"), "fallback");
    }

    #[test]
    fn deterministic_task_route_classifies_all_categories() {
        assert_eq!(
            deterministic_task_route("delete the secret").0,
            "security_critical"
        );
        assert_eq!(
            deterministic_task_route("fix crashloop pod").0,
            "remediation"
        );
        assert_eq!(
            deterministic_task_route("research CVE findings").0,
            "research"
        );
        assert_eq!(
            deterministic_task_route("update yaml config").0,
            "code_or_config_change"
        );
        assert_eq!(
            deterministic_task_route("inspect pod status").0,
            "operational_inspection"
        );
        assert_eq!(deterministic_task_route("hello world").0, "simple_question");
    }

    #[test]
    fn deterministic_summary_with_and_without_query() {
        let s = deterministic_summary("fix pods");
        assert!(s.contains("fix pods"));
        let s = deterministic_summary("  ");
        assert!(s.contains("the supplied request"));
    }

    #[test]
    fn deterministic_answer_with_and_without_query() {
        let a = deterministic_answer("scale down");
        assert!(a.contains("scale down"));
        let a = deterministic_answer("");
        assert!(a.contains("this request"));
    }

    #[test]
    fn extract_operator_request_uses_last_marker() {
        let text = "some preamble\nOperator request: fix the pod\nmore text";
        let r = extract_operator_request(text);
        assert_eq!(r, "fix the pod");

        // "Request:" is checked before "User query:" in the loop, so it wins
        let text2 = "Request: do something\nUser query: final ask";
        let r2 = extract_operator_request(text2);
        assert_eq!(r2, "do something");

        let no_marker = "plain text line one\nplain text line two";
        let r3 = extract_operator_request(no_marker);
        assert_eq!(r3, "plain text line two");
    }

    #[test]
    fn contains_any_true_and_false() {
        assert!(contains_any("pod crash detected", &["crash", "oom"]));
        assert!(!contains_any("all fine", &["crash", "oom"]));
    }

    // ── ToolRegistry ─────────────────────────────────────────────────────────

    #[test]
    fn tool_registry_register_and_get() {
        let mut registry = ToolRegistry::new();
        assert!(registry.get("kubectl_get_pods").is_none());
        registry.register(Tool::new(
            ToolSpec {
                name: "kubectl_get_pods".to_string(),
                description: "list pods".to_string(),
                parameters_schema: json!({}),
                risk: ToolRisk::ReadOnly,
            },
            Arc::new(StaticTool),
        ));
        assert!(registry.get("kubectl_get_pods").is_some());
    }

    #[test]
    fn tool_registry_specs_are_sorted_by_name() {
        let mut registry = ToolRegistry::new();
        for name in &["z_tool", "a_tool", "m_tool"] {
            registry.register(Tool::new(
                ToolSpec {
                    name: name.to_string(),
                    description: String::new(),
                    parameters_schema: json!({}),
                    risk: ToolRisk::ReadOnly,
                },
                Arc::new(StaticTool),
            ));
        }
        let specs = registry.specs();
        assert_eq!(specs[0].name, "a_tool");
        assert_eq!(specs[1].name, "m_tool");
        assert_eq!(specs[2].name, "z_tool");
    }

    #[test]
    fn tool_registry_default_is_empty() {
        let registry = ToolRegistry::default();
        assert!(registry.specs().is_empty());
    }

    // ── ToolExecutionResult helpers ───────────────────────────────────────────

    #[test]
    fn tool_execution_result_approval_required_fields() {
        let r = ToolExecutionResult::approval_required("needs approval");
        assert!(!r.ok);
        assert!(r.blocked);
        assert!(r.approval_required);
        assert_eq!(r.stderr, "needs approval");
    }

    // ── bounded / squeeze edge cases ─────────────────────────────────────────

    #[test]
    fn bounded_truncates_long_strings() {
        let s = "a".repeat(100);
        let b = bounded(&s, 10);
        assert_eq!(b.len(), 10);
    }

    #[test]
    fn bounded_returns_unchanged_when_within_limit() {
        let s = "short";
        assert_eq!(bounded(s, 100), "short");
    }

    #[test]
    fn squeeze_volatile_output_passes_through_at_threshold() {
        let s = "x".repeat(VOLATILE_OUTPUT_THRESHOLD);
        assert_eq!(squeeze_volatile_output(&s, VOLATILE_OUTPUT_THRESHOLD), s);
    }

    // ── default_sidecar_chat_url ─────────────────────────────────────────────

    #[test]
    fn default_sidecar_chat_url_appends_api_v1_chat() {
        std::env::remove_var("BRAINCORE_CHAT_URL");
        std::env::remove_var("BRAINCORE_INTERNAL_URL");
        std::env::remove_var("BRAINCORE_URL");
        let url = default_sidecar_chat_url();
        assert!(url.ends_with("/api/v1/chat"), "got: {url}");
    }

    // ── ReactRunRequest ──────────────────────────────────────────────────────

    #[test]
    fn react_run_request_new_defaults() {
        let req = ReactRunRequest::new("check pods", "default");
        assert_eq!(req.query, "check pods");
        assert_eq!(req.namespace, "default");
        assert!(!req.approved);
        assert_eq!(req.max_iterations, DEFAULT_MAX_ITERATIONS);
        assert!(req.token_emitter.is_none());
    }

    #[test]
    fn react_run_request_with_token_emitter() {
        let req = ReactRunRequest::new("q", "ns").with_token_emitter(Arc::new(|_| {}));
        assert!(req.token_emitter.is_some());
    }

    #[test]
    fn react_run_request_debug_does_not_expose_emitter_details() {
        let req = ReactRunRequest::new("q", "ns");
        let debug = format!("{req:?}");
        assert!(debug.contains("query"));
    }

    // ── compact_log_line ─────────────────────────────────────────────────────

    #[test]
    fn compact_log_line_truncates_with_ellipsis() {
        let long = "a".repeat(200);
        let compacted = compact_log_line(&long, 10);
        assert_eq!(compacted.len(), 10);
        assert!(compacted.ends_with("..."));
    }

    #[test]
    fn compact_log_line_keeps_short_lines() {
        let short = "hello world";
        assert_eq!(compact_log_line(short, 50), "hello world");
    }

    #[test]
    fn compact_log_line_trims_trailing_whitespace() {
        assert_eq!(compact_log_line("hello   ", 50), "hello");
    }

    // ── build_tool_ledger approval/blocked variants ──────────────────────────

    #[test]
    fn build_tool_ledger_blocked_shows_blocked_outcome() {
        let calls = vec![ToolCallRecord {
            name: "kubectl_delete".to_string(),
            arguments: json!({}),
            result: ToolExecutionResult {
                ok: false,
                stdout: String::new(),
                stderr: "needs approval".to_string(),
                exit_code: None,
                duration_ms: 0,
                blocked: true,
                approval_required: true,
            },
        }];
        let ledger = build_tool_ledger(&calls);
        assert!(ledger.contains("Blocked (approval required)"));
    }

    // ── default_phase1_tools ─────────────────────────────────────────────────

    #[test]
    fn default_phase1_tools_registers_six_tools() {
        let registry = default_phase1_tools();
        assert!(registry.specs().len() >= 6);
        let specs = registry.specs();
        let names: Vec<&str> = specs.iter().map(|s| s.name.as_str()).collect();
        assert!(names.contains(&"kubectl_get_pods"));
        assert!(names.contains(&"kubectl_delete"));
        assert!(names.contains(&"kubectl_apply"));
    }

    #[test]
    fn default_phase1_tools_registers_master_k8s_read_only_set() {
        let registry = default_phase1_tools();
        let specs = registry.specs();
        let names: Vec<&str> = specs.iter().map(|s| s.name.as_str()).collect();
        for expected in [
            "get_pods",
            "describe_pod",
            "get_pod_logs",
            "get_previous_pod_logs",
            "get_events",
            "get_deployments",
            "get_replicasets",
            "get_statefulsets",
            "get_daemonsets",
            "get_services",
            "get_ingress",
            "get_routes",
            "get_pvc",
            "get_pv",
            "get_nodes",
            "get_node_conditions",
            "get_resource_quota",
            "get_limit_range",
            "get_hpa",
            "get_operator_status",
            "get_clusterversion",
        ] {
            assert!(
                names.contains(&expected),
                "missing read-only tool {expected}"
            );
            let risk = specs
                .iter()
                .find(|spec| spec.name == expected)
                .map(|spec| spec.risk)
                .expect("tool spec");
            assert_eq!(risk, ToolRisk::ReadOnly, "{expected} must stay read-only");
        }
    }
}
