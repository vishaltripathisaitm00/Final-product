use thiserror::Error;

#[derive(Error, Debug)]
pub enum IndrajalaError {
    #[error("Storage error: {0}")]
    Storage(String),

    #[error("Database error: {0}")]
    Database(String),

    #[error("Configuration error: {0}")]
    Config(String),

    #[error("Authentication failed: {0}")]
    AuthFailed(String),

    #[error("Master key expired at {expiry}")]
    MasterKeyExpired { expiry: String },

    #[error("Rate limit exceeded – account locked after {attempts} failed attempts")]
    RateLimitExceeded { attempts: u32 },

    #[error("Tamper detection triggered: {reason}")]
    TamperDetected { reason: String },

    #[error("Self-destruct sequence initiated: {reason}")]
    SelfDestructTriggered { reason: String },

    #[error("Adapter error [{platform}]: {message}")]
    Adapter { platform: String, message: String },

    #[error("Kubernetes API error: {0}")]
    Kubernetes(String),

    #[error("HTTP request error: {0}")]
    Http(String),

    #[error("Generic error: {0}")]
    Generic(String),

    #[error("Nārada error: {0}")]
    Narada(String),

    #[error("Knowledge base not found: {0}")]
    KnowledgeNotFound(String),

    #[error("IO error: {0}")]
    Io(#[from] std::io::Error),

    #[error("Serialization error: {0}")]
    Serialization(String),

    #[error("Timeout: operation exceeded {timeout_ms}ms")]
    Timeout { timeout_ms: u64 },

    #[error("Not supported on platform {platform}: {feature}")]
    NotSupported { platform: String, feature: String },

    #[error("SSH error [{node}]: {detail}")]
    Ssh { node: String, detail: String },

    #[error("Terminal error [session {session_id}]: {detail}")]
    Terminal { session_id: String, detail: String },

    #[error("Backup error [{backup_id}]: {detail}")]
    Backup { backup_id: String, detail: String },

    #[error("Hardening error [{profile} on {node}]: {detail}")]
    Hardening {
        profile: String,
        node: String,
        detail: String,
    },

    #[error("Reporting error [{format}]: {detail}")]
    Reporting { format: String, detail: String },

    #[error("NĀRADA local error: {0}")]
    NaradaLocal(String),

    #[error("Cloud fallback error: {0}")]
    CloudFallback(String),

    #[error("All AI providers exhausted")]
    AllAiExhausted,

    #[error("Approval required for action `{action}` (approval_id={approval_id})")]
    ApprovalRequired { action: String, approval_id: String },

    #[error("Approval rejected for action `{action}` (approval_id={approval_id})")]
    ApprovalRejected { action: String, approval_id: String },

    #[error("Verification failed: {0}")]
    VerificationFailed(String),

    #[error("{0}")]
    Other(#[from] anyhow::Error),
}

pub type IndrajalaResult<T> = Result<T, IndrajalaError>;

impl From<serde_json::Error> for IndrajalaError {
    fn from(e: serde_json::Error) -> Self {
        IndrajalaError::Serialization(e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn storage_error_display() {
        let e = IndrajalaError::Storage("disk full".to_string());
        assert!(e.to_string().contains("Storage error"));
        assert!(e.to_string().contains("disk full"));
    }

    #[test]
    fn timeout_error_display() {
        let e = IndrajalaError::Timeout { timeout_ms: 5000 };
        assert!(e.to_string().contains("5000ms"));
    }

    #[test]
    fn ssh_error_display() {
        let e = IndrajalaError::Ssh {
            node: "node-1".to_string(),
            detail: "connection refused".to_string(),
        };
        let s = e.to_string();
        assert!(s.contains("node-1"));
        assert!(s.contains("connection refused"));
    }

    #[test]
    fn backup_error_display() {
        let e = IndrajalaError::Backup {
            backup_id: "uuid-123".to_string(),
            detail: "write failed".to_string(),
        };
        let s = e.to_string();
        assert!(s.contains("uuid-123"));
        assert!(s.contains("write failed"));
    }

    #[test]
    fn hardening_error_display() {
        let e = IndrajalaError::Hardening {
            profile: "cis-level-2".to_string(),
            node: "worker-01".to_string(),
            detail: "snapshot failed".to_string(),
        };
        let s = e.to_string();
        assert!(s.contains("cis-level-2"));
        assert!(s.contains("worker-01"));
        assert!(s.contains("snapshot failed"));
    }

    #[test]
    fn approval_required_display() {
        let e = IndrajalaError::ApprovalRequired {
            action: "drain-node".to_string(),
            approval_id: "appr-456".to_string(),
        };
        let s = e.to_string();
        assert!(s.contains("drain-node"));
        assert!(s.contains("appr-456"));
    }

    #[test]
    fn all_ai_exhausted_display() {
        let e = IndrajalaError::AllAiExhausted;
        assert!(e.to_string().contains("exhausted"));
    }

    #[test]
    fn serialization_from_serde_json() {
        let bad_json = serde_json::from_str::<serde_json::Value>("{bad}");
        let e: IndrajalaError = bad_json.unwrap_err().into();
        assert!(e.to_string().contains("Serialization"));
    }

    #[test]
    fn rate_limit_exceeded_display() {
        let e = IndrajalaError::RateLimitExceeded { attempts: 3 };
        let s = e.to_string();
        assert!(s.contains("3"));
        assert!(s.contains("locked"));
    }

    #[test]
    fn tamper_detected_display() {
        let e = IndrajalaError::TamperDetected {
            reason: "hash mismatch".to_string(),
        };
        assert!(e.to_string().contains("hash mismatch"));
    }
}
