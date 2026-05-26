use crate::strategies::RestartPolicy;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActorWorker {
    pub id: String,
    pub name: String,
    pub policy: RestartPolicy,
    pub running: bool,
    pub restarts_count: u32,
    pub checkpoint_data: Option<String>,
}

impl ActorWorker {
    pub fn new(id: &str, name: &str, policy: RestartPolicy) -> Self {
        Self {
            id: id.to_string(),
            name: name.to_string(),
            policy,
            running: true,
            restarts_count: 0,
            checkpoint_data: None,
        }
    }

    pub fn simulate_crash(&mut self) {
        self.running = false;
    }

    pub fn save_checkpoint(&mut self, state: &str) {
        self.checkpoint_data = Some(state.to_string());
    }

    pub fn recover_from_checkpoint(&mut self) -> Option<String> {
        self.running = true;
        self.restarts_count += 1;
        self.checkpoint_data.clone()
    }
}
