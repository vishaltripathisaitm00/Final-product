pub struct DistributedFollower {
    pub node_id: String,
}

impl DistributedFollower {
    pub fn new(node_id: &str) -> Self {
        Self {
            node_id: node_id.to_string(),
        }
    }

    pub fn execute_local_diagnostic(&self, task_name: &str) -> String {
        tracing::info!(
            "Follower {} executing localized diagnostic: {}",
            self.node_id,
            task_name
        );
        format!(
            "Diagnostic task '{}' completed on follower {}",
            task_name, self.node_id
        )
    }

    pub fn stream_metrics_chunk(&self) -> String {
        format!("Follower {} metrics chunk generated", self.node_id)
    }
}
