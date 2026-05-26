//! Multi-agent orchestration engine.
//!
//! A Planner → Executor → Critic graph built on `graph-flow` — a typed,
//! Rust-native graph workflow engine (LangGraph's execution model, without a
//! Python runtime). The Critic loops back to the Planner on rejection,
//! bounded by an iteration budget, after which the run escalates to a human.
//!
//! This is the `swarm` topology (Planner/Executor/Critic) expressed as a
//! `graph-flow` graph, reusing INDRAJĀLA's existing `plan_query` / `verify_plan`
//! logic for the agent bodies.

use std::sync::Arc;

use async_trait::async_trait;
use graph_flow::{
    Context, ExecutionStatus, FlowRunner, Graph, GraphBuilder, InMemorySessionStorage, NextAction,
    Session, SessionStorage, Task, TaskResult,
};
use indrajala_model_router::{ensemble_vote, ModelProposal, ModelRef, Provider};
use indrajala_platform_adapters::Platform;
use serde::{Deserialize, Serialize};

use crate::domain_agents::{MeshAgent, NetworkAgent, SecurityAgent, StorageAgent};
use crate::{plan_query, verify_plan, OrchestrationPlan};

/// Maximum Planner↔Critic retries before a run escalates to a human.
const MAX_ITERATIONS: u64 = 3;

/// Outcome of a full orchestration run.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct OrchestrationOutcome {
    pub goal: String,
    pub accepted: bool,
    pub iterations: u64,
    pub escalated_to_human: bool,
    /// One line per agent step, in execution order.
    pub transcript: Vec<String>,
}

// ── Planner ──────────────────────────────────────────────────────────────

/// Decomposes the goal into an `OrchestrationPlan` and routes it to a model.
struct PlannerTask;

#[async_trait]
impl Task for PlannerTask {
    fn id(&self) -> &str {
        "planner"
    }

    async fn run(&self, ctx: Context) -> graph_flow::Result<TaskResult> {
        let goal: String = ctx.get("goal").await.unwrap_or_default();
        let iteration: u64 = ctx.get("iteration").await.unwrap_or(0);

        let plan = plan_query(&goal, Platform::Vanilla);
        ctx.set("plan", serde_json::to_string(&plan).unwrap_or_default())
            .await;
        ctx.set("iteration", iteration + 1).await;

        // Swarm domain agent routing: tag goal domain
        let goal_lower = goal.to_lowercase();
        let domain = if goal_lower.contains("network")
            || goal_lower.contains("dns")
            || goal_lower.contains("ingress")
            || goal_lower.contains("port")
            || goal_lower.contains("service")
            || goal_lower.contains("nginx")
        {
            "network"
        } else if goal_lower.contains("storage")
            || goal_lower.contains("pv")
            || goal_lower.contains("volume")
            || goal_lower.contains("db")
            || goal_lower.contains("database")
        {
            "storage"
        } else if goal_lower.contains("security")
            || goal_lower.contains("auth")
            || goal_lower.contains("rbac")
            || goal_lower.contains("tls")
            || goal_lower.contains("cert")
            || goal_lower.contains("vault")
        {
            "security"
        } else if goal_lower.contains("mesh")
            || goal_lower.contains("istio")
            || goal_lower.contains("linkerd")
            || goal_lower.contains("sidecar")
        {
            "mesh"
        } else {
            "executor"
        };
        ctx.set("domain", domain.to_string()).await;

        Ok(TaskResult::new(
            Some(format!(
                "planner: iteration {} — {} step(s), routed to {:?}",
                iteration + 1,
                plan.steps.len(),
                plan.route.role
            )),
            NextAction::Continue,
        ))
    }
}

// ── Executor ─────────────────────────────────────────────────────────────

/// Dispatches the plan's domain steps (the orchestration layer records the
/// dispatch; real tool execution happens in the `agents`/`healing` crates).
struct ExecutorTask;

#[async_trait]
impl Task for ExecutorTask {
    fn id(&self) -> &str {
        "executor"
    }

    async fn run(&self, ctx: Context) -> graph_flow::Result<TaskResult> {
        let plan_json: String = ctx.get("plan").await.unwrap_or_default();
        let plan: Option<OrchestrationPlan> = serde_json::from_str(&plan_json).ok();

        let summary = match &plan {
            Some(p) => format!(
                "executor: dispatched {} domain step(s) for skill '{}'",
                p.steps.len(),
                p.skill
            ),
            None => "executor: no plan available to execute".to_string(),
        };
        ctx.set("execution", summary.clone()).await;
        Ok(TaskResult::new(Some(summary), NextAction::Continue))
    }
}

// ── Critic ───────────────────────────────────────────────────────────────

/// Three independent review signals — each a `ModelProposal`, so the Critic
/// runs real quorum consensus over them via `model-router::ensemble_vote`
/// (the consensus capability `quorum-rs` represents, already in-house).
fn review_proposals(plan: &OrchestrationPlan) -> Vec<ModelProposal> {
    // Reviewer 1 — structural: does the plan verify?
    let structural = if verify_plan(plan).accepted {
        "accept"
    } else {
        "revise"
    };

    // Reviewer 2 — budget: does the plan fit the executor tool budget?
    let budget = if plan.steps.len() <= plan.budget.executor_tool_calls {
        "accept"
    } else {
        "revise"
    };

    // Reviewer 3 — safety: any live `apply` step must be approval-gated.
    let mutates = plan.steps.iter().any(|s| s.action.contains("apply"));
    let gated = plan.steps.iter().any(|s| s.action.contains("approval"));
    let safety = if !mutates || gated {
        "accept"
    } else {
        "revise"
    };

    vec![
        ModelProposal {
            model: ModelRef::new(Provider::Local, "reviewer-structural"),
            action: structural.to_string(),
            confidence: 90,
        },
        ModelProposal {
            model: ModelRef::new(Provider::Local, "reviewer-budget"),
            action: budget.to_string(),
            confidence: 80,
        },
        ModelProposal {
            model: ModelRef::new(Provider::Local, "reviewer-safety"),
            action: safety.to_string(),
            confidence: 95,
        },
    ]
}

/// Runs quorum consensus over the three reviewers; accepts on agreement,
/// otherwise replans until the iteration budget is spent — then escalates
/// (also escalating immediately if the vote reaches no quorum).
struct CriticTask;

#[async_trait]
impl Task for CriticTask {
    fn id(&self) -> &str {
        "critic"
    }

    async fn run(&self, ctx: Context) -> graph_flow::Result<TaskResult> {
        let plan_json: String = ctx.get("plan").await.unwrap_or_default();
        let iteration: u64 = ctx.get("iteration").await.unwrap_or(0);
        let plan: Option<OrchestrationPlan> = serde_json::from_str(&plan_json).ok();

        let Some(plan) = plan else {
            ctx.set("accepted", false).await;
            ctx.set("escalated", true).await;
            return Ok(TaskResult::new(
                Some("critic: no plan to review — escalating to human".to_string()),
                NextAction::End,
            ));
        };

        let proposals = review_proposals(&plan);
        let total = proposals.len();
        let decision = ensemble_vote(&proposals);
        let accepted = decision.agreed_action.as_deref() == Some("accept");

        if accepted {
            ctx.set("accepted", true).await;
            Ok(TaskResult::new(
                Some(format!(
                    "critic: consensus {}/{} reviewers — accepted",
                    decision.agreement_count, total
                )),
                NextAction::End,
            ))
        } else if iteration >= MAX_ITERATIONS || decision.human_escalation_required {
            ctx.set("accepted", false).await;
            ctx.set("escalated", true).await;
            Ok(TaskResult::new(
                Some(format!(
                    "critic: consensus {}/{} — rejected, escalating to human after {iteration} iteration(s)",
                    decision.agreement_count, total
                )),
                NextAction::End,
            ))
        } else {
            ctx.set("accepted", false).await;
            Ok(TaskResult::new(
                Some(format!(
                    "critic: consensus {}/{} — rejected, returning to planner",
                    decision.agreement_count, total
                )),
                NextAction::Continue,
            ))
        }
    }
}

/// Build the Planner → Executor → Critic orchestration graph. The Critic's
/// `critic → planner` edge is the rejection/replan path.
pub fn build_graph() -> Graph {
    GraphBuilder::new("indrajala_orchestration")
        .add_task(Arc::new(PlannerTask))
        .add_task(Arc::new(ExecutorTask))
        .add_task(Arc::new(CriticTask))
        .add_task(Arc::new(NetworkAgent))
        .add_task(Arc::new(StorageAgent))
        .add_task(Arc::new(SecurityAgent))
        .add_task(Arc::new(MeshAgent))
        .add_conditional_edge(
            "planner",
            |ctx| ctx.get_sync::<String>("domain").as_deref() == Some("network"),
            "network",
            "executor",
        )
        .add_conditional_edge(
            "planner",
            |ctx| ctx.get_sync::<String>("domain").as_deref() == Some("storage"),
            "storage",
            "executor",
        )
        .add_conditional_edge(
            "planner",
            |ctx| ctx.get_sync::<String>("domain").as_deref() == Some("security"),
            "security",
            "executor",
        )
        .add_conditional_edge(
            "planner",
            |ctx| ctx.get_sync::<String>("domain").as_deref() == Some("mesh"),
            "mesh",
            "executor",
        )
        .add_edge("executor", "critic")
        .add_edge("network", "critic")
        .add_edge("storage", "critic")
        .add_edge("security", "critic")
        .add_edge("mesh", "critic")
        .add_edge("critic", "planner")
        .set_start_task("planner")
        .build()
}

/// Run a goal through the multi-agent orchestration graph to completion.
pub async fn run_orchestration(goal: &str) -> graph_flow::Result<OrchestrationOutcome> {
    let graph = Arc::new(build_graph());
    let storage: Arc<dyn SessionStorage> = Arc::new(InMemorySessionStorage::new());
    let runner = FlowRunner::new(graph, storage.clone());

    let session_id = "orchestration";
    let session = Session::new_from_task(session_id.to_string(), "planner");
    session.context.set("goal", goal.to_string()).await;
    storage.save(session).await?;

    let mut transcript = Vec::new();
    let budget = crate::context_budget::ContextBudget::new(4096);
    // Hard safety cap: 3 agents × MAX_ITERATIONS retries + headroom.
    let max_steps = MAX_ITERATIONS as usize * 3 + 4;
    for _ in 0..max_steps {
        let result = runner.run(session_id).await?;
        if let Some(response) = result.response {
            transcript.push(response);
        }

        // Load context to enforce token budget
        if let Some(session) = storage.get(session_id).await? {
            if session.context.get::<String>("execution").await.is_some() {
                budget.touch_key(&session.context, "execution").await;
            }
            let _ = budget.enforce(&session.context).await;
            storage.save(session).await?;
        }

        match result.status {
            ExecutionStatus::Completed | ExecutionStatus::WaitingForInput => break,
            ExecutionStatus::Error(error) => {
                transcript.push(format!("error: {error}"));
                break;
            }
            ExecutionStatus::Paused { .. } => continue,
        }
    }

    // Read final state from the persisted session — robust regardless of how
    // the storage backend shares context.
    let final_ctx = storage
        .get(session_id)
        .await?
        .map(|session| session.context)
        .unwrap_or_else(Context::new);

    Ok(OrchestrationOutcome {
        goal: goal.to_string(),
        accepted: final_ctx.get("accepted").await.unwrap_or(false),
        iterations: final_ctx.get("iteration").await.unwrap_or(0),
        escalated_to_human: final_ctx.get("escalated").await.unwrap_or(false),
        transcript,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn graph_wires_three_agents() {
        let graph = build_graph();
        assert!(graph.get_task("planner").is_some());
        assert!(graph.get_task("executor").is_some());
        assert!(graph.get_task("critic").is_some());
        assert!(graph.get_task("network").is_some());
        assert!(graph.get_task("storage").is_some());
        assert!(graph.get_task("security").is_some());
        assert!(graph.get_task("mesh").is_some());
    }

    #[tokio::test]
    async fn orchestration_runs_all_three_agents() {
        let outcome = run_orchestration("deploy nginx in the web namespace")
            .await
            .expect("orchestration runs to completion");
        assert_eq!(outcome.goal, "deploy nginx in the web namespace");
        assert!(outcome.iterations >= 1);
        assert!(outcome.transcript.iter().any(|t| t.starts_with("planner:")));
        assert!(outcome
            .transcript
            .iter()
            .any(|t| t.starts_with("network_agent:") || t.starts_with("executor:")));
        assert!(outcome.transcript.iter().any(|t| t.starts_with("critic:")));
    }

    #[tokio::test]
    async fn accepted_plan_does_not_escalate() {
        let outcome = run_orchestration("deploy light nginx, use port 8089")
            .await
            .unwrap();
        // A well-formed deploy plan verifies on the first pass.
        assert!(outcome.accepted);
        assert!(!outcome.escalated_to_human);
        assert_eq!(outcome.iterations, 1);
    }
}
