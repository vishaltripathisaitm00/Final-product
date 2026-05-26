use thiserror::Error;

#[derive(Debug, Error)]
pub enum SandboxError {
    #[error("cluster create failed: {0}")]
    ClusterCreate(String),
    #[error("timed out: {0}")]
    Timeout(String),
    #[error("io error: {0}")]
    Io(String),
    #[error("promote error: {0}")]
    Promote(String),
    #[error("invalid request: {0}")]
    InvalidRequest(String),
}
