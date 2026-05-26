use serde::{Deserialize, Serialize};

#[derive(Serialize, Clone, Debug)]
pub struct GenerateRequest {
    pub prompt: String,
    pub system_prompt: String,
    pub temperature: f32,
    pub top_p: f32,
    pub max_tokens: u32,
    pub use_rag: bool,
    pub conversation_history: Vec<ChatMessage>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct GenerateResponse {
    pub text: String,
    pub model: String,
    #[serde(default)]
    pub sources: Vec<KnowledgeSource>,
    pub tokens_used: u32,
    pub inference_ms: u32,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct KnowledgeSource {
    pub name: String,
    pub relevance: String,
}

#[derive(Serialize, Clone, Debug)]
pub struct PredictRequest {
    pub cluster_id: String,
    pub metrics: Vec<Vec<f32>>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct PredictResponse {
    pub cluster_id: String,
    pub anomaly_score: f32,
    pub risk_level: String,
    pub predicted_failure_in_minutes: Option<u32>,
    #[serde(default)]
    pub contributing_factors: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ModelStatus {
    pub model_loaded: bool,
    pub model_path: Option<String>,
    pub model_file: Option<String>,
    pub model_size_mb: Option<f32>,
    pub load_time_seconds: Option<f32>,
    pub n_ctx: u32,
    pub n_threads: u32,
    pub process_memory_mb: f32,
    pub knowledge_chunks: u32,
    pub predictor_loaded: bool,
    pub accelerator: Option<String>,
    pub n_gpu_layers: Option<i32>,
    pub cuda_available: Option<bool>,
    pub predictor_device: Option<String>,
    pub ollama_import_enabled: Option<bool>,
    pub ollama_model: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct FeedbackRequest {
    pub original_query: String,
    pub ai_response: String,
    pub correct_response: String,
    pub cluster_id: Option<String>,
}

#[derive(Serialize, Clone, Debug)]
pub struct IngestKcsRequest {
    pub urls: Vec<String>,
    pub depth: u32,
    pub max_pages_per_url: u32,
}

#[derive(Serialize, Clone, Debug)]
pub struct ImportOllamaRequest {
    pub model: Option<String>,
    pub models_path: Option<String>,
    pub ollama_host: Option<String>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generate_response_deserializes_missing_sources_as_empty() {
        let response: GenerateResponse = serde_json::from_value(serde_json::json!({
            "text": "answer",
            "model": "local",
            "tokens_used": 12,
            "inference_ms": 34
        }))
        .expect("generate response");
        assert_eq!(response.sources.len(), 0);
        assert_eq!(response.text, "answer");
        assert_eq!(response.model, "local");
    }

    #[test]
    fn model_status_roundtrips_optional_runtime_fields() {
        let status = ModelStatus {
            model_loaded: true,
            model_path: Some("/models/main.gguf".to_string()),
            model_file: Some("main.gguf".to_string()),
            model_size_mb: Some(42.0),
            load_time_seconds: Some(1.5),
            n_ctx: 4096,
            n_threads: 8,
            process_memory_mb: 256.0,
            knowledge_chunks: 13,
            predictor_loaded: true,
            accelerator: Some("cuda".to_string()),
            n_gpu_layers: Some(24),
            cuda_available: Some(true),
            predictor_device: Some("cuda:0".to_string()),
            ollama_import_enabled: Some(false),
            ollama_model: None,
        };
        let encoded = serde_json::to_string(&status).expect("model status json");
        let decoded: ModelStatus = serde_json::from_str(&encoded).expect("decoded status");
        assert!(decoded.model_loaded);
        assert_eq!(decoded.n_ctx, 4096);
        assert_eq!(decoded.accelerator.as_deref(), Some("cuda"));
    }
}
