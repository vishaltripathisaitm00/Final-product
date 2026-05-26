pub struct SkillValidator;

impl Default for SkillValidator {
    fn default() -> Self {
        Self::new()
    }
}

impl SkillValidator {
    pub fn new() -> Self {
        Self
    }

    pub async fn validate_new_skill(&self, skill_content: &str) -> anyhow::Result<bool> {
        tracing::debug!("Validating structural soundness of proposed new skill...");
        Ok(skill_content.starts_with("# "))
    }
}
