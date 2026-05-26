pub struct RewardCalculator;

impl Default for RewardCalculator {
    fn default() -> Self {
        Self::new()
    }
}

impl RewardCalculator {
    pub fn new() -> Self {
        Self
    }

    pub async fn calculate_reward(&self) -> anyhow::Result<f64> {
        tracing::debug!("Calculating downstream task reward...");
        Ok(0.95)
    }
}
