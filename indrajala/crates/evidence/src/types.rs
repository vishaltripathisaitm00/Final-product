// crates/evidence/src/types.rs — INDRAJĀLA
use std::collections::HashMap;

use chrono::{DateTime, Utc};
use indrajala_terminal::ssh::executor::CommandResult;
use indrajala_terminal::SystemStateSnapshot;
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Evidence {
    TerminalLog {
        content: String,
        timestamp: DateTime<Utc>,
    },
    Screenshot {
        #[serde(with = "base64_bytes")]
        png_bytes: Vec<u8>,
        label: String,
        timestamp: DateTime<Utc>,
    },
    StateSnapshot {
        before: Box<SystemStateSnapshot>,
        after: Box<SystemStateSnapshot>,
        node_id: String,
    },
    CommandResult {
        result: CommandResult,
    },
    FileHash {
        path: String,
        sha256: String,
        timestamp: DateTime<Utc>,
    },
    AuditNote {
        operator: String,
        note: String,
        timestamp: DateTime<Utc>,
    },
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EvidenceBundle {
    pub bundle_id: Uuid,
    pub session_id: Uuid,
    pub node_ids: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub operator: String,
    pub evidence: Vec<Evidence>,
    #[serde(default)]
    pub tags: HashMap<String, String>,
}

impl EvidenceBundle {
    pub fn new(session_id: Uuid, operator: impl Into<String>) -> Self {
        Self {
            bundle_id: Uuid::new_v4(),
            session_id,
            node_ids: Vec::new(),
            created_at: Utc::now(),
            operator: operator.into(),
            evidence: Vec::new(),
            tags: HashMap::new(),
        }
    }

    pub fn push(&mut self, e: Evidence) {
        self.evidence.push(e);
    }

    pub fn touch_node(&mut self, node_id: &str) {
        if !self.node_ids.iter().any(|n| n == node_id) {
            self.node_ids.push(node_id.to_string());
        }
    }
}

mod base64_bytes {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(bytes: &[u8], ser: S) -> Result<S::Ok, S::Error> {
        ser.serialize_str(&STANDARD.encode(bytes))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(de: D) -> Result<Vec<u8>, D::Error> {
        let s = String::deserialize(de)?;
        STANDARD.decode(s).map_err(serde::de::Error::custom)
    }
}
