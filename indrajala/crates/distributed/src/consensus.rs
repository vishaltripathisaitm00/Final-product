use std::collections::HashMap;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref RAFT_STATE: Mutex<HashMap<String, String>> = Mutex::new(HashMap::new());
    static ref PEERS: Mutex<Vec<String>> = Mutex::new(Vec::new());
}

pub struct ConsensusEngine {
    pub node_id: String,
    pub is_leader: bool,
}

impl ConsensusEngine {
    pub fn new(node_id: &str) -> Self {
        Self {
            node_id: node_id.to_string(),
            is_leader: node_id == "node-1", // Node 1 is default boot leader
        }
    }

    pub fn join_cluster(&self, peer_addr: &str) {
        if let Ok(mut peers) = PEERS.lock() {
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
        if let Ok(state) = RAFT_STATE.lock() {
            state.get(key).cloned()
        } else {
            None
        }
    }

    pub fn get_lease(&self, key: &str) -> Option<String> {
        self.get_linearizable(key)
    }

    pub fn get_peers(&self) -> Vec<String> {
        if let Ok(peers) = PEERS.lock() {
            peers.clone()
        } else {
            vec![]
        }
    }
}
