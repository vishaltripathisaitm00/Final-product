// crates/web/src/terminal_subsystem.rs — INDRAJĀLA
//! Bundles every new "terminal/hardening/reporting/evidence/NĀRADA-bridge"
//! resource into a single Arc so [`AppState`] only grows by one field.

use std::path::PathBuf;
use std::sync::Arc;

use indrajala_core::{AiMode, IdempotencyStore};
use indrajala_evidence::{EvidenceCollector, EvidenceStore};
use indrajala_hardening::HardeningProfileRegistry;
use indrajala_narada_local::NaradaLocalAdapter;
use indrajala_reporting::{ReportDispatcher, ReportStore, ReportTemplate};
use indrajala_storage::IndrajalaStorage;
use indrajala_terminal::backup::store::{BackupStore, LocalBackupStore};
use indrajala_terminal::{SessionManager, SshConnectionStore};

pub struct TerminalSubsystem {
    pub ssh_store: Arc<SshConnectionStore>,
    pub session_manager: Arc<SessionManager>,
    pub backup_store: Arc<dyn BackupStore>,
    pub hardening_registry: Arc<HardeningProfileRegistry>,
    pub evidence_store: Arc<EvidenceStore>,
    pub evidence_collector: Arc<EvidenceCollector>,
    pub report_store: Arc<ReportStore>,
    pub report_dispatcher: Arc<ReportDispatcher>,
    pub report_template: Arc<ReportTemplate>,
    pub narada_local: Arc<NaradaLocalAdapter>,
    pub idempotency: Arc<IdempotencyStore>,
    pub ai_mode: AiMode,
}

impl TerminalSubsystem {
    pub fn build(storage: Arc<IndrajalaStorage>) -> anyhow::Result<Arc<Self>> {
        let data_root: PathBuf = std::env::var("INDRAJALA_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("./var/indrajala"));
        let backup_root = data_root.join("backups");
        let reports_root = data_root.join("reports");

        let ssh_store = Arc::new(SshConnectionStore::new(storage.clone()));
        let session_manager = Arc::new(SessionManager::new());
        let backup_store: Arc<dyn BackupStore> =
            Arc::new(LocalBackupStore::new(storage.clone(), backup_root)?);
        let hardening_registry = Arc::new(HardeningProfileRegistry::new());
        let evidence_store = Arc::new(EvidenceStore::new(storage.clone()));
        let evidence_collector = Arc::new(EvidenceCollector::new(evidence_store.clone()));
        let report_store = Arc::new(ReportStore::new(storage.clone(), reports_root)?);
        let report_dispatcher = Arc::new(ReportDispatcher::new());
        let report_template = Arc::new(ReportTemplate::default());
        let narada_local = Arc::new(NaradaLocalAdapter::from_env());
        let idempotency = Arc::new(IdempotencyStore::default());
        let ai_mode = AiMode::from_env();

        Ok(Arc::new(Self {
            ssh_store,
            session_manager,
            backup_store,
            hardening_registry,
            evidence_store,
            evidence_collector,
            report_store,
            report_dispatcher,
            report_template,
            narada_local,
            idempotency,
            ai_mode,
        }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use indrajala_core::AiMode;

    // ── data_root resolution ─────────────────────────────────────────────────

    #[test]
    fn data_root_defaults_to_var_indrajala_when_env_not_set() {
        // Remove the env var so the fallback path is exercised.
        std::env::remove_var("INDRAJALA_DATA_DIR");
        let data_root: PathBuf = std::env::var("INDRAJALA_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("./var/indrajala"));
        assert_eq!(data_root, PathBuf::from("./var/indrajala"));
    }

    #[test]
    fn data_root_uses_env_var_when_set() {
        std::env::set_var("INDRAJALA_DATA_DIR", "/tmp/test-indrajala");
        let data_root: PathBuf = std::env::var("INDRAJALA_DATA_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|_| PathBuf::from("./var/indrajala"));
        assert_eq!(data_root, PathBuf::from("/tmp/test-indrajala"));
        // Restore state so other tests aren't affected
        std::env::remove_var("INDRAJALA_DATA_DIR");
    }

    #[test]
    fn backup_root_is_subdir_of_data_root() {
        let data_root = PathBuf::from("/data/indrajala");
        let backup_root = data_root.join("backups");
        assert_eq!(backup_root, PathBuf::from("/data/indrajala/backups"));
    }

    #[test]
    fn reports_root_is_subdir_of_data_root() {
        let data_root = PathBuf::from("/data/indrajala");
        let reports_root = data_root.join("reports");
        assert_eq!(reports_root, PathBuf::from("/data/indrajala/reports"));
    }

    // ── AiMode::from_env smoke test ───────────────────────────────────────────

    #[test]
    fn ai_mode_from_env_does_not_panic() {
        // Just verify the function is callable without panicking.
        let _mode = AiMode::from_env();
    }

    // ── ReportTemplate::default ───────────────────────────────────────────────

    #[test]
    fn report_template_default_does_not_panic() {
        let _template = ReportTemplate::default();
    }

    // ── SessionManager construction ───────────────────────────────────────────

    #[test]
    fn session_manager_new_does_not_panic() {
        let _mgr = SessionManager::new();
    }

    // ── HardeningProfileRegistry construction ────────────────────────────────

    #[test]
    fn hardening_profile_registry_new_does_not_panic() {
        let _registry = HardeningProfileRegistry::new();
    }

    // ── IdempotencyStore default ──────────────────────────────────────────────

    #[test]
    fn idempotency_store_default_does_not_panic() {
        let _store = IdempotencyStore::default();
    }

    // ── ReportDispatcher construction ─────────────────────────────────────────

    #[test]
    fn report_dispatcher_new_does_not_panic() {
        let _dispatcher = ReportDispatcher::new();
    }
}
