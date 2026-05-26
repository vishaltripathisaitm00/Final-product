pub struct AutoSkillDistiller;

impl Default for AutoSkillDistiller {
    fn default() -> Self {
        Self::new()
    }
}

impl AutoSkillDistiller {
    pub fn new() -> Self {
        Self
    }

    pub async fn distill_to_skill(&self, raw_knowledge: &str) -> anyhow::Result<String> {
        tracing::debug!("Distilling raw internet knowledge to reusable AutoSkill Markdown spec...");
        Ok(format!(
            "# Reusable Remediation Skill\n\n## Strategy\n{}\n\n## Execution\n1. Check exit code\n2. Query solution",
            raw_knowledge
        ))
    }
}
