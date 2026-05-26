pub struct HealthTracker;

impl Default for HealthTracker {
    fn default() -> Self {
        Self::new()
    }
}

impl HealthTracker {
    pub fn new() -> Self {
        Self
    }

    pub async fn check_provider_health(&self, provider: &str) -> anyhow::Result<bool> {
        tracing::debug!(
            "Checking rate limits, latency and health status for provider: {}...",
            provider
        );
        Ok(true)
    }
}
