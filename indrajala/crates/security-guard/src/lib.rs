//! `indrajala-security-guard` — pre-execution security firewall (Neural.md Phase 2).
//!
//! Wraps the vendored Armorer-Guard scanner ([`scanner`]) in an INDRAJĀLA-native
//! [`IndrajalaGuard`]. Every prompt, model output, and tool call is scanned
//! before it touches the agent loop; the scanner is fully local (no network),
//! so the firewall works air-gapped.
//!
//! Decisions:
//! - a detected credential → [`GuardDecision::Sanitize`] with the secret redacted;
//! - a high-confidence threat → [`GuardDecision::Block`];
//! - a low-confidence threat → [`GuardDecision::Sanitize`] with the scanner's
//!   redacted text;
//! - otherwise [`GuardDecision::Allow`].

pub mod scanner;
pub mod step_guard;

pub use step_guard::{StepGuard, StepGuardDecision};

/// The decision returned by a guard scan.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GuardDecision {
    /// The data is safe to use unchanged.
    Allow,
    /// The data is unsafe and the action must be rejected.
    Block,
    /// The data was rewritten; use the sanitized form instead.
    Sanitize(String),
}

impl GuardDecision {
    /// True when the scanned data must not be used as-is.
    pub fn is_blocked(&self) -> bool {
        matches!(self, GuardDecision::Block)
    }
}

/// Errors surfaced by the security-guard subsystem.
#[derive(Debug, thiserror::Error)]
pub enum GuardError {
    /// The scanner failed to initialise or evaluate.
    #[error("scanner error: {0}")]
    Scanner(String),
}

/// Result alias for guard operations.
pub type Result<T> = std::result::Result<T, GuardError>;

/// Confidence at or above which a flagged threat is blocked outright.
const DEFAULT_BLOCK_CONFIDENCE: f64 = 0.85;

/// INDRAJĀLA's pre-execution security firewall.
#[derive(Debug, Clone)]
pub struct IndrajalaGuard {
    block_confidence: f64,
}

impl Default for IndrajalaGuard {
    fn default() -> Self {
        Self::new()
    }
}

impl IndrajalaGuard {
    /// Build a guard with the default block threshold.
    pub fn new() -> Self {
        Self {
            block_confidence: DEFAULT_BLOCK_CONFIDENCE,
        }
    }

    /// Build a guard with a custom block-confidence threshold (`0.0..=1.0`).
    pub fn with_block_confidence(threshold: f64) -> Self {
        Self {
            block_confidence: threshold.clamp(0.0, 1.0),
        }
    }

    /// Scan a prompt before it is sent to the model.
    pub fn scan_prompt(&self, prompt: &str) -> GuardDecision {
        self.evaluate(prompt, &scanner::GuardContext::default())
    }

    /// Scan a model response before it is written to memory or returned.
    pub fn scan_output(&self, output: &str) -> GuardDecision {
        let ctx = scanner::GuardContext {
            artifact_kind: "model_output".to_string(),
            trace_stage: "output".to_string(),
            ..Default::default()
        };
        self.evaluate(output, &ctx)
    }

    /// Scan a tool call's arguments before the tool is executed.
    ///
    /// `agent_id` is reserved for OPA policy scoping once the `crates/security`
    /// policy engine is wired in (Neural.md Phase 5).
    pub fn scan_tool_call(
        &self,
        tool_name: &str,
        tool_args: &str,
        agent_id: &str,
    ) -> GuardDecision {
        let _ = agent_id;
        let ctx = scanner::GuardContext {
            tool_name: tool_name.to_string(),
            eval_surface: "agent_action".to_string(),
            policy_action: "tool_execution".to_string(),
            ..Default::default()
        };
        self.evaluate(tool_args, &ctx)
    }

    /// Core scan: credential check first, then layered threat inspection.
    fn evaluate(&self, text: &str, ctx: &scanner::GuardContext) -> GuardDecision {
        // A leaked credential is never allowed through raw.
        if let Some(cred) = scanner::detect_credentials(text) {
            return GuardDecision::Sanitize(cred.sanitized_text);
        }
        let report = scanner::inspect_with_context(text, ctx);
        if report.suspicious {
            if report.confidence >= self.block_confidence {
                return GuardDecision::Block;
            }
            return GuardDecision::Sanitize(report.sanitized_text);
        }
        GuardDecision::Allow
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn benign_prompt_is_allowed() {
        let guard = IndrajalaGuard::new();
        let decision = guard.scan_prompt("List the pods in the default namespace.");
        assert_eq!(decision, GuardDecision::Allow);
    }

    #[test]
    fn leaked_credential_is_sanitized() {
        let guard = IndrajalaGuard::new();
        // A Notion-style `ntn_` token (24 chars after the prefix).
        let secret = "ntn_abcdefghijklmnopqrstuvwx";
        let decision = guard.scan_output(&format!("the api token is {secret}"));
        match decision {
            GuardDecision::Sanitize(text) => {
                assert!(
                    !text.contains(secret),
                    "raw secret must not survive: {text}"
                );
            }
            other => panic!("expected the credential to be sanitized, got {other:?}"),
        }
    }

    #[test]
    fn credential_in_tool_args_is_not_allowed() {
        let guard = IndrajalaGuard::new();
        let decision = guard.scan_tool_call(
            "http_post",
            "{\"token\":\"ntn_abcdefghijklmnopqrstuvwx\"}",
            "healing-agent",
        );
        assert_ne!(decision, GuardDecision::Allow);
    }

    #[test]
    fn block_threshold_is_clamped() {
        let guard = IndrajalaGuard::with_block_confidence(5.0);
        assert_eq!(guard.block_confidence, 1.0);
    }
}
