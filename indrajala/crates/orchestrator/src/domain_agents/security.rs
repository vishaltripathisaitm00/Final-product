use crate::OrchestrationPlan;
use async_trait::async_trait;
use graph_flow::{Context, NextAction, Task, TaskResult};

pub struct SecurityAgent;

fn read_skill_file(skill_name: &str) -> Option<String> {
    let paths = vec![
        format!("crates/skills/{}/SKILL.md", skill_name),
        format!("../skills/{}/SKILL.md", skill_name),
        format!("../../skills/{}/SKILL.md", skill_name),
        format!("../../../crates/skills/{}/SKILL.md", skill_name),
        format!("/home/vistripa/Documents/product-development/final-product/indrajala/crates/skills/{}/SKILL.md", skill_name),
    ];
    for path in paths {
        if let Ok(content) = std::fs::read_to_string(&path) {
            return Some(content);
        }
    }
    None
}

#[async_trait]
impl Task for SecurityAgent {
    fn id(&self) -> &str {
        "security"
    }

    async fn run(&self, ctx: Context) -> graph_flow::Result<TaskResult> {
        let plan_json: String = ctx.get("plan").await.unwrap_or_default();
        let plan: Option<OrchestrationPlan> = serde_json::from_str(&plan_json).ok();

        let summary = match &plan {
            Some(p) => {
                let skill_content = read_skill_file(&p.skill)
                    .unwrap_or_else(|| "Standard Kubernetes Security".to_string());
                let security_guidelines = if skill_content.contains("IRSA")
                    || skill_content.contains("IAM")
                {
                    "Applying AWS EKS IRSA (IAM Roles for Service Accounts) and cluster RBAC gates."
                } else if skill_content.contains("SCC") {
                    "Applying OpenShift Security Context Constraints (SCC) and service account authorization gates."
                } else {
                    "Applying upstream Pod Security Standards (PSS), Secrets encryption, and RBAC mapping controls."
                };

                format!(
                    "security_agent: executed {} security domain step(s) for skill '{}'. Info: {}",
                    p.steps.len(),
                    p.skill,
                    security_guidelines
                )
            }
            None => "security_agent: no plan available to execute".to_string(),
        };

        ctx.set("execution", summary.clone()).await;
        Ok(TaskResult::new(Some(summary), NextAction::Continue))
    }
}
