use crate::consensus::ConsensusEngine;

pub struct StateReplicator {
    engine: ConsensusEngine,
}

impl StateReplicator {
    pub fn new(node_id: &str) -> Self {
        Self {
            engine: ConsensusEngine::new(node_id),
        }
    }

    pub fn replicate_state(&self, key: &str, value: &str) -> Result<(), String> {
        self.engine.put_cas(key, value)
    }

    pub fn read_state(&self, key: &str) -> Option<String> {
        self.engine.get_linearizable(key)
    }

    pub fn read_state_fast(&self, key: &str) -> Option<String> {
        self.engine.get_lease(key)
    }
}
