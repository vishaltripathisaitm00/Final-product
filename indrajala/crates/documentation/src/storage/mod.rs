use std::path::PathBuf;
use std::sync::Arc;

use chrono::{DateTime, Utc};
use dashmap::DashMap;
use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::engine::GeneratedArtifact;
use crate::formats::ArtifactFormat;

const BACKEND_TYPE: &str = "documentation_documents";

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct DocumentRecord {
    pub id: Uuid,
    pub title: String,
    pub format: ArtifactFormat,
    pub classification: String,
    pub size_bytes: u64,
    pub generated_at: DateTime<Utc>,
    pub blob_path: String,
    pub share_token: Option<String>,
    pub source_instruction: Option<String>,
}

pub struct DocumentStore {
    storage: Arc<IndrajalaStorage>,
    blob_root: PathBuf,
    cache: DashMap<Uuid, DocumentRecord>,
    by_token: DashMap<String, Uuid>,
}

impl DocumentStore {
    pub fn new(storage: Arc<IndrajalaStorage>, blob_root: PathBuf) -> Result<Self, IndrajalaError> {
        std::fs::create_dir_all(&blob_root).map_err(IndrajalaError::Io)?;
        let cache = DashMap::new();
        let by_token = DashMap::new();
        if let Ok(sqlite) = storage.sqlite.lock() {
            if let Ok(rows) = sqlite.list_backend_records(BACKEND_TYPE) {
                for row in rows {
                    if let Ok(record) = serde_json::from_str::<DocumentRecord>(&row.payload_json) {
                        if let Some(token) = &record.share_token {
                            by_token.insert(token.clone(), record.id);
                        }
                        cache.insert(record.id, record);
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
        artifact: GeneratedArtifact,
        title: &str,
        classification: &str,
        source_instruction: Option<String>,
    ) -> Result<DocumentRecord, IndrajalaError> {
        let id = Uuid::new_v4();
        let path = self
            .blob_root
            .join(format!("{id}.{}", artifact.format.extension()));
        std::fs::write(&path, &artifact.bytes).map_err(IndrajalaError::Io)?;

        let record = DocumentRecord {
            id,
            title: title.to_string(),
            format: artifact.format,
            classification: classification.to_string(),
            size_bytes: artifact.bytes.len() as u64,
            generated_at: Utc::now(),
            blob_path: path.display().to_string(),
            share_token: None,
            source_instruction,
        };

        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .put_backend_record(BACKEND_TYPE, &id.to_string(), &record)
                .map_err(|error| IndrajalaError::Storage(error.to_string()))?;
        }
        self.cache.insert(id, record.clone());
        Ok(record)
    }

    pub fn read(&self, id: Uuid) -> Result<(DocumentRecord, Vec<u8>), IndrajalaError> {
        let record = self
            .cache
            .get(&id)
            .map(|entry| entry.value().clone())
            .ok_or_else(|| IndrajalaError::Reporting {
                format: "document".to_string(),
                detail: format!("not found: {id}"),
            })?;
        let bytes = std::fs::read(&record.blob_path).map_err(IndrajalaError::Io)?;
        Ok((record, bytes))
    }

    pub fn mint_share_token(&self, id: Uuid) -> Result<String, IndrajalaError> {
        let token = Uuid::new_v4().simple().to_string();
        if let Some(mut entry) = self.cache.get_mut(&id) {
            entry.share_token = Some(token.clone());
            if let Ok(sqlite) = self.storage.sqlite.lock() {
                sqlite
                    .put_backend_record(BACKEND_TYPE, &id.to_string(), entry.value())
                    .map_err(|error| IndrajalaError::Storage(error.to_string()))?;
            }
            self.by_token.insert(token.clone(), id);
            Ok(token)
        } else {
            Err(IndrajalaError::Reporting {
                format: "document".to_string(),
                detail: format!("not found: {id}"),
            })
        }
    }

    pub fn lookup_by_token(&self, token: &str) -> Option<Uuid> {
        self.by_token.get(token).map(|entry| *entry.value())
    }

    pub fn list(&self) -> Vec<DocumentRecord> {
        self.cache
            .iter()
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub fn delete(&self, id: Uuid) -> Result<(), IndrajalaError> {
        if let Some((_, record)) = self.cache.remove(&id) {
            let _ = std::fs::remove_file(&record.blob_path);
            if let Some(token) = &record.share_token {
                self.by_token.remove(token);
            }
            if let Ok(sqlite) = self.storage.sqlite.lock() {
                sqlite
                    .delete_backend_record(BACKEND_TYPE, &id.to_string())
                    .map_err(|error| IndrajalaError::Storage(error.to_string()))?;
            }
        }
        Ok(())
    }
}
