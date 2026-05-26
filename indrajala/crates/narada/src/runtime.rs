use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::path::PathBuf;
use tokio::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MultimodalRuntimeConfig {
    pub whisper_bin: String,
    pub whisper_model: Option<PathBuf>,
    pub tts_bin: String,
    pub ocr_bin: String,
    pub model_runner_bin: String,
    pub max_output_bytes: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum RuntimeTask {
    SpeechToText,
    TextToSpeech,
    OpticalCharacterRecognition,
    ModelInference,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuntimeArtifact {
    pub task: RuntimeTask,
    pub content_type: String,
    pub text: String,
    pub bytes: Vec<u8>,
    pub stderr: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TokenSegment {
    pub id: String,
    pub text: String,
    pub priority: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct TokenBudget {
    pub max_tokens: usize,
    pub reserved_response_tokens: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct OptimizedPrompt {
    pub text: String,
    pub estimated_tokens: usize,
    pub dropped_segment_ids: Vec<String>,
}

#[derive(Debug, Clone)]
pub struct MultimodalRuntime {
    config: MultimodalRuntimeConfig,
}

#[derive(Debug, Clone, Default)]
pub struct TokenOptimizer;

impl Default for MultimodalRuntimeConfig {
    fn default() -> Self {
        Self {
            whisper_bin: "whisper".to_string(),
            whisper_model: None,
            tts_bin: "piper".to_string(),
            ocr_bin: "tesseract".to_string(),
            model_runner_bin: "ollama".to_string(),
            max_output_bytes: 2 * 1024 * 1024,
        }
    }
}

impl MultimodalRuntime {
    pub fn new(config: MultimodalRuntimeConfig) -> Self {
        Self { config }
    }

    pub async fn transcribe_audio(
        &self,
        audio_path: impl Into<PathBuf>,
    ) -> anyhow::Result<RuntimeArtifact> {
        let mut args = vec![audio_path.into().to_string_lossy().to_string()];
        if let Some(model) = &self.config.whisper_model {
            args.extend(["--model".to_string(), model.to_string_lossy().to_string()]);
        }
        self.run_text_command(
            RuntimeTask::SpeechToText,
            &self.config.whisper_bin,
            &args,
            "text/plain",
        )
        .await
    }

    pub async fn synthesize_speech(&self, text: &str) -> anyhow::Result<RuntimeArtifact> {
        self.run_stdin_command(
            RuntimeTask::TextToSpeech,
            &self.config.tts_bin,
            &[],
            text.as_bytes(),
            "audio/wav",
        )
        .await
    }

    pub async fn ocr_image(
        &self,
        image_path: impl Into<PathBuf>,
    ) -> anyhow::Result<RuntimeArtifact> {
        let path = image_path.into();
        let args = vec![path.to_string_lossy().to_string(), "stdout".to_string()];
        self.run_text_command(
            RuntimeTask::OpticalCharacterRecognition,
            &self.config.ocr_bin,
            &args,
            "text/plain",
        )
        .await
    }

    pub async fn infer_model(&self, model: &str, prompt: &str) -> anyhow::Result<RuntimeArtifact> {
        let args = vec!["run".to_string(), model.to_string(), prompt.to_string()];
        self.run_text_command(
            RuntimeTask::ModelInference,
            &self.config.model_runner_bin,
            &args,
            "application/json",
        )
        .await
    }

    async fn run_text_command(
        &self,
        task: RuntimeTask,
        bin: &str,
        args: &[String],
        content_type: &str,
    ) -> anyhow::Result<RuntimeArtifact> {
        let output = Command::new(bin).args(args).output().await?;
        self.artifact_from_output(task, content_type, output)
    }

    async fn run_stdin_command(
        &self,
        task: RuntimeTask,
        bin: &str,
        args: &[String],
        input: &[u8],
        content_type: &str,
    ) -> anyhow::Result<RuntimeArtifact> {
        use tokio::io::AsyncWriteExt;

        let mut child = Command::new(bin)
            .args(args)
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()?;
        if let Some(stdin) = child.stdin.as_mut() {
            stdin.write_all(input).await?;
        }
        let output = child.wait_with_output().await?;
        self.artifact_from_output(task, content_type, output)
    }

    fn artifact_from_output(
        &self,
        task: RuntimeTask,
        content_type: &str,
        output: std::process::Output,
    ) -> anyhow::Result<RuntimeArtifact> {
        if !output.status.success() {
            anyhow::bail!(
                "{:?} failed: {}",
                task,
                String::from_utf8_lossy(&output.stderr)
            );
        }
        let bytes = output
            .stdout
            .into_iter()
            .take(self.config.max_output_bytes)
            .collect::<Vec<_>>();
        let text = String::from_utf8_lossy(&bytes).trim().to_string();
        Ok(RuntimeArtifact {
            task,
            content_type: content_type.to_string(),
            text,
            bytes,
            stderr: String::from_utf8_lossy(&output.stderr).trim().to_string(),
        })
    }
}

impl TokenOptimizer {
    pub fn optimize(&self, segments: &[TokenSegment], budget: TokenBudget) -> OptimizedPrompt {
        let available = budget
            .max_tokens
            .saturating_sub(budget.reserved_response_tokens)
            .max(1);
        let mut ranked = segments.to_vec();
        ranked.sort_by(|a, b| {
            b.priority
                .partial_cmp(&a.priority)
                .unwrap_or(Ordering::Equal)
                .then_with(|| a.id.cmp(&b.id))
        });

        let mut selected = Vec::new();
        let mut dropped = Vec::new();
        let mut used = 0usize;
        for segment in ranked {
            let cost = estimate_tokens(&segment.text);
            if used + cost <= available {
                used += cost;
                selected.push(segment);
            } else {
                dropped.push(segment.id);
            }
        }
        selected.sort_by(|a, b| a.id.cmp(&b.id));
        OptimizedPrompt {
            text: selected
                .iter()
                .map(|segment| segment.text.as_str())
                .collect::<Vec<_>>()
                .join("\n"),
            estimated_tokens: used,
            dropped_segment_ids: dropped,
        }
    }
}

pub fn estimate_tokens(text: &str) -> usize {
    let wordish = text
        .split(|ch: char| ch.is_whitespace() || ch == ',' || ch == ';')
        .filter(|part| !part.is_empty())
        .count();
    let byte_floor = text.len().div_ceil(4);
    wordish.max(byte_floor).max(1)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn seg(id: &str, text: &str, priority: f64) -> TokenSegment {
        TokenSegment {
            id: id.to_string(),
            text: text.to_string(),
            priority,
        }
    }

    fn budget(max: usize, reserved: usize) -> TokenBudget {
        TokenBudget {
            max_tokens: max,
            reserved_response_tokens: reserved,
        }
    }

    #[test]
    fn optimizer_keeps_high_priority_segments() {
        let result = TokenOptimizer.optimize(
            &[
                seg("a", &"low ".repeat(100), 0.1),
                seg("b", "critical incident context", 1.0),
            ],
            budget(16, 4),
        );
        assert!(result.text.contains("critical"));
        assert!(result.dropped_segment_ids.contains(&"a".to_string()));
    }

    #[test]
    fn estimate_tokens_non_empty() {
        assert!(estimate_tokens("hello world") >= 1);
    }

    #[test]
    fn estimate_tokens_empty_gets_minimum_one() {
        assert_eq!(estimate_tokens(""), 1);
    }

    #[test]
    fn estimate_tokens_counts_commas_and_semicolons() {
        assert!(estimate_tokens("a,b;c d") >= 4);
    }

    #[test]
    fn optimizer_empty_segments() {
        let result = TokenOptimizer.optimize(&[], budget(100, 10));
        assert!(result.text.is_empty());
        assert!(result.dropped_segment_ids.is_empty());
        assert_eq!(result.estimated_tokens, 0);
    }

    #[test]
    fn optimizer_drops_segment_when_budget_exceeded() {
        let result =
            TokenOptimizer.optimize(&[seg("big", &"word ".repeat(1000), 0.5)], budget(5, 0));
        assert!(result.dropped_segment_ids.contains(&"big".to_string()));
    }

    #[test]
    fn optimizer_preserves_segment_order_by_id() {
        let result = TokenOptimizer.optimize(
            &[seg("z", "z text", 1.0), seg("a", "a text", 0.9)],
            budget(1000, 0),
        );
        assert!(result.text.starts_with("a text"));
    }

    #[test]
    fn multimodal_runtime_config_default() {
        let cfg = MultimodalRuntimeConfig::default();
        assert_eq!(cfg.whisper_bin, "whisper");
        assert_eq!(cfg.tts_bin, "piper");
        assert!(cfg.max_output_bytes > 0);
    }

    #[test]
    fn runtime_task_serde_round_trip() {
        for task in [
            RuntimeTask::SpeechToText,
            RuntimeTask::TextToSpeech,
            RuntimeTask::OpticalCharacterRecognition,
            RuntimeTask::ModelInference,
        ] {
            let s = serde_json::to_string(&task).unwrap();
            let decoded: RuntimeTask = serde_json::from_str(&s).unwrap();
            assert_eq!(decoded, task);
        }
    }

    #[test]
    fn token_segment_serde_round_trip() {
        let s = seg("x", "hello", 0.5);
        let json = serde_json::to_string(&s).unwrap();
        let decoded: TokenSegment = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, s);
    }

    #[test]
    fn token_budget_serde_round_trip() {
        let b = budget(512, 128);
        let json = serde_json::to_string(&b).unwrap();
        let decoded: TokenBudget = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, b);
    }

    #[test]
    fn optimized_prompt_serde_round_trip() {
        let p = OptimizedPrompt {
            text: "hello".to_string(),
            estimated_tokens: 1,
            dropped_segment_ids: vec![],
        };
        let json = serde_json::to_string(&p).unwrap();
        let decoded: OptimizedPrompt = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, p);
    }
}
