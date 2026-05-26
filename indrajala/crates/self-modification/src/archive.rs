use crate::population::MutantVariant;

pub struct WinnerArchive;

impl Default for WinnerArchive {
    fn default() -> Self {
        Self::new()
    }
}

impl WinnerArchive {
    pub fn new() -> Self {
        Self
    }

    pub async fn archive_winner(&self, mutant: MutantVariant) -> anyhow::Result<()> {
        tracing::info!(
            "Archiving winning mutant strategy: {} with score: {}",
            mutant.id,
            mutant.score
        );
        Ok(())
    }
}
