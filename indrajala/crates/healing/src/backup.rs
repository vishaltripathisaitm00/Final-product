use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum BackupScope {
    MetadataOnly,
    Configuration,
    FullSnapshot,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupArtifact {
    pub id: Uuid,
    pub target: String,
    pub scope: BackupScope,
    pub location: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupPlan {
    pub target: String,
    pub scope: BackupScope,
    pub reason: String,
}

impl BackupPlan {
    pub fn finalize(&self, location: &str) -> BackupArtifact {
        BackupArtifact {
            id: Uuid::new_v4(),
            target: self.target.clone(),
            scope: self.scope.clone(),
            location: location.to_string(),
            created_at: Utc::now(),
        }
    }
}
