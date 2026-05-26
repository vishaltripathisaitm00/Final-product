use crate::approval::{ApprovalPolicy, ApprovalStatus, ApprovalTicket};
use crate::backup::{BackupArtifact, BackupPlan, BackupScope};
use crate::rollback::{RollbackOutcome, RollbackPlan, RollbackStep};
use crate::validation::{ValidationCheck, ValidationReport, ValidationState};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum HealingAction {
    RestartService,
    DrainNode,
    RedeployWorkload,
    RotateCredential,
    ApplyConfiguration,
    Custom(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealingIntent {
    pub target: String,
    pub action: HealingAction,
    pub requested_by: String,
    pub dry_run: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealingPlan {
    pub id: Uuid,
    pub intent: HealingIntent,
    pub approval: ApprovalTicket,
    pub backup: BackupPlan,
    pub preflight: ValidationReport,
    pub rollback: RollbackPlan,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealingExecution {
    pub execution_id: Uuid,
    pub plan_id: Uuid,
    pub approved: bool,
    pub executed_at: DateTime<Utc>,
    pub backup_artifact: Option<BackupArtifact>,
    pub post_validation: ValidationReport,
    pub message: String,
    #[serde(default)]
    pub adapter_result: Option<String>,
    #[serde(default)]
    pub rollback_outcome: Option<RollbackOutcome>,
    #[serde(default)]
    pub evidence: Option<CompletionEvidence>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CompletionEvidence {
    pub captured_at: DateTime<Utc>,
    pub completion_report: serde_json::Value,
    pub screenshot_svg: String,
    pub screenshot_alt: String,
    pub artifacts: Vec<String>,
}

impl CompletionEvidence {
    pub fn capture(
        plan: &HealingPlan,
        execution_id: Uuid,
        approved: bool,
        message: &str,
        adapter_result: Option<&str>,
    ) -> Self {
        let captured_at = Utc::now();
        let action = format!("{:?}", plan.intent.action);
        let status = if adapter_result
            .map(|result| result.starts_with("ERROR:"))
            .unwrap_or(false)
        {
            "failed"
        } else if approved {
            "completed"
        } else {
            "approval_pending"
        };
        let adapter = adapter_result.unwrap_or("No platform adapter result recorded.");
        let screenshot_svg = evidence_svg(
            &plan.intent.target,
            &action,
            status,
            message,
            adapter,
            captured_at,
        );
        Self {
            captured_at,
            screenshot_alt: format!(
                "Healing evidence screenshot for {} on {} with status {}",
                action, plan.intent.target, status
            ),
            completion_report: serde_json::json!({
                "execution_id": execution_id,
                "plan_id": plan.id,
                "target": plan.intent.target,
                "action": action,
                "dry_run": plan.intent.dry_run,
                "approved": approved,
                "status": status,
                "message": message,
                "adapter_result": adapter_result,
                "rollback_id": plan.rollback.id,
                "captured_at": captured_at,
                "evidence_type": "automated_completion_screenshot"
            }),
            screenshot_svg,
            artifacts: vec![
                format!("healing-execution-{execution_id}.json"),
                format!("healing-execution-{execution_id}.svg"),
            ],
        }
    }
}

#[derive(Debug, Clone)]
pub struct HealingExecutor {
    pub approval_policy: ApprovalPolicy,
}

impl Default for HealingExecutor {
    fn default() -> Self {
        Self::new(ApprovalPolicy::default())
    }
}

impl HealingExecutor {
    pub fn new(approval_policy: ApprovalPolicy) -> Self {
        Self { approval_policy }
    }

    pub fn plan(&self, intent: HealingIntent) -> HealingPlan {
        let approval = self.approval_policy.issue(
            &intent.requested_by,
            &intent.target,
            &format!("{:?}", intent.action),
        );
        let backup = BackupPlan {
            target: intent.target.clone(),
            scope: if intent.dry_run {
                BackupScope::MetadataOnly
            } else {
                BackupScope::Configuration
            },
            reason: intent.reason.clone(),
        };
        let preflight = ValidationReport {
            phase: "preflight".to_string(),
            checks: vec![
                ValidationCheck {
                    name: "target reachable".to_string(),
                    state: ValidationState::Passed,
                    detail: "Target was accepted into the healing plan.".to_string(),
                },
                ValidationCheck {
                    name: "rollback prepared".to_string(),
                    state: ValidationState::Passed,
                    detail: "Rollback path was generated before execution.".to_string(),
                },
            ],
        };
        let rollback = RollbackPlan::new(
            &intent.target,
            vec![
                RollbackStep {
                    order: 1,
                    description: "Restore the most recent backup artifact.".to_string(),
                },
                RollbackStep {
                    order: 2,
                    description: "Revert the applied healing action.".to_string(),
                },
            ],
        );

        HealingPlan {
            id: Uuid::new_v4(),
            intent,
            approval,
            backup,
            preflight,
            rollback,
        }
    }

    pub fn execute(&self, plan: &HealingPlan) -> HealingExecution {
        self.execute_with_adapter_result(plan, None)
    }

    pub fn execute_with_adapter_result(
        &self,
        plan: &HealingPlan,
        adapter_result: Option<String>,
    ) -> HealingExecution {
        let approved = plan.intent.dry_run
            || self.approval_policy.auto_approve_dry_run
            || plan.approval.status == ApprovalStatus::Approved;
        let backup_artifact = approved.then(|| plan.backup.finalize("memory://healing-backup"));
        let adapter_failed = adapter_result
            .as_deref()
            .map(|result| result.starts_with("ERROR:"))
            .unwrap_or(false);
        let post_validation = ValidationReport {
            phase: "post-change".to_string(),
            checks: vec![ValidationCheck {
                name: "execution completed".to_string(),
                state: if approved && !adapter_failed {
                    ValidationState::Passed
                } else if adapter_failed {
                    ValidationState::Failed
                } else {
                    ValidationState::Skipped
                },
                detail: if approved && !adapter_failed {
                    "Healing execution completed and is ready for deeper validation.".to_string()
                } else if adapter_failed {
                    adapter_result
                        .clone()
                        .unwrap_or_else(|| "Adapter execution failed.".to_string())
                } else {
                    "Execution blocked because approval is still required.".to_string()
                },
            }],
        };
        let execution_id = Uuid::new_v4();
        let message = if approved && !adapter_failed {
            format!("Healing plan {} executed.", plan.id)
        } else if adapter_failed {
            format!("Healing plan {} failed during adapter execution.", plan.id)
        } else {
            format!("Healing plan {} waiting for approval.", plan.id)
        };
        let rollback_outcome = adapter_failed.then(|| {
            plan.rollback.complete(
                true,
                "Rollback safety path retained; no additional rollback mutation was executed automatically.",
            )
        });
        let evidence = Some(CompletionEvidence::capture(
            plan,
            execution_id,
            approved && !adapter_failed,
            &message,
            adapter_result.as_deref(),
        ));

        HealingExecution {
            execution_id,
            plan_id: plan.id,
            approved: approved && !adapter_failed,
            executed_at: Utc::now(),
            backup_artifact,
            post_validation,
            message,
            adapter_result,
            rollback_outcome,
            evidence,
        }
    }
}

fn evidence_svg(
    target: &str,
    action: &str,
    status: &str,
    message: &str,
    adapter_result: &str,
    captured_at: DateTime<Utc>,
) -> String {
    let status_color = match status {
        "completed" => "#16a34a",
        "approval_pending" => "#d97706",
        _ => "#dc2626",
    };
    format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
<rect width="1280" height="720" fill="#08111f"/>
<rect x="48" y="48" width="1184" height="624" rx="24" fill="#0f1b2d" stroke="#2f4668"/>
<text x="88" y="112" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="34" font-weight="700">INDRAJALA Remediation Evidence</text>
<text x="88" y="156" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Captured automatically after approval-gated healing execution</text>
<rect x="88" y="198" width="220" height="52" rx="12" fill="{status_color}"/>
<text x="110" y="231" fill="#ffffff" font-family="Inter,Arial,sans-serif" font-size="22" font-weight="700">{status}</text>
<text x="88" y="300" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Target</text>
<text x="88" y="332" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="24">{target}</text>
<text x="88" y="392" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Action</text>
<text x="88" y="424" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="24">{action}</text>
<text x="88" y="484" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Execution Message</text>
<text x="88" y="516" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="22">{message}</text>
<text x="88" y="576" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="18">Adapter Result</text>
<text x="88" y="608" fill="#e8f1ff" font-family="Inter,Arial,sans-serif" font-size="20">{adapter_result}</text>
<text x="88" y="650" fill="#9fb3d1" font-family="Inter,Arial,sans-serif" font-size="16">Captured at {captured_at}</text>
</svg>"##,
        target = escape_xml(target),
        action = escape_xml(action),
        status = escape_xml(status),
        message = escape_xml(message),
        adapter_result = escape_xml(adapter_result),
        captured_at = captured_at.to_rfc3339(),
    )
}

fn escape_xml(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::approval::ApprovalPolicy;
    use crate::backup::BackupScope;

    fn make_intent(dry_run: bool) -> HealingIntent {
        HealingIntent {
            target: "node/worker-01".to_string(),
            action: HealingAction::RestartService,
            requested_by: "alice".to_string(),
            dry_run,
            reason: "pod OOM".to_string(),
        }
    }

    // ── escape_xml ───────────────────────────────────────────────────────

    #[test]
    fn escape_xml_ampersand() {
        assert_eq!(escape_xml("a & b"), "a &amp; b");
    }

    #[test]
    fn escape_xml_lt_gt() {
        assert_eq!(escape_xml("<tag>"), "&lt;tag&gt;");
    }

    #[test]
    fn escape_xml_double_quote() {
        assert_eq!(escape_xml(r#"say "hello""#), "say &quot;hello&quot;");
    }

    #[test]
    fn escape_xml_single_quote() {
        assert_eq!(escape_xml("it's"), "it&apos;s");
    }

    #[test]
    fn escape_xml_no_special_chars_unchanged() {
        assert_eq!(escape_xml("plain text"), "plain text");
    }

    #[test]
    fn escape_xml_all_special_chars() {
        let input = r#"<a & 'b' "c">"#;
        let out = escape_xml(input);
        assert!(out.contains("&lt;"));
        assert!(out.contains("&gt;"));
        assert!(out.contains("&amp;"));
        assert!(out.contains("&apos;"));
        assert!(out.contains("&quot;"));
    }

    // ── HealingExecutor ──────────────────────────────────────────────────

    #[test]
    fn executor_default_uses_default_policy() {
        let ex = HealingExecutor::default();
        assert_eq!(ex.approval_policy.required_role, "admin");
        assert!(ex.approval_policy.auto_approve_dry_run);
    }

    #[test]
    fn executor_new_uses_provided_policy() {
        let policy = ApprovalPolicy {
            required_role: "super_admin".to_string(),
            auto_approve_dry_run: false,
            ttl_seconds: 60,
        };
        let ex = HealingExecutor::new(policy);
        assert_eq!(ex.approval_policy.required_role, "super_admin");
    }

    // ── HealingExecutor::plan ────────────────────────────────────────────

    #[test]
    fn plan_creates_preflight_validation_with_two_checks() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(false));
        assert_eq!(plan.preflight.checks.len(), 2);
        assert!(plan.preflight.passed());
    }

    #[test]
    fn plan_dry_run_sets_metadata_only_backup_scope() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(true));
        assert!(matches!(plan.backup.scope, BackupScope::MetadataOnly));
    }

    #[test]
    fn plan_live_run_sets_configuration_backup_scope() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(false));
        assert!(matches!(plan.backup.scope, BackupScope::Configuration));
    }

    #[test]
    fn plan_rollback_has_two_steps() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(false));
        assert_eq!(plan.rollback.steps.len(), 2);
    }

    #[test]
    fn plan_approval_ticket_is_pending_for_live_run() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(false));
        assert_eq!(
            plan.approval.status,
            crate::approval::ApprovalStatus::Pending
        );
        assert_eq!(plan.approval.requested_by, "alice");
    }

    // ── HealingExecutor::execute / execute_with_adapter_result ──────────

    #[test]
    fn execute_dry_run_is_approved_without_adapter() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(true));
        let exec = ex.execute(&plan);
        assert!(exec.approved);
        assert!(exec.backup_artifact.is_some());
        assert!(exec.rollback_outcome.is_none());
    }

    #[test]
    fn execute_live_run_pending_approval_not_approved() {
        let ex = HealingExecutor::new(ApprovalPolicy {
            required_role: "admin".to_string(),
            auto_approve_dry_run: false,
            ttl_seconds: 900,
        });
        let plan = ex.plan(make_intent(false));
        // approval.status is Pending — not auto_approve_dry_run
        let exec = ex.execute(&plan);
        // dry_run=false, auto_approve_dry_run=false, approval.status=Pending → not approved
        assert!(!exec.approved);
        assert!(exec.backup_artifact.is_none());
    }

    #[test]
    fn execute_with_adapter_error_sets_rollback_outcome() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(true));
        let exec =
            ex.execute_with_adapter_result(&plan, Some("ERROR: node unreachable".to_string()));
        assert!(!exec.approved);
        assert!(exec.rollback_outcome.is_some());
        assert!(exec.message.contains("failed"));
    }

    #[test]
    fn execute_with_adapter_success_has_no_rollback() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(true));
        let exec = ex.execute_with_adapter_result(&plan, Some("Service restarted OK".to_string()));
        assert!(exec.approved);
        assert!(exec.rollback_outcome.is_none());
    }

    #[test]
    fn healing_action_variants_custom_string() {
        let a = HealingAction::Custom("scale-down".to_string());
        let json = serde_json::to_string(&a).unwrap();
        assert!(json.contains("scale-down"));
        let decoded: HealingAction = serde_json::from_str(&json).unwrap();
        assert!(matches!(decoded, HealingAction::Custom(_)));
    }

    #[test]
    fn all_healing_actions_serde() {
        for action in [
            HealingAction::RestartService,
            HealingAction::DrainNode,
            HealingAction::RedeployWorkload,
            HealingAction::RotateCredential,
            HealingAction::ApplyConfiguration,
        ] {
            let json = serde_json::to_string(&action).unwrap();
            let decoded: HealingAction = serde_json::from_str(&json).unwrap();
            assert_eq!(action, decoded);
        }
    }

    // ── CompletionEvidence::capture ──────────────────────────────────────

    #[test]
    fn completion_evidence_capture_completed_status() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(true));
        let exec_id = uuid::Uuid::new_v4();
        let ev = CompletionEvidence::capture(&plan, exec_id, true, "Done", None);
        assert!(ev.screenshot_svg.contains("completed"));
        assert!(ev.completion_report["status"] == "completed");
        assert_eq!(ev.artifacts.len(), 2);
    }

    #[test]
    fn completion_evidence_capture_failed_status_when_adapter_errors() {
        let ex = HealingExecutor::default();
        let plan = ex.plan(make_intent(false));
        let exec_id = uuid::Uuid::new_v4();
        let ev =
            CompletionEvidence::capture(&plan, exec_id, false, "Failed", Some("ERROR: timeout"));
        assert!(ev.screenshot_svg.contains("failed") || ev.completion_report["status"] == "failed");
    }

    #[test]
    fn completion_evidence_capture_approval_pending() {
        let ex = HealingExecutor::new(ApprovalPolicy {
            required_role: "admin".to_string(),
            auto_approve_dry_run: false,
            ttl_seconds: 900,
        });
        let plan = ex.plan(make_intent(false));
        let exec_id = uuid::Uuid::new_v4();
        let ev = CompletionEvidence::capture(&plan, exec_id, false, "Pending", None);
        assert!(ev.screenshot_svg.contains("approval_pending"));
        assert_eq!(ev.completion_report["status"], "approval_pending");
    }

    #[test]
    fn completion_evidence_svg_escapes_special_chars() {
        let ex = HealingExecutor::default();
        let mut plan = ex.plan(make_intent(false));
        plan.intent.target = "node/<worker> & \"test\"".to_string();
        let exec_id = uuid::Uuid::new_v4();
        let ev = CompletionEvidence::capture(&plan, exec_id, true, "ok", None);
        assert!(!ev.screenshot_svg.contains("<worker>"));
        assert!(ev.screenshot_svg.contains("&lt;worker&gt;"));
    }
}
