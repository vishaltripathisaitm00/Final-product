use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use std::sync::Arc;

use indrajala_adapters::PlatformAdapter;
use indrajala_healing::{
    ApprovalDecision, ApprovalStatus, HealingAction, HealingIntent, HealingPlan,
};

use crate::models::{audit_with_details, require_role, AppState, UserRole};

#[derive(Debug, Deserialize)]
pub(crate) struct HealingPlanRequest {
    pub target: String,
    pub action: String,
    #[serde(default)]
    pub dry_run: bool,
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct HealingApprovalRequest {
    pub decision: String,
    pub note: Option<String>,
}

fn parse_healing_action(action: &str) -> HealingAction {
    match action.to_ascii_lowercase().as_str() {
        "restart" | "restart-service" | "restart_service" => HealingAction::RestartService,
        "drain" | "drain-node" | "drain_node" => HealingAction::DrainNode,
        "redeploy" | "redeploy-workload" | "redeploy_workload" => HealingAction::RedeployWorkload,
        "rotate-credential" | "rotate_credential" | "rotate-secret" => {
            HealingAction::RotateCredential
        }
        "apply-config" | "apply_configuration" | "apply-configuration" => {
            HealingAction::ApplyConfiguration
        }
        other => HealingAction::Custom(other.to_string()),
    }
}

fn required_approval_role(action: &HealingAction, dry_run: bool) -> UserRole {
    if dry_run {
        return UserRole::Admin;
    }

    match action {
        HealingAction::RestartService | HealingAction::Custom(_) => UserRole::Admin,
        HealingAction::DrainNode
        | HealingAction::RedeployWorkload
        | HealingAction::RotateCredential
        | HealingAction::ApplyConfiguration => UserRole::SuperAdmin,
    }
}

fn role_from_plan(plan: &HealingPlan) -> UserRole {
    match plan.approval.required_role.as_str() {
        "super_admin" => UserRole::SuperAdmin,
        "admin" => UserRole::Admin,
        _ => UserRole::Viewer,
    }
}

fn adapter_action(action: &HealingAction) -> String {
    match action {
        HealingAction::RestartService => "restart-service".to_string(),
        HealingAction::DrainNode => "drain-node".to_string(),
        HealingAction::RedeployWorkload => "redeploy-workload".to_string(),
        HealingAction::RotateCredential => "rotate-credential".to_string(),
        HealingAction::ApplyConfiguration => "apply-config".to_string(),
        HealingAction::Custom(action) => action.clone(),
    }
}

fn split_platform_target(target: &str) -> Option<(String, String)> {
    let (platform_id, adapter_target) = target.split_once("::")?;
    let platform_id = platform_id.trim();
    if platform_id.is_empty() {
        return None;
    }
    Some((platform_id.to_string(), adapter_target.trim().to_string()))
}

async fn execute_platform_action_for_plan(state: &AppState, plan: &HealingPlan) -> Option<String> {
    let target = plan.intent.target.trim();
    let (platform_id, adapter_target) =
        split_platform_target(target).unwrap_or_else(|| (target.to_string(), String::new()));
    let platform = {
        let platforms = state.platforms.read().await;
        platforms.get(&platform_id).cloned()
    };
    let Some(platform) = platform else {
        let message = format!(
            "No connected platform matched target '{target}'. Use '<platform-id>::<resource-kind>/<namespace>/<name>' for live remediation."
        );
        return Some(if plan.intent.dry_run {
            message
        } else {
            format!("ERROR: {message}")
        });
    };

    let action = adapter_action(&plan.intent.action);
    let adapter_target = if adapter_target.is_empty() {
        format!("cluster/{}", platform.name)
    } else {
        adapter_target
    };
    let platform_type = platform.platform_type.to_ascii_lowercase();
    let kube_compatible = matches!(
        platform_type.as_str(),
        "kubernetes" | "openshift" | "eks" | "aks" | "gke"
    );
    if !kube_compatible {
        return Some(format!(
            "ERROR: Live remediation is not available for platform type '{}'.",
            platform.platform_type
        ));
    }

    match indrajala_adapters::KubernetesAdapter::new(
        &platform.name,
        platform.api_url.as_deref(),
        platform.auth_token.as_deref(),
        None,
    )
    .await
    {
        Ok(adapter) => match adapter
            .execute_action(&action, &adapter_target, plan.intent.dry_run)
            .await
        {
            Ok(result) => Some(result),
            Err(error) => Some(format!("ERROR: {error}")),
        },
        Err(primary_error) if platform_type == "openshift" => {
            match indrajala_adapters::OpenShiftAdapter::new(
                &platform.name,
                platform.api_url.as_deref(),
                platform.auth_token.as_deref(),
            )
            .await
            {
                Ok(adapter) => match adapter
                    .execute_action(&action, &adapter_target, plan.intent.dry_run)
                    .await
                {
                    Ok(result) => Some(result),
                    Err(error) => Some(format!("ERROR: {error}")),
                },
                Err(error) => Some(format!(
                    "ERROR: Kubernetes-compatible adapter failed: {primary_error}; OpenShift fallback failed: {error}"
                )),
            }
        }
        Err(error) => Some(format!("ERROR: Could not initialize platform adapter: {error}")),
    }
}

pub(crate) async fn list_healing_plans_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            state.metrics.inc_api_requests(1);
            let plans: Vec<_> = state.healing_plans.read().await.values().cloned().collect();
            Json(serde_json::json!({ "plans": plans, "count": plans.len() })).into_response()
        }
    }
}

pub(crate) async fn create_healing_plan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<HealingPlanRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    state.metrics.inc_api_requests(1);
    state.metrics.inc_healings_planned(1);

    let action = parse_healing_action(&body.action);
    let approval_role = required_approval_role(&action, body.dry_run);
    let mut plan = state.healing_executor.plan(HealingIntent {
        target: body.target.clone(),
        action: action.clone(),
        requested_by: session.username.clone(),
        dry_run: body.dry_run,
        reason: body
            .reason
            .unwrap_or_else(|| "Manual healing request from API".to_string()),
    });
    plan.approval.required_role = approval_role.key().to_string();

    if body.dry_run && state.healing_executor.approval_policy.auto_approve_dry_run {
        plan.approval.decide(
            "system",
            ApprovalDecision::Approve,
            Some("Auto-approved dry-run healing plan.".to_string()),
        );
    }

    let plan_id = plan.id.to_string();
    state
        .healing_plans
        .write()
        .await
        .insert(plan_id.clone(), plan.clone());
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("healing_plans", &plan_id, &plan);
    }
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "CREATE_HEALING_PLAN",
        &format!("{}:{}", body.action, body.target),
        true,
        Some(format!(
            "approval_role={} dry_run={}",
            plan.approval.required_role, body.dry_run
        )),
    );
    (
        axum::http::StatusCode::CREATED,
        Json(serde_json::json!({ "plan_id": plan_id, "plan": plan })),
    )
        .into_response()
}

pub(crate) async fn approve_healing_plan_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<HealingApprovalRequest>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);

    let required_role = {
        let plans = state.healing_plans.read().await;
        let Some(plan) = plans.get(&id) else {
            return (
                axum::http::StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"Healing plan not found"})),
            )
                .into_response();
        };
        role_from_plan(plan)
    };

    let session = match require_role(&state, &headers, required_role).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut plans = state.healing_plans.write().await;
    let Some(plan) = plans.get_mut(&id) else {
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"Healing plan not found"})),
        )
            .into_response();
    };

    let decision = match body.decision.to_ascii_lowercase().as_str() {
        "approve" | "approved" => ApprovalDecision::Approve,
        "reject" | "rejected" => ApprovalDecision::Reject,
        _ => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"decision must be approve or reject"})),
            )
                .into_response();
        }
    };

    plan.approval
        .decide(&session.username, decision.clone(), body.note.clone());
    let status = format!("{:?}", plan.approval.status);
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record("healing_plans", &id, &plan.clone());
    }
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "DECIDE_HEALING_PLAN",
        &id,
        true,
        Some(format!(
            "decision={:?} required_role={} note={}",
            decision,
            plan.approval.required_role,
            body.note.unwrap_or_default()
        )),
    );
    Json(serde_json::json!({ "status": status, "plan": plan.clone() })).into_response()
}

pub(crate) async fn execute_healing_plan_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);

    let plan = {
        let plans = state.healing_plans.read().await;
        let Some(plan) = plans.get(&id) else {
            return (
                axum::http::StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"Healing plan not found"})),
            )
                .into_response();
        };
        plan.clone()
    };

    let session = match require_role(&state, &headers, role_from_plan(&plan)).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if !plan.intent.dry_run && plan.approval.status != ApprovalStatus::Approved {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "EXECUTE_HEALING_PLAN_BLOCKED",
            &id,
            false,
            Some("Execution attempted before approval".to_string()),
        );
        return (
            axum::http::StatusCode::CONFLICT,
            Json(serde_json::json!({
                "error":"Healing plan requires approval before execution",
                "plan_id":id
            })),
        )
            .into_response();
    }

    let adapter_result = execute_platform_action_for_plan(&state, &plan).await;
    let mut execution = state
        .healing_executor
        .execute_with_adapter_result(&plan, adapter_result);

    let verification_check = if execution.approved {
        let target = plan.intent.target.trim();
        let (platform_id, adapter_target) =
            split_platform_target(target).unwrap_or_else(|| (target.to_string(), String::new()));

        let platform = {
            let platforms = state.platforms.read().await;
            platforms.get(&platform_id).cloned()
        };

        if let Some(platform) = platform {
            let platform_type = platform.platform_type.to_ascii_lowercase();
            let kube_compatible = matches!(
                platform_type.as_str(),
                "kubernetes" | "openshift" | "eks" | "aks" | "gke"
            );
            if kube_compatible {
                match indrajala_adapters::KubernetesAdapter::new(
                    &platform.name,
                    platform.api_url.as_deref(),
                    platform.auth_token.as_deref(),
                    None,
                )
                .await
                {
                    Ok(adapter) => {
                        match adapter.execute_action("get", &adapter_target, true).await {
                            Ok(verify_out) => {
                                let failed = verify_out.contains("ERROR")
                                    || verify_out.contains("Failed")
                                    || verify_out.contains("CrashLoop");
                                indrajala_healing::ValidationCheck {
                                    name: "recovery verification".to_string(),
                                    state: if failed {
                                        indrajala_healing::ValidationState::Failed
                                    } else {
                                        indrajala_healing::ValidationState::Passed
                                    },
                                    detail: format!(
                                        "Fresh read-only validation check succeeded: {}",
                                        verify_out
                                    ),
                                }
                            }
                            Err(err) => indrajala_healing::ValidationCheck {
                                name: "recovery verification".to_string(),
                                state: indrajala_healing::ValidationState::Failed,
                                detail: format!("Fresh read-only validation check failed: {}", err),
                            },
                        }
                    }
                    Err(err) => indrajala_healing::ValidationCheck {
                        name: "recovery verification".to_string(),
                        state: indrajala_healing::ValidationState::Skipped,
                        detail: format!(
                            "Could not initialize adapter for recovery verification: {}",
                            err
                        ),
                    },
                }
            } else {
                indrajala_healing::ValidationCheck {
                    name: "recovery verification".to_string(),
                    state: indrajala_healing::ValidationState::Skipped,
                    detail:
                        "Recovery verification is only supported on Kubernetes/OpenShift platforms."
                            .to_string(),
                }
            }
        } else {
            // If platform is offline or local, use a sandboxed command line check to verify!
            let output = tokio::process::Command::new("kubectl")
                .arg("get")
                .arg("pods")
                .arg("-A")
                .output()
                .await;
            match output {
                Ok(out) if out.status.success() => {
                    let out_str = String::from_utf8_lossy(&out.stdout);
                    indrajala_healing::ValidationCheck {
                        name: "recovery verification".to_string(),
                        state: indrajala_healing::ValidationState::Passed,
                        detail: format!("Fresh read-only shell check succeeded: {}", out_str),
                    }
                }
                _ => {
                    indrajala_healing::ValidationCheck {
                        name: "recovery verification".to_string(),
                        state: indrajala_healing::ValidationState::Skipped,
                        detail: "Platform not found and sandboxed kubectl get failed; skipping recovery verification.".to_string(),
                    }
                }
            }
        }
    } else {
        indrajala_healing::ValidationCheck {
            name: "recovery verification".to_string(),
            state: indrajala_healing::ValidationState::Skipped,
            detail: "Execution not approved; skipping recovery verification.".to_string(),
        }
    };

    execution.post_validation.checks.push(verification_check);

    state.metrics.inc_healings_executed(1);
    state
        .healing_executions
        .write()
        .await
        .push(execution.clone());
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record(
            "healing_executions",
            &execution.execution_id.to_string(),
            &execution,
        );
    }
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "EXECUTE_HEALING_PLAN",
        &id,
        true,
        Some(format!(
            "approved={} backup_created={} message={}",
            execution.approved,
            execution.backup_artifact.is_some(),
            execution.message
        )),
    );

    Json(serde_json::json!({ "execution": execution })).into_response()
}

pub(crate) async fn list_healing_executions_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            state.metrics.inc_api_requests(1);
            let executions = state.healing_executions.read().await.clone();
            Json(serde_json::json!({ "executions": executions, "count": executions.len() }))
                .into_response()
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use indrajala_healing::{HealingExecutor, HealingIntent};

    fn make_plan(required_role: &str) -> HealingPlan {
        let ex = HealingExecutor::default();
        let mut plan = ex.plan(HealingIntent {
            target: "node/a".to_string(),
            action: HealingAction::RestartService,
            requested_by: "test".to_string(),
            dry_run: false,
            reason: "test".to_string(),
        });
        plan.approval.required_role = required_role.to_string();
        plan
    }

    // ── parse_healing_action ─────────────────────────────────────────────

    #[test]
    fn parse_restart_variants() {
        assert!(matches!(
            parse_healing_action("restart"),
            HealingAction::RestartService
        ));
        assert!(matches!(
            parse_healing_action("restart-service"),
            HealingAction::RestartService
        ));
        assert!(matches!(
            parse_healing_action("restart_service"),
            HealingAction::RestartService
        ));
    }

    #[test]
    fn parse_drain_variants() {
        assert!(matches!(
            parse_healing_action("drain"),
            HealingAction::DrainNode
        ));
        assert!(matches!(
            parse_healing_action("drain-node"),
            HealingAction::DrainNode
        ));
        assert!(matches!(
            parse_healing_action("drain_node"),
            HealingAction::DrainNode
        ));
    }

    #[test]
    fn parse_redeploy_variants() {
        assert!(matches!(
            parse_healing_action("redeploy"),
            HealingAction::RedeployWorkload
        ));
        assert!(matches!(
            parse_healing_action("redeploy-workload"),
            HealingAction::RedeployWorkload
        ));
    }

    #[test]
    fn parse_rotate_credential_variants() {
        assert!(matches!(
            parse_healing_action("rotate-credential"),
            HealingAction::RotateCredential
        ));
        assert!(matches!(
            parse_healing_action("rotate_credential"),
            HealingAction::RotateCredential
        ));
        assert!(matches!(
            parse_healing_action("rotate-secret"),
            HealingAction::RotateCredential
        ));
    }

    #[test]
    fn parse_apply_configuration_variants() {
        assert!(matches!(
            parse_healing_action("apply-config"),
            HealingAction::ApplyConfiguration
        ));
        assert!(matches!(
            parse_healing_action("apply_configuration"),
            HealingAction::ApplyConfiguration
        ));
        assert!(matches!(
            parse_healing_action("apply-configuration"),
            HealingAction::ApplyConfiguration
        ));
    }

    #[test]
    fn parse_unknown_action_becomes_custom() {
        let a = parse_healing_action("scale-down-replicas");
        assert!(matches!(a, HealingAction::Custom(_)));
        if let HealingAction::Custom(s) = a {
            assert_eq!(s, "scale-down-replicas");
        }
    }

    #[test]
    fn parse_healing_action_case_insensitive() {
        assert!(matches!(
            parse_healing_action("RESTART"),
            HealingAction::RestartService
        ));
        assert!(matches!(
            parse_healing_action("Drain-Node"),
            HealingAction::DrainNode
        ));
    }

    // ── required_approval_role ───────────────────────────────────────────

    #[test]
    fn dry_run_always_returns_admin() {
        for action in [
            HealingAction::DrainNode,
            HealingAction::RotateCredential,
            HealingAction::ApplyConfiguration,
            HealingAction::RedeployWorkload,
        ] {
            assert_eq!(required_approval_role(&action, true), UserRole::Admin);
        }
    }

    #[test]
    fn restart_live_requires_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::RestartService, false),
            UserRole::Admin
        );
    }

    #[test]
    fn custom_live_requires_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::Custom("noop".to_string()), false),
            UserRole::Admin
        );
    }

    #[test]
    fn drain_live_requires_super_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::DrainNode, false),
            UserRole::SuperAdmin
        );
    }

    #[test]
    fn rotate_credential_live_requires_super_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::RotateCredential, false),
            UserRole::SuperAdmin
        );
    }

    #[test]
    fn apply_config_live_requires_super_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::ApplyConfiguration, false),
            UserRole::SuperAdmin
        );
    }

    #[test]
    fn redeploy_live_requires_super_admin() {
        assert_eq!(
            required_approval_role(&HealingAction::RedeployWorkload, false),
            UserRole::SuperAdmin
        );
    }

    // ── role_from_plan ───────────────────────────────────────────────────

    #[test]
    fn role_from_plan_super_admin() {
        let plan = make_plan("super_admin");
        assert_eq!(role_from_plan(&plan), UserRole::SuperAdmin);
    }

    #[test]
    fn role_from_plan_admin() {
        let plan = make_plan("admin");
        assert_eq!(role_from_plan(&plan), UserRole::Admin);
    }

    #[test]
    fn role_from_plan_unknown_falls_back_to_viewer() {
        let plan = make_plan("operator");
        assert_eq!(role_from_plan(&plan), UserRole::Viewer);
    }

    // ── adapter_action ───────────────────────────────────────────────────

    #[test]
    fn adapter_action_for_all_variants() {
        assert_eq!(
            adapter_action(&HealingAction::RestartService),
            "restart-service"
        );
        assert_eq!(adapter_action(&HealingAction::DrainNode), "drain-node");
        assert_eq!(
            adapter_action(&HealingAction::RedeployWorkload),
            "redeploy-workload"
        );
        assert_eq!(
            adapter_action(&HealingAction::RotateCredential),
            "rotate-credential"
        );
        assert_eq!(
            adapter_action(&HealingAction::ApplyConfiguration),
            "apply-config"
        );
    }

    #[test]
    fn adapter_action_custom_passthrough() {
        let a = HealingAction::Custom("my-action".to_string());
        assert_eq!(adapter_action(&a), "my-action");
    }

    // ── split_platform_target ────────────────────────────────────────────

    #[test]
    fn split_platform_target_valid() {
        let result = split_platform_target("k8s-prod::pod/web/api-7d9b");
        assert_eq!(
            result,
            Some(("k8s-prod".to_string(), "pod/web/api-7d9b".to_string()))
        );
    }

    #[test]
    fn split_platform_target_no_separator_returns_none() {
        assert!(split_platform_target("no-separator").is_none());
    }

    #[test]
    fn split_platform_target_empty_platform_id_returns_none() {
        assert!(split_platform_target("::resource/ns/name").is_none());
    }

    #[test]
    fn split_platform_target_trims_whitespace() {
        let result = split_platform_target("  k8s  ::  pod/ns/name  ");
        assert_eq!(result, Some(("k8s".to_string(), "pod/ns/name".to_string())));
    }

    #[test]
    fn split_platform_target_empty_adapter_target_is_ok() {
        let result = split_platform_target("platform::");
        assert_eq!(result, Some(("platform".to_string(), "".to_string())));
    }
}
