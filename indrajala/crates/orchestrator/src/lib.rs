use indrajala_model_router::{route_query, ModelRef, ModelRole, RouteDecision, TaskType};
use indrajala_platform_adapters::{skill_name, Platform};
use serde::{Deserialize, Serialize};

pub mod cognitive_orchestrator;
pub mod context_budget;
pub mod domain_agents;
pub mod engine;
pub mod harness;
pub mod typed_step;
pub mod intent_router;
pub mod agent_router;
pub mod workflow;
pub mod kubernetes_tools;
pub mod observability_tools;
pub mod response_formatters;
pub mod advanced_features;
pub mod prompt_builder;

pub use cognitive_orchestrator::{
    ActualOutcome, AgentContext, CognitiveOrchestrator, EnhancedContext,
};
pub use engine::{build_graph, run_orchestration, OrchestrationOutcome};
pub use harness::Harness;
pub use typed_step::{ComposeStep, TypedStep};
pub use intent_router::{IntentRouter, IntentMatch};
pub use agent_router::{AgentRouter, AgentSelection, AgentContext as RouterContext};
pub use workflow::WorkflowEngine;
pub use kubernetes_tools::{KubernetesTools, K8sToolResult};
pub use observability_tools::{ObservabilityTools, MetricsResult};
pub use response_formatters::{ResponseFormatter, ResponseStyle};
pub use advanced_features::{
    MemoryEngine, Memory, SelfHealingEngine, HealingWorkflow, EvolutionEngine, LearningCandidate,
    InternetGateway, ExternalData, EnterpriseFeatures, RBACRule, Permission, RateLimitConfig,
};
pub use prompt_builder::SystemPromptBuilder;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Budget {
    pub planner_iterations: usize,
    pub executor_tool_calls: usize,
    pub reviewer_iterations: usize,
}

impl Default for Budget {
    fn default() -> Self {
        Self {
            planner_iterations: 20,
            executor_tool_calls: 7,
            reviewer_iterations: 5,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PlanStep {
    pub id: usize,
    pub action: String,
    pub expected: String,
    pub tool_allowed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OrchestrationPlan {
    pub query: String,
    pub platform: Platform,
    pub skill: String,
    pub route: RouteDecision,
    pub planner_model: ModelRef,
    pub executor_role: ModelRole,
    pub reviewer_role: ModelRole,
    pub budget: Budget,
    pub steps: Vec<PlanStep>,
}

pub fn plan_query(query: &str, platform: Platform) -> OrchestrationPlan {
    let route = route_query(query, 4096);
    let steps =
        if route.task_type == TaskType::ToolUse || query.to_ascii_lowercase().contains("deploy") {
            deploy_nginx_steps()
        } else {
            generic_safe_steps(query)
        };
    OrchestrationPlan {
        query: query.to_string(),
        platform,
        skill: skill_name(platform).to_string(),
        planner_model: route.primary.clone(),
        executor_role: ModelRole::Executor,
        reviewer_role: ModelRole::Reviewer,
        route,
        budget: Budget::default(),
        steps,
    }
}

pub fn deploy_nginx_steps() -> Vec<PlanStep> {
    vec![
        step(
            1,
            "list_namespaces",
            "web namespace exists and is Active",
            true,
        ),
        step(
            2,
            "check_existing_deployment",
            "nginx deployment does not already exist",
            true,
        ),
        step(
            3,
            "create_deployment_dry_run",
            "Deployment validates with nginx image",
            false,
        ),
        step(
            4,
            "create_service_dry_run",
            "Service validates on requested port",
            false,
        ),
        step(
            5,
            "apply_after_approval",
            "Apply only after human approval",
            false,
        ),
        step(
            6,
            "wait_for_pod_ready",
            "Pod reaches Running state from fresh observation",
            true,
        ),
        step(
            7,
            "verify_service_endpoint",
            "HTTP check succeeds or reports exact failure",
            true,
        ),
    ]
}

fn generic_safe_steps(query: &str) -> Vec<PlanStep> {
    vec![
        step(1, "observe_state", "Fresh read-only state collected", true),
        step(
            2,
            "retrieve_memory",
            "Relevant previous episodes loaded",
            true,
        ),
        step(3, "draft_plan", &format!("Plan addresses: {query}"), false),
        step(
            4,
            "server_dry_run",
            "All mutations validated before approval",
            false,
        ),
        step(
            5,
            "review",
            "Reviewer checks evidence and expected outcomes",
            false,
        ),
        step(
            6,
            "request_approval",
            "Human approval requested for any live change",
            false,
        ),
        step(
            7,
            "post_condition_check",
            "Fresh state confirms result",
            true,
        ),
    ]
}

fn step(id: usize, action: &str, expected: &str, tool_allowed: bool) -> PlanStep {
    PlanStep {
        id,
        action: action.to_string(),
        expected: expected.to_string(),
        tool_allowed,
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VerificationResult {
    pub accepted: bool,
    pub reasons: Vec<String>,
}

pub fn verify_plan(plan: &OrchestrationPlan) -> VerificationResult {
    let mut reasons = Vec::new();
    if plan.steps.len() > plan.budget.executor_tool_calls {
        reasons.push("plan exceeds executor tool budget".to_string());
    }
    if plan
        .steps
        .iter()
        .any(|step| step.action.contains("apply") && !step.action.contains("approval"))
    {
        reasons.push("live apply step is missing approval marker".to_string());
    }
    if plan
        .steps
        .iter()
        .any(|step| step.expected.trim().is_empty())
    {
        reasons.push("every step must have an expected outcome".to_string());
    }
    VerificationResult {
        accepted: reasons.is_empty(),
        reasons,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn deploy_plan_has_separate_budget_and_seven_steps() {
        let plan = plan_query(
            "deploy light nginx application in web namespace, use port 8089",
            Platform::Vanilla,
        );
        assert_eq!(plan.steps.len(), 7);
        assert_eq!(plan.budget.planner_iterations, 20);
        assert_eq!(plan.budget.executor_tool_calls, 7);
        assert!(verify_plan(&plan).accepted);
    }

    #[test]
    fn platform_skill_is_attached() {
        let plan = plan_query("fix CrashLoopBackOff", Platform::OpenShift);
        assert_eq!(plan.skill, "k8s-openshift");
    }
}
