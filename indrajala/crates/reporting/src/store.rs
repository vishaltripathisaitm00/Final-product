// crates/reporting/src/store.rs — INDRAJĀLA
//! Persistent report store: metadata in SQLite, blobs on disk.

use std::path::PathBuf;
use std::sync::Arc;

use chrono::{DateTime, Utc};
use dashmap::DashMap;
use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::generator::{ReportArtifact, ReportFormat};

const BACKEND_TYPE: &str = "reports";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ReportRecord {
    pub id: Uuid,
    pub format: ReportFormat,
    pub size_bytes: u64,
    pub generated_at: DateTime<Utc>,
    pub blob_path: String,
    pub share_token: Option<String>,
    pub run_id: Option<Uuid>,
    pub session_id: Option<Uuid>,
}

pub struct ReportStore {
    storage: Arc<IndrajalaStorage>,
    blob_root: PathBuf,
    cache: DashMap<Uuid, ReportRecord>,
    by_token: DashMap<String, Uuid>,
}

impl ReportStore {
    pub fn new(storage: Arc<IndrajalaStorage>, blob_root: PathBuf) -> Result<Self, IndrajalaError> {
        std::fs::create_dir_all(&blob_root).map_err(IndrajalaError::Io)?;
        let cache = DashMap::new();
        let by_token = DashMap::new();
        if let Ok(sqlite) = storage.sqlite.lock() {
            if let Ok(rows) = sqlite.list_backend_records(BACKEND_TYPE) {
                for r in rows {
                    if let Ok(rec) = serde_json::from_str::<ReportRecord>(&r.payload_json) {
                        if let Some(token) = &rec.share_token {
                            by_token.insert(token.clone(), rec.id);
                        }
                        cache.insert(rec.id, rec);
                    }
                }
            }
        }
        Ok(Self {
            storage,
            blob_root,
            cache,
            by_token,
        })
    }

    pub fn save(
        &self,
        artifact: ReportArtifact,
        run_id: Option<Uuid>,
        session_id: Option<Uuid>,
    ) -> Result<ReportRecord, IndrajalaError> {
        let id = Uuid::new_v4();
        let path = self
            .blob_root
            .join(format!("{id}.{}", artifact.format.extension()));
        std::fs::write(&path, &artifact.bytes).map_err(IndrajalaError::Io)?;
        let rec = ReportRecord {
            id,
            format: artifact.format,
            size_bytes: artifact.bytes.len() as u64,
            generated_at: Utc::now(),
            blob_path: path.display().to_string(),
            share_token: None,
            run_id,
            session_id,
        };
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .put_backend_record(BACKEND_TYPE, &id.to_string(), &rec)
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        self.cache.insert(id, rec.clone());
        Ok(rec)
    }

    pub fn read(&self, id: Uuid) -> Result<(ReportRecord, Vec<u8>), IndrajalaError> {
        let rec = self
            .cache
            .get(&id)
            .map(|e| e.value().clone())
            .ok_or_else(|| IndrajalaError::Reporting {
                format: "any".into(),
                detail: format!("not found: {id}"),
            })?;
        let bytes = std::fs::read(&rec.blob_path).map_err(IndrajalaError::Io)?;
        Ok((rec, bytes))
    }

    pub fn mint_share_token(&self, id: Uuid) -> Result<String, IndrajalaError> {
        let token = Uuid::new_v4().simple().to_string();
        if let Some(mut entry) = self.cache.get_mut(&id) {
            entry.share_token = Some(token.clone());
            if let Ok(sqlite) = self.storage.sqlite.lock() {
                sqlite
                    .put_backend_record(BACKEND_TYPE, &id.to_string(), entry.value())
                    .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
            }
            self.by_token.insert(token.clone(), id);
            Ok(token)
        } else {
            Err(IndrajalaError::Reporting {
                format: "any".into(),
                detail: format!("not found: {id}"),
            })
        }
    }

    pub fn lookup_by_token(&self, token: &str) -> Option<Uuid> {
        self.by_token.get(token).map(|e| *e.value())
    }

    pub fn list(&self) -> Vec<ReportRecord> {
        self.cache.iter().map(|e| e.value().clone()).collect()
    }

    pub fn delete(&self, id: Uuid) -> Result<(), IndrajalaError> {
        if let Some((_, rec)) = self.cache.remove(&id) {
            let _ = std::fs::remove_file(&rec.blob_path);
            if let Some(tok) = &rec.share_token {
                self.by_token.remove(tok);
            }
            if let Ok(sqlite) = self.storage.sqlite.lock() {
                sqlite
                    .delete_backend_record(BACKEND_TYPE, &id.to_string())
                    .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
            }
        }
        Ok(())
    }
}
