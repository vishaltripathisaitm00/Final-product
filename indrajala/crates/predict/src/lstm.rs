use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LstmConfig {
    pub hidden_size: usize,
    pub horizon: usize,
}

impl Default for LstmConfig {
    fn default() -> Self {
        Self {
            hidden_size: 8,
            horizon: 12,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LstmForecastPoint {
    pub step: usize,
    pub value: f64,
}

#[derive(Debug, Clone)]
pub struct LstmForecaster {
    config: LstmConfig,
    mean: f64,
    std: f64,
    state: Vec<f64>,
    cell: Vec<f64>,
    output_scale: f64,
}

impl LstmForecaster {
    pub fn fit(data: &[f64], config: LstmConfig) -> Self {
        let hidden_size = config.hidden_size.max(1);
        let mean = if data.is_empty() {
            0.0
        } else {
            data.iter().sum::<f64>() / data.len() as f64
        };
        let variance = if data.is_empty() {
            0.0
        } else {
            data.iter().map(|value| (value - mean).powi(2)).sum::<f64>() / data.len() as f64
        };
        let std = variance.sqrt().max(1e-9);
        let mut model = Self {
            config: LstmConfig {
                hidden_size,
                horizon: config.horizon.max(1),
            },
            mean,
            std,
            state: vec![0.0; hidden_size],
            cell: vec![0.0; hidden_size],
            output_scale: 1.0,
        };

        let mut previous = 0.0;
        for &value in data {
            let normalized = (value - mean) / std;
            model.consume(normalized, previous);
            previous = normalized;
        }

        let energy = model.state.iter().map(|value| value.abs()).sum::<f64>() / hidden_size as f64;
        model.output_scale = (1.0 + energy).clamp(0.5, 2.5);
        model
    }

    pub fn forecast(&self, steps: usize) -> Vec<LstmForecastPoint> {
        let mut clone = self.clone();
        let mut previous = clone.state.iter().sum::<f64>() / clone.state.len() as f64;
        (1..=steps.max(1))
            .map(|step| {
                clone.consume(previous, previous);
                previous = clone.state.iter().sum::<f64>() / clone.state.len() as f64;
                LstmForecastPoint {
                    step,
                    value: clone.mean + previous * clone.std * clone.output_scale,
                }
            })
            .collect()
    }

    fn consume(&mut self, input: f64, previous: f64) {
        for idx in 0..self.config.hidden_size {
            let phase = (idx + 1) as f64;
            let recurrent = self.state[idx];
            let forget = sigmoid(0.72 * recurrent + 0.18 * previous - 0.05 * phase);
            let input_gate = sigmoid(0.58 * input - 0.13 * recurrent + 0.03 * phase);
            let output_gate = sigmoid(0.43 * input + 0.21 * recurrent);
            let candidate = (0.67 * input + 0.29 * recurrent + 0.04 * phase.sin()).tanh();
            self.cell[idx] = forget * self.cell[idx] + input_gate * candidate;
            self.state[idx] = output_gate * self.cell[idx].tanh();
        }
    }
}

fn sigmoid(value: f64) -> f64 {
    1.0 / (1.0 + (-value).exp())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn forecasts_sequence_without_nan() {
        let model = LstmForecaster::fit(&[1.0, 2.0, 3.0, 4.0, 5.0], LstmConfig::default());
        let points = model.forecast(3);
        assert_eq!(points.len(), 3);
        assert!(points.iter().all(|point| point.value.is_finite()));
    }
}
