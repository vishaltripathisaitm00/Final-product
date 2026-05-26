use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Consequence {
    pub component: String,
    pub impact: String,
    pub severity: u8, // 1 (low) to 5 (critical)
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Counterfactual {
    pub description: String,
    pub plausibility: f64, // 0.0 to 1.0
    pub consequences: Vec<Consequence>,
    pub mitigation: Option<String>,
}

impl Counterfactual {
    pub fn new(
        description: String,
        plausibility: f64,
        consequences: Vec<Consequence>,
        mitigation: Option<String>,
    ) -> Self {
        Self {
            description,
            plausibility: plausibility.clamp(0.0, 1.0),
            consequences,
            mitigation,
        }
    }
}
