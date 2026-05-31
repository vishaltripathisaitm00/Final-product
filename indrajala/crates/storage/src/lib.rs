pub mod analytics;
pub mod cache;
pub mod data_lake;
pub mod database;
pub mod lmdb_store;
pub mod migrations;
pub mod minio;
pub mod s3;
pub mod sqlite_store;
pub mod surreal;
#[cfg(feature = "timescale")]
pub mod timescale;
pub mod warehouse;

pub use analytics::{aggregate_numeric, Aggregation, AnalyticsRecord, QueryFilter};
pub use cache::{CacheEntry, CacheTier, MultiTierCache};
pub use data_lake::{DataLakeCatalog, DataLakeObject, DataLakeTier};
pub use database::*;
pub use lmdb_store::LmdbStore;
pub use migrations::{load_migration_files, reconcile, MigrationFile, ReconcileReport};
pub use minio::{ArtifactRef, MinioClient, MinioMode};
pub use s3::{ObjectStorePlan, S3ObjectRef};
pub use sqlite_store::{
    AuditEntry, PersistedBackendRecord, PersistedPlatformConfig, SqliteStore, V2Board,
    V2BoardColumn, V2Card, V2CardEvent, V2Signal,
};
pub use surreal::SurrealStore;
#[cfg(feature = "timescale")]
pub use timescale::{EventPoint, MetricBucket, MetricPoint, TimescaleStore};
pub use warehouse::{WarehouseProvider, WarehouseSinkPlan};

use anyhow::Result;
use serde_json::Value;
use std::path::Path;
use std::sync::{Arc, Mutex};

pub struct IndrajalaStorage {
    pub lmdb: Arc<LmdbStore>,
    pub sqlite: Arc<Mutex<SqliteStore>>,
    pub distributed: Arc<indrajala_distributed::StateReplicator>,
}

impl IndrajalaStorage {
    pub fn open(
        lmdb_path: &Path,
        sqlite_path: &Path,
        lmdb_max_size_mb: usize,
    ) -> Result<Arc<Self>> {
        let lmdb = Arc::new(LmdbStore::open(lmdb_path, lmdb_max_size_mb)?);
        let sqlite = Arc::new(Mutex::new(SqliteStore::open(sqlite_path)?));
        let distributed = Arc::new(indrajala_distributed::StateReplicator::new("node-1"));
        Ok(Arc::new(Self {
            lmdb,
            sqlite,
            distributed,
        }))
    }

    pub fn new_temp() -> Result<Self> {
        let root = std::env::temp_dir().join(format!("indrajala-storage-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root)?;
        let lmdb = Arc::new(LmdbStore::open(&root.join("lmdb"), 64)?);
        let sqlite = Arc::new(Mutex::new(SqliteStore::open(&root.join("state.sqlite3"))?));
        let distributed = Arc::new(indrajala_distributed::StateReplicator::new("node-1"));
        Ok(Self {
            lmdb,
            sqlite,
            distributed,
        })
    }

    pub async fn list_connected_platforms(&self) -> Result<Vec<PersistedPlatformConfig>> {
        self.sqlite
            .lock()
            .map_err(|_| anyhow::anyhow!("sqlite lock poisoned"))?
            .list_platform_configs()
    }

    pub async fn get_platform_metrics(&self, platform_id: &str) -> Result<Value> {
        self.sqlite
            .lock()
            .map_err(|_| anyhow::anyhow!("sqlite lock poisoned"))?
            .get_platform_metrics(platform_id)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── IndrajalaStorage::new_temp ──────────────────────────────────────────

    #[test]
    fn new_temp_creates_working_storage() {
        let storage = IndrajalaStorage::new_temp().expect("new_temp");
        // Both sub-stores should be accessible without errors.
        let sqlite = storage.sqlite.lock().unwrap();
        // A simple operation to confirm the sqlite store is functional.
        let sessions = sqlite.list_active_sessions().unwrap();
        assert!(sessions.is_empty());
    }

    #[test]
    fn new_temp_called_twice_produces_independent_instances() {
        let a = IndrajalaStorage::new_temp().unwrap();
        let b = IndrajalaStorage::new_temp().unwrap();
        // Write to one instance; confirm the other is unaffected.
        {
            let sqlite = a.sqlite.lock().unwrap();
            sqlite
                .put_backend_record("test", "rec-1", &serde_json::json!({"x": 1}))
                .unwrap();
        }
        {
            let sqlite = b.sqlite.lock().unwrap();
            let recs = sqlite.list_backend_records("test").unwrap();
            assert!(recs.is_empty());
        }
    }

    // ── list_connected_platforms (async) ────────────────────────────────────

    #[tokio::test]
    async fn list_connected_platforms_returns_empty_by_default() {
        let storage = IndrajalaStorage::new_temp().unwrap();
        let platforms = storage.list_connected_platforms().await.unwrap();
        assert!(platforms.is_empty());
    }

    #[tokio::test]
    async fn list_connected_platforms_returns_upserted_configs() {
        let storage = IndrajalaStorage::new_temp().unwrap();
        {
            let sqlite = storage.sqlite.lock().unwrap();
            sqlite
                .upsert_platform_config(
                    "p1",
                    "prod-k8s",
                    "kubernetes",
                    &serde_json::json!({"server": "https://api.prod.example.com"}),
                )
                .unwrap();
        }
        let platforms = storage.list_connected_platforms().await.unwrap();
        assert_eq!(platforms.len(), 1);
        assert_eq!(platforms[0].name, "prod-k8s");
    }

    // ── get_platform_metrics (async) ────────────────────────────────────────

    #[tokio::test]
    async fn get_platform_metrics_returns_error_for_missing_platform() {
        let storage = IndrajalaStorage::new_temp().unwrap();
        assert!(storage.get_platform_metrics("ghost").await.is_err());
    }

    #[tokio::test]
    async fn get_platform_metrics_returns_correct_data() {
        let storage = IndrajalaStorage::new_temp().unwrap();
        {
            let sqlite = storage.sqlite.lock().unwrap();
            sqlite
                .upsert_platform_metrics("plat-2", &serde_json::json!({"pods": 120}))
                .unwrap();
        }
        let metrics = storage.get_platform_metrics("plat-2").await.unwrap();
        assert_eq!(metrics["pods"], 120);
    }
}
