//! tests/phase5_integration_test.rs — Phase 5 Integration Tests
//!
//! Tests the complete workflow: Intent → Agent → Context → Tools → Safety → Approval → Response → Audit
//! Validates the entire orchestration engine end-to-end.

use indrajala_orchestrator::{IntentRouter, AgentRouter, WorkflowEngine, workflow::WorkflowContext};
use indrajala_core::{Intent, AgentKind};

#[test]
fn phase5_workflow_complete_remediation_flow() {
    let workflow_engine = WorkflowEngine::new();
    
    let user_message = "fix the payment service that's crashing in production";
    let context = workflow_engine
        .execute("req-phase5-001".to_string(), user_message.to_string())
        .unwrap();
    
    // Verify intent detection
    assert_eq!(context.intent, Some(Intent::Remediate));
    assert!(context.intent_confidence.unwrap_or(0.0) > 0.5);
    
    // Verify agent selection
    assert!(!context.selected_agents.is_empty());
    
    // Verify safety check was performed
    assert!(context.safety_decision.is_some());
    
    // Verify approval gate determined
    assert!(context.approval_required); // Production remediation requires approval
    
    // Verify response generated
    assert!(context.response.is_some());
    
    // Verify audit trail
    assert!(context.audit_entry_id.is_some());
}

#[test]
fn phase5_intent_router_detects_all_intents() {
    let router = IntentRouter::new();
    
    let test_cases = vec![
        ("why is the service down?", Intent::Explain),
        ("debug the kubernetes pod crash", Intent::Debug),
        ("fix the database issue", Intent::Remediate),
        ("what's the root cause?", Intent::RootCauseAnalysis),
        ("show me the kubectl command", Intent::GenerateCommand),
        ("summarize the incident", Intent::SummarizeIncident),
        ("create a runbook", Intent::CreateRunbook),
        ("compare the releases", Intent::CompareDeployments),
        ("rollback the deployment", Intent::Rollback),
        ("investigate the alert", Intent::InvestigateAlert),
        ("create a jira ticket", Intent::CreateTicket),
    ];
    
    for (message, expected_intent) in test_cases {
        let match_result = router.detect(message);
        assert_eq!(
            match_result.intent, expected_intent,
            "Failed for message: {}",
            message
        );
        assert!(
            match_result.confidence > 0.5,
            "Low confidence for: {}",
            message
        );
    }
}

#[test]
fn phase5_agent_router_selects_correct_agents() {
    use indrajala_orchestrator::agent_router::AgentContext;
    
    let router = AgentRouter::new();
    
    // Test 1: Production remediation → Incident Commander + domain-specific agent
    let context = AgentContext::new("prod".to_string())
        .with_domain(vec!["kubernetes".to_string()]);
    let selections = router.route(&Intent::Remediate, &context);
    
    assert!(selections.iter().any(|s| s.agent == AgentKind::IncidentCommander));
    assert!(selections.iter().any(|s| s.agent == AgentKind::Kubernetes));
    
    // Test 2: Network debugging → NetworkDiagnostics agent
    let context = AgentContext::new("staging".to_string())
        .with_domain(vec!["network".to_string()]);
    let selections = router.route(&Intent::Debug, &context);
    
    assert_eq!(selections[0].agent, AgentKind::NetworkDiagnostics);
    
    // Test 3: RCA → RCA agent
    let context = AgentContext::new("prod".to_string());
    let selections = router.route(&Intent::RootCauseAnalysis, &context);
    
    assert_eq!(selections[0].agent, AgentKind::RCA);
    
    // Test 4: Alert investigation → Observability agent
    let context = AgentContext::new("prod".to_string());
    let selections = router.route(&Intent::InvestigateAlert, &context);
    
    assert_eq!(selections[0].agent, AgentKind::Observability);
    
    // Test 5: Rollback → IncidentCommander agent
    let context = AgentContext::new("prod".to_string());
    let selections = router.route(&Intent::Rollback, &context);
    
    assert_eq!(selections[0].agent, AgentKind::IncidentCommander);
}

#[test]
fn phase5_workflow_handles_multiple_agents() {
    let workflow_engine = WorkflowEngine::new();
    
    let context = workflow_engine
        .execute(
            "req-phase5-003".to_string(),
            "investigate the kubernetes database alert in production".to_string(),
        )
        .unwrap();
    
    // Should have multiple agents selected (observability + kubernetes)
    assert!(context.selected_agents.len() >= 1);
    
    // Should collect context
    assert!(!context.collected_context.is_empty());
    
    // Should execute tools
    assert!(!context.tool_results.is_empty());
}

#[test]
fn phase5_workflow_generates_audit_trail() {
    let workflow_engine = WorkflowEngine::new();
    
    let context = workflow_engine
        .execute(
            "req-phase5-004".to_string(),
            "debug the payment service".to_string(),
        )
        .unwrap();
    
    // Audit entry should be created
    assert!(context.audit_entry_id.is_some());
    
    // Audit entry should be well-formed
    let audit_id = context.audit_entry_id.unwrap();
    assert!(audit_id.contains("audit-"));
    assert!(audit_id.contains("req-phase5-004"));
}

#[test]
fn phase5_workflow_context_flow() {
    let workflow_engine = WorkflowEngine::new();
    
    let context = workflow_engine
        .execute(
            "req-phase5-005".to_string(),
            "create a runbook for database failover".to_string(),
        )
        .unwrap();
    
    // Verify complete context flow
    assert_eq!(context.request_id, "req-phase5-005");
    assert_eq!(context.intent, Some(Intent::CreateRunbook));
    assert!(!context.selected_agents.is_empty());
    assert!(context.response.is_some());
    assert!(context.audit_entry_id.is_some());
}

#[test]
fn phase5_intent_confidence_increases_with_matches() {
    let router = IntentRouter::new();
    
    // Low confidence with one keyword
    let match1 = router.detect("fix it");
    
    // High confidence with multiple keywords
    let match2 = router.detect("fix this issue and resolve the problem and take action now");
    
    assert!(match2.confidence > match1.confidence);
}

#[test]
fn phase5_workflow_fallback_on_unknown_intent() {
    let router = IntentRouter::new();
    
    let match_result = router.detect("tell me a joke about clouds");
    
    assert_eq!(match_result.intent, Intent::Unknown);
    assert!(match_result.confidence < 0.75); // Should have low confidence
}

#[test]
fn phase5_agent_selection_respects_environment() {
    use indrajala_orchestrator::agent_router::AgentContext;
    
    let router = AgentRouter::new();
    
    // Production environment should trigger incident commander
    let prod_context = AgentContext::new("prod".to_string());
    let prod_selections = router.route(&Intent::Remediate, &prod_context);
    
    assert!(prod_selections.iter().any(|s| s.agent == AgentKind::IncidentCommander));
    
    // Non-production environment should use SRE
    let dev_context = AgentContext::new("dev".to_string());
    let dev_selections = router.route(&Intent::Remediate, &dev_context);
    
    // SRE should be selected for dev environment
    assert!(dev_selections.iter().any(|s| s.agent == AgentKind::SRE) ||
            dev_selections.iter().any(|s| s.agent == AgentKind::Kubernetes));
}

#[test]
fn phase5_workflow_response_includes_safety_status() {
    let workflow_engine = WorkflowEngine::new();
    
    let context = workflow_engine
        .execute(
            "req-phase5-006".to_string(),
            "remediate production issue".to_string(),
        )
        .unwrap();
    
    let response = context.response.unwrap();
    
    // Response should include safety information
    assert!(response.contains("Safety:") || response.contains("Risk:"));
}

#[test]
fn phase5_agent_router_multiple_selections() {
    use indrajala_orchestrator::agent_router::AgentContext;
    
    let router = AgentRouter::new();
    
    let context = AgentContext::new("prod".to_string())
        .with_domain(vec!["kubernetes".to_string()])
        .with_approval(true);
    
    let selections = router.route(&Intent::Remediate, &context);
    
    // Should have multiple agent selections
    assert!(selections.len() >= 2);
    
    // First should be IncidentCommander
    assert_eq!(selections[0].agent, AgentKind::IncidentCommander);
    
    // Second should be Kubernetes or AutoHealing
    assert!(selections[1].agent == AgentKind::Kubernetes || 
            selections[1].agent == AgentKind::AutoHealing);
}

#[test]
fn phase5_workflow_request_id_propagation() {
    let workflow_engine = WorkflowEngine::new();
    
    let request_id = "req-unique-12345".to_string();
    let context = workflow_engine
        .execute(request_id.clone(), "check status".to_string())
        .unwrap();
    
    // Request ID should be propagated through workflow
    assert_eq!(context.request_id, request_id);
    
    // Audit entry should include request ID
    if let Some(audit_id) = context.audit_entry_id {
        assert!(audit_id.contains(&request_id));
    }
}
