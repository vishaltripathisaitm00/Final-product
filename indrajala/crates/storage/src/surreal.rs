//! Embedded SurrealDB multi-model store.
//!
//! `crates/storage` already ships hot KV (heed) and relational (rusqlite);
//! `SurrealStore` adds SurrealDB's SQL + document + graph + vector model. It
//! runs fully embedded in memory for tests and ephemeral caches. The on-disk
//! SurrealKV backend is intentionally behind the `surrealkv` crate feature
//! because SurrealDB 1.5 requires the upstream `surrealdb_unstable` cfg for it.

use std::path::Path;

use anyhow::{Context, Result};
use serde::de::DeserializeOwned;
use serde::Serialize;
use surrealdb::engine::local::{Db, Mem};
#[cfg(feature = "surrealkv")]
use surrealdb::engine::local::SurrealKV;
use surrealdb::Surreal;

const NS: &str = "indrajala";
const DB: &str = "main";

/// An embedded SurrealDB instance scoped to the `indrajala/main` namespace.
#[derive(Clone)]
pub struct SurrealStore {
    db: Surreal<Db>,
}

impl SurrealStore {
    /// Ephemeral in-memory store — for tests and short-lived caches.
    pub async fn in_memory() -> Result<Self> {
        let db = Surreal::new::<Mem>(())
            .await
            .context("surreal: in-memory engine init")?;
        Self::finish(db).await
    }

    /// Persistent on-disk store backed by SurrealKV at `path`.
    #[cfg(feature = "surrealkv")]
    pub async fn persistent(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().to_string_lossy().into_owned();
        let db = Surreal::new::<SurrealKV>(path)
            .await
            .context("surreal: on-disk engine init")?;
        Self::finish(db).await
    }

    /// Persistent SurrealKV is unstable in SurrealDB 1.5, so default builds
    /// fail fast with a clear message instead of pulling unstable cfgs into
    /// every release build.
    #[cfg(not(feature = "surrealkv"))]
    pub async fn persistent(path: impl AsRef<Path>) -> Result<Self> {
        let path = path.as_ref().display().to_string();
        anyhow::bail!(
            "surreal persistent store at {path} requires the indrajala-storage `surrealkv` feature and SurrealDB's `surrealdb_unstable` cfg"
        );
    }

    async fn finish(db: Surreal<Db>) -> Result<Self> {
        db.use_ns(NS)
            .use_db(DB)
            .await
            .context("surreal: namespace/database select")?;
        Ok(Self { db })
    }

    /// Borrow the raw handle for advanced / graph / vector queries.
    pub fn handle(&self) -> &Surreal<Db> {
        &self.db
    }

    /// True if the embedded database is responsive.
    pub async fn health(&self) -> bool {
        self.db.health().await.is_ok()
    }

    /// Create or replace the record at `table:id`.
    pub async fn put<T>(&self, table: &str, id: &str, value: T) -> Result<()>
    where
        T: Serialize + DeserializeOwned + Send + Sync + 'static,
    {
        // `UPDATE` in SurrealDB upserts a specific record id.
        let _: Option<T> = self
            .db
            .update((table.to_string(), id.to_string()))
            .content(value)
            .await
            .with_context(|| format!("surreal: put {table}:{id}"))?;
        Ok(())
    }

    /// Fetch the record at `table:id`, if present.
    pub async fn get<T>(&self, table: &str, id: &str) -> Result<Option<T>>
    where
        T: DeserializeOwned + Send + Sync + 'static,
    {
        self.db
            .select((table.to_string(), id.to_string()))
            .await
            .with_context(|| format!("surreal: get {table}:{id}"))
    }

    /// List every record in `table`.
    pub async fn list<T>(&self, table: &str) -> Result<Vec<T>>
    where
        T: DeserializeOwned + Send + Sync + 'static,
    {
        self.db
            .select(table.to_string())
            .await
            .with_context(|| format!("surreal: list {table}"))
    }

    /// Delete the record at `table:id`.
    pub async fn delete(&self, table: &str, id: &str) -> Result<()> {
        let _: Option<serde_json::Value> = self
            .db
            .delete((table.to_string(), id.to_string()))
            .await
            .with_context(|| format!("surreal: delete {table}:{id}"))?;
        Ok(())
    }

    /// Number of records currently in `table`.
    pub async fn count(&self, table: &str) -> Result<usize> {
        Ok(self.list::<serde_json::Value>(table).await?.len())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::Deserialize;

    #[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
    struct Note {
        title: String,
        weight: u32,
    }

    #[tokio::test]
    async fn in_memory_store_is_healthy() {
        let store = SurrealStore::in_memory().await.unwrap();
        assert!(store.health().await);
    }

    #[tokio::test]
    async fn put_get_list_delete_round_trip() {
        let store = SurrealStore::in_memory().await.unwrap();
        let note = Note {
            title: "hld".into(),
            weight: 7,
        };

        store.put("notes", "n1", note.clone()).await.unwrap();
        let fetched: Option<Note> = store.get("notes", "n1").await.unwrap();
        assert_eq!(fetched, Some(note.clone()));

        store
            .put(
                "notes",
                "n2",
                Note {
                    title: "audit".into(),
                    weight: 3,
                },
            )
            .await
            .unwrap();
        assert_eq!(store.count("notes").await.unwrap(), 2);

        store.delete("notes", "n1").await.unwrap();
        assert_eq!(store.count("notes").await.unwrap(), 1);
        let gone: Option<Note> = store.get("notes", "n1").await.unwrap();
        assert!(gone.is_none());
    }

    #[tokio::test]
    async fn put_replaces_existing_record() {
        let store = SurrealStore::in_memory().await.unwrap();
        store
            .put(
                "notes",
                "n1",
                Note {
                    title: "v1".into(),
                    weight: 1,
                },
            )
            .await
            .unwrap();
        store
            .put(
                "notes",
                "n1",
                Note {
                    title: "v2".into(),
                    weight: 2,
                },
            )
            .await
            .unwrap();
        let fetched: Option<Note> = store.get("notes", "n1").await.unwrap();
        assert_eq!(fetched.map(|n| n.title), Some("v2".to_string()));
        assert_eq!(store.count("notes").await.unwrap(), 1);
    }

    #[tokio::test]
    async fn missing_record_is_none() {
        let store = SurrealStore::in_memory().await.unwrap();
        let missing: Option<Note> = store.get("notes", "absent").await.unwrap();
        assert!(missing.is_none());
    }
}
