pub struct MementoSkillDesigner;

impl Default for MementoSkillDesigner {
    fn default() -> Self {
        Self::new()
    }
}

impl MementoSkillDesigner {
    pub fn new() -> Self {
        Self
    }

    pub async fn compile_new_skill(&self, description: &str) -> anyhow::Result<String> {
        tracing::debug!(
            "Memento Skill Designer compiling new skill: {}",
            description
        );
        Ok("# Dynamic Skill\n\n## Rules\n1. Always verify pod counts".to_string())
    }
}
