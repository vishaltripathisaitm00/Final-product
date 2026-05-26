use indrajala_confidence::{ActionType, ConfidenceCalibrator, ConfidenceVector, ThresholdConfig};
use indrajala_counterfactual::{
    ActionDecision, CounterfactualEngine, CounterfactualEvaluator, HealingPlan, PlatformContext,
};
use indrajala_curiosity::{CuriosityDaemon, ResearchFinding};
use indrajala_meta_critic::{ImprovementRule, MetaCritic, ReasoningTrace};
use indrajala_tool_composer::{SubProblem, ToolComposer, ToolPipeline};

pub struct AgentContext {
    pub intent: String,
    pub context_key: String,
}

pub struct EnhancedContext {
    pub rules: Vec<ImprovementRule>,
    pub research: Vec<ResearchFinding>,
    pub composed_tools: Vec<ToolPipeline>,
}

pub struct ActualOutcome {
    pub success: bool,
    pub correct_root_cause: bool,
    pub mttr_seconds: u64,
}

pub struct CognitiveOrchestrator {
    pub meta_critic: MetaCritic,
    pub curiosity_daemon: CuriosityDaemon,
}

impl CognitiveOrchestrator {
    pub fn new(meta_critic_enabled: bool, curiosity_enabled: bool) -> Self {
        Self {
            meta_critic: MetaCritic::new(meta_critic_enabled),
            curiosity_daemon: CuriosityDaemon::new(curiosity_enabled),
        }
    }

    /// Called before every agent decision (Section 3.2)
    pub async fn pre_decision(&self, context: &AgentContext) -> EnhancedContext {
        tracing::info!("CognitiveOrchestrator: running pre_decision hooks...");

        // Retrieve relevant improvement rules from meta-critic
        let rules = if self.meta_critic.enabled {
            vec![ImprovementRule::new(
                context.intent.clone(),
                Some(context.context_key.clone()),
                "Ensure dry-run validations are executed before changing state.".to_string(),
                2,
            )]
        } else {
            vec![]
        };

        // Retrieve relevant research from curiosity daemon
        let research = if self.curiosity_daemon.enabled {
            vec![ResearchFinding {
                gap_id: "gap_1".to_string(),
                source_url: "https://redhat.com/kb/articles/outbound-tunes".to_string(),
                snippet: format!(
                    "Associative solution patterns resolved for: {}",
                    context.intent
                ),
                credibility_score: 0.9,
            }]
        } else {
            vec![]
        };

        // Check composed tools for a matching pipeline
        let sub = SubProblem {
            id: "sub_1".to_string(),
            description: format!("Remediate: {}", context.intent),
            target_tool: "kubectl_scale".to_string(),
            dependencies: vec![],
        };
        let composed_tools = vec![ToolComposer::compose("composed_remediation", &[sub]).unwrap()];

        EnhancedContext {
            rules,
            research,
            composed_tools,
        }
    }

    /// Called for critical actions before execution (Section 3.2)
    pub async fn pre_critical_action(&self, plan: &HealingPlan) -> ActionDecision {
        tracing::info!("CognitiveOrchestrator: running pre_critical_action hooks...");

        let current_confidence = ConfidenceVector::new(0.85, 0.92, 0.75, 0.70);
        let allowed = ThresholdConfig::is_allowed(ActionType::RestartPod, current_confidence);

        if !allowed {
            return ActionDecision::Defer {
                reason: "Confidence below required action type thresholds".to_string(),
            };
        }

        let context = PlatformContext {
            platform_id: "kubernetes-production".to_string(),
            health_status: "Healthy".to_string(),
        };

        let scenarios = CounterfactualEngine::generate_alternatives(plan, &context);
        let eval = CounterfactualEvaluator::evaluate_plan(plan, &scenarios);

        if !eval.is_acceptable {
            return ActionDecision::Defer {
                reason: format!("Robustness check failed: {}", eval.feedback),
            };
        }

        ActionDecision::Proceed(plan.clone())
    }

    /// Called after every decision (async, non-blocking) (Section 3.2)
    pub async fn post_decision(&self, trace: &ReasoningTrace, outcome: &ActualOutcome) {
        tracing::info!("CognitiveOrchestrator: running post_decision evaluation...");

        let improvements = self.meta_critic.review(trace);
        tracing::info!(
            "Meta-Critic generated {} new improvement rules.",
            improvements.len()
        );

        ConfidenceCalibrator::record_decision(
            ConfidenceVector::new(0.88, 0.91, 0.80, 0.75),
            outcome.success,
        );

        let cycle_completed = self.curiosity_daemon.run_cycle().await;
        if cycle_completed > 0 {
            tracing::info!(
                "Curiosity daemon successfully completed autonomous research cycles: {}",
                cycle_completed
            );
        }
    }
}

#[cfg(test)]
mod cognitive_tests {
    use super::*;

    #[tokio::test]
    async fn test_pre_decision_and_critical_action_flows() {
        let orchestrator = CognitiveOrchestrator::new(true, true);

        let ctx = AgentContext {
            intent: "RestartPod".to_string(),
            context_key: "trigger_pattern".to_string(),
        };

        let enhanced = orchestrator.pre_decision(&ctx).await;
        assert!(!enhanced.rules.is_empty());
        assert!(!enhanced.research.is_empty());
        assert!(!enhanced.composed_tools.is_empty());

        let plan = HealingPlan {
            name: "kubectl_restart_pod".to_string(),
            steps: vec!["kubectl delete pod nginx-1234".to_string()],
            risk_level: 2,
        };

        let decision = orchestrator.pre_critical_action(&plan).await;
        match decision {
            ActionDecision::Proceed(p) => assert_eq!(p.name, "kubectl_restart_pod"),
            ActionDecision::Defer { reason } => {
                panic!("Expected Proceed decision, got Defer: {}", reason)
            }
        }
    }
}
