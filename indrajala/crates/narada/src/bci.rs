use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BciBandPower {
    pub delta: f64,
    pub theta: f64,
    pub alpha: f64,
    pub beta: f64,
    pub gamma: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum BciIntent {
    Focus,
    Relaxed,
    Alert,
    Fatigued,
    Unknown,
}

pub fn decode_intent_from_bands(bands: &BciBandPower) -> BciIntent {
    let total = bands.delta + bands.theta + bands.alpha + bands.beta + bands.gamma;
    if total <= f64::EPSILON {
        return BciIntent::Unknown;
    }
    let alpha = bands.alpha / total;
    let beta = bands.beta / total;
    let gamma = bands.gamma / total;
    let theta = bands.theta / total;
    if gamma > 0.28 || beta > 0.34 {
        BciIntent::Alert
    } else if beta > 0.24 && alpha > 0.18 {
        BciIntent::Focus
    } else if alpha > 0.32 {
        BciIntent::Relaxed
    } else if theta > 0.28 {
        BciIntent::Fatigued
    } else {
        BciIntent::Unknown
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_relaxed_alpha_dominance() {
        assert_eq!(
            decode_intent_from_bands(&BciBandPower {
                delta: 1.0,
                theta: 1.0,
                alpha: 8.0,
                beta: 1.0,
                gamma: 1.0
            }),
            BciIntent::Relaxed
        );
    }
}
