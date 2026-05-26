// src/indrajala/client.rs - Indrajala (c)

//! OpenAI-compatible HTTP client helpers for hosted inference providers.

use reqwest::{Client, StatusCode};
use tracing::debug;

use crate::indrajala::{
    config::PlatformConfig,
    error::{IndrjalaError, IndrjalaResult},
    models::{ChatMessage, ChatRequest, ChatResponse, Phase},
};

const MAX_ERROR_BODY_CHARS: usize = 2_048;

/// Build a deterministic chat request for a phase.
pub fn chat_request(
    phase: Phase,
    model: impl Into<String>,
    system_prompt: &str,
    user_input: &str,
) -> ChatRequest {
    ChatRequest {
        model: model.into(),
        messages: vec![
            ChatMessage {
                role: "system".to_string(),
                content: system_prompt.to_string(),
            },
            ChatMessage {
                role: "user".to_string(),
                content: user_input.to_string(),
            },
        ],
        temperature: 0.1,
        max_tokens: phase.max_tokens(),
        stream: false,
    }
}

/// Send one OpenAI-compatible chat request and extract choices[0].message.content.
pub async fn send_request(
    http: &Client,
    platform: &PlatformConfig,
    request: &ChatRequest,
) -> IndrjalaResult<String> {
    if platform.api_key.trim().is_empty() {
        return Err(IndrjalaError::MissingApiKey(platform.name.to_string()));
    }

    let response = http
        .post(platform.endpoint)
        .bearer_auth(&platform.api_key)
        .json(request)
        .send()
        .await
        .map_err(|error| IndrjalaError::HttpError {
            platform: platform.name.to_string(),
            status: 0,
            body: error.to_string(),
        })?;

    let status = response.status();
    let body = response
        .text()
        .await
        .map_err(|error| IndrjalaError::ParseError {
            platform: platform.name.to_string(),
            detail: format!("failed to read response body: {error}"),
        })?;

    debug!(platform = platform.name, body = %body, "provider raw response");

    if status == StatusCode::TOO_MANY_REQUESTS {
        return Err(IndrjalaError::RateLimited(platform.name.to_string()));
    }

    if !status.is_success() {
        return Err(IndrjalaError::HttpError {
            platform: platform.name.to_string(),
            status: status.as_u16(),
            body: bounded_body(&body),
        });
    }

    let parsed: ChatResponse =
        serde_json::from_str(&body).map_err(|error| IndrjalaError::ParseError {
            platform: platform.name.to_string(),
            detail: error.to_string(),
        })?;

    let content = parsed
        .choices
        .first()
        .map(|choice| choice.message.content.trim().to_string())
        .filter(|content| !content.is_empty())
        .ok_or_else(|| IndrjalaError::EmptyResponse(platform.name.to_string()))?;

    Ok(content)
}

fn bounded_body(body: &str) -> String {
    body.chars().take(MAX_ERROR_BODY_CHARS).collect()
}
