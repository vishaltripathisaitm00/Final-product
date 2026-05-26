//! Root Cause Graph dependency topology analysis and tracking engine
use std::collections::HashMap;

pub struct GraphEngine {
    pub adjacency_list: HashMap<String, Vec<String>>,
}

impl GraphEngine {
    pub fn new() -> Self {
        Self {
            adjacency_list: HashMap::new(),
        }
    }

    pub fn link_alerts(&mut self, parent: &str, child: &str) {
        self.adjacency_list
            .entry(parent.to_string())
            .or_default()
            .push(child.to_string());
    }
}
