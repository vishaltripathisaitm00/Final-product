use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CausalFeatureSeries {
    pub name: String,
    pub values: Vec<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CausalFinding {
    pub feature: String,
    pub lag: usize,
    pub score: f64,
    pub intervention_delta: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CausalAnalysis {
    pub findings: Vec<CausalFinding>,
    pub baseline_mean: f64,
}

pub fn infer_causal_drivers(
    target: &[f64],
    features: &[CausalFeatureSeries],
    max_lag: usize,
) -> CausalAnalysis {
    let baseline_mean = mean(target);
    let mut findings = Vec::new();

    for feature in features {
        let limit = max_lag.max(1).min(target.len().saturating_sub(1));
        for lag in 1..=limit {
            if feature.values.len() <= lag || target.len() <= lag {
                continue;
            }

            let aligned_feature = &feature.values[..feature.values.len() - lag];
            let aligned_target = &target[lag..target.len().min(aligned_feature.len() + lag)];
            if aligned_feature.len() != aligned_target.len() || aligned_feature.len() < 3 {
                continue;
            }

            let score = pearson(aligned_feature, aligned_target).abs();
            let intervention_delta = intervention_delta(aligned_feature, aligned_target);
            if score.is_finite() && score > 0.15 {
                findings.push(CausalFinding {
                    feature: feature.name.clone(),
                    lag,
                    score,
                    intervention_delta,
                });
            }
        }
    }

    findings.sort_by(|a, b| {
        b.score
            .partial_cmp(&a.score)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| a.lag.cmp(&b.lag))
    });
    findings.truncate(10);

    CausalAnalysis {
        findings,
        baseline_mean,
    }
}

fn intervention_delta(feature: &[f64], target: &[f64]) -> f64 {
    let feature_mean = mean(feature);
    let high: Vec<f64> = feature
        .iter()
        .zip(target.iter())
        .filter_map(|(feature_value, target_value)| {
            (*feature_value >= feature_mean).then_some(*target_value)
        })
        .collect();
    let low: Vec<f64> = feature
        .iter()
        .zip(target.iter())
        .filter_map(|(feature_value, target_value)| {
            (*feature_value < feature_mean).then_some(*target_value)
        })
        .collect();
    mean(&high) - mean(&low)
}

fn pearson(left: &[f64], right: &[f64]) -> f64 {
    let n = left.len().min(right.len());
    if n == 0 {
        return 0.0;
    }
    let left = &left[..n];
    let right = &right[..n];
    let mean_left = mean(left);
    let mean_right = mean(right);
    let mut numerator = 0.0;
    let mut left_denominator = 0.0;
    let mut right_denominator = 0.0;

    for (&left_value, &right_value) in left.iter().zip(right.iter()) {
        let left_centered = left_value - mean_left;
        let right_centered = right_value - mean_right;
        numerator += left_centered * right_centered;
        left_denominator += left_centered.powi(2);
        right_denominator += right_centered.powi(2);
    }

    let denominator = (left_denominator * right_denominator).sqrt();
    if denominator <= f64::EPSILON {
        0.0
    } else {
        numerator / denominator
    }
}

fn mean(values: &[f64]) -> f64 {
    if values.is_empty() {
        0.0
    } else {
        values.iter().sum::<f64>() / values.len() as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn ranks_lagged_driver() {
        let target = [1.0, 2.0, 4.0, 8.0, 16.0];
        let feature = CausalFeatureSeries {
            name: "queue".to_string(),
            values: vec![0.5, 1.0, 2.0, 4.0, 8.0],
        };
        let analysis = infer_causal_drivers(&target, &[feature], 2);
        assert!(!analysis.findings.is_empty());
    }
}
