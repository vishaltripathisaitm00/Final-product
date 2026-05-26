use crate::{PredictError, PredictResult, PredictionPoint};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LinearRegression {
    pub sample_interval_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LinearRegressionModel {
    pub slope_per_sample: f64,
    pub intercept: f64,
    pub r_squared: f64,
    pub sigma: f64,
    pub samples: usize,
    pub sample_interval_seconds: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ThresholdCrossing {
    pub threshold: f64,
    pub seconds_until_crossing: i64,
    pub sample_index: f64,
    pub direction: ThresholdDirection,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ThresholdDirection {
    Rising,
    Falling,
}

impl LinearRegression {
    pub fn new(sample_interval_seconds: i64) -> Self {
        Self {
            sample_interval_seconds: sample_interval_seconds.max(1),
        }
    }

    pub fn fit(&self, data: &[f64]) -> PredictResult<LinearRegressionModel> {
        if data.len() < 2 {
            return Err(PredictError::InsufficientData {
                needed: 2,
                got: data.len(),
            });
        }
        if !data.iter().all(|value| value.is_finite()) {
            return Err(PredictError::InvalidParameter(
                "linear regression input contains NaN or infinity".to_string(),
            ));
        }

        let n = data.len() as f64;
        let mean_x = (n - 1.0) / 2.0;
        let mean_y = data.iter().sum::<f64>() / n;

        let mut sxx = 0.0;
        let mut sxy = 0.0;
        let mut total_ss = 0.0;
        for (i, &y) in data.iter().enumerate() {
            let x = i as f64;
            sxx += (x - mean_x).powi(2);
            sxy += (x - mean_x) * (y - mean_y);
            total_ss += (y - mean_y).powi(2);
        }

        if sxx.abs() < f64::EPSILON {
            return Err(PredictError::SingularMatrix);
        }

        let slope = sxy / sxx;
        let intercept = mean_y - slope * mean_x;

        let mut residual_ss = 0.0;
        for (i, &y) in data.iter().enumerate() {
            let fitted = intercept + slope * i as f64;
            residual_ss += (y - fitted).powi(2);
        }

        let r_squared = if total_ss.abs() < f64::EPSILON {
            1.0
        } else {
            (1.0 - residual_ss / total_ss).clamp(0.0, 1.0)
        };
        let sigma = (residual_ss / data.len().saturating_sub(2).max(1) as f64).sqrt();

        Ok(LinearRegressionModel {
            slope_per_sample: slope,
            intercept,
            r_squared,
            sigma,
            samples: data.len(),
            sample_interval_seconds: self.sample_interval_seconds,
        })
    }
}

impl LinearRegressionModel {
    pub fn predict_at_sample(&self, sample_index: f64) -> f64 {
        self.intercept + self.slope_per_sample * sample_index
    }

    pub fn forecast(&self, steps: usize) -> Vec<PredictionPoint> {
        let last_index = self.samples.saturating_sub(1) as f64;
        (1..=steps)
            .map(|step| {
                let x = last_index + step as f64;
                PredictionPoint::new(
                    step,
                    step as i64 * self.sample_interval_seconds,
                    self.predict_at_sample(x),
                    self.sigma,
                )
            })
            .collect()
    }

    pub fn time_to_threshold(
        &self,
        current_value: f64,
        threshold: f64,
    ) -> Option<ThresholdCrossing> {
        if self.slope_per_sample.abs() < 1e-12 {
            return None;
        }

        let direction = if self.slope_per_sample > 0.0 {
            ThresholdDirection::Rising
        } else {
            ThresholdDirection::Falling
        };

        let already_crossed = match direction {
            ThresholdDirection::Rising => current_value >= threshold,
            ThresholdDirection::Falling => current_value <= threshold,
        };
        if already_crossed {
            return Some(ThresholdCrossing {
                threshold,
                seconds_until_crossing: 0,
                sample_index: self.samples.saturating_sub(1) as f64,
                direction,
            });
        }

        let crossing_index = (threshold - self.intercept) / self.slope_per_sample;
        let last_index = self.samples.saturating_sub(1) as f64;
        if crossing_index <= last_index || !crossing_index.is_finite() {
            return None;
        }

        let samples_until = crossing_index - last_index;
        Some(ThresholdCrossing {
            threshold,
            seconds_until_crossing: (samples_until * self.sample_interval_seconds as f64).ceil()
                as i64,
            sample_index: crossing_index,
            direction,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn linear_regression_predicts_threshold_crossing() {
        let data = [10.0, 20.0, 30.0, 40.0];
        let model = LinearRegression::new(300).fit(&data).unwrap();
        let crossing = model.time_to_threshold(40.0, 70.0).unwrap();

        assert_eq!(model.slope_per_sample, 10.0);
        assert_eq!(crossing.seconds_until_crossing, 900);
        assert_eq!(crossing.direction, ThresholdDirection::Rising);
    }

    #[test]
    fn constant_series_has_no_future_crossing() {
        let data = [42.0, 42.0, 42.0, 42.0];
        let model = LinearRegression::new(60).fit(&data).unwrap();
        assert_eq!(model.r_squared, 1.0);
        assert!(model.time_to_threshold(42.0, 80.0).is_none());
    }
}
