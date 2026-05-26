use crate::circuit_breaker::{CircuitBreaker, CircuitBreakerConfig};
use serde_json::Value;
use std::collections::HashMap;
use tokio::task::JoinSet;

#[derive(Debug, Clone)]
pub struct ToolCall {
    pub tool_name: String,
    pub arguments: Value,
    pub namespace: String,
}

#[derive(Debug, Clone)]
pub enum ToolResult {
    Success { data: Value },
    CircuitOpen { tool: String },
    ValidationError { tool: String, error: String },
    FatalError { tool: String, error: String },
    RetryableError { tool: String, error: String },
    Panic { error: String },
}

pub struct ToolExecutor {
    pub circuit_breakers: HashMap<String, CircuitBreaker>,
}

impl Default for ToolExecutor {
    fn default() -> Self {
        Self::new()
    }
}

impl ToolExecutor {
    pub fn new() -> Self {
        Self {
            circuit_breakers: HashMap::new(),
        }
    }

    pub async fn execute_batch(&mut self, tool_calls: Vec<ToolCall>) -> Vec<ToolResult> {
        let mut handles = JoinSet::new();

        for call in tool_calls {
            // Retrieve or initialize circuit breaker for the tool
            let has_breaker = self.circuit_breakers.contains_key(&call.tool_name);
            if !has_breaker {
                self.circuit_breakers.insert(
                    call.tool_name.clone(),
                    CircuitBreaker::new(CircuitBreakerConfig::default()),
                );
            }

            let mut breaker = self
                .circuit_breakers
                .get_mut(&call.tool_name)
                .unwrap()
                .clone();

            handles.spawn(async move {
                let name = call.tool_name.clone();
                // 1. Check circuit breaker
                if !breaker.should_allow_request() {
                    return (
                        name.clone(),
                        ToolResult::CircuitOpen { tool: name },
                        breaker,
                    );
                }

                // 2. Validate arguments (simplified JSON schema validation)
                if call.arguments.is_null() {
                    return (
                        name.clone(),
                        ToolResult::ValidationError {
                            tool: name,
                            error: "Arguments cannot be null".to_string(),
                        },
                        breaker,
                    );
                }

                // 3. Execution (Mock or fallback execution for tools)
                let success = !call.tool_name.contains("fail");
                let result = if success {
                    breaker.record_success();
                    ToolResult::Success {
                        data: serde_json::json!({
                            "status": "success",
                            "message": format!("Successfully executed {}", call.tool_name),
                            "namespace": call.namespace
                        }),
                    }
                } else {
                    breaker.record_failure();
                    let err_msg = format!(
                        "Tool {} execution failed due to error: service unavailable",
                        call.tool_name
                    );
                    ToolResult::RetryableError {
                        tool: name.clone(),
                        error: err_msg,
                    }
                };

                (name, result, breaker)
            });
        }

        let mut results = Vec::new();
        while let Some(join_res) = handles.join_next().await {
            match join_res {
                Ok((name, result, updated_breaker)) => {
                    self.circuit_breakers.insert(name, updated_breaker);
                    results.push(result);
                }
                Err(err) => {
                    results.push(ToolResult::Panic {
                        error: err.to_string(),
                    });
                }
            }
        }
        results
    }
}
