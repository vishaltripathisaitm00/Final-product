use crate::complexity_classifier::ComplexityClass;

pub struct RlRouter;

impl Default for RlRouter {
    fn default() -> Self {
        Self::new()
    }
}

impl RlRouter {
    pub fn new() -> Self {
        Self
    }

    pub async fn select_optimal_model(
        &self,
        complexity: &ComplexityClass,
    ) -> anyhow::Result<String> {
        let model = match complexity {
            ComplexityClass::Simple => "groq-llama3-70b",
            ComplexityClass::Medium => "gemini-flash-1.5",
            ComplexityClass::Complex => "claude-3-5-sonnet",
        };
        Ok(model.to_string())
    }

    /// cost-aware, success-contingent reward function:
    /// no success -> no reward; on success -> cheaper is better
    pub fn calculate_reward(&self, success: bool, cost: f64) -> f64 {
        if !success {
            0.0
        } else {
            1.0 / (1.0 + cost)
        }
    }
}
