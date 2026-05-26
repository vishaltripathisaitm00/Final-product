use crate::improvement::ImprovementRule;
use crate::trace::ReasoningTrace;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref TRACE_STORE: Mutex<Vec<ReasoningTrace>> = Mutex::new(Vec::new());
    static ref RULE_STORE: Mutex<Vec<ImprovementRule>> = Mutex::new(Vec::new());
}

pub struct MetaCriticStorage;

impl MetaCriticStorage {
    pub fn save_trace(trace: ReasoningTrace) {
        if let Ok(mut store) = TRACE_STORE.lock() {
            store.push(trace);
        }
    }

    pub fn save_rule(rule: ImprovementRule) {
        if let Ok(mut store) = RULE_STORE.lock() {
            store.push(rule);
        }
    }

    pub fn get_traces() -> Vec<ReasoningTrace> {
        if let Ok(store) = TRACE_STORE.lock() {
            store.clone()
        } else {
            vec![]
        }
    }

    pub fn get_rules() -> Vec<ImprovementRule> {
        if let Ok(store) = RULE_STORE.lock() {
            store.clone()
        } else {
            vec![]
        }
    }

    pub fn get_relevant_rules(intent: &str, context: &str) -> Vec<ImprovementRule> {
        if let Ok(store) = RULE_STORE.lock() {
            store
                .iter()
                .filter(|r| r.active && r.matches(intent, context))
                .cloned()
                .collect()
        } else {
            vec![]
        }
    }

    pub fn clear() {
        if let Ok(mut store) = TRACE_STORE.lock() {
            store.clear();
        }
        if let Ok(mut store) = RULE_STORE.lock() {
            store.clear();
        }
    }
}
