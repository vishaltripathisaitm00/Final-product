pub struct CraniMemGating;

impl Default for CraniMemGating {
    fn default() -> Self {
        Self::new()
    }
}

impl CraniMemGating {
    pub fn new() -> Self {
        Self
    }

    pub fn calculate_utility(&self, relevance: f64, novelty: f64, goal_alignment: f64) -> f64 {
        let score = relevance * novelty * goal_alignment;
        tracing::debug!(
            "CraniMem gating computed utility: {} (R: {}, N: {}, G: {})",
            score,
            relevance,
            novelty,
            goal_alignment
        );
        score
    }
}
