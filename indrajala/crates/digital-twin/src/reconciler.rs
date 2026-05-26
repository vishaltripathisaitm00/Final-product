use crate::engine::SimulationEngine;
use crate::node_model::NodeModel;
use crate::pod_model::PodModel;
use std::sync::{Arc, Mutex};

pub struct PlatformReconciler {
    pub engine: Arc<Mutex<SimulationEngine>>,
}

impl PlatformReconciler {
    pub fn new(engine: Arc<Mutex<SimulationEngine>>) -> Self {
        Self { engine }
    }

    pub fn handle_node_added(&self, node: NodeModel) {
        if let Ok(mut engine) = self.engine.lock() {
            engine.nodes.insert(node.id.clone(), node);
        }
    }

    pub fn handle_node_removed(&self, node_id: &str) {
        if let Ok(mut engine) = self.engine.lock() {
            engine.nodes.remove(node_id);
        }
    }

    pub fn handle_pod_scheduled(&self, pod: PodModel) {
        if let Ok(mut engine) = self.engine.lock() {
            // Allocate resources on node if possible
            if let Some(ref node_id) = pod.scheduled_node_id {
                if let Some(node) = engine.nodes.get_mut(node_id) {
                    let _ = node.allocate(pod.requested_cpu, pod.requested_memory_bytes);
                }
            }
            engine.pods.insert(pod.id.clone(), pod);
        }
    }

    pub fn handle_pod_terminated(&self, pod_id: &str) {
        if let Ok(mut engine) = self.engine.lock() {
            if let Some(pod) = engine.pods.remove(pod_id) {
                if let Some(ref node_id) = pod.scheduled_node_id {
                    if let Some(node) = engine.nodes.get_mut(node_id) {
                        node.deallocate(pod.requested_cpu, pod.requested_memory_bytes);
                    }
                }
            }
        }
    }
}
