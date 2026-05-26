use chrono::Utc;
use indrajala_meta_critic::{
    ActualOutcome, AgentIntent, MetaCritic, OutcomeEvaluator, ReasoningStep, ReasoningTrace,
    ToolCall, ToolResult,
};
use uuid::Uuid;

#[test]
fn test_critic_rule_generation_on_failures() {
    let trace = ReasoningTrace {
        session_id: Uuid::new_v4(),
        timestamp: Utc::now(),
        user_intent: "Fix broken pod".to_string(),
        intent_classification: AgentIntent::Remediate,
        tools_considered: vec!["scale".to_string()],
        tools_selected: vec![ToolCall {
            name: "scale".to_string(),
            arguments: serde_json::json!({}),
        }],
        tool_results: vec![ToolResult {
            tool_name: "scale".to_string(),
            output: "Timeout".to_string(),
            success: false,
        }],
        reasoning_steps: vec![ReasoningStep {
            step_number: 1,
            thought: "Attempting to restart pod".to_string(),
            observation: Some("Failed".to_string()),
        }],
        final_response: "Unable to scale pod.".to_string(),
        outcome: None,
    };

    let critic = MetaCritic::new(true);
    let rules = critic.review(&trace);

    assert!(!rules.is_empty());
    assert_eq!(rules[0].trigger_condition.intent, "Remediate");
}

#[test]
fn test_evaluator_updates_success_rates() {
    let trace = ReasoningTrace {
        session_id: Uuid::new_v4(),
        timestamp: Utc::now(),
        user_intent: "Restart pod".to_string(),
        intent_classification: AgentIntent::Remediate,
        tools_considered: vec![],
        tools_selected: vec![],
        tool_results: vec![],
        reasoning_steps: vec![],
        final_response: "Response".to_string(),
        outcome: None,
    };

    let actual = ActualOutcome {
        was_successful: true,
        steps_needed: 1,
        time_elapsed_seconds: 12,
        root_cause_confirmed: true,
    };

    let outcome = OutcomeEvaluator::evaluate(&trace, &actual);
    assert!(outcome.was_correct);
    assert!(outcome.first_time_success);
}
