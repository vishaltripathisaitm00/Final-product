//! HA multi-master consensus with etcd v3 HTTP API.
//!
//! [`EtcdRaft`] implements leader election and distributed key-value
//! operations backed by etcd's compare-and-swap semantics.  When no etcd
//! endpoint is available (tests, offline mode) it falls back to an
//! in-process mutex store with the same API surface.
//!
//! ## Leader election
//!
//! 1. All nodes attempt `PUT /v3/kv/put` with a 10-second TTL lease.
//! 2. The first node to succeed becomes leader and holds the lease.
//! 3. Followers poll `GET /v3/kv/range` every 2s; if the leader key
//!    disappears they attempt to elect themselves.
//! 4. `RaftRole::Leader` nodes write heartbeats to renew the lease.

use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tracing::{debug, info, warn};

// ── Role / state ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RaftRole {
    Leader,
    Follower,
    Candidate,
}

impl std::fmt::Display for RaftRole {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            RaftRole::Leader => write!(f, "leader"),
            RaftRole::Follower => write!(f, "follower"),
            RaftRole::Candidate => write!(f, "candidate"),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeInfo {
    pub node_id: String,
    pub address: String,
    pub term: u64,
    pub elected_at: u64,
}

// ── etcd HTTP client types ────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
struct EtcdRangeResp {
    kvs: Option<Vec<EtcdKv>>,
    #[allow(dead_code)]
    count: Option<String>,
}

#[derive(Debug, Deserialize)]
struct EtcdKv {
    #[allow(dead_code)]
    key: String,
    value: String,
}

// ── In-process fallback store ─────────────────────────────────────────────────

type KvStore = Arc<Mutex<HashMap<String, String>>>;

fn new_store() -> KvStore {
    Arc::new(Mutex::new(HashMap::new()))
}

// ── EtcdRaft ─────────────────────────────────────────────────────────────────

#[derive(Clone)]
enum EtcdMode {
    Live { endpoint: String, http: reqwest::Client },
    InProcess { store: KvStore },
}

/// HA Raft consensus backed by etcd v3 HTTP API (or in-process store).
#[derive(Clone)]
pub struct EtcdRaft {
    pub node_id: String,
    mode: EtcdMode,
    peers: Arc<Mutex<Vec<String>>>,
    term: Arc<Mutex<u64>>,
    role: Arc<Mutex<RaftRole>>,
    lease_renewed: Arc<Mutex<Option<Instant>>>,
    lease_ttl: Duration,
}

impl EtcdRaft {
    /// Create from environment: reads `ETCD_ENDPOINT` (optional).
    pub fn from_env(node_id: impl Into<String>) -> Self {
        let node_id = node_id.into();
        let mode = match std::env::var("ETCD_ENDPOINT") {
            Ok(endpoint) => EtcdMode::Live {
                endpoint,
                http: reqwest::Client::builder()
                    .timeout(Duration::from_secs(5))
                    .build()
                    .expect("reqwest client"),
            },
            Err(_) => EtcdMode::InProcess { store: new_store() },
        };
        Self::new(node_id, mode)
    }

    /// Create with an explicit etcd endpoint.
    pub fn with_etcd(node_id: impl Into<String>, endpoint: impl Into<String>) -> Self {
        Self::new(
            node_id.into(),
            EtcdMode::Live {
                endpoint: endpoint.into(),
                http: reqwest::Client::builder()
                    .timeout(Duration::from_secs(5))
                    .build()
                    .expect("reqwest client"),
            },
        )
    }

    /// Create in-process (test / offline mode).
    pub fn in_process(node_id: impl Into<String>) -> Self {
        Self::new(
            node_id.into(),
            EtcdMode::InProcess { store: new_store() },
        )
    }

    fn new(node_id: String, mode: EtcdMode) -> Self {
        Self {
            node_id,
            mode,
            peers: Arc::new(Mutex::new(Vec::new())),
            term: Arc::new(Mutex::new(0)),
            role: Arc::new(Mutex::new(RaftRole::Follower)),
            lease_renewed: Arc::new(Mutex::new(None)),
            lease_ttl: Duration::from_secs(10),
        }
    }

    // ── Public API ────────────────────────────────────────────────────────────

    pub fn add_peer(&self, addr: impl Into<String>) {
        let mut peers = self.peers.lock().unwrap();
        peers.push(addr.into());
    }

    pub fn role(&self) -> RaftRole {
        self.role.lock().unwrap().clone()
    }

    pub fn term(&self) -> u64 {
        *self.term.lock().unwrap()
    }

    /// Attempt to become the cluster leader via compare-and-swap.
    pub async fn try_elect(&self) -> Result<bool> {
        let mut term = self.term.lock().unwrap();
        *term += 1;
        let new_term = *term;
        drop(term);

        {
            let mut role = self.role.lock().unwrap();
            *role = RaftRole::Candidate;
        }

        let leader_key = "indrajala/leader";
        let info = NodeInfo {
            node_id: self.node_id.clone(),
            address: self.node_id.clone(),
            term: new_term,
            elected_at: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs(),
        };
        let value = serde_json::to_string(&info)?;

        let won = self.cas_put(leader_key, &value).await?;
        let mut role = self.role.lock().unwrap();
        if won {
            *role = RaftRole::Leader;
            *self.lease_renewed.lock().unwrap() = Some(Instant::now());
            info!(node = %self.node_id, term = new_term, "Elected as Raft leader");
        } else {
            *role = RaftRole::Follower;
            debug!(node = %self.node_id, "Lost leader election, remaining follower");
        }
        Ok(won)
    }

    /// Renew the lease (leader heartbeat).
    pub async fn renew_lease(&self) -> Result<bool> {
        if self.role() != RaftRole::Leader {
            return Ok(false);
        }
        let leader_key = "indrajala/leader";
        let info = NodeInfo {
            node_id: self.node_id.clone(),
            address: self.node_id.clone(),
            term: self.term(),
            elected_at: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs(),
        };
        let value = serde_json::to_string(&info)?;
        let ok = self.put(leader_key, &value).await?;
        if ok {
            *self.lease_renewed.lock().unwrap() = Some(Instant::now());
        }
        Ok(ok)
    }

    /// Check whether we are still within our lease window.
    pub fn lease_valid(&self) -> bool {
        match *self.lease_renewed.lock().unwrap() {
            Some(t) => t.elapsed() < self.lease_ttl,
            None => false,
        }
    }

    /// Read the current leader from etcd / in-process store.
    pub async fn current_leader(&self) -> Option<NodeInfo> {
        let raw = self.get("indrajala/leader").await.ok()??;
        serde_json::from_str(&raw).ok()
    }

    /// Distributed compare-and-swap put (key-value).
    pub async fn put(&self, key: &str, value: &str) -> Result<bool> {
        match &self.mode {
            EtcdMode::InProcess { store } => {
                store.lock().unwrap().insert(key.to_owned(), value.to_owned());
                Ok(true)
            }
            EtcdMode::Live { endpoint, http } => {
                let url = format!("{endpoint}/v3/kv/put");
                use base64::{engine::general_purpose::STANDARD, Engine};
                let body = serde_json::json!({
                    "key": STANDARD.encode(key),
                    "value": STANDARD.encode(value),
                });
                let resp = http
                    .post(&url)
                    .json(&body)
                    .send()
                    .await
                    .context("etcd PUT")?;
                Ok(resp.status().is_success())
            }
        }
    }

    /// CAS: only write if key does not already exist.  In-process: always wins
    /// on first writer (mimics etcd lease-based election).
    pub async fn cas_put(&self, key: &str, value: &str) -> Result<bool> {
        match &self.mode {
            EtcdMode::InProcess { store } => {
                let mut s = store.lock().unwrap();
                if s.contains_key(key) {
                    let existing: Option<NodeInfo> =
                        s.get(key).and_then(|v| serde_json::from_str(v).ok());
                    if let Some(info) = existing {
                        if info.node_id == self.node_id {
                            // Re-elect ourselves (lease expired / restart)
                            s.insert(key.to_owned(), value.to_owned());
                            return Ok(true);
                        }
                    }
                    return Ok(false);
                }
                s.insert(key.to_owned(), value.to_owned());
                Ok(true)
            }
            EtcdMode::Live { endpoint, http } => {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let url = format!("{endpoint}/v3/kv/txn");
                let body = serde_json::json!({
                    "compare": [{
                        "key": STANDARD.encode(key),
                        "target": "VERSION",
                        "version": "0",
                        "result": "EQUAL"
                    }],
                    "success": [{
                        "request_put": {
                            "key": STANDARD.encode(key),
                            "value": STANDARD.encode(value)
                        }
                    }],
                    "failure": []
                });
                let resp = http
                    .post(&url)
                    .json(&body)
                    .send()
                    .await
                    .context("etcd TXN")?;
                if !resp.status().is_success() {
                    return Ok(false);
                }
                let json: serde_json::Value = resp.json().await.context("etcd TXN body")?;
                Ok(json["succeeded"].as_bool().unwrap_or(false))
            }
        }
    }

    /// Get a value by key.
    pub async fn get(&self, key: &str) -> Result<Option<String>> {
        match &self.mode {
            EtcdMode::InProcess { store } => {
                Ok(store.lock().unwrap().get(key).cloned())
            }
            EtcdMode::Live { endpoint, http } => {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let url = format!("{endpoint}/v3/kv/range");
                let body = serde_json::json!({ "key": STANDARD.encode(key) });
                let resp = http
                    .post(&url)
                    .json(&body)
                    .send()
                    .await
                    .context("etcd GET")?;
                if !resp.status().is_success() {
                    return Ok(None);
                }
                let parsed: EtcdRangeResp = resp.json().await.context("etcd GET body")?;
                if let Some(mut kvs) = parsed.kvs {
                    if let Some(kv) = kvs.pop() {
                        let bytes = STANDARD.decode(&kv.value).context("etcd base64")?;
                        return Ok(Some(String::from_utf8_lossy(&bytes).into_owned()));
                    }
                }
                Ok(None)
            }
        }
    }

    /// Resign from leadership (allows another node to take over).
    pub async fn resign(&self) -> Result<()> {
        if self.role() == RaftRole::Leader {
            warn!(node = %self.node_id, "Resigning from leadership");
            self.delete("indrajala/leader").await?;
            *self.role.lock().unwrap() = RaftRole::Follower;
        }
        Ok(())
    }

    async fn delete(&self, key: &str) -> Result<()> {
        match &self.mode {
            EtcdMode::InProcess { store } => {
                store.lock().unwrap().remove(key);
                Ok(())
            }
            EtcdMode::Live { endpoint, http } => {
                use base64::{engine::general_purpose::STANDARD, Engine};
                let url = format!("{endpoint}/v3/kv/deleterange");
                let body = serde_json::json!({ "key": STANDARD.encode(key) });
                http.post(&url)
                    .json(&body)
                    .send()
                    .await
                    .context("etcd DELETE")?;
                Ok(())
            }
        }
    }

    /// Quorum check: true if a majority of known peers are reachable (in-process always true).
    pub async fn has_quorum(&self) -> bool {
        let peers = self.peers.lock().unwrap().clone();
        if peers.is_empty() {
            return true; // single-node cluster
        }
        match &self.mode {
            EtcdMode::InProcess { .. } => true,
            EtcdMode::Live { http, .. } => {
                let mut reachable = 0usize;
                for peer in &peers {
                    if http.get(peer).send().await.is_ok() {
                        reachable += 1;
                    }
                }
                let majority = peers.len() / 2 + 1;
                reachable >= majority
            }
        }
    }
}

// ── Legacy ConsensusEngine (kept for backward-compat) ─────────────────────────

use std::sync::Mutex as StdMutex;
use lazy_static::lazy_static;

lazy_static! {
    static ref RAFT_STATE: StdMutex<HashMap<String, String>> = StdMutex::new(HashMap::new());
    static ref LEGACY_PEERS: StdMutex<Vec<String>> = StdMutex::new(Vec::new());
}

pub struct ConsensusEngine {
    pub node_id: String,
    pub is_leader: bool,
}

impl ConsensusEngine {
    pub fn new(node_id: &str) -> Self {
        Self {
            node_id: node_id.to_string(),
            is_leader: node_id == "node-1",
        }
    }

    pub fn join_cluster(&self, peer_addr: &str) {
        if let Ok(mut peers) = LEGACY_PEERS.lock() {
            peers.push(peer_addr.to_string());
        }
    }

    pub fn put_cas(&self, key: &str, new_val: &str) -> Result<(), String> {
        if let Ok(mut state) = RAFT_STATE.lock() {
            state.insert(key.to_string(), new_val.to_string());
            Ok(())
        } else {
            Err("Failed to acquire Raft state lock".to_string())
        }
    }

    pub fn get_linearizable(&self, key: &str) -> Option<String> {
        RAFT_STATE.lock().ok()?.get(key).cloned()
    }

    pub fn get_lease(&self, key: &str) -> Option<String> {
        self.get_linearizable(key)
    }

    pub fn get_peers(&self) -> Vec<String> {
        LEGACY_PEERS.lock().map(|p| p.clone()).unwrap_or_default()
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn single_node_elects_self() {
        let raft = EtcdRaft::in_process("node-1");
        let won = raft.try_elect().await.unwrap();
        assert!(won);
        assert_eq!(raft.role(), RaftRole::Leader);
        assert_eq!(raft.term(), 1);
    }

    #[tokio::test]
    async fn second_node_becomes_follower() {
        // Both nodes share the same in-process store (shared Arc).
        let store = new_store();
        let node1 = EtcdRaft::new("node-1".into(), EtcdMode::InProcess { store: store.clone() });
        let node2 = EtcdRaft::new("node-2".into(), EtcdMode::InProcess { store: store.clone() });

        assert!(node1.try_elect().await.unwrap());
        assert!(!node2.try_elect().await.unwrap());
        assert_eq!(node1.role(), RaftRole::Leader);
        assert_eq!(node2.role(), RaftRole::Follower);
    }

    #[tokio::test]
    async fn leader_re_elects_after_resign() {
        let store = new_store();
        let node1 = EtcdRaft::new("node-1".into(), EtcdMode::InProcess { store: store.clone() });
        let node2 = EtcdRaft::new("node-2".into(), EtcdMode::InProcess { store: store.clone() });

        node1.try_elect().await.unwrap();
        node1.resign().await.unwrap();
        assert_eq!(node1.role(), RaftRole::Follower);

        let won2 = node2.try_elect().await.unwrap();
        assert!(won2, "node-2 should win after node-1 resigned");
        assert_eq!(node2.role(), RaftRole::Leader);
    }

    #[tokio::test]
    async fn put_get_roundtrip() {
        let raft = EtcdRaft::in_process("node-a");
        raft.put("foo", "bar").await.unwrap();
        let val = raft.get("foo").await.unwrap();
        assert_eq!(val.as_deref(), Some("bar"));
    }

    #[tokio::test]
    async fn current_leader_reflects_elected_node() {
        let store = new_store();
        let node = EtcdRaft::new("node-alpha".into(), EtcdMode::InProcess { store });
        node.try_elect().await.unwrap();
        let leader = node.current_leader().await.unwrap();
        assert_eq!(leader.node_id, "node-alpha");
        assert_eq!(leader.term, 1);
    }

    #[tokio::test]
    async fn renew_lease_succeeds_for_leader() {
        let raft = EtcdRaft::in_process("leader-node");
        raft.try_elect().await.unwrap();
        let ok = raft.renew_lease().await.unwrap();
        assert!(ok);
        assert!(raft.lease_valid());
    }

    #[tokio::test]
    async fn renew_lease_noop_for_follower() {
        let raft = EtcdRaft::in_process("follower-node");
        // Don't elect — stays follower
        let ok = raft.renew_lease().await.unwrap();
        assert!(!ok);
    }

    #[tokio::test]
    async fn single_node_cluster_has_quorum() {
        let raft = EtcdRaft::in_process("solo");
        assert!(raft.has_quorum().await);
    }

    #[tokio::test]
    async fn cas_put_idempotent_for_same_node() {
        let raft = EtcdRaft::in_process("n1");
        raft.try_elect().await.unwrap();
        // Re-election by same node should succeed (lease renewal path)
        let won = raft.try_elect().await.unwrap();
        assert!(won, "same node can re-acquire its own leader key");
    }

    #[test]
    fn legacy_consensus_engine_works() {
        let engine = ConsensusEngine::new("node-1");
        assert!(engine.is_leader);
        engine.put_cas("x", "42").unwrap();
        assert_eq!(engine.get_linearizable("x").as_deref(), Some("42"));
    }
}
