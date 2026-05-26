pub struct SkillDirectory;

impl Default for SkillDirectory {
    fn default() -> Self {
        Self::new()
    }
}

impl SkillDirectory {
    pub fn new() -> Self {
        Self
    }

    pub async fn initialize_directory_indexing(&self, library_path: &str) -> anyhow::Result<()> {
        tracing::debug!(
            "Corpus2Skill indexing navigable skill tree under: {}...",
            library_path
        );
        Ok(())
    }
}
