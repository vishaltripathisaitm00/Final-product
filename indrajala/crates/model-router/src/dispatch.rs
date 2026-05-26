//! Provider-agnostic chat dispatch.
//!
//! A single [`CompletionRequest`] is formatted per provider — OpenAI-compatible
//! providers (Groq, Cerebras, SambaNova, OpenRouter, OpenAI) share one wire
//! format; Anthropic uses its Messages API; `Local` is served by an injected
//! [`LocalEngine`] so air-gapped GGUF inference never depends on this crate.

use std::time::Duration;

use futures::StreamExt;
use serde::{Deserialize, Serialize};

use crate::Provider;

/// Role of a single chat turn.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Role {
    System,
    User,
    Assistant,
}

impl Role {
    fn as_str(self) -> &'static str {
        match self {
            Role::System => "system",
            Role::User => "user",
            Role::Assistant => "assistant",
        }
    }
}

/// One provider-agnostic chat turn.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChatMessage {
    pub role: Role,
    pub content: String,
}

impl ChatMessage {
    pub fn system(content: impl Into<String>) -> Self {
        Self {
            role: Role::System,
            content: content.into(),
        }
    }
    pub fn user(content: impl Into<String>) -> Self {
        Self {
            role: Role::User,
            content: content.into(),
        }
    }
    pub fn assistant(content: impl Into<String>) -> Self {
        Self {
            role: Role::Assistant,
            content: content.into(),
        }
    }
}

/// A completion request, independent of any provider wire format.
#[derive(Debug, Clone, PartialEq)]
pub struct CompletionRequest {
    pub messages: Vec<ChatMessage>,
    pub max_tokens: u32,
    pub temperature: f32,
}

impl CompletionRequest {
    /// Build a deterministic single-shot system+user request.
    pub fn single(system: &str, user: &str, max_tokens: u32) -> Self {
        Self {
            messages: vec![ChatMessage::system(system), ChatMessage::user(user)],
            max_tokens,
            temperature: 0.1,
        }
    }
}

/// Token accounting for one completed call.
#[derive(Debug, Clone, Copy, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct TokenUsage {
    pub prompt_tokens: u32,
    pub completion_tokens: u32,
}

/// A successful completion plus the metadata the router needs for accounting.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct CompletionResponse {
    pub content: String,
    pub provider: Provider,
    pub model: String,
    pub usage: TokenUsage,
    pub latency_ms: u64,
}

/// How a provider's HTTP API is shaped.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ApiStyle {
    /// `POST /chat/completions` with `choices[].message.content` — Groq, Cerebras,
    /// SambaNova, OpenRouter, OpenAI.
    OpenAiCompatible,
    /// `POST /messages` with top-level `system` and `content[].text` — Anthropic.
    Anthropic,
    /// Served in-process by a [`LocalEngine`]; no HTTP.
    Local,
}

/// Connection details for one provider.
#[derive(Debug, Clone)]
pub struct ProviderEndpoint {
    pub provider: Provider,
    pub style: ApiStyle,
    pub base_url: String,
    pub api_key: String,
    /// `anthropic-version` header value; only used for [`ApiStyle::Anthropic`].
    pub anthropic_version: String,
}

impl ProviderEndpoint {
    /// Default endpoint for `provider` with no key configured.
    pub fn defaults_for(provider: Provider) -> Self {
        let (style, base_url) = match provider {
            Provider::Groq => (ApiStyle::OpenAiCompatible, "https://api.groq.com/openai/v1"),
            Provider::Cerebras => (ApiStyle::OpenAiCompatible, "https://api.cerebras.ai/v1"),
            Provider::Sambanova => (ApiStyle::OpenAiCompatible, "https://api.sambanova.ai/v1"),
            Provider::OpenRouter => (ApiStyle::OpenAiCompatible, "https://openrouter.ai/api/v1"),
            Provider::OpenAi => (ApiStyle::OpenAiCompatible, "https://api.openai.com/v1"),
            Provider::Anthropic => (ApiStyle::Anthropic, "https://api.anthropic.com/v1"),
            Provider::Local => (ApiStyle::Local, ""),
        };
        Self {
            provider,
            style,
            base_url: base_url.to_string(),
            api_key: String::new(),
            anthropic_version: "2023-06-01".to_string(),
        }
    }

    /// Environment variable that holds this provider's API key.
    pub fn env_key(provider: Provider) -> &'static str {
        match provider {
            Provider::Groq => "GROQ_API_KEY",
            Provider::Cerebras => "CEREBRAS_API_KEY",
            Provider::Sambanova => "SAMBANOVA_API_KEY",
            Provider::OpenRouter => "OPENROUTER_API_KEY",
            Provider::OpenAi => "OPENAI_API_KEY",
            Provider::Anthropic => "ANTHROPIC_API_KEY",
            Provider::Local => "",
        }
    }

    pub fn has_key(&self) -> bool {
        self.style == ApiStyle::Local || !self.api_key.trim().is_empty()
    }
}

/// In-process inference backend for [`Provider::Local`].
///
/// `braincore` (GGUF via Burn) implements this so the router can fall back to
/// fully offline inference without this crate depending on the model runtime.
#[async_trait::async_trait]
pub trait LocalEngine: Send + Sync {
    async fn complete(&self, request: &CompletionRequest) -> anyhow::Result<String>;
}

/// Errors raised while talking to a single provider.
#[derive(Debug, thiserror::Error)]
pub enum DispatchError {
    #[error("{0}: API key not configured")]
    MissingApiKey(Provider),
    #[error("{provider}: HTTP {status}: {body}")]
    Http {
        provider: Provider,
        status: u16,
        body: String,
    },
    #[error("{0}: rate limited")]
    RateLimited(Provider),
    #[error("{provider}: transport error: {detail}")]
    Transport { provider: Provider, detail: String },
    #[error("{provider}: malformed response: {detail}")]
    Parse { provider: Provider, detail: String },
    #[error("{0}: empty response")]
    Empty(Provider),
    #[error("local inference engine not registered")]
    NoLocalEngine,
    #[error("local inference failed: {0}")]
    Local(String),
}

const MAX_ERROR_BODY: usize = 2_048;

/// Send one request to one provider and return the parsed content + usage.
///
/// `latency_ms` is filled by the caller; this function only does I/O + parsing.
pub(crate) async fn dispatch_once(
    http: &reqwest::Client,
    endpoint: &ProviderEndpoint,
    model: &str,
    request: &CompletionRequest,
    timeout: Duration,
    local: Option<&dyn LocalEngine>,
) -> Result<(String, TokenUsage), DispatchError> {
    match endpoint.style {
        ApiStyle::Local => {
            let engine = local.ok_or(DispatchError::NoLocalEngine)?;
            let content = engine
                .complete(request)
                .await
                .map_err(|e| DispatchError::Local(e.to_string()))?;
            let usage = approx_usage(request, &content);
            Ok((content, usage))
        }
        ApiStyle::OpenAiCompatible => {
            if endpoint.api_key.trim().is_empty() {
                return Err(DispatchError::MissingApiKey(endpoint.provider));
            }
            let body = openai_body(model, request, false);
            let resp = http
                .post(format!(
                    "{}/chat/completions",
                    endpoint.base_url.trim_end_matches('/')
                ))
                .bearer_auth(&endpoint.api_key)
                .json(&body)
                .timeout(timeout)
                .send()
                .await
                .map_err(|e| DispatchError::Transport {
                    provider: endpoint.provider,
                    detail: e.to_string(),
                })?;
            let (status, text) = read_response(endpoint.provider, resp).await?;
            check_status(endpoint.provider, status, &text)?;
            parse_openai(endpoint.provider, &text)
        }
        ApiStyle::Anthropic => {
            if endpoint.api_key.trim().is_empty() {
                return Err(DispatchError::MissingApiKey(endpoint.provider));
            }
            let body = anthropic_body(model, request);
            let resp = http
                .post(format!(
                    "{}/messages",
                    endpoint.base_url.trim_end_matches('/')
                ))
                .header("x-api-key", &endpoint.api_key)
                .header("anthropic-version", &endpoint.anthropic_version)
                .json(&body)
                .timeout(timeout)
                .send()
                .await
                .map_err(|e| DispatchError::Transport {
                    provider: endpoint.provider,
                    detail: e.to_string(),
                })?;
            let (status, text) = read_response(endpoint.provider, resp).await?;
            check_status(endpoint.provider, status, &text)?;
            parse_anthropic(endpoint.provider, &text)
        }
    }
}

async fn read_response(
    provider: Provider,
    resp: reqwest::Response,
) -> Result<(u16, String), DispatchError> {
    let status = resp.status().as_u16();
    let text = resp.text().await.map_err(|e| DispatchError::Transport {
        provider,
        detail: format!("reading body: {e}"),
    })?;
    Ok((status, text))
}

fn check_status(provider: Provider, status: u16, body: &str) -> Result<(), DispatchError> {
    if status == 429 {
        return Err(DispatchError::RateLimited(provider));
    }
    if !(200..300).contains(&status) {
        return Err(DispatchError::Http {
            provider,
            status,
            body: body.chars().take(MAX_ERROR_BODY).collect(),
        });
    }
    Ok(())
}

// --- OpenAI-compatible wire format ---

fn openai_body(model: &str, request: &CompletionRequest, stream: bool) -> serde_json::Value {
    let messages: Vec<_> = request
        .messages
        .iter()
        .map(|m| serde_json::json!({ "role": m.role.as_str(), "content": m.content }))
        .collect();
    serde_json::json!({
        "model": model,
        "messages": messages,
        "temperature": request.temperature,
        "max_tokens": request.max_tokens,
        "stream": stream,
    })
}

/// Extract the content delta from one OpenAI-compatible streaming `data:`
/// payload. Returns `None` for role-only deltas, empty content, and `[DONE]`.
pub(crate) fn extract_delta(data: &str) -> Option<String> {
    let value: serde_json::Value = serde_json::from_str(data).ok()?;
    let content = value["choices"][0]["delta"]["content"].as_str()?;
    (!content.is_empty()).then(|| content.to_string())
}

/// Stream completion deltas from an OpenAI-compatible provider over SSE.
/// Tokens arrive as they are generated; `[DONE]` ends the stream.
pub(crate) async fn dispatch_stream(
    http: &reqwest::Client,
    endpoint: &ProviderEndpoint,
    model: &str,
    request: &CompletionRequest,
    timeout: Duration,
) -> Result<impl futures::Stream<Item = Result<String, DispatchError>>, DispatchError> {
    if endpoint.style != ApiStyle::OpenAiCompatible {
        return Err(DispatchError::Parse {
            provider: endpoint.provider,
            detail: "streaming is implemented only for OpenAI-compatible providers".to_string(),
        });
    }
    if endpoint.api_key.trim().is_empty() {
        return Err(DispatchError::MissingApiKey(endpoint.provider));
    }

    let provider = endpoint.provider;
    let body = openai_body(model, request, true);
    let resp = http
        .post(format!(
            "{}/chat/completions",
            endpoint.base_url.trim_end_matches('/')
        ))
        .bearer_auth(&endpoint.api_key)
        .json(&body)
        .timeout(timeout)
        .send()
        .await
        .map_err(|e| DispatchError::Transport {
            provider,
            detail: e.to_string(),
        })?;

    let status = resp.status().as_u16();
    if status == 429 {
        return Err(DispatchError::RateLimited(provider));
    }
    if !(200..300).contains(&status) {
        let text = resp.text().await.unwrap_or_default();
        return Err(DispatchError::Http {
            provider,
            status,
            body: text.chars().take(MAX_ERROR_BODY).collect(),
        });
    }

    Ok(async_stream::stream! {
        let mut bytes = resp.bytes_stream();
        let mut buf = String::new();
        while let Some(chunk) = bytes.next().await {
            match chunk {
                Ok(part) => buf.push_str(&String::from_utf8_lossy(&part)),
                Err(e) => {
                    yield Err(DispatchError::Transport { provider, detail: e.to_string() });
                    return;
                }
            }
            // Drain every complete `\n`-terminated SSE line from the buffer.
            while let Some(nl) = buf.find('\n') {
                let line: String = buf.drain(..=nl).collect();
                let Some(data) = line.trim().strip_prefix("data:") else { continue };
                let data = data.trim();
                if data == "[DONE]" {
                    return;
                }
                if let Some(delta) = extract_delta(data) {
                    yield Ok(delta);
                }
            }
        }
    })
}

fn parse_openai(provider: Provider, body: &str) -> Result<(String, TokenUsage), DispatchError> {
    let v: serde_json::Value = serde_json::from_str(body).map_err(|e| DispatchError::Parse {
        provider,
        detail: e.to_string(),
    })?;
    let content = v["choices"][0]["message"]["content"]
        .as_str()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or(DispatchError::Empty(provider))?;
    let usage = TokenUsage {
        prompt_tokens: v["usage"]["prompt_tokens"].as_u64().unwrap_or(0) as u32,
        completion_tokens: v["usage"]["completion_tokens"].as_u64().unwrap_or(0) as u32,
    };
    Ok((content, usage))
}

// --- Anthropic Messages wire format ---

fn anthropic_body(model: &str, request: &CompletionRequest) -> serde_json::Value {
    // Anthropic carries the system prompt at the top level and only accepts
    // user/assistant turns inside `messages`.
    let system = request
        .messages
        .iter()
        .filter(|m| m.role == Role::System)
        .map(|m| m.content.as_str())
        .collect::<Vec<_>>()
        .join("\n\n");
    let messages: Vec<_> = request
        .messages
        .iter()
        .filter(|m| m.role != Role::System)
        .map(|m| serde_json::json!({ "role": m.role.as_str(), "content": m.content }))
        .collect();
    serde_json::json!({
        "model": model,
        "max_tokens": request.max_tokens,
        "temperature": request.temperature,
        "system": system,
        "messages": messages,
    })
}

fn parse_anthropic(provider: Provider, body: &str) -> Result<(String, TokenUsage), DispatchError> {
    let v: serde_json::Value = serde_json::from_str(body).map_err(|e| DispatchError::Parse {
        provider,
        detail: e.to_string(),
    })?;
    let content = v["content"]
        .as_array()
        .and_then(|blocks| {
            let joined: String = blocks
                .iter()
                .filter_map(|b| b["text"].as_str())
                .collect::<Vec<_>>()
                .join("");
            (!joined.trim().is_empty()).then(|| joined.trim().to_string())
        })
        .ok_or(DispatchError::Empty(provider))?;
    let usage = TokenUsage {
        prompt_tokens: v["usage"]["input_tokens"].as_u64().unwrap_or(0) as u32,
        completion_tokens: v["usage"]["output_tokens"].as_u64().unwrap_or(0) as u32,
    };
    Ok((content, usage))
}

/// Rough token estimate (~4 chars/token) for backends that report no usage,
/// e.g. local GGUF inference.
fn approx_usage(request: &CompletionRequest, content: &str) -> TokenUsage {
    let prompt_chars: usize = request.messages.iter().map(|m| m.content.len()).sum();
    TokenUsage {
        prompt_tokens: (prompt_chars / 4) as u32,
        completion_tokens: (content.len() / 4) as u32,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openai_body_carries_all_turns() {
        let req = CompletionRequest::single("be terse", "list pods", 256);
        let body = openai_body("llama-3.3-70b", &req, false);
        assert_eq!(body["messages"].as_array().unwrap().len(), 2);
        assert_eq!(body["messages"][0]["role"], "system");
        assert_eq!(body["max_tokens"], 256);
        assert_eq!(body["stream"], false);
    }

    #[test]
    fn extract_delta_pulls_streamed_content() {
        let data = r#"{"choices":[{"delta":{"content":"Hel"}}]}"#;
        assert_eq!(extract_delta(data), Some("Hel".to_string()));
    }

    #[test]
    fn extract_delta_skips_non_content_chunks() {
        assert_eq!(
            extract_delta(r#"{"choices":[{"delta":{"role":"assistant"}}]}"#),
            None
        );
        assert_eq!(
            extract_delta(r#"{"choices":[{"delta":{"content":""}}]}"#),
            None
        );
        assert_eq!(extract_delta("[DONE]"), None);
        assert_eq!(extract_delta("not valid json"), None);
    }

    #[test]
    fn anthropic_body_lifts_system_out_of_messages() {
        let req = CompletionRequest::single("be terse", "list pods", 256);
        let body = anthropic_body("claude-3-5-sonnet", &req);
        assert_eq!(body["system"], "be terse");
        assert_eq!(body["messages"].as_array().unwrap().len(), 1);
        assert_eq!(body["messages"][0]["role"], "user");
    }

    #[test]
    fn parses_openai_choice_and_usage() {
        let raw = r#"{"choices":[{"message":{"content":" hello "}}],
            "usage":{"prompt_tokens":12,"completion_tokens":3}}"#;
        let (content, usage) = parse_openai(Provider::Groq, raw).unwrap();
        assert_eq!(content, "hello");
        assert_eq!(usage.prompt_tokens, 12);
    }

    #[test]
    fn parses_anthropic_content_blocks() {
        let raw = r#"{"content":[{"type":"text","text":"hi "},{"type":"text","text":"there"}],
            "usage":{"input_tokens":9,"output_tokens":2}}"#;
        let (content, usage) = parse_anthropic(Provider::Anthropic, raw).unwrap();
        assert_eq!(content, "hi there");
        assert_eq!(usage.completion_tokens, 2);
    }

    #[test]
    fn empty_content_is_rejected() {
        let raw = r#"{"choices":[{"message":{"content":"   "}}]}"#;
        assert!(matches!(
            parse_openai(Provider::Groq, raw),
            Err(DispatchError::Empty(_))
        ));
    }

    #[test]
    fn endpoint_defaults_select_correct_style() {
        assert_eq!(
            ProviderEndpoint::defaults_for(Provider::Anthropic).style,
            ApiStyle::Anthropic
        );
        assert_eq!(
            ProviderEndpoint::defaults_for(Provider::Groq).style,
            ApiStyle::OpenAiCompatible
        );
        assert_eq!(
            ProviderEndpoint::defaults_for(Provider::Local).style,
            ApiStyle::Local
        );
    }
}
