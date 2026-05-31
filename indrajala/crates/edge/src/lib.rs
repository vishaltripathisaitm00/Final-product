use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum EdgeProtocol {
    Mqtt,
    Coap,
    Modbus,
    OpcUa,
    Http,
    Custom(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EdgeNode {
    pub id: Uuid,
    pub region: String,
    pub cpu_millis: u32,
    pub memory_mb: u32,
    pub protocols: Vec<EdgeProtocol>,
    pub online: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EdgeWorkload {
    pub id: Uuid,
    pub tenant: String,
    pub cpu_millis: u32,
    pub memory_mb: u32,
    pub required_protocol: EdgeProtocol,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Placement {
    pub workload_id: Uuid,
    pub node_id: Uuid,
    pub ring_hash: u64,
}

#[derive(Default)]
pub struct EdgePlacementRing {
    ring: BTreeMap<u64, Uuid>,
    nodes: BTreeMap<Uuid, EdgeNode>,
}

impl EdgePlacementRing {
    pub fn add_node(&mut self, node: EdgeNode, replicas: usize) {
        let replicas = replicas.max(1);
        for replica in 0..replicas {
            self.ring
                .insert(hash64(&format!("{}:{replica}", node.id)), node.id);
        }
        self.nodes.insert(node.id, node);
    }

    pub fn remove_node(&mut self, node_id: Uuid) {
        self.nodes.remove(&node_id);
        self.ring.retain(|_, id| *id != node_id);
    }

    pub fn place(&self, workload: &EdgeWorkload) -> Option<Placement> {
        if self.ring.is_empty() {
            return None;
        }
        let start = hash64(&format!("{}:{}", workload.tenant, workload.id));
        let iter = self.ring.range(start..).chain(self.ring.range(..start));
        for (hash, node_id) in iter {
            let Some(node) = self.nodes.get(node_id) else {
                continue;
            };
            if node.online
                && node.cpu_millis >= workload.cpu_millis
                && node.memory_mb >= workload.memory_mb
                && node.protocols.contains(&workload.required_protocol)
            {
                return Some(Placement {
                    workload_id: workload.id,
                    node_id: *node_id,
                    ring_hash: *hash,
                });
            }
        }
        None
    }

    pub fn node_count(&self) -> usize {
        self.nodes.len()
    }
}

fn hash64(input: &str) -> u64 {
    let digest = blake3::hash(input.as_bytes());
    let mut bytes = [0u8; 8];
    bytes.copy_from_slice(&digest.as_bytes()[..8]);
    u64::from_le_bytes(bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn places_workload_on_protocol_capable_node() {
        let mut ring = EdgePlacementRing::default();
        let node = EdgeNode {
            id: Uuid::new_v4(),
            region: "edge-bom".to_string(),
            cpu_millis: 2000,
            memory_mb: 1024,
            protocols: vec![EdgeProtocol::Mqtt],
            online: true,
        };
        let node_id = node.id;
        ring.add_node(node, 16);
        let workload = EdgeWorkload {
            id: Uuid::new_v4(),
            tenant: "ops".to_string(),
            cpu_millis: 500,
            memory_mb: 128,
            required_protocol: EdgeProtocol::Mqtt,
        };
        assert_eq!(ring.place(&workload).unwrap().node_id, node_id);
    }

    fn mqtt_node(cpu: u32, mem: u32, online: bool) -> EdgeNode {
        EdgeNode {
            id: Uuid::new_v4(),
            region: "test".to_string(),
            cpu_millis: cpu,
            memory_mb: mem,
            protocols: vec![EdgeProtocol::Mqtt],
            online,
        }
    }

    fn mqtt_workload(cpu: u32, mem: u32) -> EdgeWorkload {
        EdgeWorkload {
            id: Uuid::new_v4(),
            tenant: "t1".to_string(),
            cpu_millis: cpu,
            memory_mb: mem,
            required_protocol: EdgeProtocol::Mqtt,
        }
    }

    #[test]
    fn empty_ring_returns_none() {
        let ring = EdgePlacementRing::default();
        assert!(ring.place(&mqtt_workload(100, 64)).is_none());
    }

    #[test]
    fn node_count_tracks_additions_and_removals() {
        let mut ring = EdgePlacementRing::default();
        assert_eq!(ring.node_count(), 0);
        let node = mqtt_node(1000, 512, true);
        let id = node.id;
        ring.add_node(node, 4);
        assert_eq!(ring.node_count(), 1);
        ring.remove_node(id);
        assert_eq!(ring.node_count(), 0);
    }

    #[test]
    fn offline_node_is_skipped() {
        let mut ring = EdgePlacementRing::default();
        ring.add_node(mqtt_node(4000, 2048, false), 8);
        assert!(ring.place(&mqtt_workload(100, 64)).is_none());
    }

    #[test]
    fn protocol_mismatch_skips_node() {
        let mut ring = EdgePlacementRing::default();
        let mut node = mqtt_node(4000, 2048, true);
        node.protocols = vec![EdgeProtocol::OpcUa];
        ring.add_node(node, 8);
        assert!(ring.place(&mqtt_workload(100, 64)).is_none());
    }

    #[test]
    fn insufficient_memory_skips_node() {
        let mut ring = EdgePlacementRing::default();
        ring.add_node(mqtt_node(4000, 16, true), 8);
        assert!(ring.place(&mqtt_workload(100, 512)).is_none());
    }

    #[test]
    fn custom_protocol_equality() {
        let a = EdgeProtocol::Custom("zigbee".to_string());
        let b = EdgeProtocol::Custom("zigbee".to_string());
        let c = EdgeProtocol::Custom("lora".to_string());
        assert_eq!(a, b);
        assert_ne!(a, c);
    }
}
