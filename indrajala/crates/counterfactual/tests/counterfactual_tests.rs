use indrajala_counterfactual::{
    CausalGraph, CounterfactualEngine, CounterfactualEvaluator, HealingPlan, PlatformContext,
};

#[test]
fn test_counterfactual_scenario_generation() {
    let plan = HealingPlan {
        name: "Restart Database Node".to_string(),
        steps: vec!["Drain".to_string(), "Reboot".to_string()],
        risk_level: 3,
    };
    let context = PlatformContext {
        platform_id: "prod-1".to_string(),
        health_status: "Degraded".to_string(),
    };

    let scenarios = CounterfactualEngine::generate_alternatives(&plan, &context);
    assert_eq!(scenarios.len(), 3);
    assert!(scenarios[0].description.contains("network partition"));
}

#[test]
fn test_robustness_evaluation() {
    let plan = HealingPlan {
        name: "Restart Node".to_string(),
        steps: vec![],
        risk_level: 2,
    };
    let context = PlatformContext {
        platform_id: "prod-1".to_string(),
        health_status: "OK".to_string(),
    };

    let scenarios = CounterfactualEngine::generate_alternatives(&plan, &context);
    let eval = CounterfactualEvaluator::evaluate_plan(&plan, &scenarios);

    assert!(eval.score >= 0.6);
}

#[test]
fn test_causal_graph_blast_radius() {
    let mut graph = CausalGraph::new();
    graph.add_causal_link("service-A", "service-B");
    graph.add_causal_link("service-B", "database");
    graph.add_causal_link("service-C", "database");

    let radius = graph.evaluate_blast_radius("service-A");
    assert!(radius.contains("service-A"));
    assert!(radius.contains("service-B"));
    assert!(radius.contains("database"));
    assert!(!radius.contains("service-C"));
}
