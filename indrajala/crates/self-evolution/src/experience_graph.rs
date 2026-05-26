pub struct ExperienceGraph;

impl Default for ExperienceGraph {
    fn default() -> Self {
        Self::new()
    }
}

impl ExperienceGraph {
    pub fn new() -> Self {
        Self
    }

    pub async fn record_execution_step(&self, action: &str, outcome: &str) -> anyhow::Result<()> {
        tracing::debug!(
            "EXG grew online: action '{}' connected to outcome '{}'",
            action,
            outcome
        );
        Ok(())
    }
}
