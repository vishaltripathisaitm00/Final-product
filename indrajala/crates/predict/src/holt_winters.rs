use crate::{PredictError, PredictResult, PredictionPoint};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone)]
pub struct HoltWinters {
    pub alpha: f64,
    pub beta: f64,
    pub gamma: f64,
    pub period: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HoltWintersModel {
    pub level: f64,
    pub trend: f64,
    pub seasonal: Vec<f64>,
    pub fitted: Vec<f64>,
    pub residuals: Vec<f64>,
    pub sigma: f64,
    pub sse: f64,
    pub period: usize,
}

impl HoltWinters {
    pub fn new(alpha: f64, beta: f64, gamma: f64, period: usize) -> Self {
        Self {
            alpha,
            beta,
            gamma,
            period,
        }
    }

    pub fn auto_tune(data: &[f64], period: usize) -> PredictResult<Self> {
        if data.len() < 2 * period {
            return Err(PredictError::InsufficientData {
                needed: 2 * period,
                got: data.len(),
            });
        }
        let steps = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];
        let mut best = (f64::INFINITY, 0.3_f64, 0.1_f64, 0.2_f64);
        for &a in &steps {
            for &b in &steps {
                for &g in &steps {
                    let hw = Self::new(a, b, g, period);
                    if let Ok(m) = hw.fit(data) {
                        if m.sse < best.0 {
                            best = (m.sse, a, b, g);
                        }
                    }
                }
            }
        }
        Ok(Self::new(best.1, best.2, best.3, period))
    }

    pub fn fit(&self, data: &[f64]) -> PredictResult<HoltWintersModel> {
        let n = data.len();
        let m = self.period;
        if n < 2 * m {
            return Err(PredictError::InsufficientData {
                needed: 2 * m,
                got: n,
            });
        }

        let l0: f64 = data[..m].iter().sum::<f64>() / m as f64;

        let mean1: f64 = data[..m].iter().sum::<f64>() / m as f64;
        let mean2: f64 = data[m..2 * m].iter().sum::<f64>() / m as f64;
        let t0 = (mean2 - mean1) / m as f64;

        let n_periods = n / m;
        let mut seasonal = vec![0.0f64; m];
        for (j, s) in seasonal.iter_mut().enumerate() {
            let sum: f64 = (0..n_periods)
                .map(|k| {
                    let idx = k * m + j;
                    if idx < n {
                        data[idx] - l0
                    } else {
                        0.0
                    }
                })
                .sum();
            *s = sum / n_periods as f64;
        }
        let s_mean: f64 = seasonal.iter().sum::<f64>() / m as f64;
        for s in &mut seasonal {
            *s -= s_mean;
        }

        let mut level = l0;
        let mut trend = t0;
        let mut s = seasonal.clone();
        let mut fitted = Vec::with_capacity(n);
        let mut residuals = Vec::with_capacity(n);

        for (t, &y) in data.iter().enumerate() {
            let si = t % m;
            let s_t = s[si];

            let yhat = level + trend + s_t;
            fitted.push(yhat);
            residuals.push(y - yhat);

            let l_new = self.alpha * (y - s_t) + (1.0 - self.alpha) * (level + trend);
            let t_new = self.beta * (l_new - level) + (1.0 - self.beta) * trend;
            let s_new = self.gamma * (y - l_new) + (1.0 - self.gamma) * s_t;

            s[si] = s_new;
            level = l_new;
            trend = t_new;
        }

        let sse: f64 = residuals.iter().map(|r| r * r).sum();
        let sigma: f64 = (sse / n.max(1) as f64).sqrt();

        Ok(HoltWintersModel {
            level,
            trend,
            seasonal: s,
            fitted,
            residuals,
            sigma,
            sse,
            period: m,
        })
    }
}

impl HoltWintersModel {
    pub fn forecast(&self, steps: usize, step_seconds: i64) -> Vec<PredictionPoint> {
        let m = self.period;
        (1..=steps)
            .map(|h| {
                let si = (self.fitted.len() + h - 1) % m;
                let val = self.level + h as f64 * self.trend + self.seasonal[si];
                PredictionPoint::new(h, h as i64 * step_seconds, val, self.sigma)
            })
            .collect()
    }

    pub fn mape(&self, actual: &[f64]) -> f64 {
        let pairs: Vec<_> = actual
            .iter()
            .zip(self.fitted.iter())
            .filter(|(&a, _)| a.abs() > 1e-9)
            .collect();
        if pairs.is_empty() {
            return f64::NAN;
        }
        pairs
            .iter()
            .map(|(&a, &f)| ((a - f) / a).abs())
            .sum::<f64>()
            / pairs.len() as f64
            * 100.0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seasonal_data(period: usize, cycles: usize) -> Vec<f64> {
        (0..period * cycles)
            .map(|i| 10.0 + (i % period) as f64 + 0.1 * i as f64)
            .collect()
    }

    #[test]
    fn new_stores_parameters() {
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        assert_eq!(hw.alpha, 0.3);
        assert_eq!(hw.beta, 0.1);
        assert_eq!(hw.gamma, 0.2);
        assert_eq!(hw.period, 4);
    }

    #[test]
    fn fit_insufficient_data_returns_error() {
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let result = hw.fit(&[1.0, 2.0, 3.0]);
        assert!(result.is_err());
    }

    #[test]
    fn auto_tune_insufficient_data_returns_error() {
        let result = HoltWinters::auto_tune(&[1.0, 2.0], 4);
        assert!(result.is_err());
    }

    #[test]
    fn fit_produces_model_with_correct_period() {
        let data = seasonal_data(4, 4);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        assert_eq!(model.period, 4);
        assert_eq!(model.fitted.len(), data.len());
        assert_eq!(model.residuals.len(), data.len());
        assert_eq!(model.seasonal.len(), 4);
    }

    #[test]
    fn forecast_returns_correct_number_of_points() {
        let data = seasonal_data(4, 4);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        let forecast = model.forecast(6, 60);
        assert_eq!(forecast.len(), 6);
    }

    #[test]
    fn forecast_values_are_finite() {
        let data = seasonal_data(4, 3);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        for point in model.forecast(3, 60) {
            assert!(point.value.is_finite());
        }
    }

    #[test]
    fn mape_nan_when_all_actuals_zero() {
        let data = seasonal_data(4, 3);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        let mape = model.mape(&vec![0.0; model.fitted.len()]);
        assert!(mape.is_nan());
    }

    #[test]
    fn mape_non_nan_for_nonzero_actuals() {
        let data = seasonal_data(4, 3);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        let mape = model.mape(&data);
        assert!(mape.is_finite());
        assert!(mape >= 0.0);
    }

    #[test]
    fn model_serde_round_trip() {
        let data = seasonal_data(4, 3);
        let hw = HoltWinters::new(0.3, 0.1, 0.2, 4);
        let model = hw.fit(&data).unwrap();
        let json = serde_json::to_string(&model).unwrap();
        let decoded: HoltWintersModel = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.period, model.period);
        assert!((decoded.level - model.level).abs() < 1e-9);
    }
}
