use crate::holt_winters::HoltWinters;
use crate::linear::LinearRegression;
use crate::lstm::{LstmConfig, LstmForecaster};
use crate::prophet::{DataPoint as ProphetDataPoint, Prophet};
use crate::transformer::{AttentionForecaster, TransformerConfig};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WeightedForecast {
    pub value: f64,
    pub confidence: f64,
    pub contributors: Vec<ModelContribution>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelContribution {
    pub model: String,
    pub value: f64,
    pub weight: f64,
    pub validation_error: f64,
}

pub fn weighted_ensemble(
    data: &[f64],
    period: usize,
    steps: usize,
    step_seconds: i64,
) -> WeightedForecast {
    if data.is_empty() {
        return WeightedForecast {
            value: 0.0,
            confidence: 0.0,
            contributors: Vec::new(),
        };
    }

    let holdout = data
        .len()
        .saturating_div(5)
        .clamp(1, 8)
        .min(data.len().saturating_sub(1));
    let split = data.len().saturating_sub(holdout);
    let train = if split >= 2 { &data[..split] } else { data };
    let expected = if split < data.len() {
        &data[split..]
    } else {
        &data[data.len() - 1..]
    };
    let horizon = steps.max(1);
    let mut contributors = Vec::new();

    if let Ok(model) = LinearRegression::new(step_seconds).fit(train) {
        let validation = model
            .forecast(expected.len())
            .iter()
            .map(|point| point.value)
            .collect::<Vec<_>>();
        let forecast = model
            .forecast(horizon)
            .first()
            .map(|point| point.value)
            .unwrap_or_else(|| *data.last().unwrap());
        push_contribution(
            &mut contributors,
            "linear_regression",
            forecast,
            mape(expected, &validation),
        );
    }

    if period > 0 && train.len() >= period.max(2) {
        if let Ok(model) = HoltWinters::new(0.3, 0.1, 0.2, period).fit(train) {
            let validation = model
                .forecast(expected.len(), step_seconds)
                .iter()
                .map(|point| point.value)
                .collect::<Vec<_>>();
            let forecast = model
                .forecast(horizon, step_seconds)
                .first()
                .map(|point| point.value)
                .unwrap_or_else(|| *data.last().unwrap());
            push_contribution(
                &mut contributors,
                "holt_winters",
                forecast,
                mape(expected, &validation),
            );
        }
    }

    if train.len() >= 3 {
        let history = train
            .iter()
            .enumerate()
            .map(|(idx, &y)| ProphetDataPoint { ds: idx as f64, y })
            .collect::<Vec<_>>();
        let mut model = Prophet::new();
        model.fit(&history);
        let validation_future = (0..expected.len())
            .map(|idx| train.len() as f64 + idx as f64)
            .collect::<Vec<_>>();
        let validation = model
            .forecast(&validation_future)
            .iter()
            .map(|point| point.yhat)
            .collect::<Vec<_>>();
        let forecast_future = vec![train.len() as f64 + horizon as f64];
        let forecast = model
            .forecast(&forecast_future)
            .first()
            .map(|point| point.yhat)
            .unwrap_or_else(|| *data.last().unwrap());
        push_contribution(
            &mut contributors,
            "prophet",
            forecast,
            mape(expected, &validation),
        );
    }

    if train.len() >= 4 {
        let model = LstmForecaster::fit(
            train,
            LstmConfig {
                hidden_size: 8,
                horizon,
            },
        );
        let validation = model
            .forecast(expected.len())
            .iter()
            .map(|point| point.value)
            .collect::<Vec<_>>();
        let forecast = model
            .forecast(horizon)
            .first()
            .map(|point| point.value)
            .unwrap_or_else(|| *data.last().unwrap());
        push_contribution(
            &mut contributors,
            "lstm",
            forecast,
            mape(expected, &validation),
        );
    }

    if train.len() >= 4 {
        let model = AttentionForecaster::fit(train, TransformerConfig::default());
        let validation = model
            .forecast(expected.len())
            .iter()
            .map(|point| point.value)
            .collect::<Vec<_>>();
        let forecast = model
            .forecast(horizon)
            .first()
            .map(|point| point.value)
            .unwrap_or_else(|| *data.last().unwrap());
        push_contribution(
            &mut contributors,
            "transformer_attention",
            forecast,
            mape(expected, &validation),
        );
    }

    normalize_weights(&mut contributors);
    let value = if contributors.is_empty() {
        *data.last().unwrap()
    } else {
        contributors
            .iter()
            .map(|item| item.value * item.weight)
            .sum::<f64>()
    };
    let diversity = contributors.len() as f64 / 5.0;
    let weighted_error = contributors
        .iter()
        .map(|item| item.validation_error * item.weight)
        .sum::<f64>();
    let confidence = (diversity * (1.0 / (1.0 + weighted_error))).clamp(0.0, 0.98);

    WeightedForecast {
        value,
        confidence,
        contributors,
    }
}

fn push_contribution(
    contributors: &mut Vec<ModelContribution>,
    model: &str,
    value: f64,
    validation_error: f64,
) {
    if value.is_finite() {
        contributors.push(ModelContribution {
            model: model.to_string(),
            value,
            weight: 1.0 / (1.0 + validation_error.max(0.0)),
            validation_error,
        });
    }
}

fn normalize_weights(contributors: &mut [ModelContribution]) {
    let sum = contributors.iter().map(|item| item.weight).sum::<f64>();
    if sum <= f64::EPSILON {
        let equal = if contributors.is_empty() {
            0.0
        } else {
            1.0 / contributors.len() as f64
        };
        for item in contributors {
            item.weight = equal;
        }
        return;
    }

    for item in contributors {
        item.weight /= sum;
    }
}

fn mape(actual: &[f64], predicted: &[f64]) -> f64 {
    let n = actual.len().min(predicted.len());
    if n == 0 {
        return 1.0;
    }
    actual
        .iter()
        .zip(predicted.iter())
        .take(n)
        .map(|(actual, predicted)| {
            let denom = actual.abs().max(1.0);
            ((actual - predicted).abs() / denom).min(10.0)
        })
        .sum::<f64>()
        / n as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn returns_weighted_prediction() {
        let forecast = weighted_ensemble(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0], 2, 3, 60);
        assert!(forecast.value.is_finite());
        assert!(!forecast.contributors.is_empty());
    }
}
