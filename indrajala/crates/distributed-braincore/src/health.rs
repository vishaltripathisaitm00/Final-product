use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BrainCoreInstance {
    pub url: String,
    pub active_requests: usize,
    pub response_latency_ms: u64,
    pub gpu_utilization: f64,
    pub online: bool,
}

impl BrainCoreInstance {
    pub fn new(url: &str) -> Self {
        Self {
            url: url.to_string(),
            active_requests: 0,
            response_latency_ms: 15,
            gpu_utilization: 0.1,
            online: true,
        }
    }

    pub fn is_healthy(&self) -> bool {
        self.online && self.gpu_utilization < 0.95 && self.active_requests < 100
    }
}
