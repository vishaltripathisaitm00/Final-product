use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum AgentIntent {
    Diagnose,
    Remediate,
    Query,
    Optimize,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolCall {
    pub name: String,
    pub arguments: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolResult {
    pub tool_name: String,
    pub output: String,
    pub success: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReasoningStep {
    pub step_number: u32,
    pub thought: String,
    pub observation: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DecisionOutcome {
    pub was_correct: bool,
    pub first_time_success: bool,
    pub mttr_seconds: u64,
    pub root_cause_validated: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ReasoningTrace {
    pub session_id: Uuid,
    pub timestamp: DateTime<Utc>,
    pub user_intent: String,
    pub intent_classification: AgentIntent,
    pub tools_considered: Vec<String>,
    pub tools_selected: Vec<ToolCall>,
    pub tool_results: Vec<ToolResult>,
    pub reasoning_steps: Vec<ReasoningStep>,
    pub final_response: String,
    pub outcome: Option<DecisionOutcome>,
}
