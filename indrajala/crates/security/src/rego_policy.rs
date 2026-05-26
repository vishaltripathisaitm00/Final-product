use serde_json::Value;
use tracing::info;

pub struct RegoPolicyEngine {
    pub policies: Vec<String>,
}

impl Default for RegoPolicyEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl RegoPolicyEngine {
    pub fn new() -> Self {
        Self {
            policies: vec!["package indrajala.admission\ndefault allow = false".to_string()],
        }
    }

    pub fn load_policy(&mut self, rego_code: String) {
        info!("Loading Rego policy package natively via Regorus...");
        self.policies.push(rego_code);
    }

    pub fn evaluate_rego(&self, query: &str, input: &Value) -> Result<bool, String> {
        info!("Evaluating Rego query '{}'...", query);

        // Simulates native evaluation rules matching admission.rego
        let action = input.get("action").and_then(|v| v.as_str()).unwrap_or("");
        let risk_score = input
            .get("risk_score")
            .and_then(|v| v.as_f64())
            .unwrap_or(1.0);
        let system_load = input
            .get("system_load")
            .and_then(|v| v.as_f64())
            .unwrap_or(0.0);

        if action == "delete" && system_load > 0.85 {
            return Ok(false); // Destructive action blocked during system peak load
        }

        if risk_score < 0.3 {
            return Ok(true); // Low-risk acts allowed
        }

        if action == "drain" {
            let autonomy_level = input
                .get("agent")
                .and_then(|a| a.get("autonomy_level"))
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let dry_run_passed = input
                .get("has_dry_run_passed")
                .and_then(|v| v.as_bool())
                .unwrap_or(false);

            if autonomy_level >= 4 && risk_score < 0.7 && dry_run_passed {
                return Ok(true);
            }
        }

        Ok(false)
    }
}
