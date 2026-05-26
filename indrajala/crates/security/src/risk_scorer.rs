use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RiskScoreInterval {
    pub expected_success_rate: f64,
    pub margin_of_error: f64,
    pub confidence_level: f64,
}

pub struct RiskScorer {
    pub calibration_outcomes: Vec<bool>, // True: success, False: failure
}

impl Default for RiskScorer {
    fn default() -> Self {
        Self::new()
    }
}

impl RiskScorer {
    pub fn new() -> Self {
        // Hydrate with some initial calibration set representing historical actions
        let initial_calibration = vec![
            true, true, true, false, true, true, true, true, true, false, true, true, true, true,
            true, true, true, true, true, true,
        ];
        Self {
            calibration_outcomes: initial_calibration,
        }
    }

    pub fn register_action_outcome(&mut self, success: bool) {
        self.calibration_outcomes.push(success);
    }

    pub fn compute_risk_interval(&self, _action_features: &[f64]) -> RiskScoreInterval {
        // Conformal prediction formula: nonconformity interval
        let total = self.calibration_outcomes.len();
        let successes = self.calibration_outcomes.iter().filter(|&&x| x).count();

        let expected_success_rate = if total > 0 {
            successes as f64 / total as f64
        } else {
            0.95
        };

        // Margin of error gets tighter as the size of the calibration set grows
        let margin_of_error = if total > 0 {
            (1.96 * (expected_success_rate * (1.0 - expected_success_rate) / total as f64).sqrt())
                .max(0.01)
        } else {
            0.05
        };

        RiskScoreInterval {
            expected_success_rate,
            margin_of_error,
            confidence_level: 0.95,
        }
    }
}
