//! OpenAI / Ollama compatible task routing and model switching router
pub struct ModelRouter;

impl ModelRouter {
    pub fn route_task(task_type: &str) -> String {
        match task_type {
            "rca" => "deepseek-coder:6.7b".to_string(),
            "triage" => "llama3.1:8b".to_string(),
            _ => "mistral:7b".to_string(),
        }
    }
}
