use std::collections::HashMap;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref AFFINITY_MAP: Mutex<HashMap<String, String>> = Mutex::new(HashMap::new());
}

pub struct SessionAffinity;

impl SessionAffinity {
    pub fn get_assigned_instance(session_id: &str) -> Option<String> {
        if let Ok(map) = AFFINITY_MAP.lock() {
            map.get(session_id).cloned()
        } else {
            None
        }
    }

    pub fn assign_instance(session_id: &str, url: &str) {
        if let Ok(mut map) = AFFINITY_MAP.lock() {
            map.insert(session_id.to_string(), url.to_string());
        }
    }

    pub fn clear() {
        if let Ok(mut map) = AFFINITY_MAP.lock() {
            map.clear();
        }
    }
}
