pub mod skill_bank;
pub mod skill_designer;
pub mod skill_directory;
pub mod skill_evolver;
pub mod skill_router;
pub mod skill_validator;

use std::sync::Arc;

pub struct SkillDesigner {
    pub designer: Arc<skill_designer::MementoSkillDesigner>,
    pub bank: Arc<skill_bank::SkillBank>,
    pub router: Arc<skill_router::SkillRouter>,
    pub evolver: Arc<skill_evolver::SkillEvolver>,
    pub directory: Arc<skill_directory::SkillDirectory>,
    pub validator: Arc<skill_validator::SkillValidator>,
}

impl Default for SkillDesigner {
    fn default() -> Self {
        Self::new()
    }
}

impl SkillDesigner {
    pub fn new() -> Self {
        Self {
            designer: Arc::new(skill_designer::MementoSkillDesigner::new()),
            bank: Arc::new(skill_bank::SkillBank::new()),
            router: Arc::new(skill_router::SkillRouter::new()),
            evolver: Arc::new(skill_evolver::SkillEvolver::new()),
            directory: Arc::new(skill_directory::SkillDirectory::new()),
            validator: Arc::new(skill_validator::SkillValidator::new()),
        }
    }

    pub async fn load_skills(&self, library_path: &str) -> anyhow::Result<()> {
        tracing::debug!(
            "Loading strategic and task-specific skills from skill library path: {}...",
            library_path
        );
        self.directory
            .initialize_directory_indexing(library_path)
            .await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_skill_designer_new() {
        let sd = SkillDesigner::new();
        assert!(Arc::strong_count(&sd.designer) >= 1);
        assert!(Arc::strong_count(&sd.bank) >= 1);
        assert!(Arc::strong_count(&sd.router) >= 1);
        assert!(Arc::strong_count(&sd.evolver) >= 1);
        assert!(Arc::strong_count(&sd.directory) >= 1);
        assert!(Arc::strong_count(&sd.validator) >= 1);
    }

    #[tokio::test]
    async fn test_load_skills() {
        let sd = SkillDesigner::new();
        let result = sd.load_skills("/etc/indrajala/skills").await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_submodule_methods() {
        let bank = skill_bank::SkillBank::new();
        assert!(bank.register_task_specific_guidance("skill_123").await.is_ok());

        let designer = skill_designer::MementoSkillDesigner::new();
        let skill_md = designer.compile_new_skill("Restart Pod").await.unwrap();
        assert!(skill_md.contains("# Dynamic Skill"));

        let evolver = skill_evolver::SkillEvolver::new();
        assert!(evolver.trigger_co_evolution().await.is_ok());

        let router = skill_router::SkillRouter::new();
        let route_res = router.route_query_to_skill("restart pod").await.unwrap();
        assert!(route_res.is_none());

        let validator = skill_validator::SkillValidator::new();
        assert!(validator.validate_new_skill(&skill_md).await.unwrap());
        assert!(!validator.validate_new_skill("invalid skill").await.unwrap());
    }
}

