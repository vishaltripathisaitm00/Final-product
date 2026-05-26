// crates/hardening/src/executor/verifier.rs — INDRAJĀLA
//! ComplianceVerifier — runs check commands over SSH in parallel (capped) and
//! returns a per-check / aggregate summary.

use std::sync::Arc;

use futures::stream::{FuturesUnordered, StreamExt};
use indrajala_core::{IdempotencyStore, IndrajalaError};
use indrajala_terminal::ssh::connection::SshSession;
use indrajala_terminal::ssh::executor::{execute_with_options, ExecOptions};
use serde::{Deserialize, Serialize};

use crate::profile::schema::ComplianceCheck;

const MAX_PARALLEL_CHECKS: usize = 8;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum CheckStatus {
    Pass,
    Fail,
    Skipped,
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CheckDetail {
    pub id: String,
    pub description: String,
    pub status: CheckStatus,
    pub exit_code: i32,
    pub cis_id: Option<String>,
    pub remediation: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct VerificationSummary {
    pub total: u32,
    pub passed: u32,
    pub failed: u32,
    pub skipped: u32,
    pub compliance_score: f32,
    pub details: Vec<CheckDetail>,
}

pub async fn run_checks(
    checks: &[ComplianceCheck],
    session: &SshSession,
    node_id: &str,
    idempotency: Option<&Arc<IdempotencyStore>>,
) -> Result<VerificationSummary, IndrajalaError> {
    if checks.is_empty() {
        return Ok(VerificationSummary {
            total: 0,
            passed: 0,
            failed: 0,
            skipped: 0,
            compliance_score: 100.0,
            details: Vec::new(),
        });
    }

    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(20),
        cache_ttl: std::time::Duration::from_secs(60),
        bypass_cache: false,
        no_cache_write: false,
    };

    let mut details = Vec::with_capacity(checks.len());
    let mut in_flight = FuturesUnordered::new();
    let mut next = 0usize;

    while next < checks.len() || !in_flight.is_empty() {
        while in_flight.len() < MAX_PARALLEL_CHECKS && next < checks.len() {
            let c = checks[next].clone();
            let opts = opts.clone();
            let idem = idempotency.cloned();
            next += 1;
            let node_id = node_id.to_string();
            in_flight.push(async move {
                let res =
                    execute_with_options(session, &c.check_cmd, &node_id, idem.as_ref(), opts)
                        .await;
                (c, res)
            });
        }
        if let Some((check, res)) = in_flight.next().await {
            let (status, exit_code) = match res {
                Ok(r) if r.exit_code == 0 => (CheckStatus::Pass, 0),
                Ok(r) => (CheckStatus::Fail, r.exit_code),
                Err(_) => (CheckStatus::Error, -1),
            };
            details.push(CheckDetail {
                id: check.id,
                description: check.description,
                status,
                exit_code,
                cis_id: check.cis_id,
                remediation: if check.remediation.is_empty() {
                    None
                } else {
                    Some(check.remediation)
                },
            });
        }
    }

    let total = details.len() as u32;
    let mut passed = 0u32;
    let mut failed = 0u32;
    let mut skipped = 0u32;
    for d in &details {
        match d.status {
            CheckStatus::Pass => passed += 1,
            CheckStatus::Fail | CheckStatus::Error => failed += 1,
            CheckStatus::Skipped => skipped += 1,
        }
    }
    let score = if total == 0 {
        100.0
    } else {
        (passed as f32 / total as f32) * 100.0
    };
    Ok(VerificationSummary {
        total,
        passed,
        failed,
        skipped,
        compliance_score: score,
        details,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── CheckStatus ──────────────────────────────────────────────────────

    #[test]
    fn check_status_serde_round_trip() {
        for status in [
            CheckStatus::Pass,
            CheckStatus::Fail,
            CheckStatus::Skipped,
            CheckStatus::Error,
        ] {
            let json = serde_json::to_string(&status).unwrap();
            let decoded: CheckStatus = serde_json::from_str(&json).unwrap();
            assert_eq!(status, decoded);
        }
    }

    #[test]
    fn check_status_snake_case_serialization() {
        assert_eq!(
            serde_json::to_string(&CheckStatus::Pass).unwrap(),
            "\"pass\""
        );
        assert_eq!(
            serde_json::to_string(&CheckStatus::Fail).unwrap(),
            "\"fail\""
        );
        assert_eq!(
            serde_json::to_string(&CheckStatus::Skipped).unwrap(),
            "\"skipped\""
        );
        assert_eq!(
            serde_json::to_string(&CheckStatus::Error).unwrap(),
            "\"error\""
        );
    }

    #[test]
    fn check_status_clone_and_eq() {
        let s = CheckStatus::Pass;
        let c = s;
        assert_eq!(s, c);
        assert_ne!(CheckStatus::Pass, CheckStatus::Fail);
    }

    // ── CheckDetail ──────────────────────────────────────────────────────

    #[test]
    fn check_detail_serde_round_trip() {
        let d = CheckDetail {
            id: "cis-1.2.1".to_string(),
            description: "Ensure API server is not anonymous".to_string(),
            status: CheckStatus::Pass,
            exit_code: 0,
            cis_id: Some("1.2.1".to_string()),
            remediation: Some("Set --anonymous-auth=false".to_string()),
        };
        let json = serde_json::to_string(&d).unwrap();
        let decoded: CheckDetail = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.id, "cis-1.2.1");
        assert_eq!(decoded.status, CheckStatus::Pass);
        assert_eq!(decoded.exit_code, 0);
        assert_eq!(decoded.cis_id.as_deref(), Some("1.2.1"));
        assert_eq!(
            decoded.remediation.as_deref(),
            Some("Set --anonymous-auth=false")
        );
    }

    #[test]
    fn check_detail_none_optional_fields() {
        let d = CheckDetail {
            id: "custom".to_string(),
            description: "desc".to_string(),
            status: CheckStatus::Error,
            exit_code: -1,
            cis_id: None,
            remediation: None,
        };
        let json = serde_json::to_string(&d).unwrap();
        let decoded: CheckDetail = serde_json::from_str(&json).unwrap();
        assert!(decoded.cis_id.is_none());
        assert!(decoded.remediation.is_none());
        assert_eq!(decoded.exit_code, -1);
    }

    // ── VerificationSummary ──────────────────────────────────────────────

    #[test]
    fn verification_summary_serde_round_trip() {
        let summary = VerificationSummary {
            total: 10,
            passed: 8,
            failed: 1,
            skipped: 1,
            compliance_score: 80.0,
            details: vec![CheckDetail {
                id: "cis-1".to_string(),
                description: "check".to_string(),
                status: CheckStatus::Pass,
                exit_code: 0,
                cis_id: None,
                remediation: None,
            }],
        };
        let json = serde_json::to_string(&summary).unwrap();
        let decoded: VerificationSummary = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.total, 10);
        assert_eq!(decoded.passed, 8);
        assert_eq!(decoded.failed, 1);
        assert_eq!(decoded.skipped, 1);
        assert!((decoded.compliance_score - 80.0).abs() < 0.01);
        assert_eq!(decoded.details.len(), 1);
    }

    #[test]
    fn verification_summary_perfect_score() {
        let summary = VerificationSummary {
            total: 5,
            passed: 5,
            failed: 0,
            skipped: 0,
            compliance_score: 100.0,
            details: Vec::new(),
        };
        assert!((summary.compliance_score - 100.0).abs() < 0.01);
    }

    #[test]
    fn verification_summary_zero_total_is_perfect() {
        let summary = VerificationSummary {
            total: 0,
            passed: 0,
            failed: 0,
            skipped: 0,
            compliance_score: 100.0,
            details: Vec::new(),
        };
        let json = serde_json::to_string(&summary).unwrap();
        let decoded: VerificationSummary = serde_json::from_str(&json).unwrap();
        assert!((decoded.compliance_score - 100.0).abs() < 0.01);
    }

    #[test]
    fn verification_summary_clone() {
        let summary = VerificationSummary {
            total: 3,
            passed: 2,
            failed: 1,
            skipped: 0,
            compliance_score: 66.7,
            details: Vec::new(),
        };
        let c = summary.clone();
        assert_eq!(c.total, 3);
        assert_eq!(c.passed, 2);
    }

    #[test]
    fn max_parallel_checks_constant() {
        assert_eq!(MAX_PARALLEL_CHECKS, 8);
    }
}
