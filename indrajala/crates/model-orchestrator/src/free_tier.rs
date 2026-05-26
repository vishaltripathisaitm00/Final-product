pub struct FreeTierAggregator;

impl Default for FreeTierAggregator {
    fn default() -> Self {
        Self::new()
    }
}

impl FreeTierAggregator {
    pub fn new() -> Self {
        Self
    }

    pub async fn get_fallback(&self, failed_provider: &str) -> anyhow::Result<String> {
        tracing::warn!(
            "Provider {} failed or throttled. Routing fallback to free tier aggregator...",
            failed_provider
        );
        Ok("cerebras-llama3.1-8b-free".to_string())
    }
}
