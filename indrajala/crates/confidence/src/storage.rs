use crate::model::ConfidenceVector;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref CONFIDENCE_STORE: Mutex<Vec<ConfidenceVector>> = Mutex::new(Vec::new());
}

pub struct ConfidenceStorage;

impl ConfidenceStorage {
    pub fn save(vector: ConfidenceVector) {
        if let Ok(mut store) = CONFIDENCE_STORE.lock() {
            store.push(vector);
        }
    }

    pub fn get_all() -> Vec<ConfidenceVector> {
        if let Ok(store) = CONFIDENCE_STORE.lock() {
            store.clone()
        } else {
            vec![]
        }
    }

    pub fn clear() {
        if let Ok(mut store) = CONFIDENCE_STORE.lock() {
            store.clear();
        }
    }
}
