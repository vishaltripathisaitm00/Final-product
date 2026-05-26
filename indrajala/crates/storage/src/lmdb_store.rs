use anyhow::{Context, Result};
use heed::types::{Bytes, Str};
use heed::{Database, Env, EnvOpenOptions};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Arc;
use tracing::{debug, info};

const DB_PATTERNS: &str = "patterns";
const DB_METRICS: &str = "metrics";
const DB_SNAPSHOTS: &str = "snapshots";
const DB_KNOWLEDGE: &str = "knowledge";
const DB_PREDICTIONS: &str = "predictions";

pub struct LmdbStore {
    env: Arc<Env>,
    patterns: Database<Str, Bytes>,
    metrics: Database<Str, Bytes>,
    snapshots: Database<Str, Bytes>,
    knowledge: Database<Str, Bytes>,
    predictions: Database<Str, Bytes>,
}

impl LmdbStore {
    pub fn open(path: &Path, max_size_mb: usize) -> Result<Self> {
        std::fs::create_dir_all(path)?;
        let max_size = max_size_mb * 1024 * 1024;

        let env = unsafe {
            EnvOpenOptions::new()
                .map_size(max_size)
                .max_dbs(16)
                .open(path)
                .with_context(|| format!("Failed to open LMDB at {}", path.display()))?
        };
        let env = Arc::new(env);

        let mut wtxn = env.write_txn()?;
        let patterns = env.create_database(&mut wtxn, Some(DB_PATTERNS))?;
        let metrics = env.create_database(&mut wtxn, Some(DB_METRICS))?;
        let snapshots = env.create_database(&mut wtxn, Some(DB_SNAPSHOTS))?;
        let knowledge = env.create_database(&mut wtxn, Some(DB_KNOWLEDGE))?;
        let predictions = env.create_database(&mut wtxn, Some(DB_PREDICTIONS))?;
        wtxn.commit()?;

        info!("LMDB opened at {}", path.display());
        Ok(Self {
            env,
            patterns,
            metrics,
            snapshots,
            knowledge,
            predictions,
        })
    }

    fn serialize<T: Serialize>(val: &T) -> Result<Vec<u8>> {
        Ok(serde_json::to_vec(val)?)
    }

    fn deserialize<T: for<'de> Deserialize<'de>>(bytes: &[u8]) -> Result<T> {
        Ok(serde_json::from_slice(bytes)?)
    }

    pub fn put_pattern<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let mut wtxn = self.env.write_txn()?;
        let bytes = Self::serialize(value)?;
        self.patterns.put(&mut wtxn, key, &bytes)?;
        wtxn.commit()?;
        debug!("Pattern stored: {key}");
        Ok(())
    }

    pub fn get_pattern<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Result<Option<T>> {
        let rtxn = self.env.read_txn()?;
        match self.patterns.get(&rtxn, key)? {
            Some(bytes) => Ok(Some(Self::deserialize(bytes)?)),
            None => Ok(None),
        }
    }

    pub fn put_metric<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let mut wtxn = self.env.write_txn()?;
        let bytes = Self::serialize(value)?;
        self.metrics.put(&mut wtxn, key, &bytes)?;
        wtxn.commit()?;
        Ok(())
    }

    pub fn get_metric<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Result<Option<T>> {
        let rtxn = self.env.read_txn()?;
        match self.metrics.get(&rtxn, key)? {
            Some(bytes) => Ok(Some(Self::deserialize(bytes)?)),
            None => Ok(None),
        }
    }

    pub fn put_snapshot<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let mut wtxn = self.env.write_txn()?;
        let bytes = Self::serialize(value)?;
        self.snapshots.put(&mut wtxn, key, &bytes)?;
        wtxn.commit()?;
        Ok(())
    }

    pub fn get_snapshot<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Result<Option<T>> {
        let rtxn = self.env.read_txn()?;
        match self.snapshots.get(&rtxn, key)? {
            Some(bytes) => Ok(Some(Self::deserialize(bytes)?)),
            None => Ok(None),
        }
    }

    pub fn put_knowledge(&self, key: &str, value: &str) -> Result<()> {
        let mut wtxn = self.env.write_txn()?;
        self.knowledge.put(&mut wtxn, key, value.as_bytes())?;
        wtxn.commit()?;
        Ok(())
    }

    pub fn get_knowledge(&self, key: &str) -> Result<Option<String>> {
        let rtxn = self.env.read_txn()?;
        match self.knowledge.get(&rtxn, key)? {
            Some(bytes) => Ok(Some(String::from_utf8_lossy(bytes).to_string())),
            None => Ok(None),
        }
    }

    pub fn put_prediction<T: Serialize>(&self, key: &str, value: &T) -> Result<()> {
        let mut wtxn = self.env.write_txn()?;
        let bytes = Self::serialize(value)?;
        self.predictions.put(&mut wtxn, key, &bytes)?;
        wtxn.commit()?;
        Ok(())
    }

    pub fn get_prediction<T: for<'de> Deserialize<'de>>(&self, key: &str) -> Result<Option<T>> {
        let rtxn = self.env.read_txn()?;
        match self.predictions.get(&rtxn, key)? {
            Some(bytes) => Ok(Some(Self::deserialize(bytes)?)),
            None => Ok(None),
        }
    }

    pub fn env(&self) -> Arc<Env> {
        self.env.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde::{Deserialize, Serialize};

    fn temp_store() -> (LmdbStore, tempfile::TempDir) {
        let dir = tempfile::tempdir().expect("create temp dir");
        let store = LmdbStore::open(dir.path(), 16).expect("open lmdb");
        (store, dir)
    }

    #[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
    struct TestPayload {
        name: String,
        value: f64,
    }

    // ── serialize / deserialize round-trips ────────────────────────────────

    #[test]
    fn serialize_deserialize_round_trips() {
        let payload = TestPayload {
            name: "latency_p99".to_string(),
            value: 123.456,
        };
        let bytes = LmdbStore::serialize(&payload).unwrap();
        let back: TestPayload = LmdbStore::deserialize(&bytes).unwrap();
        assert_eq!(back, payload);
    }

    #[test]
    fn deserialize_invalid_bytes_returns_error() {
        let bad: &[u8] = b"not valid json{{{";
        let result: Result<TestPayload> = LmdbStore::deserialize(bad);
        assert!(result.is_err());
    }

    // ── pattern operations ──────────────────────────────────────────────────

    #[test]
    fn put_and_get_pattern() {
        let (store, _dir) = temp_store();
        let payload = TestPayload {
            name: "pattern_a".to_string(),
            value: 1.0,
        };
        store.put_pattern("p:key1", &payload).unwrap();
        let retrieved: Option<TestPayload> = store.get_pattern("p:key1").unwrap();
        assert_eq!(retrieved, Some(payload));
    }

    #[test]
    fn get_pattern_missing_key_returns_none() {
        let (store, _dir) = temp_store();
        let result: Option<TestPayload> = store.get_pattern("nonexistent").unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn put_pattern_overwrites_existing() {
        let (store, _dir) = temp_store();
        let v1 = TestPayload {
            name: "v1".to_string(),
            value: 1.0,
        };
        let v2 = TestPayload {
            name: "v2".to_string(),
            value: 2.0,
        };
        store.put_pattern("dup", &v1).unwrap();
        store.put_pattern("dup", &v2).unwrap();
        let retrieved: Option<TestPayload> = store.get_pattern("dup").unwrap();
        assert_eq!(retrieved, Some(v2));
    }

    // ── metric operations ───────────────────────────────────────────────────

    #[test]
    fn put_and_get_metric() {
        let (store, _dir) = temp_store();
        let payload = serde_json::json!({"cpu": 72.5, "host": "node-01"});
        store.put_metric("metrics:node-01", &payload).unwrap();
        let retrieved: Option<serde_json::Value> = store.get_metric("metrics:node-01").unwrap();
        assert!(retrieved.is_some());
        assert!((retrieved.unwrap()["cpu"].as_f64().unwrap() - 72.5).abs() < 1e-9);
    }

    #[test]
    fn get_metric_missing_returns_none() {
        let (store, _dir) = temp_store();
        let result: Option<serde_json::Value> = store.get_metric("ghost").unwrap();
        assert!(result.is_none());
    }

    // ── snapshot operations ─────────────────────────────────────────────────

    #[test]
    fn put_and_get_snapshot() {
        let (store, _dir) = temp_store();
        let snap = serde_json::json!({"revision": 42, "status": "completed"});
        store.put_snapshot("snap:2024", &snap).unwrap();
        let retrieved: Option<serde_json::Value> = store.get_snapshot("snap:2024").unwrap();
        assert_eq!(retrieved.unwrap()["revision"], 42);
    }

    #[test]
    fn get_snapshot_missing_returns_none() {
        let (store, _dir) = temp_store();
        let result: Option<serde_json::Value> = store.get_snapshot("missing").unwrap();
        assert!(result.is_none());
    }

    // ── knowledge operations ────────────────────────────────────────────────

    #[test]
    fn put_and_get_knowledge() {
        let (store, _dir) = temp_store();
        store
            .put_knowledge("fact:001", "Kubernetes is a container orchestrator")
            .unwrap();
        let val = store.get_knowledge("fact:001").unwrap();
        assert_eq!(
            val.as_deref(),
            Some("Kubernetes is a container orchestrator")
        );
    }

    #[test]
    fn get_knowledge_missing_returns_none() {
        let (store, _dir) = temp_store();
        assert!(store.get_knowledge("unknown").unwrap().is_none());
    }

    #[test]
    fn knowledge_overwrites_previous_value() {
        let (store, _dir) = temp_store();
        store.put_knowledge("k", "first").unwrap();
        store.put_knowledge("k", "second").unwrap();
        assert_eq!(store.get_knowledge("k").unwrap().as_deref(), Some("second"));
    }

    // ── prediction operations ───────────────────────────────────────────────

    #[test]
    fn put_and_get_prediction() {
        let (store, _dir) = temp_store();
        let pred = serde_json::json!({"confidence": 0.93, "label": "oom_risk"});
        store.put_prediction("pred:node-02", &pred).unwrap();
        let retrieved: Option<serde_json::Value> = store.get_prediction("pred:node-02").unwrap();
        assert!((retrieved.unwrap()["confidence"].as_f64().unwrap() - 0.93).abs() < 1e-9);
    }

    #[test]
    fn get_prediction_missing_returns_none() {
        let (store, _dir) = temp_store();
        let result: Option<serde_json::Value> = store.get_prediction("ghost").unwrap();
        assert!(result.is_none());
    }

    // ── env() accessor ──────────────────────────────────────────────────────

    #[test]
    fn env_accessor_returns_cloned_arc() {
        let (store, _dir) = temp_store();
        let env1 = store.env();
        let env2 = store.env();
        // Both should be valid Arcs pointing to the same environment.
        assert!(Arc::ptr_eq(&env1, &env2));
    }

    // ── different namespaces don't interfere ────────────────────────────────

    #[test]
    fn different_db_namespaces_do_not_interfere() {
        let (store, _dir) = temp_store();
        let p = TestPayload {
            name: "x".to_string(),
            value: 99.0,
        };
        // Write to pattern namespace.
        store.put_pattern("shared-key", &p).unwrap();
        // Metric namespace should not see it.
        let metric_result: Option<TestPayload> = store.get_metric("shared-key").unwrap();
        assert!(metric_result.is_none());
    }

    // ── open creates directory if it doesn't exist ──────────────────────────

    #[test]
    fn open_creates_missing_directory() {
        let dir = tempfile::tempdir().unwrap();
        let nested = dir.path().join("a").join("b").join("lmdb");
        // Path does not exist yet; open should create it.
        let store = LmdbStore::open(&nested, 8);
        assert!(store.is_ok());
    }
}
