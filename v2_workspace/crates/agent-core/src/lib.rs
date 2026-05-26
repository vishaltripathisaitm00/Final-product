//! Production-grade core traits and agent states for Indrajāla V2
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentMetadata {
    pub name: String,
    pub role: String,
    pub capability: Vec<String>,
    pub autonomy_tier: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentState {
    pub session_id: uuid::Uuid,
    pub current_task: Option<String>,
    pub execution_log: Vec<String>,
    pub memory: HashMap<String, String>,
}

pub trait Agent {
    fn metadata(&self) -> AgentMetadata;
    fn execute(&self, task: &str, state: &mut AgentState) -> Result<String, String>;
}
