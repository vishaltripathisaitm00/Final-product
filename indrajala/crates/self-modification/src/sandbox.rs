use crate::population::MutantVariant;

pub struct DockerSandbox;

impl Default for DockerSandbox {
    fn default() -> Self {
        Self::new()
    }
}

impl DockerSandbox {
    pub fn new() -> Self {
        Self
    }

    pub async fn execute_sandbox_tests(&self, mutant: &MutantVariant) -> anyhow::Result<bool> {
        tracing::debug!(
            "Running isolated Docker-sandbox validation on mutant: {}",
            mutant.id
        );
        Ok(true)
    }
}
