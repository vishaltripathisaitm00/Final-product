use crate::synthesizer::SynthesizedKnowledge;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref KNOWLEDGE_STORE: Mutex<Vec<SynthesizedKnowledge>> = Mutex::new(Vec::new());
}

pub struct CuriosityStorage;

impl CuriosityStorage {
    pub fn save(knowledge: SynthesizedKnowledge) {
        if let Ok(mut store) = KNOWLEDGE_STORE.lock() {
            store.push(knowledge);
        }
    }

    pub fn get_all() -> Vec<SynthesizedKnowledge> {
        if let Ok(store) = KNOWLEDGE_STORE.lock() {
            store.clone()
        } else {
            vec![]
        }
    }

    pub fn get_by_gap(gap_id: &str) -> Option<SynthesizedKnowledge> {
        if let Ok(store) = KNOWLEDGE_STORE.lock() {
            store.iter().find(|k| k.gap_id == gap_id).cloned()
        } else {
            None
        }
    }

    pub fn clear() {
        if let Ok(mut store) = KNOWLEDGE_STORE.lock() {
            store.clear();
        }
    }
}
