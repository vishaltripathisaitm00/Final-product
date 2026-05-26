//! Persistent episodic memory for the neural-engine ReAct loop.

use std::{sync::Arc, time::Duration};

use async_trait::async_trait;
use chrono::{DateTime, Utc};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use uuid::Uuid;

use crate::react::{AgentState, MemoryMessage, ToolCallRecord};

const DEFAULT_MEMORY_TIMEOUT: Duration = Duration::from_secs(30);

#[derive(Debug, thiserror::Error)]
pub enum MemoryError {
    #[error("memory store unavailable: {0}")]
    Unavailable(String),
    #[error("memory store rejected request: {0}")]
    Rejected(String),
    #[error("memory response parse failed: {0}")]
    Parse(String),
}

pub type MemoryResult<T> = Result<T, MemoryError>;

/// Outcome label optimized for filtering and few-shot selection.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EpisodeOutcome {
    Success,
    Failed,
    ApprovalRequired,
}

/// Complete run episode persisted after every neural-engine session.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Episode {
    pub episode_id: String,
    pub session_id: String,
    pub user_query: String,
    pub namespace: String,
    pub messages: Vec<MemoryMessage>,
    pub final_answer: String,
    pub outcome: EpisodeOutcome,
    pub state: AgentState,
    pub tool_calls: Vec<ToolCallRecord>,
    pub tags: Vec<String>,
    pub timestamp: DateTime<Utc>,
    #[serde(default)]
    pub metadata: Value,
}

impl Episode {
    #[allow(clippy::too_many_arguments)]
    pub fn from_run(
        session_id: impl Into<String>,
        user_query: impl Into<String>,
        namespace: impl Into<String>,
        messages: Vec<MemoryMessage>,
        final_answer: impl Into<String>,
        state: AgentState,
        tool_calls: Vec<ToolCallRecord>,
        tags: Vec<String>,
        metadata: Value,
    ) -> Self {
        let outcome = match state {
            AgentState::Finished => EpisodeOutcome::Success,
            AgentState::AwaitingApproval => EpisodeOutcome::ApprovalRequired,
            _ => EpisodeOutcome::Failed,
        };
        Self {
            episode_id: Uuid::new_v4().to_string(),
            session_id: session_id.into(),
            user_query: user_query.into(),
            namespace: namespace.into(),
            messages,
            final_answer: final_answer.into(),
            outcome,
            state,
            tool_calls,
            tags: stable_tags(tags),
            timestamp: Utc::now(),
            metadata,
        }
    }

    pub fn compact_text(&self) -> String {
        let tools = self
            .tool_calls
            .iter()
            .map(|call| call.name.as_str())
            .collect::<Vec<_>>()
            .join(", ");
        format!(
            "query: {}\nnamespace: {}\noutcome: {:?}\ntools: {}\nanswer: {}\ntags: {}",
            self.user_query,
            self.namespace,
            self.outcome,
            tools,
            self.final_answer,
            self.tags.join(", ")
        )
    }
}

/// Search result returned before a new ReAct run.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SimilarEpisode {
    pub episode_id: String,
    pub session_id: String,
    pub user_query: String,
    pub namespace: String,
    pub outcome: EpisodeOutcome,
    pub final_answer: String,
    pub tags: Vec<String>,
    pub relevance: f32,
    pub timestamp: DateTime<Utc>,
}

impl SimilarEpisode {
    pub fn as_few_shot_line(&self, index: usize) -> String {
        format!(
            "{}. query=`{}` namespace=`{}` outcome={:?} answer=`{}` tags=[{}]",
            index,
            self.user_query,
            self.namespace,
            self.outcome,
            self.final_answer,
            self.tags.join(", ")
        )
    }
}

#[async_trait]
pub trait MemoryStore: Send + Sync {
    async fn store_episode(&self, episode: &Episode) -> MemoryResult<()>;
    async fn search_similar(&self, query: &str, top_k: usize) -> MemoryResult<Vec<SimilarEpisode>>;
}

#[derive(Clone)]
pub struct HttpMemoryStore {
    base_url: String,
    http: Client,
    token: Option<String>,
    timeout: Duration,
}

impl HttpMemoryStore {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: normalize_memory_base(base_url.into()),
            http: Client::new(),
            token: std::env::var("BRAINCORE_INTERNAL_TOKEN")
                .ok()
                .filter(|value| !value.trim().is_empty()),
            timeout: DEFAULT_MEMORY_TIMEOUT,
        }
    }

    pub fn from_env() -> Self {
        let base_url = std::env::var("BRAINCORE_MEMORY_URL")
            .ok()
            .filter(|value| !value.trim().is_empty())
            .unwrap_or_else(default_memory_base_url);
        Self::new(base_url)
    }

    pub fn with_timeout(mut self, timeout: Duration) -> Self {
        self.timeout = timeout;
        self
    }

    fn endpoint(&self, suffix: &str) -> String {
        format!("{}/{}", self.base_url.trim_end_matches('/'), suffix)
    }

    fn post(&self, suffix: &str) -> reqwest::RequestBuilder {
        let mut builder = self
            .http
            .post(self.endpoint(suffix))
            .timeout(self.timeout)
            .header("accept", "application/json");
        if let Some(token) = &self.token {
            builder = builder.header("X-Internal-Token", token);
        }
        builder
    }
}

#[async_trait]
impl MemoryStore for HttpMemoryStore {
    async fn store_episode(&self, episode: &Episode) -> MemoryResult<()> {
        let response = self
            .post("store")
            .json(episode)
            .send()
            .await
            .map_err(|error| MemoryError::Unavailable(error.to_string()))?;
        let status = response.status();
        let body = response
            .text()
            .await
            .map_err(|error| MemoryError::Unavailable(error.to_string()))?;
        if status.is_success() {
            Ok(())
        } else {
            Err(MemoryError::Rejected(format!(
                "HTTP {}: {}",
                status.as_u16(),
                bounded(&body, 2_000)
            )))
        }
    }

    async fn search_similar(&self, query: &str, top_k: usize) -> MemoryResult<Vec<SimilarEpisode>> {
        #[derive(Serialize)]
        struct SearchRequest<'a> {
            query: &'a str,
            top_k: usize,
        }

        #[derive(Deserialize)]
        struct SearchResponse {
            matches: Vec<SimilarEpisode>,
        }

        let response = self
            .post("search")
            .json(&SearchRequest {
                query,
                top_k: top_k.clamp(1, 10),
            })
            .send()
            .await
            .map_err(|error| MemoryError::Unavailable(error.to_string()))?;
        let status = response.status();
        let body = response
            .text()
            .await
            .map_err(|error| MemoryError::Unavailable(error.to_string()))?;
        if !status.is_success() {
            return Err(MemoryError::Rejected(format!(
                "HTTP {}: {}",
                status.as_u16(),
                bounded(&body, 2_000)
            )));
        }
        serde_json::from_str::<SearchResponse>(&body)
            .map(|response| response.matches)
            .map_err(|error| MemoryError::Parse(error.to_string()))
    }
}

impl From<HttpMemoryStore> for Arc<dyn MemoryStore> {
    fn from(value: HttpMemoryStore) -> Self {
        Arc::new(value)
    }
}

pub fn derive_episode_tags(
    query: &str,
    namespace: &str,
    state: AgentState,
    tool_calls: &[ToolCallRecord],
) -> Vec<String> {
    let lower = query.to_ascii_lowercase();
    let mut tags = vec![
        "react".to_string(),
        "phase2".to_string(),
        format!("namespace:{namespace}"),
        format!("state:{:?}", state).to_ascii_lowercase(),
    ];
    for (needle, tag) in [
        ("pod", "pod"),
        ("crash", "crashloop"),
        ("image", "image"),
        ("oom", "oom"),
        ("memory", "memory"),
        ("scale", "scale"),
        ("delete", "delete"),
        ("deploy", "deploy"),
        ("apply", "apply"),
        ("log", "logs"),
    ] {
        if lower.contains(needle) {
            tags.push(tag.to_string());
        }
    }
    for call in tool_calls {
        tags.push(format!("tool:{}", call.name));
    }
    stable_tags(tags)
}

pub fn few_shot_context(matches: &[SimilarEpisode]) -> Option<String> {
    if matches.is_empty() {
        return None;
    }
    let lines = matches
        .iter()
        .take(3)
        .enumerate()
        .map(|(index, item)| item.as_few_shot_line(index + 1))
        .collect::<Vec<_>>()
        .join("\n");
    Some(format!(
        "Similar past INDRAJALA episodes. Use only as few-shot operational memory, not as current cluster truth:\n{lines}"
    ))
}

fn stable_tags(tags: Vec<String>) -> Vec<String> {
    let mut tags = tags
        .into_iter()
        .map(|tag| tag.trim().to_ascii_lowercase())
        .filter(|tag| !tag.is_empty())
        .collect::<Vec<_>>();
    tags.sort();
    tags.dedup();
    tags
}

fn default_memory_base_url() -> String {
    let base = std::env::var("BRAINCORE_INTERNAL_URL")
        .or_else(|_| std::env::var("BRAINCORE_URL"))
        .unwrap_or_else(|_| "http://127.0.0.1:8000".to_string());
    normalize_memory_base(base)
}

fn normalize_memory_base(url: String) -> String {
    let trimmed = url.trim_end_matches('/');
    if trimmed.ends_with("/memory") {
        trimmed.to_string()
    } else if trimmed.ends_with("/api/v1") {
        format!("{trimmed}/memory")
    } else {
        format!("{trimmed}/api/v1/memory")
    }
}

fn bounded(value: &str, limit: usize) -> String {
    if value.len() <= limit {
        return value.to_string();
    }
    value.chars().take(limit).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::react::{MemoryRole, ToolExecutionResult};

    #[test]
    fn episode_compact_text_includes_core_fields() {
        let episode = Episode::from_run(
            "session-1",
            "fix pod",
            "web",
            vec![MemoryMessage::new(MemoryRole::User, "fix pod")],
            "inspected pods",
            AgentState::Finished,
            vec![ToolCallRecord {
                name: "kubectl_get_pods".to_string(),
                arguments: serde_json::json!({}),
                result: ToolExecutionResult {
                    ok: true,
                    stdout: String::new(),
                    stderr: String::new(),
                    exit_code: Some(0),
                    duration_ms: 1,
                    blocked: false,
                    approval_required: false,
                },
            }],
            vec!["pod".to_string()],
            serde_json::json!({}),
        );
        let text = episode.compact_text();
        assert!(text.contains("fix pod"));
        assert!(text.contains("kubectl_get_pods"));
    }

    #[test]
    fn tags_are_stable_and_deduped() {
        let tags = derive_episode_tags(
            "Fix pod memory OOM",
            "web",
            AgentState::Finished,
            &[ToolCallRecord {
                name: "kubectl_logs".to_string(),
                arguments: serde_json::json!({}),
                result: ToolExecutionResult {
                    ok: true,
                    stdout: String::new(),
                    stderr: String::new(),
                    exit_code: Some(0),
                    duration_ms: 1,
                    blocked: false,
                    approval_required: false,
                },
            }],
        );
        assert!(tags.windows(2).all(|pair| pair[0] <= pair[1]));
        assert!(tags.contains(&"oom".to_string()));
        assert!(tags.contains(&"tool:kubectl_logs".to_string()));
    }

    // ── few_shot_context ─────────────────────────────────────────────────────

    #[test]
    fn few_shot_context_returns_none_for_empty_matches() {
        assert!(few_shot_context(&[]).is_none());
    }

    #[test]
    fn few_shot_context_returns_some_for_matches() {
        let ep = SimilarEpisode {
            episode_id: "e1".to_string(),
            session_id: "s1".to_string(),
            user_query: "check pods".to_string(),
            namespace: "default".to_string(),
            outcome: EpisodeOutcome::Success,
            final_answer: "all good".to_string(),
            tags: vec!["pod".to_string()],
            relevance: 0.9,
            timestamp: Utc::now(),
        };
        let ctx = few_shot_context(&[ep]).unwrap();
        assert!(ctx.contains("Similar past INDRAJALA episodes"));
        assert!(ctx.contains("check pods"));
    }

    #[test]
    fn few_shot_context_caps_at_three_episodes() {
        let episodes: Vec<SimilarEpisode> = (1..=5)
            .map(|i| SimilarEpisode {
                episode_id: format!("e{i}"),
                session_id: format!("s{i}"),
                user_query: format!("query {i}"),
                namespace: "default".to_string(),
                outcome: EpisodeOutcome::Success,
                final_answer: format!("answer {i}"),
                tags: vec![],
                relevance: 0.5,
                timestamp: Utc::now(),
            })
            .collect();
        let ctx = few_shot_context(&episodes).unwrap();
        assert!(ctx.contains("query 1"));
        assert!(ctx.contains("query 3"));
        assert!(!ctx.contains("query 4"));
    }

    // ── SimilarEpisode::as_few_shot_line ─────────────────────────────────────

    #[test]
    fn similar_episode_as_few_shot_line_contains_all_fields() {
        let ep = SimilarEpisode {
            episode_id: "e1".to_string(),
            session_id: "s1".to_string(),
            user_query: "fix oom".to_string(),
            namespace: "prod".to_string(),
            outcome: EpisodeOutcome::Failed,
            final_answer: "couldn't fix".to_string(),
            tags: vec!["oom".to_string()],
            relevance: 0.7,
            timestamp: Utc::now(),
        };
        let line = ep.as_few_shot_line(2);
        assert!(line.starts_with("2."));
        assert!(line.contains("fix oom"));
        assert!(line.contains("prod"));
        assert!(line.contains("Failed"));
    }

    // ── Episode::from_run outcome derivation ─────────────────────────────────

    #[test]
    fn episode_from_run_finished_is_success() {
        let ep = Episode::from_run(
            "s",
            "q",
            "ns",
            vec![],
            "ans",
            AgentState::Finished,
            vec![],
            vec![],
            serde_json::json!({}),
        );
        assert_eq!(ep.outcome, EpisodeOutcome::Success);
    }

    #[test]
    fn episode_from_run_awaiting_approval_outcome() {
        let ep = Episode::from_run(
            "s",
            "q",
            "ns",
            vec![],
            "ans",
            AgentState::AwaitingApproval,
            vec![],
            vec![],
            serde_json::json!({}),
        );
        assert_eq!(ep.outcome, EpisodeOutcome::ApprovalRequired);
    }

    #[test]
    fn episode_from_run_error_is_failed() {
        let ep = Episode::from_run(
            "s",
            "q",
            "ns",
            vec![],
            "ans",
            AgentState::Error,
            vec![],
            vec![],
            serde_json::json!({}),
        );
        assert_eq!(ep.outcome, EpisodeOutcome::Failed);
    }

    // ── normalize_memory_base ─────────────────────────────────────────────────

    #[test]
    fn normalize_memory_base_appends_api_v1_memory_for_bare_url() {
        let url = normalize_memory_base("http://127.0.0.1:8000".to_string());
        assert!(url.ends_with("/api/v1/memory"), "got: {url}");
    }

    #[test]
    fn normalize_memory_base_appends_memory_for_api_v1_url() {
        let url = normalize_memory_base("http://host/api/v1".to_string());
        assert_eq!(url, "http://host/api/v1/memory");
    }

    #[test]
    fn normalize_memory_base_is_idempotent_for_memory_url() {
        let url = normalize_memory_base("http://host/api/v1/memory".to_string());
        assert_eq!(url, "http://host/api/v1/memory");
    }

    // ── derive_episode_tags ───────────────────────────────────────────────────

    #[test]
    fn derive_episode_tags_covers_all_keyword_tags() {
        let tags = derive_episode_tags(
            "crash image oom scale delete deploy apply log",
            "ns",
            AgentState::Finished,
            &[],
        );
        for expected in &[
            "crashloop",
            "image",
            "oom",
            "scale",
            "delete",
            "deploy",
            "apply",
            "logs",
        ] {
            assert!(
                tags.contains(&expected.to_string()),
                "missing tag: {expected}"
            );
        }
    }
}
