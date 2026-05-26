use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentStep {
    pub step_index: usize,
    pub thought: String,
    pub action: String,
    pub action_input: serde_json::Value,
    pub observation: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StepwiseStateSnapshot {
    pub session_id: String,
    pub steps: Vec<AgentStep>,
    pub metadata: HashMap<String, String>,
}

pub struct StepwiseLoop {
    pub max_steps: usize,
}

impl StepwiseLoop {
    pub fn new(max_steps: usize) -> Self {
        Self { max_steps }
    }

    pub fn execute_step<F>(
        &self,
        snapshot: &mut StepwiseStateSnapshot,
        mut action_executor: F,
    ) -> Result<Option<String>, String>
    where
        F: FnMut(&str, &serde_json::Value) -> Result<String, String>,
    {
        let next_index = snapshot.steps.len();
        if next_index >= self.max_steps {
            return Err(
                "Execution Limit: maximum step capacity exceeded for this agent turn.".to_string(),
            );
        }

        // Simulating the ReAct reasoning/tool step
        // In the full integration, this is powered by LLM / Tool execution
        let thought = "Let's inspect the current namespace status.".to_string();
        let action = "kubectl_get_pods".to_string();
        let action_input = serde_json::json!({ "namespace": "default" });

        let observation = action_executor(&action, &action_input)?;

        let new_step = AgentStep {
            step_index: next_index,
            thought,
            action: action.clone(),
            action_input,
            observation: Some(observation),
        };

        snapshot.steps.push(new_step);

        // If the action was 'none' or we finished, return final answer
        if action == "none" {
            Ok(Some("Final target state reached successfully.".to_string()))
        } else {
            Ok(None)
        }
    }
}
