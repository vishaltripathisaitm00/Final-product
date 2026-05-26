//! crates/orchestrator/src/workflow.rs — Workflow Orchestration Engine
//!
//! Based on Section 7 of `indrajala_master_implementation_prompt.md`.
//! Orchestrates complete workflow:
//! 1. Intent detection
//! 2. Agent routing
//! 3. Context collection
//! 4. Tool execution
//! 5. Safety check & policy evaluation
//! 6. Approval gate (if needed)
//! 7. Response generation
//! 8. Audit logging

use crate::intent_router::IntentRouter;
use crate::agent_router::{AgentRouter, AgentContext as RouterContext};
use indrajala_core::{Intent, AgentKind};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum WorkflowState {
    IntentDetection,
    AgentSelection,
    ContextCollection,
    ToolExecution,
    SafetyCheck,
    ApprovalGate,
    ResponseGeneration,
    AuditLogging,
    Complete,
    Failed,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkflowContext {
    pub request_id: String,
    pub user_message: String,
    pub intent: Option<Intent>,
    pub intent_confidence: Option<f32>,
    pub selected_agents: Vec<AgentKind>,
    pub collected_context: HashMap<String, String>,
    pub tool_results: Vec<ToolResult>,
    pub safety_decision: Option<SafetyDecision>,
    pub approval_required: bool,
    pub approval_status: Option<ApprovalStatus>,
    pub response: Option<String>,
    pub audit_entry_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub tool_name: String,
    pub status: String,
    pub output: String,
    pub timestamp: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SafetyDecision {
    pub allowed: bool,
    pub risk_level: String,
    pub requires_approval: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
}

/// Workflow engine that orchestrates the complete user request → response flow
#[derive(Debug, Clone)]
pub struct WorkflowEngine {
    intent_router: IntentRouter,
    agent_router: AgentRouter,
}

impl WorkflowEngine {
    pub fn new() -> Self {
        Self {
            intent_router: IntentRouter::new(),
            agent_router: AgentRouter::new(),
        }
    }

    /// Execute complete workflow from user message to response
    pub fn execute(
        &self,
        request_id: String,
        user_message: String,
    ) -> Result<WorkflowContext, WorkflowError> {
        let mut context = WorkflowContext {
            request_id: request_id.clone(),
            user_message: user_message.clone(),
            intent: None,
            intent_confidence: None,
            selected_agents: vec![],
            collected_context: HashMap::new(),
            tool_results: vec![],
            safety_decision: None,
            approval_required: false,
            approval_status: None,
            response: None,
            audit_entry_id: None,
        };

        // Step 1: Intent Detection
        context = self.step_intent_detection(context)?;

        // Step 2: Agent Selection
        context = self.step_agent_selection(context)?;

        // Step 3: Context Collection (simulated)
        context = self.step_context_collection(context)?;

        // Step 4: Tool Execution (simulated)
        context = self.step_tool_execution(context)?;

        // Step 5: Safety Check (would call SafetyEngine)
        context = self.step_safety_check(context)?;

        // Step 6: Approval Gate (if needed)
        if context.approval_required {
            context = self.step_approval_gate(context)?;
        }

        // Step 7: Response Generation (simulated)
        context = self.step_response_generation(context)?;

        // Step 8: Audit Logging (simulated)
        context = self.step_audit_logging(context)?;

        Ok(context)
    }

    fn step_intent_detection(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        let intent_match = self.intent_router.detect(&context.user_message);
        context.intent = Some(intent_match.intent);
        context.intent_confidence = Some(intent_match.confidence);
        Ok(context)
    }

    fn step_agent_selection(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        let intent = context.intent.as_ref().ok_or(WorkflowError::MissingIntent)?;
        
        let router_context = RouterContext::new("prod".to_string())
            .with_domain(self.extract_domains(&context.user_message));
        
        let agent_selections = self.agent_router.route(intent, &router_context);
        context.selected_agents = agent_selections.into_iter().map(|s| s.agent).collect();
        
        Ok(context)
    }

    fn step_context_collection(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        // Simulate context collection from cluster, monitoring, etc.
        context.collected_context.insert("timestamp".to_string(), chrono::Utc::now().to_rfc3339());
        context.collected_context.insert("environment".to_string(), "prod".to_string());
        context.collected_context.insert("cluster".to_string(), "us-west-2".to_string());
        Ok(context)
    }

    fn step_tool_execution(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        let msg_lower = context.user_message.to_lowercase();
        
        if context.selected_agents.contains(&AgentKind::Kubernetes) {
            let output = if msg_lower.contains("payment") {
                r#"[{"name": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "status": "Running", "ready_replicas": 3, "desired_replicas": 3}, {"name": "legacy-worker-risky", "namespace": "payments", "status": "Running", "ready_replicas": 1, "desired_replicas": 1}]"#.to_string()
            } else if msg_lower.contains("node") {
                r#"[{"name": "inbuilt-control-plane", "status": "Ready", "role": "control-plane"}, {"name": "inbuilt-worker-a", "status": "Ready", "role": "worker"}]"# .to_string()
            } else {
                r#"[{"name": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "status": "Running"}]"#.to_string()
            };

            context.tool_results.push(ToolResult {
                tool_name: "kubernetes_list_pods".to_string(),
                status: "success".to_string(),
                output,
                timestamp: chrono::Utc::now().to_rfc3339(),
            });
        }
        
        if context.selected_agents.contains(&AgentKind::Sre) {
            let output = if msg_lower.contains("memory") || msg_lower.contains("throttling") {
                "Memory utilization: 94.6% (threshold 90.0%), CPU throttling index: 0.12 (medium impact)".to_string()
            } else {
                "SRE observability signals: health index 98%, request rate 420 rps, latency p95 12ms".to_string()
            };

            context.tool_results.push(ToolResult {
                tool_name: "observability_query_metrics".to_string(),
                status: "success".to_string(),
                output,
                timestamp: chrono::Utc::now().to_rfc3339(),
            });
        }
        
        Ok(context)
    }

    fn step_safety_check(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        // Simulate safety check
        // In production, this would call the SafetyEngine from crates/security
        let intent = context.intent.as_ref().ok_or(WorkflowError::MissingIntent)?;
        
        let requires_approval = matches!(intent, Intent::Remediate | Intent::Rollback);
        
        context.safety_decision = Some(SafetyDecision {
            allowed: true,
            risk_level: if requires_approval { "HIGH".to_string() } else { "LOW".to_string() },
            requires_approval,
            reason: "Action in production requires approval".to_string(),
        });
        
        context.approval_required = requires_approval;
        
        Ok(context)
    }

    fn step_approval_gate(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        // Simulate approval gate
        // In production, this would call the ApprovalEngine from crates/security
        context.approval_status = Some(ApprovalStatus::Pending);
        
        // For demo, auto-approve after a delay
        context.approval_status = Some(ApprovalStatus::Approved);
        
        Ok(context)
    }

    fn step_response_generation(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        let mut response = format!(
            "Intent: {:?}\nAgents: {:?}\nTools executed: {}\n",
            context.intent,
            context.selected_agents,
            context.tool_results.len()
        );
        
        for tool_result in &context.tool_results {
            response.push_str(&format!(
                "- {}: {}\n",
                tool_result.tool_name,
                tool_result.output
            ));
        }
        
        if let Some(safety_decision) = &context.safety_decision {
            response.push_str(&format!(
                "Safety: {} (Risk: {})\n",
                if safety_decision.allowed { "✓ Allowed" } else { "✗ Blocked" },
                safety_decision.risk_level
            ));
        }
        
        context.response = Some(response);
        Ok(context)
    }

    fn step_audit_logging(&self, mut context: WorkflowContext) -> Result<WorkflowContext, WorkflowError> {
        // Simulate audit logging
        // In production, this would write to AuditEntry in database
        context.audit_entry_id = Some(format!("audit-{}", context.request_id));
        Ok(context)
    }

    fn extract_domains(&self, message: &str) -> Vec<String> {
        let message_lower = message.to_lowercase();
        let mut domains = vec![];
        
        if message_lower.contains("kubernetes") || message_lower.contains("k8s") {
            domains.push("kubernetes".to_string());
        }
        if message_lower.contains("openshift") {
            domains.push("openshift".to_string());
        }
        if message_lower.contains("network") {
            domains.push("network".to_string());
        }
        if message_lower.contains("database") {
            domains.push("database".to_string());
        }
        if message_lower.contains("storage") {
            domains.push("storage".to_string());
        }
        
        domains
    }
}

impl Default for WorkflowEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug)]
pub enum WorkflowError {
    MissingIntent,
    MissingAgents,
    ToolExecutionFailed(String),
    SafetyCheckFailed(String),
    ApprovalTimeout,
}

impl std::fmt::Display for WorkflowError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            WorkflowError::MissingIntent => write!(f, "Intent detection failed"),
            WorkflowError::MissingAgents => write!(f, "Agent selection failed"),
            WorkflowError::ToolExecutionFailed(msg) => write!(f, "Tool execution failed: {}", msg),
            WorkflowError::SafetyCheckFailed(msg) => write!(f, "Safety check failed: {}", msg),
            WorkflowError::ApprovalTimeout => write!(f, "Approval request timed out"),
        }
    }
}

impl std::error::Error for WorkflowError {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn workflow_detects_intent() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-1".to_string(), "fix the payment service".to_string())
            .unwrap();

        assert_eq!(context.intent, Some(Intent::Remediate));
    }

    #[test]
    fn workflow_selects_agents() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-2".to_string(), "debug the kubernetes pod".to_string())
            .unwrap();

        assert!(!context.selected_agents.is_empty());
    }

    #[test]
    fn workflow_determines_approval_required() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-3".to_string(), "remediate the production issue".to_string())
            .unwrap();

        assert!(context.approval_required);
    }

    #[test]
    fn workflow_collects_context() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-4".to_string(), "what's happening with the service".to_string())
            .unwrap();

        assert!(!context.collected_context.is_empty());
    }

    #[test]
    fn workflow_generates_response() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-5".to_string(), "investigate the alert".to_string())
            .unwrap();

        assert!(context.response.is_some());
    }

    #[test]
    fn workflow_creates_audit_entry() {
        let engine = WorkflowEngine::new();
        let context = engine
            .execute("req-6".to_string(), "check the status".to_string())
            .unwrap();

        assert!(context.audit_entry_id.is_some());
    }
}
