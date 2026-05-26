use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum LLMEvent {
    TurnStart {
        user_message: String,
    },
    Token {
        token: String,
        logprob: f64,
        index: usize,
    },
    TurnComplete {
        full_response: String,
    },
    Cost {
        tokens_in: u32,
        tokens_out: u32,
        wallclock_ms: u32,
        provider: Option<String>,
    },
    UserCorrection {
        correction_message: String,
        corrects_last: bool,
    },
    QualityFeedback {
        quality: f64,
        fragment_spans: Option<Vec<(usize, usize)>>,
    },
    ToolCall {
        tool_name: String,
        args_json: Option<String>,
    },
    ToolResult {
        tool_name: String,
        success: bool,
        duration_ms: u64,
        error_summary: Option<String>,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum CircuitBreakReason {
    CostCapReached {
        tokens_spent: u32,
        tokens_cap: u32,
        mean_quality_last_n: f64,
    },
    QualityDeclineNoRecovery {
        turns: usize,
        mean_delta: f64,
    },
    RepeatedFailurePattern {
        cluster: String,
        failure_count: usize,
    },
    RepeatedToolCallLoop {
        tool_name: String,
        consecutive_count: usize,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConfidenceSpan {
    pub start_char: usize,
    pub end_char: usize,
    pub confidence: f64,
    pub mean_token_logprob: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CorrectionPattern {
    pub user_id: String,
    pub topic_cluster: String,
    pub pattern_name: String,
    pub learned_from_turns: usize,
    pub confidence: f64,
    pub example_corrections: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum Decision {
    Continue,
    CircuitBreak {
        reason: CircuitBreakReason,
        suggestion: String,
    },
    ScopeDriftWarn {
        drift_tokens: Vec<String>,
        drift_score: f64,
        task_tokens: Vec<String>,
    },
    LowConfidenceSpans {
        spans: Vec<ConfidenceSpan>,
    },
    ProceduralWarning {
        patterns: Vec<CorrectionPattern>,
    },
}

pub struct Regulator {
    pub user_id: String,
    pub tokens_spent: u32,
    pub tokens_cap: u32,
    pub quality_history: Vec<f64>,
    pub consecutive_tool_calls: HashMap<String, usize>,
    pub last_tool_call: Option<String>,
    pub active_task: String,
    pub response_history: Vec<String>,
    pub corrections: Vec<String>,
}

impl Regulator {
    pub fn for_user(user_id: impl Into<String>) -> Self {
        Self {
            user_id: user_id.into(),
            tokens_spent: 0,
            tokens_cap: 10000,
            quality_history: Vec::new(),
            consecutive_tool_calls: HashMap::new(),
            last_tool_call: None,
            active_task: String::new(),
            response_history: Vec::new(),
            corrections: Vec::new(),
        }
    }

    pub fn on_event(&mut self, event: LLMEvent) {
        match event {
            LLMEvent::TurnStart { user_message } => {
                self.active_task = user_message;
                self.consecutive_tool_calls.clear();
                self.last_tool_call = None;
            }
            LLMEvent::Token { .. } => {}
            LLMEvent::TurnComplete { full_response } => {
                self.response_history.push(full_response);
            }
            LLMEvent::Cost { tokens_out, .. } => {
                self.tokens_spent += tokens_out;
            }
            LLMEvent::UserCorrection {
                correction_message, ..
            } => {
                self.corrections.push(correction_message);
            }
            LLMEvent::QualityFeedback { quality, .. } => {
                self.quality_history.push(quality);
            }
            LLMEvent::ToolCall { tool_name, .. } => {
                let count = self
                    .consecutive_tool_calls
                    .entry(tool_name.clone())
                    .or_insert(0);
                *count += 1;
                self.last_tool_call = Some(tool_name);
            }
            LLMEvent::ToolResult { .. } => {}
        }
    }

    pub fn decide(&self) -> Decision {
        // 1. Cost cap check
        if self.tokens_spent >= self.tokens_cap {
            let mean_q = if self.quality_history.is_empty() {
                0.0
            } else {
                self.quality_history.iter().sum::<f64>() / self.quality_history.len() as f64
            };
            return Decision::CircuitBreak {
                reason: CircuitBreakReason::CostCapReached {
                    tokens_spent: self.tokens_spent,
                    tokens_cap: self.tokens_cap,
                    mean_quality_last_n: mean_q,
                },
                suggestion:
                    "Token budget limit reached. Please simplify the request or increase limits."
                        .to_string(),
            };
        }

        // 2. Loop detection check
        if let Some(ref last_tool) = self.last_tool_call {
            if let Some(&count) = self.consecutive_tool_calls.get(last_tool) {
                if count >= 3 {
                    return Decision::CircuitBreak {
                        reason: CircuitBreakReason::RepeatedToolCallLoop {
                            tool_name: last_tool.clone(),
                            consecutive_count: count,
                        },
                        suggestion: format!("Detected infinite loop with tool `{last_tool}` execution. Aborting loop."),
                    };
                }
            }
        }

        // 3. Scope drift detection
        if let Some(last_response) = self.response_history.last() {
            let task_words: Vec<&str> = self.active_task.split_whitespace().collect();
            let drift_words: Vec<String> = last_response
                .split_whitespace()
                .filter(|w| !task_words.contains(w))
                .map(|w| w.to_string())
                .collect();

            // Simple scope drift heuristic
            if drift_words.len() > 100 {
                return Decision::ScopeDriftWarn {
                    drift_tokens: drift_words,
                    drift_score: 0.8,
                    task_tokens: task_words.into_iter().map(String::from).collect(),
                };
            }
        }

        // 4. Procedural warnings check
        if !self.corrections.is_empty() {
            return Decision::ProceduralWarning {
                patterns: vec![CorrectionPattern {
                    user_id: self.user_id.clone(),
                    topic_cluster: "kubernetes".to_string(),
                    pattern_name: "procedural_warning".to_string(),
                    learned_from_turns: self.corrections.len(),
                    confidence: 0.9,
                    example_corrections: self.corrections.clone(),
                }],
            };
        }

        Decision::Continue
    }
}
