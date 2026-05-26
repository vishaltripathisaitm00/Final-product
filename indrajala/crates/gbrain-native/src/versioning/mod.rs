use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GraphSnapshot {
    pub hash: String,
    pub parents: Vec<String>,
    pub timestamp: DateTime<Utc>,
    pub author: String,
    pub payload: String,
}

pub struct GraphVersioning;

impl GraphVersioning {
    pub fn commit(payload: &str, parents: Vec<String>, author: &str) -> GraphSnapshot {
        let mut hasher = Sha256::new();
        hasher.update(payload.as_bytes());
        for parent in &parents {
            hasher.update(parent.as_bytes());
        }
        hasher.update(author.as_bytes());

        let hash = hasher
            .finalize()
            .iter()
            .map(|b| format!("{:02x}", b))
            .collect::<String>();

        GraphSnapshot {
            hash,
            parents,
            timestamp: Utc::now(),
            author: author.to_string(),
            payload: payload.to_string(),
        }
    }
}
