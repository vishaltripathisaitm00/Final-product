use indrajala_tool_composer::{
    DynamicToolRegistry, ExecutionMetrics, ProblemDecomposer, ProblemDescription, ToolComposer,
    ToolOptimizer, ToolValidator,
};

#[test]
fn test_problem_decomposition() {
    let prob = ProblemDescription {
        prompt: "restart dead container".to_string(),
        target_platform: "eks-prod".to_string(),
    };

    let subproblems = ProblemDecomposer::decompose(&prob);
    assert!(!subproblems.is_empty());
    assert_eq!(subproblems[0].target_tool, "platform_logs_scanner");
}

#[test]
fn test_tool_composition_and_validation() {
    let prob = ProblemDescription {
        prompt: "healing database nodes".to_string(),
        target_platform: "aks-prod".to_string(),
    };

    let subproblems = ProblemDecomposer::decompose(&prob);
    let pipeline_res = ToolComposer::compose("DbHealer", &subproblems);
    assert!(pipeline_res.is_ok());

    let pipeline = pipeline_res.unwrap();
    let val_res = ToolValidator::validate(&pipeline);
    assert!(val_res.is_ok());
}

#[test]
fn test_registry_integration() {
    DynamicToolRegistry::clear();

    let prob = ProblemDescription {
        prompt: "status inspection".to_string(),
        target_platform: "gke-prod".to_string(),
    };

    let subproblems = ProblemDecomposer::decompose(&prob);
    let pipeline = ToolComposer::compose("StatusChecker", &subproblems).unwrap();

    DynamicToolRegistry::register(pipeline);
    let lookup = DynamicToolRegistry::get_by_name("StatusChecker");
    assert!(lookup.is_some());
}

#[test]
fn test_optimizer_slow_step_deactivation() {
    let prob = ProblemDescription {
        prompt: "healing container node".to_string(),
        target_platform: "k8s-local".to_string(),
    };

    let subproblems = ProblemDecomposer::decompose(&prob);
    let mut pipeline = ToolComposer::compose("FastHealer", &subproblems).unwrap();

    let metrics = ExecutionMetrics {
        success_rate: 0.95,
        step_runtimes_seconds: vec![1.2, 12.5, 0.4], // step 2 is slow (12.5s)
    };

    let opt_msg = ToolOptimizer::optimize(&mut pipeline, &metrics);
    assert!(opt_msg.is_some());
    assert!(opt_msg.unwrap().contains("Deactivating slow step"));
    assert!(!pipeline.steps[1].active);
}
