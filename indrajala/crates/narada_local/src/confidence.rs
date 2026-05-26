// crates/narada_local/src/confidence.rs — INDRAJĀLA
//! Hybrid AI routing: NĀRADA → local. Cloud fallback is intentionally a
//! pluggable trait so the optional 3-platform engine (Groq/Cerebras/SambaNova)
//! can be wired without coupling this crate to its dependencies.

use async_trait::async_trait;
use indrajala_core::{AiMode, IndrajalaError};
use serde::{Deserialize, Serialize};

use crate::adapter::NaradaLocalAdapter;

const HYBRID_CONFIDENCE_THRESHOLD: f32 = 0.85;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AiRequest {
    pub prompt: String,
    #[serde(default)]
    pub context: serde_json::Value,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AiResponse {
    pub text: String,
    pub source: String,
    pub confidence: f32,
}

/// Pluggable cloud fallback contract. Implement on the cloud engine to enable
/// hybrid mode.
#[async_trait]
pub trait CloudFallback: Send + Sync {
    async fn run(&self, req: &AiRequest) -> Result<AiResponse, IndrajalaError>;
}

pub async fn route_ai_request(
    request: &AiRequest,
    narada: &NaradaLocalAdapter,
    fallback: Option<&dyn CloudFallback>,
    mode: AiMode,
) -> Result<AiResponse, IndrajalaError> {
    match mode {
        AiMode::Local => narada_run(narada, request).await,
        AiMode::Cloud => match fallback {
            Some(fb) => fb.run(request).await,
            None => Err(IndrajalaError::CloudFallback(
                "cloud fallback not configured".into(),
            )),
        },
        AiMode::Hybrid => {
            let conf = narada.get_confidence().await;
            if conf >= HYBRID_CONFIDENCE_THRESHOLD {
                narada_run(narada, request).await
            } else if let Some(fb) = fallback {
                tracing::info!(narada_confidence = conf, "routing to cloud fallback");
                fb.run(request).await
            } else {
                narada_run(narada, request).await
            }
        }
    }
}

async fn narada_run(
    narada: &NaradaLocalAdapter,
    req: &AiRequest,
) -> Result<AiResponse, IndrajalaError> {
    let body = serde_json::json!({ "prompt": req.prompt, "context": req.context });
    let url = format!("{}/v1/respond", narada.base_url);
    let resp = narada
        .client
        .post(&url)
        .json(&body)
        .send()
        .await
        .map_err(|e| IndrajalaError::NaradaLocal(format!("POST {url}: {e}")))?;
    if !resp.status().is_success() {
        return Err(IndrajalaError::NaradaLocal(format!(
            "POST {url}: status {}",
            resp.status()
        )));
    }
    let parsed: AiResponse = resp
        .json()
        .await
        .map_err(|e| IndrajalaError::NaradaLocal(format!("decode {url}: {e}")))?;
    Ok(parsed)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Duration;

    struct StaticFallback;

    #[async_trait]
    impl CloudFallback for StaticFallback {
        async fn run(&self, req: &AiRequest) -> Result<AiResponse, IndrajalaError> {
            Ok(AiResponse {
                text: format!("cloud: {}", req.prompt),
                source: "cloud".to_string(),
                confidence: 0.91,
            })
        }
    }

    fn offline_adapter() -> NaradaLocalAdapter {
        NaradaLocalAdapter {
            client: reqwest::Client::builder()
                .timeout(Duration::from_millis(20))
                .build()
                .unwrap(),
            base_url: "http://127.0.0.1:9".to_string(),
            timeout: Duration::from_millis(20),
        }
    }

    #[tokio::test]
    async fn cloud_and_hybrid_routes_use_configured_fallback_when_local_is_weak() {
        let req = AiRequest {
            prompt: "diagnose pod".to_string(),
            context: serde_json::json!({"namespace":"web"}),
        };
        let fallback = StaticFallback;
        let adapter = offline_adapter();

        let cloud = route_ai_request(&req, &adapter, Some(&fallback), AiMode::Cloud)
            .await
            .unwrap();
        assert_eq!(cloud.source, "cloud");
        assert!(cloud.text.contains("diagnose pod"));

        let hybrid = route_ai_request(&req, &adapter, Some(&fallback), AiMode::Hybrid)
            .await
            .unwrap();
        assert_eq!(hybrid.source, "cloud");

        let missing_cloud = route_ai_request(&req, &adapter, None, AiMode::Cloud).await;
        assert!(missing_cloud
            .unwrap_err()
            .to_string()
            .contains("not configured"));
    }

    #[tokio::test]
    async fn local_mode_surfaces_transport_error_without_cloud_dependency() {
        let req = AiRequest {
            prompt: "local only".to_string(),
            context: serde_json::json!({}),
        };
        let adapter = offline_adapter();
        let error = route_ai_request(&req, &adapter, None, AiMode::Local)
            .await
            .unwrap_err()
            .to_string();
        assert!(error.contains("POST"));
    }
}
