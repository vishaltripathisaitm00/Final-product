//! Federation Protocol and Task Routing over the P2P layer.
//!
//! Enables P2P nodes to advertise capabilities (e.g. GPU, high context limits,
//! particular storage access) and intelligently route tasks to the best-placed peer.

use crate::network::NodeId;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Represents capabilities advertised by a peer in the federation network.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapabilityAdvertisement {
    pub node_id: NodeId,
    pub capabilities: Vec<String>,
    pub latency_ms: u32,
    pub reliability: f32,
}

/// Dynamic Task Router for the federated agent infrastructure.
pub struct TaskRouter {
    peer_capabilities: HashMap<NodeId, CapabilityAdvertisement>,
}

impl TaskRouter {
    /// Create a new federated task router.
    pub fn new() -> Self {
        Self {
            peer_capabilities: HashMap::new(),
        }
    }

    /// Register or update capabilities for a given peer.
    pub fn register_capabilities(&mut self, adv: CapabilityAdvertisement) {
        self.peer_capabilities.insert(adv.node_id.clone(), adv);
    }

    /// Unregister capabilities when a peer goes offline.
    pub fn unregister_node(&mut self, node_id: &NodeId) {
        self.peer_capabilities.remove(node_id);
    }

    /// Select the best-suited peer for a task based on capability matching, reliability, and latency.
    pub fn route_task(&self, required_capability: &str) -> Option<NodeId> {
        self.peer_capabilities
            .iter()
            .filter(|(_, adv)| adv.capabilities.contains(&required_capability.to_string()))
            .max_by(|a, b| {
                let score_a = a.1.reliability * 1000.0 - a.1.latency_ms as f32;
                let score_b = b.1.reliability * 1000.0 - b.1.latency_ms as f32;
                score_a
                    .partial_cmp(&score_b)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
            .map(|(node_id, _)| node_id.clone())
    }
}

impl Default for TaskRouter {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_federation_task_routing() {
        let mut router = TaskRouter::new();
        let peer_a = NodeId::new();
        let peer_b = NodeId::new();

        router.register_capabilities(CapabilityAdvertisement {
            node_id: peer_a.clone(),
            capabilities: vec!["gpu_inference".to_string(), "logs_audit".to_string()],
            latency_ms: 50,
            reliability: 0.95,
        });

        router.register_capabilities(CapabilityAdvertisement {
            node_id: peer_b.clone(),
            capabilities: vec!["gpu_inference".to_string()],
            latency_ms: 10,
            reliability: 0.98,
        });

        // For gpu_inference, peer_b should be selected due to higher reliability & lower latency score
        let best_inference = router.route_task("gpu_inference");
        assert_eq!(best_inference, Some(peer_b));

        // For logs_audit, peer_a is the only candidate
        let best_audit = router.route_task("logs_audit");
        assert_eq!(best_audit, Some(peer_a));
    }
}
