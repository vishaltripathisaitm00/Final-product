use crate::error::IndrajalaResult;
use crate::uil::{PlatformIdentity, PlatformSnapshot};
use async_trait::async_trait;

#[async_trait]
pub trait PlatformAdapter: Send + Sync {
    fn identity(&self) -> &PlatformIdentity;

    async fn ping(&self) -> IndrajalaResult<bool>;

    async fn scan(&self) -> IndrajalaResult<PlatformSnapshot>;

    async fn watch_events(
        &self,
        _tx: tokio::sync::mpsc::Sender<crate::uil::InfraEvent>,
    ) -> IndrajalaResult<()> {
        Ok(())
    }

    async fn collect_diagnostics(&self, _output_dir: &std::path::Path) -> IndrajalaResult<()> {
        Ok(())
    }

    async fn execute_action(
        &self,
        action: &str,
        target: &str,
        dry_run: bool,
    ) -> IndrajalaResult<String>;

    fn name(&self) -> &str {
        &self.identity().name
    }
}
