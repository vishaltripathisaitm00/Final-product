use crate::pipeline::ToolPipeline;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref TOOL_STORE: Mutex<Vec<ToolPipeline>> = Mutex::new(Vec::new());
}

pub struct DynamicToolRegistry;

impl DynamicToolRegistry {
    pub fn register(pipeline: ToolPipeline) {
        if let Ok(mut store) = TOOL_STORE.lock() {
            store.push(pipeline);
        }
    }

    pub fn get_by_name(name: &str) -> Option<ToolPipeline> {
        if let Ok(store) = TOOL_STORE.lock() {
            store.iter().find(|t| t.name == name).cloned()
        } else {
            None
        }
    }

    pub fn get_all() -> Vec<ToolPipeline> {
        if let Ok(store) = TOOL_STORE.lock() {
            store.clone()
        } else {
            vec![]
        }
    }

    pub fn clear() {
        if let Ok(mut store) = TOOL_STORE.lock() {
            store.clear();
        }
    }
}
