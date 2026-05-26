// crates/terminal/src/backup/store.rs — INDRAJĀLA
//! Encrypted-at-rest backup store.
//!
//! Two implementations:
//!   * [`LocalBackupStore`] — production-style: metadata indexed in LMDB,
//!     blobs written to a directory on disk, encrypted with AES-256-GCM.
//!     Suitable for air-gapped deployments without MinIO.
//!   * [`InMemoryBackupStore`] — testing only.
//!
//! The encryption key is the 32-byte hex value in `INDRAJALA_BACKUP_KEY`.

use std::path::{Path, PathBuf};
use std::sync::Arc;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use async_trait::async_trait;
use dashmap::DashMap;
use indrajala_core::{IdempotencyStore, IndrajalaError};
use indrajala_storage::IndrajalaStorage;
use rand::RngCore;
use uuid::Uuid;

use super::checksum::sha256_hex;
use super::snapshot::{
    capture_file, capture_system_state, BackupTrigger, FileSnapshot, SnapshotMeta,
};
use crate::ssh::connection::SshSession;

const META_LMDB_PREFIX: &str = "backup_meta:";
const KEY_ENV: &str = "INDRAJALA_BACKUP_KEY";

#[async_trait]
pub trait BackupStore: Send + Sync {
    async fn create_snapshot(
        &self,
        session: &SshSession,
        node_id: &str,
        trigger: BackupTrigger,
        files_to_backup: &[&str],
        idempotency: Option<&Arc<IdempotencyStore>>,
    ) -> Result<Uuid, IndrajalaError>;

    async fn list_snapshots(&self, node_id: &str) -> Result<Vec<SnapshotMeta>, IndrajalaError>;

    async fn get_snapshot(&self, backup_id: Uuid) -> Result<FileSnapshot, IndrajalaError>;

    async fn delete_snapshot(&self, backup_id: Uuid) -> Result<(), IndrajalaError>;
}

/// Production-style local store (LMDB + filesystem + AES-GCM).
pub struct LocalBackupStore {
    storage: Arc<IndrajalaStorage>,
    blob_root: PathBuf,
    meta_cache: DashMap<Uuid, SnapshotMeta>,
}

impl LocalBackupStore {
    pub fn new(
        storage: Arc<IndrajalaStorage>,
        blob_root: impl Into<PathBuf>,
    ) -> Result<Self, IndrajalaError> {
        let blob_root = blob_root.into();
        std::fs::create_dir_all(&blob_root).map_err(IndrajalaError::Io)?;
        let store = Self {
            storage,
            blob_root,
            meta_cache: DashMap::new(),
        };
        store.hydrate_meta_cache();
        Ok(store)
    }

    fn hydrate_meta_cache(&self) {
        // Best-effort scan of LMDB-stored meta entries. The LMDB API exposed by
        // indrajala-storage doesn't surface key iteration generically; we
        // instead rebuild the cache lazily on first list/get per node. Keys
        // are scanned implicitly via the SQLite mirror in `backend_records`
        // (record_type = "backup_meta").
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            if let Ok(rows) = sqlite.list_backend_records("backup_meta") {
                for r in rows {
                    if let Ok(meta) = serde_json::from_str::<SnapshotMeta>(&r.payload_json) {
                        self.meta_cache.insert(meta.backup_id, meta);
                    }
                }
            }
        }
    }

    fn blob_path(&self, node_id: &str, id: Uuid) -> PathBuf {
        self.blob_root.join(node_id).join(format!("{id}.bin"))
    }

    fn store_meta(&self, meta: &SnapshotMeta) -> Result<(), IndrajalaError> {
        let key = format!("{META_LMDB_PREFIX}{}", meta.backup_id);
        self.storage
            .lmdb
            .put_snapshot(&key, meta)
            .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .put_backend_record("backup_meta", &meta.backup_id.to_string(), meta)
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        self.meta_cache.insert(meta.backup_id, meta.clone());
        Ok(())
    }
}

#[async_trait]
impl BackupStore for LocalBackupStore {
    async fn create_snapshot(
        &self,
        session: &SshSession,
        node_id: &str,
        trigger: BackupTrigger,
        files_to_backup: &[&str],
        idempotency: Option<&Arc<IdempotencyStore>>,
    ) -> Result<Uuid, IndrajalaError> {
        let backup_id = Uuid::new_v4();
        let mut files = Vec::with_capacity(files_to_backup.len());
        for p in files_to_backup {
            let entry = capture_file(session, node_id, p, idempotency).await;
            match entry {
                Ok(fe) => files.push(fe),
                Err(e) => tracing::warn!(path = p, error = %e, "skipping file in snapshot"),
            }
        }
        let system_state = capture_system_state(session, node_id, idempotency).await?;

        let snapshot = FileSnapshot {
            backup_id,
            node_id: node_id.to_string(),
            timestamp: chrono::Utc::now(),
            files,
            system_state,
            trigger,
        };

        let serialized = serde_json::to_vec(&snapshot)
            .map_err(|e| IndrajalaError::Serialization(e.to_string()))?;
        let checksum = sha256_hex(&serialized);
        let encrypted = encrypt(&serialized).map_err(|e| IndrajalaError::Backup {
            backup_id: backup_id.to_string(),
            detail: e.to_string(),
        })?;

        let blob = self.blob_path(node_id, backup_id);
        if let Some(parent) = blob.parent() {
            std::fs::create_dir_all(parent).map_err(IndrajalaError::Io)?;
        }
        std::fs::write(&blob, &encrypted).map_err(IndrajalaError::Io)?;

        let meta = SnapshotMeta {
            backup_id,
            node_id: node_id.to_string(),
            timestamp: snapshot.timestamp,
            trigger: snapshot.trigger.clone(),
            file_count: snapshot.files.len() as u32,
            bytes: encrypted.len() as u64,
            checksum,
        };
        self.store_meta(&meta)?;
        Ok(backup_id)
    }

    async fn list_snapshots(&self, node_id: &str) -> Result<Vec<SnapshotMeta>, IndrajalaError> {
        Ok(self
            .meta_cache
            .iter()
            .filter(|e| e.value().node_id == node_id)
            .map(|e| e.value().clone())
            .collect())
    }

    async fn get_snapshot(&self, backup_id: Uuid) -> Result<FileSnapshot, IndrajalaError> {
        let meta = self
            .meta_cache
            .get(&backup_id)
            .map(|e| e.value().clone())
            .ok_or_else(|| IndrajalaError::Backup {
                backup_id: backup_id.to_string(),
                detail: "metadata not found".into(),
            })?;
        let blob = self.blob_path(&meta.node_id, backup_id);
        let ciphertext = std::fs::read(&blob).map_err(IndrajalaError::Io)?;
        let plaintext = decrypt(&ciphertext).map_err(|e| IndrajalaError::Backup {
            backup_id: backup_id.to_string(),
            detail: e.to_string(),
        })?;
        if sha256_hex(&plaintext) != meta.checksum {
            return Err(IndrajalaError::VerificationFailed(format!(
                "checksum mismatch for backup {backup_id}"
            )));
        }
        let snap: FileSnapshot = serde_json::from_slice(&plaintext)
            .map_err(|e| IndrajalaError::Serialization(e.to_string()))?;
        Ok(snap)
    }

    async fn delete_snapshot(&self, backup_id: Uuid) -> Result<(), IndrajalaError> {
        let meta = self
            .meta_cache
            .remove(&backup_id)
            .map(|(_, v)| v)
            .ok_or_else(|| IndrajalaError::Backup {
                backup_id: backup_id.to_string(),
                detail: "metadata not found".into(),
            })?;
        let blob = self.blob_path(&meta.node_id, backup_id);
        let _ = std::fs::remove_file(&blob);
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .delete_backend_record("backup_meta", &backup_id.to_string())
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        Ok(())
    }
}

/// In-memory store for tests.
pub struct InMemoryBackupStore {
    snapshots: DashMap<Uuid, FileSnapshot>,
}

impl InMemoryBackupStore {
    pub fn new() -> Self {
        Self {
            snapshots: DashMap::new(),
        }
    }
}

impl Default for InMemoryBackupStore {
    fn default() -> Self {
        Self::new()
    }
}

#[async_trait]
impl BackupStore for InMemoryBackupStore {
    async fn create_snapshot(
        &self,
        _session: &SshSession,
        node_id: &str,
        trigger: BackupTrigger,
        _files_to_backup: &[&str],
        _idempotency: Option<&Arc<IdempotencyStore>>,
    ) -> Result<Uuid, IndrajalaError> {
        let id = Uuid::new_v4();
        self.snapshots.insert(
            id,
            FileSnapshot {
                backup_id: id,
                node_id: node_id.to_string(),
                timestamp: chrono::Utc::now(),
                files: Vec::new(),
                system_state: crate::backup::snapshot::SystemStateSnapshot {
                    os_version: String::new(),
                    kernel_version: String::new(),
                    packages: Vec::new(),
                    services: Vec::new(),
                    sysctl_params: Default::default(),
                    network_config: String::new(),
                    critical_hashes: Default::default(),
                },
                trigger,
            },
        );
        Ok(id)
    }

    async fn list_snapshots(&self, node_id: &str) -> Result<Vec<SnapshotMeta>, IndrajalaError> {
        Ok(self
            .snapshots
            .iter()
            .filter(|e| e.value().node_id == node_id)
            .map(|e| SnapshotMeta {
                backup_id: e.value().backup_id,
                node_id: e.value().node_id.clone(),
                timestamp: e.value().timestamp,
                trigger: e.value().trigger.clone(),
                file_count: e.value().files.len() as u32,
                bytes: 0,
                checksum: String::new(),
            })
            .collect())
    }

    async fn get_snapshot(&self, backup_id: Uuid) -> Result<FileSnapshot, IndrajalaError> {
        self.snapshots
            .get(&backup_id)
            .map(|e| e.value().clone())
            .ok_or_else(|| IndrajalaError::Backup {
                backup_id: backup_id.to_string(),
                detail: "not found".into(),
            })
    }

    async fn delete_snapshot(&self, backup_id: Uuid) -> Result<(), IndrajalaError> {
        self.snapshots.remove(&backup_id);
        Ok(())
    }
}

// ── AES-256-GCM ────────────────────────────────────────────────────────────

fn master_key() -> Result<[u8; 32], IndrajalaError> {
    let raw = std::env::var(KEY_ENV).unwrap_or_else(|_| "0".repeat(64));
    let bytes =
        hex::decode(&raw).map_err(|_| IndrajalaError::Config(format!("{KEY_ENV}: invalid hex")))?;
    if bytes.len() != 32 {
        return Err(IndrajalaError::Config(format!(
            "{KEY_ENV}: expected 32 bytes, got {}",
            bytes.len()
        )));
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&bytes);
    Ok(out)
}

fn encrypt(plaintext: &[u8]) -> Result<Vec<u8>, IndrajalaError> {
    let key = master_key()?;
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| IndrajalaError::Config(format!("cipher init: {e}")))?;
    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ct = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| IndrajalaError::Storage(format!("encrypt: {e}")))?;
    let mut out = Vec::with_capacity(12 + ct.len());
    out.extend_from_slice(&nonce_bytes);
    out.extend_from_slice(&ct);
    Ok(out)
}

fn decrypt(ciphertext: &[u8]) -> Result<Vec<u8>, IndrajalaError> {
    if ciphertext.len() < 13 {
        return Err(IndrajalaError::Storage("ciphertext too short".into()));
    }
    let key = master_key()?;
    let (nonce_bytes, ct) = ciphertext.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| IndrajalaError::Config(format!("cipher init: {e}")))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    cipher
        .decrypt(nonce, ct)
        .map_err(|e| IndrajalaError::Storage(format!("decrypt: {e}")))
}

#[allow(dead_code)]
fn ensure_dir(p: &Path) -> Result<(), IndrajalaError> {
    std::fs::create_dir_all(p).map_err(IndrajalaError::Io)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn empty_system_state() -> crate::backup::snapshot::SystemStateSnapshot {
        crate::backup::snapshot::SystemStateSnapshot {
            os_version: String::new(),
            kernel_version: String::new(),
            packages: Vec::new(),
            services: Vec::new(),
            sysctl_params: Default::default(),
            network_config: String::new(),
            critical_hashes: Default::default(),
        }
    }

    fn make_snapshot(id: Uuid, node_id: &str, trigger: BackupTrigger) -> FileSnapshot {
        FileSnapshot {
            backup_id: id,
            node_id: node_id.to_string(),
            timestamp: chrono::Utc::now(),
            files: Vec::new(),
            system_state: empty_system_state(),
            trigger,
        }
    }

    // ── encrypt / decrypt ────────────────────────────────────────────────

    #[test]
    fn test_backup_encryption_and_key_handling() {
        // Run env mutating tests first in a single sequential flow to avoid parallel race conditions
        std::env::remove_var("INDRAJALA_BACKUP_KEY");
        let k = master_key();
        assert!(k.is_ok());
        assert_eq!(k.unwrap(), [0u8; 32]);

        std::env::set_var("INDRAJALA_BACKUP_KEY", "ZZZZ");
        let k = master_key();
        std::env::remove_var("INDRAJALA_BACKUP_KEY");
        assert!(k.is_err());
        assert!(k.unwrap_err().to_string().contains("invalid hex"));

        std::env::set_var(
            "INDRAJALA_BACKUP_KEY",
            "00000000000000000000000000000000", // 32 hex = 16 bytes
        );
        let k = master_key();
        std::env::remove_var("INDRAJALA_BACKUP_KEY");
        assert!(k.is_err());
        assert!(k.unwrap_err().to_string().contains("expected 32 bytes"));

        // Now run the encryption/decryption tests with default key
        let plaintext = b"critical backup payload";
        let ciphertext = encrypt(plaintext).expect("encrypt");
        assert_ne!(ciphertext, plaintext);
        assert_eq!(decrypt(&ciphertext).expect("decrypt"), plaintext);
        assert!(decrypt(b"too-short").is_err());

        // Output must be at least 13 bytes (12 nonce + 1 ct byte minimum).
        let ct = encrypt(b"x").expect("encrypt");
        assert!(ct.len() > 12);

        let err = decrypt(&[0u8; 12]);
        assert!(err.is_err());
        assert!(err.unwrap_err().to_string().contains("too short"));

        let ct = encrypt(b"").expect("encrypt empty");
        assert!(ct.len() >= 12); // nonce + tag overhead
        let pt = decrypt(&ct).expect("decrypt empty");
        assert_eq!(pt, b"");

        let mut ct = encrypt(b"hello world").expect("encrypt");
        // Flip last byte — AEAD will reject.
        let last = ct.len() - 1;
        ct[last] ^= 0xFF;
        assert!(decrypt(&ct).is_err());
    }

    // ── InMemoryBackupStore ──────────────────────────────────────────────

    #[tokio::test]
    async fn in_memory_store_lists_gets_and_deletes_snapshots() {
        let store = InMemoryBackupStore::new();
        let id = Uuid::new_v4();
        store.snapshots.insert(
            id,
            make_snapshot(
                id,
                "node-a",
                BackupTrigger::Manual {
                    reason: "unit-test".to_string(),
                },
            ),
        );

        let listed = store.list_snapshots("node-a").await.expect("list");
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].backup_id, id);

        let snapshot = store.get_snapshot(id).await.expect("get");
        assert_eq!(snapshot.node_id, "node-a");
        assert!(snapshot.files.is_empty());

        store.delete_snapshot(id).await.expect("delete");
        assert!(store.get_snapshot(id).await.is_err());
    }

    #[tokio::test]
    async fn in_memory_store_default_is_empty() {
        let store = InMemoryBackupStore::default();
        let listed = store.list_snapshots("any-node").await.expect("list");
        assert!(listed.is_empty());
    }

    #[tokio::test]
    async fn in_memory_store_get_missing_returns_backup_error() {
        let store = InMemoryBackupStore::new();
        let id = Uuid::new_v4();
        let err = store.get_snapshot(id).await.unwrap_err();
        assert!(err.to_string().contains("not found"));
    }

    #[tokio::test]
    async fn in_memory_store_delete_nonexistent_is_ok() {
        let store = InMemoryBackupStore::new();
        // Deleting a non-existent snapshot should succeed (idempotent remove).
        store
            .delete_snapshot(Uuid::new_v4())
            .await
            .expect("delete missing ok");
    }

    #[tokio::test]
    async fn in_memory_store_list_filters_by_node_id() {
        let store = InMemoryBackupStore::new();
        let id_a = Uuid::new_v4();
        let id_b = Uuid::new_v4();
        store.snapshots.insert(
            id_a,
            make_snapshot(
                id_a,
                "node-x",
                BackupTrigger::Manual {
                    reason: "r".to_string(),
                },
            ),
        );
        store.snapshots.insert(
            id_b,
            make_snapshot(
                id_b,
                "node-y",
                BackupTrigger::Manual {
                    reason: "r".to_string(),
                },
            ),
        );

        let for_x = store.list_snapshots("node-x").await.expect("list x");
        assert_eq!(for_x.len(), 1);
        assert_eq!(for_x[0].backup_id, id_a);

        let for_y = store.list_snapshots("node-y").await.expect("list y");
        assert_eq!(for_y.len(), 1);
        assert_eq!(for_y[0].backup_id, id_b);

        let for_z = store.list_snapshots("node-z").await.expect("list z");
        assert!(for_z.is_empty());
    }

    #[tokio::test]
    async fn in_memory_store_multiple_snapshots_same_node() {
        let store = InMemoryBackupStore::new();
        let ids: Vec<Uuid> = (0..5).map(|_| Uuid::new_v4()).collect();
        for &id in &ids {
            store.snapshots.insert(
                id,
                make_snapshot(
                    id,
                    "multi-node",
                    BackupTrigger::Manual {
                        reason: "r".to_string(),
                    },
                ),
            );
        }
        let listed = store.list_snapshots("multi-node").await.expect("list");
        assert_eq!(listed.len(), 5);
    }

    #[tokio::test]
    async fn in_memory_store_list_meta_has_correct_file_count() {
        let store = InMemoryBackupStore::new();
        let id = Uuid::new_v4();
        let mut snap = make_snapshot(
            id,
            "node-meta",
            BackupTrigger::Manual {
                reason: "x".to_string(),
            },
        );
        snap.files.push(crate::backup::snapshot::FileEntry {
            path: "/a".to_string(),
            content: vec![],
            permissions: 0o644,
            owner: "root".to_string(),
            sha256: super::sha256_hex(b""),
        });
        store.snapshots.insert(id, snap);

        let listed = store.list_snapshots("node-meta").await.expect("list");
        assert_eq!(listed[0].file_count, 1);
    }

    // ── ensure_dir helper ────────────────────────────────────────────────

    #[test]
    fn ensure_dir_creates_nested_directory() {
        let dir = std::env::temp_dir().join(format!("indrajala_test_{}", Uuid::new_v4().simple()));
        assert!(!dir.exists());
        ensure_dir(&dir).expect("create dir");
        assert!(dir.is_dir());
        std::fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn ensure_dir_is_idempotent() {
        let dir =
            std::env::temp_dir().join(format!("indrajala_test_idem_{}", Uuid::new_v4().simple()));
        ensure_dir(&dir).expect("first call");
        ensure_dir(&dir).expect("second call idempotent");
        std::fs::remove_dir_all(&dir).ok();
    }
}
