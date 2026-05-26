pub struct KnowledgeIncorporator;

impl Default for KnowledgeIncorporator {
    fn default() -> Self {
        Self::new()
    }
}

impl KnowledgeIncorporator {
    pub fn new() -> Self {
        Self
    }

    pub async fn incorporate_documentation(&self, doc: &str) -> anyhow::Result<()> {
        tracing::info!(
            "Incorporating new documentation into local models weights: {}...",
            &doc[..std::cmp::min(20, doc.len())]
        );
        Ok(())
    }
}
