//! Main loop orchestration engine for Indrajāla V2
use agent_core::{Agent, AgentState};
use std::sync::Arc;

pub struct NeuralLoop {
    pub agents: Vec<Arc<dyn Agent + Send + Sync>>,
}

impl NeuralLoop {
    pub fn new() -> Self {
        Self { agents: Vec::new() }
    }

    pub fn run_loop_cycle(&self, incident_id: uuid::Uuid, signal_title: &str) -> Result<String, String> {
        let mut state = AgentState {
            session_id: incident_id,
            current_task: Some("Triage".to_string()),
            execution_log: Vec::new(),
            memory: std::collections::HashMap::new(),
        };

        state.execution_log.push(format!("Initiating Neural Engine core loop for incident: {}", signal_title));
        
        for agent in &self.agents {
            let meta = agent.metadata();
            state.execution_log.push(format!("Dispatching Swarm Agent: {} ({})", meta.name, meta.role));
            if let Err(e) = agent.execute(signal_title, &mut state) {
                return Err(format!("Agent {} execution failed: {}", meta.name, e));
            }
        }

        Ok(format!("Neural loop completed successfully. Log: {:?}", state.execution_log))
    }
}
