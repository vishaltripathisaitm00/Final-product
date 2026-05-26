use crate::router::BrainCoreRouter;

pub struct InferenceFallbackManager;

impl InferenceFallbackManager {
    pub fn resolve_inference_endpoint() -> String {
        match BrainCoreRouter::select_best_instance() {
            Ok(endpoint) => endpoint,
            Err(_) => {
                tracing::warn!("All BrainCore instances down! Cascading to local air-gapped GGUF sidecar engine.");
                "http://localhost:8000/v1/chat/completions".to_string()
            }
        }
    }
}
