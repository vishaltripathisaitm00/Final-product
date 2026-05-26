use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeferRequest {
    pub reason: String,
    pub context: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeferResult {
    pub deferred: bool,
    pub message: String,
}

pub struct DeferTool;

impl Default for DeferTool {
    fn default() -> Self {
        Self::new()
    }
}

impl DeferTool {
    pub fn new() -> Self {
        Self
    }

    pub fn execute(&self, req: &DeferRequest) -> DeferResult {
        DeferResult {
            deferred: true,
            message: format!(
                "Escalation/Defer: execution has been paused and deferred to a human operator. Reason: {}. Saved Context: {}",
                req.reason, req.context
            ),
        }
    }
}
