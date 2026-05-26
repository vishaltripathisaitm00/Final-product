// src/indrajala/error.rs - Indrajala (c)

//! Error types for the autonomous inference engine.

/// Result alias used by the connected inference runtime.
pub type IndrjalaResult<T> = Result<T, IndrjalaError>;

/// Failures surfaced by provider fallback, Kubernetes log collection, and GUI jobs.
#[derive(thiserror::Error, Debug, Clone)]
pub enum IndrjalaError {
    /// A configured provider is enabled but its API key is not present.
    #[error("Missing API key for platform: {0}")]
    MissingApiKey(String),

    /// A provider returned a non-success HTTP status.
    #[error("HTTP {status} from {platform}: {body}")]
    HttpError {
        /// Provider display name.
        platform: String,
        /// HTTP status code.
        status: u16,
        /// Bounded response body.
        body: String,
    },

    /// A provider refused the request due to rate limiting.
    #[error("Rate limit on {0}")]
    RateLimited(String),

    /// A provider did not answer within the per-phase deadline.
    #[error("Timeout on {0} after {1}ms")]
    Timeout(String, u64),

    /// A provider returned JSON that did not match the OpenAI chat response shape.
    #[error("Response parse failed on {platform}: {detail}")]
    ParseError {
        /// Provider display name.
        platform: String,
        /// Parser detail safe for logs and UI.
        detail: String,
    },

    /// A provider returned an empty assistant message.
    #[error("Empty response from {0}")]
    EmptyResponse(String),

    /// No enabled provider produced a usable response.
    #[error("All platforms exhausted. Errors: {0:?}")]
    AllExhausted(Vec<String>),

    /// Kubernetes API discovery or log collection failed.
    #[error("Kube error on {platform}: {detail}")]
    KubeError {
        /// Platform name.
        platform: String,
        /// Safe diagnostic detail.
        detail: String,
    },

    /// Runtime or request configuration was invalid.
    #[error("Config error: {0}")]
    ConfigError(String),
}
