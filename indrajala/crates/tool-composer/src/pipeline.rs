use crate::decomposer::SubProblem;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PipelineStep {
    pub sub_problem: SubProblem,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ToolPipeline {
    pub id: String,
    pub name: String,
    pub steps: Vec<PipelineStep>,
    pub data_flow: HashMap<String, String>, // source_step -> dest_step
    pub rollback_steps: Vec<String>,
}

impl ToolPipeline {
    pub fn new(name: &str, steps: Vec<SubProblem>) -> Self {
        let pipeline_steps = steps
            .into_iter()
            .map(|s| PipelineStep {
                sub_problem: s,
                active: true,
            })
            .collect();

        Self {
            id: uuid::Uuid::new_v4().to_string(),
            name: name.to_string(),
            steps: pipeline_steps,
            data_flow: HashMap::new(),
            rollback_steps: vec![],
        }
    }

    pub fn execute(&self) -> bool {
        // Execute steps in sequence
        for step in &self.steps {
            if step.active {
                tracing::info!(
                    "Executing composed tool sub-step: {}",
                    step.sub_problem.description
                );
            }
        }
        true
    }
}
