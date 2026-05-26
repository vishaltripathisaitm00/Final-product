use crate::improvement::ImprovementRule;
use crate::trace::{DecisionOutcome, ReasoningTrace};

pub struct ActualOutcome {
    pub was_successful: bool,
    pub steps_needed: u32,
    pub time_elapsed_seconds: u64,
    pub root_cause_confirmed: bool,
}

pub struct OutcomeEvaluator;

impl OutcomeEvaluator {
    pub fn evaluate(trace: &ReasoningTrace, actual: &ActualOutcome) -> DecisionOutcome {
        let first_time = trace.tool_results.iter().all(|r| r.success) && actual.was_successful;
        DecisionOutcome {
            was_correct: actual.was_successful,
            first_time_success: first_time,
            mttr_seconds: actual.time_elapsed_seconds,
            root_cause_validated: actual.root_cause_confirmed,
        }
    }

    pub fn update_rules(rules: &mut [ImprovementRule], was_correct: bool) {
        for rule in rules {
            if was_correct {
                rule.success_count += 1;
            } else {
                rule.failure_count += 1;
            }
        }
    }
}
