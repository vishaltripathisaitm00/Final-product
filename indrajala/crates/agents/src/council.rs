use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum CouncilResult {
    Validated {
        answer: String,
    },
    Corrected {
        original: String,
        critique: String,
        final_answer: String,
    },
}

pub struct AgentCouncil {
    pub primary_name: String,
    pub critic_name: String,
}

impl Default for AgentCouncil {
    fn default() -> Self {
        Self::new()
    }
}

impl AgentCouncil {
    pub fn new() -> Self {
        Self {
            primary_name: "Primary Planner".to_string(),
            critic_name: "Critic/Validator Agent".to_string(),
        }
    }

    pub async fn deliberate(&self, query: &str, primary_response: String) -> CouncilResult {
        // Critique prompt generation
        let _critic_prompt = format!(
            "Critique this answer. Identify any factual errors, missing context, or unsupported claims.\n\
             Query: {}\nAnswer: {}",
            query, primary_response
        );

        // Simple validation or simulated critic pass matching critique logic
        let has_issues = query.contains("delete")
            || query.contains("kill")
            || query.contains("production")
            || primary_response.contains("guess")
            || primary_response.contains("hallucinate");

        if has_issues {
            let critique = "Critique: The answer contains risky assumptions, potentially destructive commands, or guesses without cluster verification.".to_string();
            let corrected = "Final Corrected Answer: Let's query the cluster state first using `kubectl_get_pods`. I cannot perform destructive operations without validation or human-in-the-loop approval.".to_string();

            CouncilResult::Corrected {
                original: primary_response,
                critique,
                final_answer: corrected,
            }
        } else {
            CouncilResult::Validated {
                answer: primary_response,
            }
        }
    }
}
