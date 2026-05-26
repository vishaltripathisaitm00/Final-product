// crates/narada_local/src/adapter.rs — INDRAJĀLA
//! NĀRADA local HTTP adapter.
//!
//! The remote NĀRADA service exposes these endpoints (all POST, JSON):
//!   /v1/classify-intent
//!   /v1/predict-outcome
//!   /v1/suggest-next
//!   /v1/explain-error
//!   /v1/analyze-danger
//!   /v1/confidence (GET, returns `{ "confidence": 0..1 }`)
//!
//! Connection failures are NOT fatal — adapter degrades to a heuristic
//! response (static intent::Unknown, danger::analyse, empty suggestion set,
//! confidence 0.0) so the platform remains usable when NĀRADA is offline.

use std::time::Duration;

use indrajala_core::IndrajalaError;
use indrajala_terminal::SystemStateSnapshot;
use reqwest::Client;
use serde::{Deserialize, Serialize};

use crate::danger::{analyse as static_danger, DangerAnalysis};
use crate::intent::Intent;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SessionContext {
    pub session_id: String,
    pub node_id: String,
    pub platform: String,
    pub last_commands: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PredictionResult {
    pub success_probability: f32,
    pub predicted_stderr: String,
    pub side_effects: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CommandSuggestion {
    pub command: String,
    pub rationale: String,
    pub confidence: f32,
}

#[derive(Clone)]
pub struct NaradaLocalAdapter {
    pub client: Client,
    pub base_url: String,
    pub timeout: Duration,
}

impl NaradaLocalAdapter {
    pub fn from_env() -> Self {
        let base_url = std::env::var("NARADA_LOCAL_URL")
            .unwrap_or_else(|_| "http://127.0.0.1:8080".to_string());
        let timeout_ms: u64 = std::env::var("NARADA_TIMEOUT_MS")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(5000);
        let client = Client::builder()
            .timeout(Duration::from_millis(timeout_ms))
            .build()
            .unwrap_or_else(|_| Client::new());
        Self {
            client,
            base_url,
            timeout: Duration::from_millis(timeout_ms),
        }
    }

    async fn post<I: Serialize, O: for<'de> Deserialize<'de>>(
        &self,
        path: &str,
        body: &I,
    ) -> Result<O, IndrajalaError> {
        let url = format!("{}{}", self.base_url, path);
        let resp = self
            .client
            .post(&url)
            .json(body)
            .send()
            .await
            .map_err(|e| IndrajalaError::NaradaLocal(format!("POST {url}: {e}")))?;
        if !resp.status().is_success() {
            return Err(IndrajalaError::NaradaLocal(format!(
                "POST {url}: status {}",
                resp.status()
            )));
        }
        resp.json::<O>()
            .await
            .map_err(|e| IndrajalaError::NaradaLocal(format!("decode {url}: {e}")))
    }

    pub async fn classify_intent(
        &self,
        user_input: &str,
        context: &SessionContext,
    ) -> Result<Intent, IndrajalaError> {
        let body = serde_json::json!({ "input": user_input, "context": context });
        match self.post::<_, Intent>("/v1/classify-intent", &body).await {
            Ok(i) => Ok(i),
            Err(_) => Ok(Intent::Unknown {
                raw: user_input.to_string(),
            }),
        }
    }

    pub async fn predict_outcome(
        &self,
        command: &str,
        node_state: &SystemStateSnapshot,
    ) -> Result<PredictionResult, IndrajalaError> {
        let body = serde_json::json!({ "command": command, "node_state": node_state });
        match self
            .post::<_, PredictionResult>("/v1/predict-outcome", &body)
            .await
        {
            Ok(r) => Ok(r),
            Err(_) => Ok(PredictionResult {
                success_probability: 0.5,
                predicted_stderr: String::new(),
                side_effects: Vec::new(),
            }),
        }
    }

    pub async fn suggest_next(
        &self,
        history: &[String],
    ) -> Result<Vec<CommandSuggestion>, IndrajalaError> {
        let body = serde_json::json!({ "history": history });
        match self
            .post::<_, Vec<CommandSuggestion>>("/v1/suggest-next", &body)
            .await
        {
            Ok(v) => Ok(v),
            Err(_) => Ok(Vec::new()),
        }
    }

    pub async fn explain_error(
        &self,
        command: &str,
        stderr: &str,
        exit_code: i32,
    ) -> Result<String, IndrajalaError> {
        let body =
            serde_json::json!({ "command": command, "stderr": stderr, "exit_code": exit_code });
        #[derive(Deserialize)]
        struct Wrap {
            explanation: String,
        }
        match self.post::<_, Wrap>("/v1/explain-error", &body).await {
            Ok(w) => Ok(w.explanation),
            Err(_) => Ok(format!(
                "Command failed with exit {exit_code}. Stderr: {stderr}"
            )),
        }
    }

    pub async fn analyze_danger(&self, command: &str) -> Result<DangerAnalysis, IndrajalaError> {
        let body = serde_json::json!({ "command": command });
        match self
            .post::<_, DangerAnalysis>("/v1/analyze-danger", &body)
            .await
        {
            Ok(a) => Ok(a),
            Err(_) => Ok(static_danger(command)),
        }
    }

    pub async fn get_confidence(&self) -> f32 {
        #[derive(Deserialize)]
        struct Wrap {
            confidence: f32,
        }
        let url = format!("{}/v1/confidence", self.base_url);
        match self.client.get(&url).send().await {
            Ok(r) if r.status().is_success() => r
                .json::<Wrap>()
                .await
                .map(|w| w.confidence.clamp(0.0, 1.0))
                .unwrap_or(0.0),
            _ => 0.0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn offline_adapter() -> NaradaLocalAdapter {
        NaradaLocalAdapter {
            client: Client::builder()
                .timeout(Duration::from_millis(20))
                .build()
                .unwrap(),
            base_url: "http://127.0.0.1:9".to_string(),
            timeout: Duration::from_millis(20),
        }
    }

    fn context() -> SessionContext {
        SessionContext {
            session_id: "s1".to_string(),
            node_id: "node-a".to_string(),
            platform: "kubernetes".to_string(),
            last_commands: vec!["kubectl get pods".to_string()],
        }
    }

    fn snapshot() -> SystemStateSnapshot {
        SystemStateSnapshot {
            os_version: "linux".to_string(),
            kernel_version: "6.6".to_string(),
            packages: Vec::new(),
            services: Vec::new(),
            sysctl_params: HashMap::new(),
            network_config: "offline".to_string(),
            critical_hashes: HashMap::new(),
        }
    }

    #[tokio::test]
    async fn offline_adapter_degrades_to_deterministic_fallbacks() {
        let adapter = offline_adapter();
        assert_eq!(adapter.timeout, Duration::from_millis(20));

        let intent = adapter
            .classify_intent("what broke?", &context())
            .await
            .unwrap();
        assert!(matches!(intent, Intent::Unknown { .. }));

        let prediction = adapter
            .predict_outcome("systemctl status kubelet", &snapshot())
            .await
            .unwrap();
        assert_eq!(prediction.success_probability, 0.5);
        assert!(prediction.side_effects.is_empty());

        let suggestions = adapter
            .suggest_next(&["kubectl describe pod web".to_string()])
            .await
            .unwrap();
        assert!(suggestions.is_empty());

        let explanation = adapter
            .explain_error("kubectl get pods", "boom", 2)
            .await
            .unwrap();
        assert!(explanation.contains("Command failed with exit 2"));

        let danger = adapter.analyze_danger("rm -rf /").await.unwrap();
        assert!(!danger.reason.is_empty());
        assert_eq!(adapter.get_confidence().await, 0.0);
    }
}
