// crates/evidence/src/collector.rs — INDRAJĀLA
//! EvidenceCollector — automatic capture hooks for the terminal lifecycle.
//!
//! The collector holds one open `EvidenceBundle` per active session and
//! exposes hooks the WebSocket / hardening layers call:
//!   * `before_command(node, cmd)` — request a screenshot + state snapshot
//!   * `after_command(node, result)` — record CommandResult + post-state
//!   * `record_screenshot(session, label, png)` — store browser-supplied PNG
//!   * `flush(session)` — persist to EvidenceStore
//!
//! Lookups by session_id are O(1) via DashMap.

use std::sync::Arc;

use chrono::Utc;
use dashmap::DashMap;
use indrajala_core::IndrajalaError;
use indrajala_terminal::ssh::executor::CommandResult;
use indrajala_terminal::SystemStateSnapshot;
use uuid::Uuid;

use crate::store::EvidenceStore;
use crate::types::{Evidence, EvidenceBundle};

pub struct EvidenceCollector {
    store: Arc<EvidenceStore>,
    open_bundles: DashMap<Uuid, EvidenceBundle>,
}

impl EvidenceCollector {
    pub fn new(store: Arc<EvidenceStore>) -> Self {
        Self {
            store,
            open_bundles: DashMap::new(),
        }
    }

    /// Open or fetch the bundle for a session.
    pub fn open_session(&self, session_id: Uuid, operator: &str) {
        self.open_bundles
            .entry(session_id)
            .or_insert_with(|| EvidenceBundle::new(session_id, operator));
    }

    pub fn record_command(&self, session_id: Uuid, node_id: &str, result: CommandResult) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.touch_node(node_id);
            bundle.push(Evidence::CommandResult { result });
        }
    }

    pub fn record_state_diff(
        &self,
        session_id: Uuid,
        node_id: &str,
        before: SystemStateSnapshot,
        after: SystemStateSnapshot,
    ) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.touch_node(node_id);
            bundle.push(Evidence::StateSnapshot {
                before: Box::new(before),
                after: Box::new(after),
                node_id: node_id.to_string(),
            });
        }
    }

    pub fn record_screenshot(&self, session_id: Uuid, label: String, png_bytes: Vec<u8>) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.push(Evidence::Screenshot {
                png_bytes,
                label,
                timestamp: Utc::now(),
            });
        }
    }

    pub fn record_terminal_chunk(&self, session_id: Uuid, content: String) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.push(Evidence::TerminalLog {
                content,
                timestamp: Utc::now(),
            });
        }
    }

    pub fn record_file_hash(&self, session_id: Uuid, path: String, sha256: String) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.push(Evidence::FileHash {
                path,
                sha256,
                timestamp: Utc::now(),
            });
        }
    }

    pub fn note(&self, session_id: Uuid, operator: String, note: String) {
        if let Some(mut bundle) = self.open_bundles.get_mut(&session_id) {
            bundle.push(Evidence::AuditNote {
                operator,
                note,
                timestamp: Utc::now(),
            });
        }
    }

    /// Persist and close the bundle for `session_id`.
    pub fn flush(&self, session_id: Uuid) -> Result<Option<Uuid>, IndrajalaError> {
        if let Some((_, bundle)) = self.open_bundles.remove(&session_id) {
            let id = bundle.bundle_id;
            self.store.save(bundle)?;
            Ok(Some(id))
        } else {
            Ok(None)
        }
    }

    pub fn snapshot(&self, session_id: Uuid) -> Option<EvidenceBundle> {
        self.open_bundles
            .get(&session_id)
            .map(|e| e.value().clone())
    }
}
