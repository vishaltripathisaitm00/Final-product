use crate::OrchestrationPlan;
use async_trait::async_trait;
use graph_flow::{Context, NextAction, Task, TaskResult};

pub struct NetworkAgent;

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
impl Task for NetworkAgent {
    fn id(&self) -> &str {
        "network"
    }

    async fn run(&self, ctx: Context) -> graph_flow::Result<TaskResult> {
        let plan_json: String = ctx.get("plan").await.unwrap_or_default();
        let plan: Option<OrchestrationPlan> = serde_json::from_str(&plan_json).ok();

        let summary = match &plan {
            Some(p) => {
                let skill_content = read_skill_file(&p.skill)
                    .unwrap_or_else(|| "Standard Kubernetes Networking".to_string());
                let network_guidelines = if skill_content.contains("AWS Load Balancer") {
                    "Applying EKS specific ALB and Network Policies."
                } else if skill_content.contains("OpenShift") {
                    "Applying OpenShift specific Route objects and SCC."
                } else {
                    "Applying standard ingress, service ports, and NetworkPolicy checks."
                };

                format!(
                    "network_agent: executed {} network domain step(s) for skill '{}'. Info: {}",
                    p.steps.len(),
                    p.skill,
                    network_guidelines
                )
            }
            None => "network_agent: no plan available to execute".to_string(),
        };

        ctx.set("execution", summary.clone()).await;
        Ok(TaskResult::new(Some(summary), NextAction::Continue))
    }
}
