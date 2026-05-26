// crates/core/src/idempotency.rs — INDRAJĀLA
//! Idempotency primitives.
//!
//! An [`IdempotencyKey`] is the SHA-256 of `command || node_id || floor(ts/bucket)`.
//! The bucket size defines a deduplication window — within the window the same
//! `(command, node_id)` pair maps to the same key and a cached result can be
//! returned without re-executing.
//!
//! Lookup and insertion are O(1) average against the underlying [`DashMap`].

use std::sync::Arc;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use chrono::{DateTime, Utc};
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// Five-minute deduplication window (default).
pub const DEFAULT_BUCKET_SECS: u64 = 300;

/// Fixed-width key — 32 bytes of SHA-256.
#[derive(Clone, Eq, PartialEq, Hash, Debug, Serialize, Deserialize)]
pub struct IdempotencyKey(pub [u8; 32]);

impl IdempotencyKey {
    /// Compute key for `(command, node_id, now)` using `bucket_secs`.
    ///
    /// Time complexity: O(|command| + |node_id|). Allocates only the SHA-256
    /// state — no intermediate strings.
    pub fn compute(command: &str, node_id: &str, bucket_secs: u64) -> Self {
        Self::compute_at(command, node_id, bucket_secs, now_unix())
    }

    /// Deterministic variant for tests / replay.
    pub fn compute_at(command: &str, node_id: &str, bucket_secs: u64, unix_ts: u64) -> Self {
        let bucket = unix_ts.checked_div(bucket_secs).unwrap_or(unix_ts);
        let mut hasher = Sha256::new();
        hasher.update(command.as_bytes());
        hasher.update([0u8]);
        hasher.update(node_id.as_bytes());
        hasher.update([0u8]);
        hasher.update(bucket.to_be_bytes());
        let digest = hasher.finalize();
        let mut out = [0u8; 32];
        out.copy_from_slice(&digest);
        Self(out)
    }

    pub fn as_hex(&self) -> String {
        hex::encode(self.0)
    }
}

/// A cached command result with TTL metadata.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CachedResult {
    pub stdout: String,
    pub stderr: String,
    pub exit_code: i32,
    pub duration_ms: u64,
    pub stored_at: DateTime<Utc>,
    pub ttl_secs: u64,
}

impl CachedResult {
    pub fn is_expired(&self) -> bool {
        let now = Utc::now();
        (now - self.stored_at).num_seconds().max(0) as u64 >= self.ttl_secs
    }
}

/// In-memory idempotency store. Thread-safe; lock-free reads via DashMap.
///
/// Wire to durable storage by snapshotting on demand — this is an LRU-style
/// fast path, not the system of record. Lookups are O(1) average.
pub struct IdempotencyStore {
    entries: DashMap<IdempotencyKey, CachedResult>,
    bucket_secs: u64,
}

impl IdempotencyStore {
    pub fn new(bucket_secs: u64) -> Self {
        Self {
            entries: DashMap::new(),
            bucket_secs,
        }
    }

    pub fn bucket_secs(&self) -> u64 {
        self.bucket_secs
    }

    /// Returns the cached result if present and not expired; otherwise `None`.
    pub fn check(&self, key: &IdempotencyKey) -> Option<CachedResult> {
        let entry = self.entries.get(key)?;
        if entry.is_expired() {
            drop(entry);
            self.entries.remove(key);
            None
        } else {
            Some(entry.clone())
        }
    }

    pub fn store(&self, key: IdempotencyKey, mut result: CachedResult, ttl: Duration) {
        result.stored_at = Utc::now();
        result.ttl_secs = ttl.as_secs();
        self.entries.insert(key, result);
    }

    /// Evict every expired entry. Caller may run on a timer. O(n).
    pub fn sweep(&self) -> usize {
        let now = Utc::now();
        let mut removed = 0usize;
        self.entries.retain(|_, v| {
            let alive = (now - v.stored_at).num_seconds().max(0) as u64 <= v.ttl_secs;
            if !alive {
                removed += 1;
            }
            alive
        });
        removed
    }

    pub fn len(&self) -> usize {
        self.entries.len()
    }

    pub fn is_empty(&self) -> bool {
        self.entries.is_empty()
    }
}

impl Default for IdempotencyStore {
    fn default() -> Self {
        Self::new(DEFAULT_BUCKET_SECS)
    }
}

/// Shared handle.
pub type SharedIdempotencyStore = Arc<IdempotencyStore>;

fn now_unix() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Coarse AI execution mode selected at startup.
#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AiMode {
    Local,
    Cloud,
    Hybrid,
}

impl AiMode {
    pub fn from_env() -> Self {
        match std::env::var("INDRAJALA_AI_MODE")
            .unwrap_or_else(|_| "local".to_string())
            .to_ascii_lowercase()
            .as_str()
        {
            "cloud" => Self::Cloud,
            "hybrid" => Self::Hybrid,
            _ => Self::Local,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_inputs_same_key_within_window() {
        let a = IdempotencyKey::compute_at("uname -r", "node-1", 300, 1_700_000_000);
        let b = IdempotencyKey::compute_at("uname -r", "node-1", 300, 1_700_000_010);
        assert_eq!(a, b);
    }

    #[test]
    fn different_window_different_key() {
        let a = IdempotencyKey::compute_at("uname -r", "node-1", 300, 1_700_000_000);
        let b = IdempotencyKey::compute_at("uname -r", "node-1", 300, 1_700_000_400);
        assert_ne!(a, b);
    }

    #[test]
    fn store_check_roundtrip() {
        let store = IdempotencyStore::new(300);
        let key = IdempotencyKey::compute("ls", "node-x", 300);
        let res = CachedResult {
            stdout: "file".into(),
            stderr: String::new(),
            exit_code: 0,
            duration_ms: 4,
            stored_at: Utc::now(),
            ttl_secs: 60,
        };
        store.store(key.clone(), res, Duration::from_secs(60));
        assert!(store.check(&key).is_some());
    }
}
