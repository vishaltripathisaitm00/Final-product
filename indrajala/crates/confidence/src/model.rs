use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq)]
pub struct ConfidenceVector {
    /// How certain am I about this specific fact? (0.0 to 1.0)
    pub factual: f64,
    /// How certain am I that this is the right sequence of actions?
    pub procedural: f64,
    /// How certain am I that I've understood the user's intent?
    pub contextual: f64,
    /// How certain am I that this fact is still true? (decays with data age)
    pub temporal: f64,
}

impl ConfidenceVector {
    pub fn new(factual: f64, procedural: f64, contextual: f64, temporal: f64) -> Self {
        Self {
            factual: factual.clamp(0.0, 1.0),
            procedural: procedural.clamp(0.0, 1.0),
            contextual: contextual.clamp(0.0, 1.0),
            temporal: temporal.clamp(0.0, 1.0),
        }
    }

    /// Bayesian combination of two confidence vectors
    pub fn combine(&self, other: &Self) -> Self {
        fn bayesian_combine(p1: f64, p2: f64) -> f64 {
            let numerator = p1 * p2;
            let denominator = numerator + (1.0 - p1) * (1.0 - p2);
            if denominator == 0.0 {
                0.0
            } else {
                numerator / denominator
            }
        }

        Self {
            factual: bayesian_combine(self.factual, other.factual),
            procedural: bayesian_combine(self.procedural, other.procedural),
            contextual: bayesian_combine(self.contextual, other.contextual),
            temporal: bayesian_combine(self.temporal, other.temporal),
        }
    }

    /// Temporal confidence decays with data age
    pub fn decay(&mut self, data_age: Duration, half_life: Duration) {
        let age_secs = data_age.as_secs_f64();
        let half_life_secs = half_life.as_secs_f64();
        if half_life_secs > 0.0 {
            let factor = 0.5f64.powf(age_secs / half_life_secs);
            self.temporal = (self.temporal * factor).clamp(0.0, 1.0);
        }
    }

    /// Weighted average overall confidence
    pub fn overall(&self) -> f64 {
        let weights = [0.4, 0.3, 0.2, 0.1]; // Factual, Procedural, Contextual, Temporal weights
        let sum = self.factual * weights[0]
            + self.procedural * weights[1]
            + self.contextual * weights[2]
            + self.temporal * weights[3];
        sum.clamp(0.0, 1.0)
    }
}
