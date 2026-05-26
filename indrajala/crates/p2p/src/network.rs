use anyhow::Result;
use serde::{Deserialize, Serialize};
use std::time::Instant;
use tokio::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, Eq, Hash, PartialEq)]
pub struct NodeId(pub String);

impl NodeId {
    pub fn new() -> Self {
        Self(uuid::Uuid::new_v4().to_string())
    }
}

impl Default for NodeId {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone)]
pub struct PeerInfo {
    pub id: NodeId,
    pub address: String,
    pub capacity: Option<usize>,
    pub last_seen: Instant,
}

pub struct P2PNetwork {
    local_id: NodeId,
    #[allow(dead_code)]
    bootstrap_peers: Vec<String>,
}

impl P2PNetwork {
    pub async fn new(bootstrap_peers: Vec<String>) -> Result<Self> {
        Ok(Self {
            local_id: NodeId::new(),
            bootstrap_peers,
        })
    }

    pub fn local_id(&self) -> &NodeId {
        &self.local_id
    }

    pub async fn broadcast(&self, _data: &[u8]) -> Result<()> {
        Ok(())
    }

    pub async fn receive_messages(&self, _timeout: Duration) -> Result<Vec<Vec<u8>>> {
        Ok(vec![])
    }

    pub async fn peers(&self) -> Vec<PeerInfo> {
        vec![]
    }
}
