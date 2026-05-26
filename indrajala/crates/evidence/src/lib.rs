// crates/evidence/src/lib.rs — INDRAJĀLA
//! Evidence capture & persistence.

pub mod collector;
pub mod store;
pub mod types;

pub use collector::EvidenceCollector;
pub use store::EvidenceStore;
pub use types::{Evidence, EvidenceBundle};

#[cfg(test)]
mod tests {
    use std::error::Error;
    use std::sync::Arc;

    use chrono::Utc;
    use indrajala_storage::IndrajalaStorage;
    use indrajala_terminal::CommandResult;
    use uuid::Uuid;

    use super::*;

    fn command_result(node_id: &str) -> CommandResult {
        CommandResult {
            command: "kubectl get pods".to_string(),
            stdout: "pod-a Running".to_string(),
            stderr: String::new(),
            exit_code: 0,
            duration_ms: 12,
            idempotent_hit: false,
            node_id: node_id.to_string(),
            captured_at: Utc::now(),
        }
    }

    #[test]
    fn bundle_deduplicates_nodes_and_serializes_binary_evidence() -> Result<(), Box<dyn Error>> {
        let session_id = Uuid::new_v4();
        let mut bundle = EvidenceBundle::new(session_id, "operator");
        bundle.touch_node("node-a");
        bundle.touch_node("node-a");
        bundle.push(Evidence::Screenshot {
            png_bytes: vec![137, 80, 78, 71],
            label: "before".to_string(),
            timestamp: Utc::now(),
        });

        assert_eq!(bundle.node_ids, vec!["node-a"]);
        let json = serde_json::to_string(&bundle)?;
        assert!(json.contains("iVBORw=="));
        let decoded: EvidenceBundle = serde_json::from_str(&json)?;
        assert_eq!(decoded.session_id, session_id);
        assert_eq!(decoded.evidence.len(), 1);
        Ok(())
    }

    #[test]
    fn store_and_collector_flush_session_evidence() -> Result<(), Box<dyn Error>> {
        let storage = Arc::new(IndrajalaStorage::new_temp()?);
        let store = Arc::new(EvidenceStore::new(storage));
        let collector = EvidenceCollector::new(store.clone());
        let session_id = Uuid::new_v4();

        collector.open_session(session_id, "operator");
        collector.record_command(session_id, "node-a", command_result("node-a"));
        collector.record_terminal_chunk(session_id, "stdout chunk".to_string());
        collector.record_file_hash(session_id, "/etc/passwd".to_string(), "b".repeat(64));
        collector.note(session_id, "operator".to_string(), "reviewed".to_string());

        let open = collector.snapshot(session_id).expect("open bundle");
        assert_eq!(open.evidence.len(), 4);
        assert_eq!(open.node_ids, vec!["node-a"]);

        let bundle_id = collector.flush(session_id)?.expect("flushed bundle");
        assert!(collector.snapshot(session_id).is_none());
        let saved = store.get(bundle_id).expect("persisted bundle");
        assert_eq!(saved.session_id, session_id);
        assert_eq!(store.list_for_session(session_id).len(), 1);
        assert_eq!(store.list_all().len(), 1);

        store.delete(bundle_id)?;
        assert!(store.get(bundle_id).is_none());
        assert!(collector.flush(session_id)?.is_none());
        Ok(())
    }
}
