pub struct CorpusCompiler;

impl Default for CorpusCompiler {
    fn default() -> Self {
        Self::new()
    }
}

impl CorpusCompiler {
    pub fn new() -> Self {
        Self
    }

    pub async fn compile_corpus_offline(&self, corpus_dir: &str) -> anyhow::Result<()> {
        tracing::info!(
            "Compiling document corpus under: {} into hierarchical skill directories...",
            corpus_dir
        );
        Ok(())
    }
}
