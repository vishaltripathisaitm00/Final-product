use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SubProblem {
    pub id: String,
    pub description: String,
    pub target_tool: String,
    pub dependencies: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProblemDescription {
    pub prompt: String,
    pub target_platform: String,
}

pub struct ProblemDecomposer;

impl ProblemDecomposer {
    pub fn decompose(problem: &ProblemDescription) -> Vec<SubProblem> {
        let mut steps = vec![];

        if problem.prompt.contains("restart") || problem.prompt.contains("healing") {
            steps.push(SubProblem {
                id: "step-1".to_string(),
                description: format!("Diagnose platform logs for {}", problem.target_platform),
                target_tool: "platform_logs_scanner".to_string(),
                dependencies: vec![],
            });
            steps.push(SubProblem {
                id: "step-2".to_string(),
                description: "Run pre-execution sandbox validation".to_string(),
                target_tool: "sandbox_validator".to_string(),
                dependencies: vec!["step-1".to_string()],
            });
            steps.push(SubProblem {
                id: "step-3".to_string(),
                description: format!(
                    "Execute targeted resource scaling/restart on {}",
                    problem.target_platform
                ),
                target_tool: "resource_restarter".to_string(),
                dependencies: vec!["step-2".to_string()],
            });
        } else {
            steps.push(SubProblem {
                id: "step-1".to_string(),
                description: format!(
                    "Inspect current platform status for {}",
                    problem.target_platform
                ),
                target_tool: "platform_inspector".to_string(),
                dependencies: vec![],
            });
        }

        steps
    }
}
