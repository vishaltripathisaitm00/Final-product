use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PredictionPoint {
    pub step: usize,
    pub seconds_ahead: i64,
    pub value: f64,
    pub lower_80: f64,
    pub upper_80: f64,
    pub lower_95: f64,
    pub upper_95: f64,
}

impl PredictionPoint {
    pub fn new(step: usize, seconds_ahead: i64, value: f64, sigma: f64) -> Self {
        let h = (step as f64).sqrt();
        Self {
            step,
            seconds_ahead,
            value,
            lower_80: value - 1.282 * sigma * h,
            upper_80: value + 1.282 * sigma * h,
            lower_95: value - 1.960 * sigma * h,
            upper_95: value + 1.960 * sigma * h,
        }
    }
}

#[derive(Debug, thiserror::Error)]
pub enum PredictError {
    #[error("Insufficient data: need ≥{needed} points, got {got}")]
    InsufficientData { needed: usize, got: usize },
    #[error("Invalid parameter: {0}")]
    InvalidParameter(String),
    #[error("Empty dataset")]
    EmptyData,
    #[error("Singular matrix – data may be constant")]
    SingularMatrix,
}

pub type PredictResult<T> = Result<T, PredictError>;

pub mod causal;
pub mod ensemble;
pub mod holt_winters;
pub mod impact;
pub mod isolation_forest;
pub mod linear;
pub mod lstm;
pub mod markov;
pub mod prophet;
pub mod quantum_annealing;
pub mod rules;
pub mod transformer;

pub use causal::{infer_causal_drivers, CausalAnalysis, CausalFeatureSeries, CausalFinding};
pub use ensemble::{weighted_ensemble, ModelContribution, WeightedForecast};
pub use holt_winters::{HoltWinters, HoltWintersModel};
pub use impact::{
    analyze_root_cause, score_business_impact, BusinessImpactInput, BusinessImpactScore,
    EvidencePoint, RootCauseAnalysis, Severity,
};
pub use isolation_forest::IsolationForest;
pub use linear::{LinearRegression, LinearRegressionModel, ThresholdCrossing, ThresholdDirection};
pub use lstm::{LstmConfig, LstmForecastPoint, LstmForecaster};
pub use markov::MarkovChain;
pub use prophet::{DataPoint as ProphetDataPoint, ForecastPoint, Prophet};
pub use quantum_annealing::{
    energy as qubo_energy, solve_qubo, AnnealingConfig, AnnealingSolution, QuboProblem,
};
pub use rules::{RuleEngine, RuleInput, RulePrediction, RuleSeverity};
pub use transformer::{AttentionForecastPoint, AttentionForecaster, TransformerConfig};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnomalyInfo {
    pub score: f64,
    pub is_anomaly: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnsembleForecast {
    pub linear_regression: Option<Vec<PredictionPoint>>,
    pub threshold_crossing: Option<ThresholdCrossing>,
    pub holt_winters: Option<Vec<PredictionPoint>>,
    pub prophet_yhat: Option<Vec<f64>>,
    pub lstm: Option<Vec<LstmForecastPoint>>,
    pub transformer: Option<Vec<AttentionForecastPoint>>,
    pub markov_next: Option<String>,
    pub anomaly_score: Option<AnomalyInfo>,
    pub ensemble_value: f64,
    pub ensemble_confidence: f64,
    pub weighted: WeightedForecast,
}

pub fn ensemble_forecast(
    data: &[f64],
    period: usize,
    steps: usize,
    step_seconds: i64,
) -> EnsembleForecast {
    let linear_model = if data.len() >= 2 {
        LinearRegression::new(step_seconds).fit(data).ok()
    } else {
        None
    };

    let lstm = if data.len() >= 4 {
        Some(
            LstmForecaster::fit(
                data,
                LstmConfig {
                    hidden_size: 8,
                    horizon: steps.max(1),
                },
            )
            .forecast(steps),
        )
    } else {
        None
    };

    let transformer = if data.len() >= 4 {
        Some(AttentionForecaster::fit(data, TransformerConfig::default()).forecast(steps))
    } else {
        None
    };
    let linear_regression = linear_model.as_ref().map(|model| model.forecast(steps));
    let threshold_crossing = linear_model.as_ref().and_then(|model| {
        data.last().and_then(|&current| {
            let threshold = if model.slope_per_sample >= 0.0 {
                85.0
            } else {
                15.0
            };
            model.time_to_threshold(current, threshold)
        })
    });

    let hw = if period > 0 {
        HoltWinters::new(0.3, 0.1, 0.2, period)
            .fit(data)
            .ok()
            .map(|m| m.forecast(steps, step_seconds))
    } else {
        None
    };

    let prophet_yhat = if data.len() >= 3 {
        let history: Vec<ProphetDataPoint> = data
            .iter()
            .enumerate()
            .map(|(i, &y)| ProphetDataPoint { ds: i as f64, y })
            .collect();
        let mut p = Prophet::new();
        p.fit(&history);
        let last_ds = data.len() as f64;
        let future: Vec<f64> = (1..=steps).map(|s| last_ds + s as f64).collect();
        Some(
            p.forecast(&future)
                .iter()
                .map(|fp| fp.yhat)
                .collect::<Vec<f64>>(),
        )
    } else {
        None
    };

    let markov_next = if data.len() >= 2 {
        let disc: Vec<String> = data.iter().map(|&v| discretize_value(v, data)).collect();
        let mut chain = MarkovChain::new();
        chain.fit(&disc);
        let last = disc.last().cloned().unwrap_or_else(|| "normal".to_string());
        chain.predict_next(&last)
    } else {
        None
    };

    let anomaly_score = if data.len() >= 16 {
        let univariate: Vec<Vec<f64>> = data.iter().map(|&v| vec![v]).collect();
        let mut forest = IsolationForest::new(50, 32);
        forest.fit(&univariate);
        let last = vec![*data.last().unwrap_or(&0.0)];
        let score = forest.anomaly_score(&last);
        Some(AnomalyInfo {
            score,
            is_anomaly: score > 0.6,
        })
    } else {
        None
    };

    let mut vals = vec![];
    if let Some(ref pts) = linear_regression {
        if let Some(p) = pts.first() {
            vals.push(p.value);
        }
    }
    if let Some(ref pts) = hw {
        if let Some(p) = pts.first() {
            vals.push(p.value);
        }
    }
    if let Some(ref yhat) = prophet_yhat {
        if let Some(&v) = yhat.first() {
            vals.push(v);
        }
    }
    if let Some(ref pts) = lstm {
        if let Some(p) = pts.first() {
            vals.push(p.value);
        }
    }
    if let Some(ref pts) = transformer {
        if let Some(p) = pts.first() {
            vals.push(p.value);
        }
    }

    let weighted = weighted_ensemble(data, period, steps, step_seconds);
    let ensemble_value = weighted.value;
    let ensemble_confidence = weighted.confidence;

    EnsembleForecast {
        linear_regression,
        threshold_crossing,
        holt_winters: hw,
        prophet_yhat,
        lstm,
        transformer,
        markov_next,
        anomaly_score,
        ensemble_value,
        ensemble_confidence,
        weighted,
    }
}

fn discretize_value(v: f64, data: &[f64]) -> String {
    let mean = data.iter().sum::<f64>() / data.len() as f64;
    let var = data.iter().map(|&x| (x - mean).powi(2)).sum::<f64>() / data.len() as f64;
    let std = var.sqrt();
    if std < 1e-9 {
        return "normal".to_string();
    }
    let z = (v - mean) / std;
    if z > 1.0 {
        "high".to_string()
    } else if z < -1.0 {
        "low".to_string()
    } else {
        "normal".to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prediction_point_bounds_expand_by_horizon() {
        let point = PredictionPoint::new(4, 60, 100.0, 5.0);
        assert_eq!(point.step, 4);
        assert_eq!(point.seconds_ahead, 60);
        assert!(point.lower_95 < point.lower_80);
        assert!(point.upper_95 > point.upper_80);
    }

    #[test]
    fn ensemble_forecast_populates_all_available_model_outputs() {
        let data = vec![
            40.0, 42.0, 43.0, 44.0, 45.0, 47.0, 49.0, 50.0, 52.0, 53.0, 55.0, 57.0, 59.0, 61.0,
            64.0, 68.0,
        ];
        let forecast = ensemble_forecast(&data, 4, 3, 60);
        assert_eq!(forecast.linear_regression.as_ref().unwrap().len(), 3);
        assert_eq!(forecast.holt_winters.as_ref().unwrap().len(), 3);
        assert_eq!(forecast.prophet_yhat.as_ref().unwrap().len(), 3);
        assert_eq!(forecast.lstm.as_ref().unwrap().len(), 3);
        assert_eq!(forecast.transformer.as_ref().unwrap().len(), 3);
        assert!(forecast.markov_next.is_some());
        assert!(forecast.anomaly_score.is_some());
        assert!(forecast.ensemble_value.is_finite());
        assert!(forecast.ensemble_confidence >= 0.0);
        assert!(forecast.weighted.value.is_finite());
    }

    #[test]
    fn ensemble_forecast_handles_short_and_flat_series() {
        let short = ensemble_forecast(&[7.0], 0, 2, 30);
        assert!(short.linear_regression.is_none());
        assert!(short.holt_winters.is_none());
        assert!(short.markov_next.is_none());
        assert!(short.anomaly_score.is_none());

        assert_eq!(discretize_value(10.0, &[10.0, 10.0, 10.0]), "normal");
        assert_eq!(discretize_value(20.0, &[10.0, 10.0, 20.0]), "high");
        assert_eq!(discretize_value(0.0, &[0.0, 10.0, 10.0]), "low");
    }
}
