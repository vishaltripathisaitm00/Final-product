// crates/narada_local/src/intent.rs — INDRAJĀLA
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Intent {
    RunShellCommand {
        command: String,
    },
    HardeningTask {
        profile: String,
        target_node: String,
    },
    RevertChanges {
        target_node: String,
        backup_id: Option<Uuid>,
    },
    GenerateReport {
        session_id: Uuid,
        formats: Vec<String>,
    },
    ExplainError {
        command: String,
        error: String,
    },
    SuggestFix {
        context: String,
    },
    QueryNodeState {
        node_id: String,
    },
    Unknown {
        raw: String,
    },
}
