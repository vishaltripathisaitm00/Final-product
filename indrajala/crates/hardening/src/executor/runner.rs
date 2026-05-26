// crates/hardening/src/executor/runner.rs — INDRAJĀLA
//! HardeningRunner — strict backup → execute → verify → audit per step.

use std::sync::Arc;
use std::time::Instant;

use indrajala_core::{IdempotencyStore, IndrajalaError};
use indrajala_terminal::backup::store::BackupStore;
use indrajala_terminal::ssh::connection::SshSession;
use indrajala_terminal::ssh::executor::{execute_with_options, ExecOptions};
use indrajala_terminal::{rollback_to, BackupTrigger};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::profile::schema::{HardeningProfile, HardeningStep};

use super::verifier::run_checks;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum StepStatus {
    Skipped,
    PendingApproval,
    Rejected,
    Passed,
    PartiallyPassed,
    Failed,
    RolledBack,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HardeningStepResult {
    pub step_id: String,
    pub status: StepStatus,
    pub message: String,
    pub backup_id: Option<Uuid>,
    pub duration_ms: u64,
    pub failed_command: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HardeningReport {
    pub run_id: Uuid,
    pub profile_id: String,
    pub node_id: String,
    pub started_at: chrono::DateTime<chrono::Utc>,
    pub completed_at: chrono::DateTime<chrono::Utc>,
    pub steps: Vec<HardeningStepResult>,
    pub compliance_score: f32,
    pub total_checks: u32,
    pub passed_checks: u32,
}

/// Approval gate signature — given a step id + description, return a result
/// representing the approval decision. Implementors typically wait on the
/// existing INDRAJĀLA approval engine.
pub type ApprovalFn = Arc<
    dyn Fn(&HardeningStep) -> futures::future::BoxFuture<'static, Result<bool, IndrajalaError>>
        + Send
        + Sync,
>;

#[derive(Default)]
pub struct RunnerOptions {
    pub idempotency: Option<Arc<IdempotencyStore>>,
    pub approval_fn: Option<ApprovalFn>,
}

pub async fn run_profile(
    profile: &HardeningProfile,
    session: &SshSession,
    node_id: &str,
    backup_store: &dyn BackupStore,
    opts: RunnerOptions,
) -> Result<HardeningReport, IndrajalaError> {
    let run_id = Uuid::new_v4();
    let started_at = chrono::Utc::now();
    let mut results: Vec<HardeningStepResult> = Vec::with_capacity(profile.steps.len());

    let exec_opts = ExecOptions::default();

    for step in &profile.steps {
        let step_started = Instant::now();

        // 1. skip_if
        if let Some(skip) = &step.skip_if {
            let r = execute_with_options(
                session,
                skip,
                node_id,
                opts.idempotency.as_ref(),
                exec_opts.clone(),
            )
            .await;
            if let Ok(res) = r {
                if res.exit_code == 0 {
                    results.push(HardeningStepResult {
                        step_id: step.id.clone(),
                        status: StepStatus::Skipped,
                        message: "skip_if matched".into(),
                        backup_id: None,
                        duration_ms: step_started.elapsed().as_millis() as u64,
                        failed_command: None,
                    });
                    continue;
                }
            }
        }

        // 2. approval gate
        if step.requires_approval {
            if let Some(approval_fn) = opts.approval_fn.clone() {
                match (approval_fn)(step).await {
                    Ok(true) => { /* approved, continue */ }
                    Ok(false) => {
                        results.push(HardeningStepResult {
                            step_id: step.id.clone(),
                            status: StepStatus::Rejected,
                            message: "approval rejected".into(),
                            backup_id: None,
                            duration_ms: step_started.elapsed().as_millis() as u64,
                            failed_command: None,
                        });
                        continue;
                    }
                    Err(e) => {
                        results.push(HardeningStepResult {
                            step_id: step.id.clone(),
                            status: StepStatus::PendingApproval,
                            message: format!("approval error: {e}"),
                            backup_id: None,
                            duration_ms: step_started.elapsed().as_millis() as u64,
                            failed_command: None,
                        });
                        continue;
                    }
                }
            } else {
                // No approval handler wired — fail safe.
                results.push(HardeningStepResult {
                    step_id: step.id.clone(),
                    status: StepStatus::PendingApproval,
                    message: "no approval handler installed".into(),
                    backup_id: None,
                    duration_ms: step_started.elapsed().as_millis() as u64,
                    failed_command: None,
                });
                continue;
            }
        }

        // 3. backup files affected
        let files: Vec<&str> = step.files_affected.iter().map(String::as_str).collect();
        let backup_id_opt: Option<Uuid> = match backup_store
            .create_snapshot(
                session,
                node_id,
                BackupTrigger::PreHardening {
                    profile: profile.id.clone(),
                },
                &files,
                opts.idempotency.as_ref(),
            )
            .await
        {
            Ok(id) => Some(id),
            Err(e) => {
                results.push(HardeningStepResult {
                    step_id: step.id.clone(),
                    status: StepStatus::Failed,
                    message: format!("backup failed: {e}"),
                    backup_id: None,
                    duration_ms: step_started.elapsed().as_millis() as u64,
                    failed_command: None,
                });
                continue;
            }
        };

        // 4. execute commands
        let mut all_ok = true;
        let mut failed_command: Option<String> = None;
        for cmd in &step.commands {
            let r = execute_with_options(
                session,
                cmd,
                node_id,
                opts.idempotency.as_ref(),
                exec_opts.clone(),
            )
            .await?;
            if r.exit_code != 0 {
                all_ok = false;
                failed_command = Some(cmd.clone());
                tracing::warn!(step = step.id, cmd, exit = r.exit_code, stderr = %r.stderr, "hardening cmd failed");
                break;
            }
        }

        if !all_ok {
            // 5. rollback
            if let Some(bid) = backup_id_opt {
                let rb = rollback_to(bid, session, backup_store, opts.idempotency.as_ref()).await;
                results.push(HardeningStepResult {
                    step_id: step.id.clone(),
                    status: StepStatus::RolledBack,
                    message: format!("rollback result: {rb:?}"),
                    backup_id: Some(bid),
                    duration_ms: step_started.elapsed().as_millis() as u64,
                    failed_command,
                });
            } else {
                results.push(HardeningStepResult {
                    step_id: step.id.clone(),
                    status: StepStatus::Failed,
                    message: "command failed; no backup to roll back to".into(),
                    backup_id: None,
                    duration_ms: step_started.elapsed().as_millis() as u64,
                    failed_command,
                });
            }
            continue;
        }

        // 6. step-level checks
        let summary = run_checks(&step.checks, session, node_id, opts.idempotency.as_ref()).await?;
        let status = if summary.failed == 0 {
            StepStatus::Passed
        } else if summary.passed > 0 {
            StepStatus::PartiallyPassed
        } else {
            StepStatus::Passed
        };
        results.push(HardeningStepResult {
            step_id: step.id.clone(),
            status,
            message: format!(
                "checks {}/{} passed",
                summary.passed,
                summary.passed + summary.failed
            ),
            backup_id: backup_id_opt,
            duration_ms: step_started.elapsed().as_millis() as u64,
            failed_command: None,
        });
    }

    // profile-level compliance scoring
    let summary = run_checks(&profile.checks, session, node_id, opts.idempotency.as_ref()).await?;
    let total = summary.passed + summary.failed + summary.skipped;
    let score = if total == 0 {
        100.0
    } else {
        (summary.passed as f32 / total.max(1) as f32) * 100.0
    };

    Ok(HardeningReport {
        run_id,
        profile_id: profile.id.clone(),
        node_id: node_id.to_string(),
        started_at,
        completed_at: chrono::Utc::now(),
        steps: results,
        compliance_score: score,
        total_checks: total,
        passed_checks: summary.passed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── StepStatus ───────────────────────────────────────────────────────

    #[test]
    fn step_status_serde_round_trip() {
        for status in [
            StepStatus::Skipped,
            StepStatus::PendingApproval,
            StepStatus::Rejected,
            StepStatus::Passed,
            StepStatus::PartiallyPassed,
            StepStatus::Failed,
            StepStatus::RolledBack,
        ] {
            let json = serde_json::to_string(&status).unwrap();
            let decoded: StepStatus = serde_json::from_str(&json).unwrap();
            assert_eq!(status, decoded);
        }
    }

    #[test]
    fn step_status_snake_case_serialization() {
        assert_eq!(
            serde_json::to_string(&StepStatus::Skipped).unwrap(),
            "\"skipped\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::PendingApproval).unwrap(),
            "\"pending_approval\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::Rejected).unwrap(),
            "\"rejected\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::Passed).unwrap(),
            "\"passed\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::PartiallyPassed).unwrap(),
            "\"partially_passed\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::Failed).unwrap(),
            "\"failed\""
        );
        assert_eq!(
            serde_json::to_string(&StepStatus::RolledBack).unwrap(),
            "\"rolled_back\""
        );
    }

    #[test]
    fn step_status_eq_and_copy() {
        let a = StepStatus::Passed;
        let b = a;
        assert_eq!(a, b);
        assert_ne!(StepStatus::Passed, StepStatus::Failed);
    }

    // ── HardeningStepResult ──────────────────────────────────────────────

    #[test]
    fn hardening_step_result_serde_round_trip() {
        let r = HardeningStepResult {
            step_id: "cis-1.1".to_string(),
            status: StepStatus::Passed,
            message: "ok".to_string(),
            backup_id: Some(uuid::Uuid::new_v4()),
            duration_ms: 142,
            failed_command: None,
        };
        let json = serde_json::to_string(&r).unwrap();
        let decoded: HardeningStepResult = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.step_id, "cis-1.1");
        assert_eq!(decoded.status, StepStatus::Passed);
        assert_eq!(decoded.duration_ms, 142);
        assert!(decoded.failed_command.is_none());
    }

    #[test]
    fn hardening_step_result_with_failed_command() {
        let r = HardeningStepResult {
            step_id: "cis-2.2".to_string(),
            status: StepStatus::RolledBack,
            message: "cmd failed".to_string(),
            backup_id: None,
            duration_ms: 5000,
            failed_command: Some("systemctl restart sshd".to_string()),
        };
        let json = serde_json::to_string(&r).unwrap();
        let decoded: HardeningStepResult = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.status, StepStatus::RolledBack);
        assert_eq!(
            decoded.failed_command.as_deref(),
            Some("systemctl restart sshd")
        );
        assert!(decoded.backup_id.is_none());
    }

    #[test]
    fn hardening_step_result_clone() {
        let r = HardeningStepResult {
            step_id: "x".to_string(),
            status: StepStatus::Skipped,
            message: "skip".to_string(),
            backup_id: None,
            duration_ms: 0,
            failed_command: None,
        };
        let c = r.clone();
        assert_eq!(c.step_id, r.step_id);
        assert_eq!(c.status, r.status);
    }

    // ── HardeningReport ──────────────────────────────────────────────────

    #[test]
    fn hardening_report_serde_round_trip() {
        let run_id = uuid::Uuid::new_v4();
        let now = chrono::Utc::now();
        let report = HardeningReport {
            run_id,
            profile_id: "cis-k8s-level-2".to_string(),
            node_id: "kube-master-01".to_string(),
            started_at: now,
            completed_at: now,
            steps: vec![HardeningStepResult {
                step_id: "api-server".to_string(),
                status: StepStatus::Passed,
                message: "checks 5/5 passed".to_string(),
                backup_id: None,
                duration_ms: 800,
                failed_command: None,
            }],
            compliance_score: 95.0,
            total_checks: 20,
            passed_checks: 19,
        };
        let json = serde_json::to_string(&report).unwrap();
        let decoded: HardeningReport = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.run_id, run_id);
        assert_eq!(decoded.profile_id, "cis-k8s-level-2");
        assert_eq!(decoded.node_id, "kube-master-01");
        assert_eq!(decoded.steps.len(), 1);
        assert!((decoded.compliance_score - 95.0).abs() < 0.01);
        assert_eq!(decoded.total_checks, 20);
        assert_eq!(decoded.passed_checks, 19);
    }

    #[test]
    fn hardening_report_clone() {
        let run_id = uuid::Uuid::new_v4();
        let now = chrono::Utc::now();
        let report = HardeningReport {
            run_id,
            profile_id: "p1".to_string(),
            node_id: "n1".to_string(),
            started_at: now,
            completed_at: now,
            steps: Vec::new(),
            compliance_score: 100.0,
            total_checks: 0,
            passed_checks: 0,
        };
        let c = report.clone();
        assert_eq!(c.run_id, run_id);
        assert_eq!(c.profile_id, "p1");
    }

    // ── RunnerOptions ────────────────────────────────────────────────────

    #[test]
    fn runner_options_default_has_no_idempotency_or_approval() {
        let opts = RunnerOptions::default();
        assert!(opts.idempotency.is_none());
        assert!(opts.approval_fn.is_none());
    }
}
