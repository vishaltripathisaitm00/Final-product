use crate::model::ConfidenceVector;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref CALIBRATION_HISTORY: Mutex<Vec<(ConfidenceVector, bool)>> = Mutex::new(Vec::new());
}

pub struct ConfidenceCalibrator;

impl ConfidenceCalibrator {
    pub fn record_decision(predicted: ConfidenceVector, actual_outcome: bool) {
        if let Ok(mut history) = CALIBRATION_HISTORY.lock() {
            history.push((predicted, actual_outcome));
            if history.len() > 100 {
                history.remove(0);
            }
        }
    }

    pub fn compute_calibration_adjustment() -> f64 {
        if let Ok(history) = CALIBRATION_HISTORY.lock() {
            if history.is_empty() {
                return 1.0;
            }

            let mut error_sum = 0.0;
            for (pred, actual) in history.iter() {
                let p = pred.overall();
                let actual_val = if *actual { 1.0 } else { 0.0 };
                error_sum += (p - actual_val).abs();
            }

            let avg_error = error_sum / history.len() as f64;
            let factor: f64 = 1.0 - avg_error * 0.2;
            factor.clamp(0.5, 1.0)
        } else {
            1.0
        }
    }
}
