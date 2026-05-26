use std::collections::{HashMap, HashSet};

pub struct CausalGraph {
    // Maps component name to list of components it causally influences (outgoing edges)
    pub relationships: HashMap<String, Vec<String>>,
}

impl Default for CausalGraph {
    fn default() -> Self {
        Self::new()
    }
}

impl CausalGraph {
    pub fn new() -> Self {
        Self {
            relationships: HashMap::new(),
        }
    }

    pub fn add_causal_link(&mut self, cause: &str, effect: &str) {
        self.relationships
            .entry(cause.to_string())
            .or_default()
            .push(effect.to_string());
    }

    /// Evaluates downstream causal blast radius via DFS graph traversal
    pub fn evaluate_blast_radius(&self, target_component: &str) -> HashSet<String> {
        let mut blast_radius = HashSet::new();
        let mut queue = vec![target_component.to_string()];

        while let Some(current) = queue.pop() {
            if blast_radius.insert(current.clone()) {
                if let Some(effects) = self.relationships.get(&current) {
                    for effect in effects {
                        if !blast_radius.contains(effect) {
                            queue.push(effect.clone());
                        }
                    }
                }
            }
        }

        // Exclude the starting component from blast radius downstream list if desired,
        // but keeping it lets us know it's affected.
        blast_radius
    }
}
