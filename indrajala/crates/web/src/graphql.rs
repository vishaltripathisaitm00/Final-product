use async_graphql::{
    http::{playground_source, GraphQLPlaygroundConfig},
    Context, EmptySubscription, Object, Schema, SimpleObject,
};
use async_graphql_axum::{GraphQLRequest, GraphQLResponse};
use axum::{extract::State, response::Html};
use indrajala_hardware::{HardwareIntegrationManager, HardwareStatus};
use indrajala_healing::{HealingAction, HealingIntent};
use indrajala_oracle::OracleQuery;
use std::sync::Arc;

use crate::models::AppState;

pub type IndrajalaGraphQlSchema = Schema<QueryRoot, MutationRoot, EmptySubscription>;

pub struct QueryRoot;
pub struct MutationRoot;

#[derive(SimpleObject)]
struct HealthNode {
    status: String,
    timestamp: String,
    platform_count: i32,
    runtime_event_count: i32,
}

#[derive(SimpleObject)]
struct PlatformNode {
    id: String,
    name: String,
    platform_type: String,
    status: String,
    node_count: i32,
    workload_count: i32,
}

#[derive(SimpleObject)]
struct RuntimeEventNode {
    level: String,
    source: String,
    message: String,
    timestamp: String,
}

#[derive(SimpleObject)]
struct HardwareNode {
    kind: String,
    status: String,
    name: String,
    fingerprint: Option<String>,
    transport: Option<String>,
    driver: Option<String>,
    detail: String,
}

#[derive(SimpleObject)]
struct OracleAnswerNode {
    answer: String,
    confidence: f64,
    sources: Vec<String>,
    engine: String,
}

#[derive(SimpleObject)]
struct HealingPlanNode {
    id: String,
    target: String,
    action: String,
    approval_status: String,
    rollback_id: String,
}

#[Object]
impl QueryRoot {
    async fn health(&self, ctx: &Context<'_>) -> HealthNode {
        let state = ctx.data_unchecked::<Arc<AppState>>();
        let platform_count = state.platforms.read().await.len() as i32;
        let runtime_event_count = state.runtime_events.read().await.len() as i32;
        HealthNode {
            status: "healthy".to_string(),
            timestamp: chrono::Utc::now().to_rfc3339(),
            platform_count,
            runtime_event_count,
        }
    }

    async fn platforms(&self, ctx: &Context<'_>) -> Vec<PlatformNode> {
        let state = ctx.data_unchecked::<Arc<AppState>>();
        state
            .platforms
            .read()
            .await
            .values()
            .map(|platform| PlatformNode {
                id: platform.id.clone(),
                name: platform.name.clone(),
                platform_type: platform.platform_type.clone(),
                status: platform.status.clone(),
                node_count: platform.node_count as i32,
                workload_count: platform.workload_count as i32,
            })
            .collect()
    }

    async fn runtime_events(&self, ctx: &Context<'_>, limit: Option<i32>) -> Vec<RuntimeEventNode> {
        let state = ctx.data_unchecked::<Arc<AppState>>();
        let limit = limit.unwrap_or(100).clamp(1, 1000) as usize;
        state
            .runtime_events
            .read()
            .await
            .iter()
            .rev()
            .take(limit)
            .map(|event| RuntimeEventNode {
                level: event.level.clone(),
                source: event.source.clone(),
                message: event.message.clone(),
                timestamp: event.timestamp.clone(),
            })
            .collect()
    }

    async fn hardware(&self) -> Vec<HardwareNode> {
        HardwareIntegrationManager
            .probe_all()
            .devices
            .into_iter()
            .map(|device| HardwareNode {
                kind: format!("{:?}", device.kind),
                status: match device.status {
                    HardwareStatus::Ready => "ready",
                    HardwareStatus::Detected => "detected",
                    HardwareStatus::Missing => "missing",
                    HardwareStatus::Error => "error",
                }
                .to_string(),
                name: device.name,
                fingerprint: device.fingerprint,
                transport: device.transport,
                driver: device.driver,
                detail: device.detail,
            })
            .collect()
    }
}

#[Object]
impl MutationRoot {
    async fn ask_oracle(&self, ctx: &Context<'_>, question: String) -> OracleAnswerNode {
        let state = ctx.data_unchecked::<Arc<AppState>>();
        let response = state.oracle.answer(OracleQuery::new(&question)).await;
        OracleAnswerNode {
            answer: response.answer,
            confidence: response.confidence,
            sources: response.sources,
            engine: response.engine_used,
        }
    }

    async fn plan_healing(
        &self,
        ctx: &Context<'_>,
        target: String,
        action: String,
        requested_by: Option<String>,
        dry_run: Option<bool>,
        reason: Option<String>,
    ) -> HealingPlanNode {
        let state = ctx.data_unchecked::<Arc<AppState>>();
        let intent = HealingIntent {
            target,
            action: parse_healing_action(&action),
            requested_by: requested_by.unwrap_or_else(|| "graphql".to_string()),
            dry_run: dry_run.unwrap_or(true),
            reason: reason.unwrap_or_else(|| "GraphQL mutation".to_string()),
        };
        let plan = state.healing_executor.plan(intent);
        let node = HealingPlanNode {
            id: plan.id.to_string(),
            target: plan.intent.target.clone(),
            action: format!("{:?}", plan.intent.action),
            approval_status: format!("{:?}", plan.approval.status),
            rollback_id: plan.rollback.id.to_string(),
        };
        state
            .healing_plans
            .write()
            .await
            .insert(plan.id.to_string(), plan);
        node
    }
}

pub fn schema(state: Arc<AppState>) -> IndrajalaGraphQlSchema {
    Schema::build(QueryRoot, MutationRoot, EmptySubscription)
        .data(state)
        .finish()
}

pub(crate) async fn graphql_handler(
    State(state): State<Arc<AppState>>,
    request: GraphQLRequest,
) -> GraphQLResponse {
    schema(state).execute(request.into_inner()).await.into()
}

pub(crate) async fn playground_handler() -> Html<String> {
    Html(playground_source(GraphQLPlaygroundConfig::new(
        "/api/v1/graphql",
    )))
}

pub(crate) fn parse_healing_action(action: &str) -> HealingAction {
    match action.to_ascii_lowercase().as_str() {
        "restart" | "restart_service" | "restartservice" => HealingAction::RestartService,
        "drain" | "drain_node" | "drainnode" => HealingAction::DrainNode,
        "redeploy" | "redeploy_workload" | "redeployworkload" => HealingAction::RedeployWorkload,
        "rotate" | "rotate_credential" | "rotatecredential" => HealingAction::RotateCredential,
        "apply" | "apply_configuration" | "applyconfiguration" => HealingAction::ApplyConfiguration,
        other => HealingAction::Custom(other.to_string()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_healing_action_accepts_public_aliases_and_custom_values() {
        assert!(matches!(
            parse_healing_action("restart_service"),
            HealingAction::RestartService
        ));
        assert!(matches!(
            parse_healing_action("drainNode"),
            HealingAction::DrainNode
        ));
        assert!(matches!(
            parse_healing_action("redeploy-workload"),
            HealingAction::Custom(value) if value == "redeploy-workload"
        ));
        assert!(matches!(
            parse_healing_action("redeployworkload"),
            HealingAction::RedeployWorkload
        ));
        assert!(matches!(
            parse_healing_action("rotateCredential"),
            HealingAction::RotateCredential
        ));
        assert!(matches!(
            parse_healing_action("apply_configuration"),
            HealingAction::ApplyConfiguration
        ));
        assert!(matches!(
            parse_healing_action("cordon"),
            HealingAction::Custom(value) if value == "cordon"
        ));
    }

    #[tokio::test]
    async fn playground_html_targets_graphql_api_path() {
        let html = playground_handler().await.0;
        assert!(html.contains("/api/v1/graphql"));
        assert!(html.contains("GraphQLPlayground"));
    }

    // ── parse_healing_action exhaustive coverage ──────────────────────────────

    #[test]
    fn parse_healing_action_restart_aliases_all_resolve() {
        for alias in &["restart", "RESTART", "Restart"] {
            assert!(
                matches!(parse_healing_action(alias), HealingAction::RestartService),
                "alias '{}' should resolve to RestartService",
                alias
            );
        }
    }

    #[test]
    fn parse_healing_action_drain_aliases_all_resolve() {
        for alias in &["drain", "drain_node", "DRAIN_NODE", "DrainNode"] {
            assert!(
                matches!(parse_healing_action(alias), HealingAction::DrainNode),
                "alias '{}' should resolve to DrainNode",
                alias
            );
        }
    }

    #[test]
    fn parse_healing_action_redeploy_aliases_all_resolve() {
        for alias in &["redeploy", "redeploy_workload", "REDEPLOY"] {
            assert!(
                matches!(parse_healing_action(alias), HealingAction::RedeployWorkload),
                "alias '{}' should resolve to RedeployWorkload",
                alias
            );
        }
    }

    #[test]
    fn parse_healing_action_rotate_aliases_all_resolve() {
        for alias in &["rotate", "rotate_credential", "RotateCredential"] {
            assert!(
                matches!(parse_healing_action(alias), HealingAction::RotateCredential),
                "alias '{}' should resolve to RotateCredential",
                alias
            );
        }
    }

    #[test]
    fn parse_healing_action_apply_aliases_all_resolve() {
        for alias in &["apply", "apply_configuration", "ApplyConfiguration"] {
            assert!(
                matches!(
                    parse_healing_action(alias),
                    HealingAction::ApplyConfiguration
                ),
                "alias '{}' should resolve to ApplyConfiguration",
                alias
            );
        }
    }

    #[test]
    fn parse_healing_action_unknown_values_produce_custom() {
        for unknown in &["scale", "evict", "uncordon", "patch", ""] {
            match parse_healing_action(unknown) {
                HealingAction::Custom(s) => {
                    assert_eq!(s, unknown.to_ascii_lowercase());
                }
                other => panic!("expected Custom for '{}', got {:?}", unknown, other),
            }
        }
    }

    // ── SimpleObject fields are accessible ───────────────────────────────────

    #[test]
    fn health_node_fields_are_accessible() {
        let node = HealthNode {
            status: "healthy".to_string(),
            timestamp: "2026-05-20T00:00:00Z".to_string(),
            platform_count: 3,
            runtime_event_count: 42,
        };
        assert_eq!(node.status, "healthy");
        assert_eq!(node.platform_count, 3);
        assert_eq!(node.runtime_event_count, 42);
    }

    #[test]
    fn platform_node_fields_are_accessible() {
        let node = PlatformNode {
            id: "k8s-prod".to_string(),
            name: "Production".to_string(),
            platform_type: "kubernetes".to_string(),
            status: "connected".to_string(),
            node_count: 5,
            workload_count: 10,
        };
        assert_eq!(node.id, "k8s-prod");
        assert_eq!(node.node_count, 5);
    }

    #[test]
    fn runtime_event_node_fields_are_accessible() {
        let node = RuntimeEventNode {
            level: "INFO".to_string(),
            source: "scanner".to_string(),
            message: "scan done".to_string(),
            timestamp: "2026-05-20T00:00:00Z".to_string(),
        };
        assert_eq!(node.level, "INFO");
        assert_eq!(node.source, "scanner");
    }

    #[test]
    fn oracle_answer_node_fields_are_accessible() {
        let node = OracleAnswerNode {
            answer: "42".to_string(),
            confidence: 0.95,
            sources: vec!["wiki".to_string()],
            engine: "local".to_string(),
        };
        assert!((node.confidence - 0.95).abs() < f64::EPSILON);
        assert_eq!(node.sources, vec!["wiki"]);
    }

    #[test]
    fn healing_plan_node_fields_are_accessible() {
        let node = HealingPlanNode {
            id: "plan-1".to_string(),
            target: "deploy/api".to_string(),
            action: "RestartService".to_string(),
            approval_status: "Pending".to_string(),
            rollback_id: "rollback-1".to_string(),
        };
        assert_eq!(node.target, "deploy/api");
        assert_eq!(node.approval_status, "Pending");
    }

    #[test]
    fn hardware_node_fields_are_accessible() {
        let node = HardwareNode {
            kind: "Tpm".to_string(),
            status: "ready".to_string(),
            name: "tpm0".to_string(),
            fingerprint: Some("ab:cd:ef".to_string()),
            transport: Some("tpm2".to_string()),
            driver: Some("tpm_tis".to_string()),
            detail: "TPM 2.0 device".to_string(),
        };
        assert_eq!(node.kind, "Tpm");
        assert_eq!(node.fingerprint.as_deref(), Some("ab:cd:ef"));
    }

    // ── playground_handler returns valid HTML string ───────────────────────────

    #[tokio::test]
    async fn playground_html_is_non_empty() {
        let html = playground_handler().await.0;
        assert!(!html.is_empty(), "playground HTML should not be empty");
    }

    #[tokio::test]
    async fn playground_html_contains_playground_title() {
        let html = playground_handler().await.0;
        // The async-graphql playground source always includes the title text.
        assert!(
            html.contains("GraphQL"),
            "playground HTML should reference GraphQL"
        );
    }
}
