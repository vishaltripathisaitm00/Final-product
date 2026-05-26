use crate::engine::HealingPlan;
use crate::scenario::Counterfactual;

pub struct RobustnessScore {
    pub score: f64, // 0.0 to 1.0
    pub feedback: String,
    pub is_acceptable: bool,
}

pub struct CounterfactualEvaluator;

impl CounterfactualEvaluator {
    pub fn evaluate_plan(plan: &HealingPlan, scenarios: &[Counterfactual]) -> RobustnessScore {
        if scenarios.is_empty() {
            return RobustnessScore {
                score: 1.0,
                feedback: "No risk-bearing scenarios identified.".to_string(),
                is_acceptable: true,
            };
        }

        let mut survival_count = 0;
        let mut total_scenarios = 0;
        let mut critical_failures = vec![];

        for scenario in scenarios {
            total_scenarios += 1;
            let has_critical_consequence = scenario.consequences.iter().any(|c| c.severity >= 5);
            let has_mitigation = scenario.mitigation.is_some();

            if has_critical_consequence && !has_mitigation {
                critical_failures.push(scenario.description.clone());
            } else {
                survival_count += 1;
            }
        }

        let score = survival_count as f64 / total_scenarios as f64;
        let feedback = if critical_failures.is_empty() {
            format!(
                "Plan is robust. Survives {}/{} simulated scenarios.",
                survival_count, total_scenarios
            )
        } else {
            format!(
                "Plan vulnerability detected! Lacks mitigation for critical failure states: {:?}",
                critical_failures
            )
        };

        let is_acceptable = score >= 0.8 && plan.risk_level < 5;

        RobustnessScore {
            score,
            feedback,
            is_acceptable,
        }
    }
}
