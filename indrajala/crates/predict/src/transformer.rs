use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransformerConfig {
    pub context_window: usize,
    pub temperature: f64,
}

impl Default for TransformerConfig {
    fn default() -> Self {
        Self {
            context_window: 24,
            temperature: 0.7,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AttentionForecastPoint {
    pub step: usize,
    pub value: f64,
    pub attention_entropy: f64,
}

#[derive(Debug, Clone)]
pub struct AttentionForecaster {
    config: TransformerConfig,
    history: Vec<f64>,
}

impl AttentionForecaster {
    pub fn fit(data: &[f64], config: TransformerConfig) -> Self {
        let context_window = config.context_window.max(2);
        let mut history = if data.len() > context_window {
            data[data.len() - context_window..].to_vec()
        } else {
            data.to_vec()
        };
        if history.is_empty() {
            history.push(0.0);
        }
        Self {
            config: TransformerConfig {
                context_window,
                temperature: config.temperature.max(1e-6),
            },
            history,
        }
    }

    pub fn forecast(&self, steps: usize) -> Vec<AttentionForecastPoint> {
        let mut history = self.history.clone();
        let mut out = Vec::with_capacity(steps.max(1));
        for step in 1..=steps.max(1) {
            let (value, entropy) = attend_next(&history, self.config.temperature);
            out.push(AttentionForecastPoint {
                step,
                value,
                attention_entropy: entropy,
            });
            history.push(value);
            if history.len() > self.config.context_window {
                history.remove(0);
            }
        }
        out
    }
}

fn attend_next(history: &[f64], temperature: f64) -> (f64, f64) {
    let last = *history.last().unwrap_or(&0.0);
    let mean = history.iter().sum::<f64>() / history.len() as f64;
    let variance = history
        .iter()
        .map(|value| (value - mean).powi(2))
        .sum::<f64>()
        / history.len() as f64;
    let scale = variance.sqrt().max(1e-9);
    let mut scores = history
        .iter()
        .enumerate()
        .map(|(idx, value)| {
            let recency = (idx + 1) as f64 / history.len() as f64;
            let similarity = 1.0 / (1.0 + ((last - value) / scale).abs());
            (similarity + recency) / temperature
        })
        .collect::<Vec<_>>();

    let max_score = scores.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    let mut total = 0.0;
    for score in &mut scores {
        *score = (*score - max_score).exp();
        total += *score;
    }

    if total <= f64::EPSILON {
        return (last, 0.0);
    }

    let mut weighted = 0.0;
    let mut entropy = 0.0;
    for (score, value) in scores.iter().zip(history.iter()) {
        let probability = score / total;
        weighted += probability * value;
        if probability > 0.0 {
            entropy -= probability * probability.ln();
        }
    }

    let trend = if history.len() >= 2 {
        history[history.len() - 1] - history[history.len() - 2]
    } else {
        0.0
    };

    (0.82 * weighted + 0.18 * (last + trend), entropy)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn attention_forecast_is_finite() {
        let model =
            AttentionForecaster::fit(&[10.0, 12.0, 14.0, 16.0], TransformerConfig::default());
        assert!(model
            .forecast(2)
            .iter()
            .all(|point| point.value.is_finite()));
    }
}
