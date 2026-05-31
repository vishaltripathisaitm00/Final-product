#![no_main]
//! Fuzz InfraEvent ingestion into TemporalGraph with arbitrary string fields.

use chrono::Utc;
use indrajala_knowledge_graph::{InfraEvent, TemporalGraph};
use libfuzzer_sys::fuzz_target;
use std::sync::{Mutex, OnceLock};

fn graph() -> &'static Mutex<TemporalGraph> {
    static G: OnceLock<Mutex<TemporalGraph>> = OnceLock::new();
    G.get_or_init(|| Mutex::new(TemporalGraph::new()))
}

fuzz_target!(|data: &[u8]| {
    if data.len() < 3 {
        return;
    }
    let Ok(s) = std::str::from_utf8(data) else { return };
    let mid = s.len() / 2;
    let (entity, relation) = s.split_at(mid);
    let event = InfraEvent {
        entity: entity.to_string(),
        entity_kind: "pod".to_string(),
        relation: relation.to_string(),
        related_entity: "node-1".to_string(),
        related_entity_kind: "node".to_string(),
        fact: s.to_string(),
        observed_at: Utc::now(),
        source: "fuzz".to_string(),
    };
    if let Ok(mut g) = graph().lock() {
        let _ = g.ingest_event(&event);
    }
});
