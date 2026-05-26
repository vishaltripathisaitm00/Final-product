// crates/evidence/src/store.rs — INDRAJĀLA
//! EvidenceStore — durable storage of evidence bundles.
//!
//! Index → LMDB (fast lookup by bundle_id) and SQLite (queryable list /
//! filter by session_id). Bundles serialised as JSON.

use std::sync::Arc;

use dashmap::DashMap;
use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;
use uuid::Uuid;

use crate::types::EvidenceBundle;

const BACKEND_TYPE: &str = "evidence_bundles";
const LMDB_PREFIX: &str = "evidence_bundle:";

pub struct EvidenceStore {
    storage: Arc<IndrajalaStorage>,
    cache: DashMap<Uuid, EvidenceBundle>,
}

impl EvidenceStore {
    pub fn new(storage: Arc<IndrajalaStorage>) -> Self {
        let cache = DashMap::new();
        if let Ok(sqlite) = storage.sqlite.lock() {
            if let Ok(rows) = sqlite.list_backend_records(BACKEND_TYPE) {
                for r in rows {
                    if let Ok(b) = serde_json::from_str::<EvidenceBundle>(&r.payload_json) {
                        cache.insert(b.bundle_id, b);
                    }
                }
            }
        }
        Self { storage, cache }
    }

    pub fn save(&self, bundle: EvidenceBundle) -> Result<(), IndrajalaError> {
        let id = bundle.bundle_id;
        let key = format!("{LMDB_PREFIX}{id}");
        self.storage
            .lmdb
            .put_snapshot(&key, &bundle)
            .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .put_backend_record(BACKEND_TYPE, &id.to_string(), &bundle)
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        self.cache.insert(id, bundle);
        Ok(())
    }

    pub fn get(&self, id: Uuid) -> Option<EvidenceBundle> {
        self.cache.get(&id).map(|e| e.value().clone())
    }

    pub fn list_for_session(&self, session_id: Uuid) -> Vec<EvidenceBundle> {
        self.cache
            .iter()
            .filter(|e| e.value().session_id == session_id)
            .map(|e| e.value().clone())
            .collect()
    }

    pub fn list_all(&self) -> Vec<EvidenceBundle> {
        self.cache.iter().map(|e| e.value().clone()).collect()
    }

    pub fn delete(&self, id: Uuid) -> Result<(), IndrajalaError> {
        self.cache.remove(&id);
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .delete_backend_record(BACKEND_TYPE, &id.to_string())
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        Ok(())
    }
}
