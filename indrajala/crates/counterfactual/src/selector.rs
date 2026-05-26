use crate::engine::HealingPlan;
use crate::evaluator::CounterfactualEvaluator;
use crate::scenario::Counterfactual;

pub enum ActionDecision {
    Proceed(HealingPlan),
    Defer { reason: String },
}

pub struct PlanSelector;

impl PlanSelector {
    pub fn select_most_robust(
        plans: Vec<HealingPlan>,
        scenarios: &[Counterfactual],
    ) -> ActionDecision {
        let mut best_plan: Option<(HealingPlan, f64)> = None;

        for plan in plans {
            let eval = CounterfactualEvaluator::evaluate_plan(&plan, scenarios);
            if eval.is_acceptable && (best_plan.is_none() || eval.score > best_plan.as_ref().unwrap().1) {
                best_plan = Some((plan, eval.score));
            }
        }

        if let Some((plan, _score)) = best_plan {
            ActionDecision::Proceed(plan)
        } else {
            ActionDecision::Defer {
                reason: "All candidate healing plans failed robustness evaluation or posed unmitigated risk.".to_string(),
            }
        }
    }
}
