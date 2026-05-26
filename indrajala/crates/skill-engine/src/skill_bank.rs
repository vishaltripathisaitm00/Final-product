pub struct SkillBank;

impl Default for SkillBank {
    fn default() -> Self {
        Self::new()
    }
}

impl SkillBank {
    pub fn new() -> Self {
        Self
    }

    pub async fn register_task_specific_guidance(&self, skill_id: &str) -> anyhow::Result<()> {
        tracing::debug!(
            "SkillRL registering task-specific strategic guidance for: {}",
            skill_id
        );
        Ok(())
    }
}
