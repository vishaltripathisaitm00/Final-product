use crate::node_model::NodeModel;
use crate::pod_model::PodModel;

pub struct SchedulerModel;

impl SchedulerModel {
    pub fn select_node(pod: &PodModel, nodes: &[NodeModel]) -> Result<String, String> {
        let mut candidates: Vec<&NodeModel> = nodes
            .iter()
            .filter(|node| {
                // CPU check
                if node.cpu_allocatable < pod.requested_cpu {
                    return false;
                }
                // Memory check
                if node.memory_allocatable_bytes < pod.requested_memory_bytes {
                    return false;
                }
                // Zone affinity check
                if let Some(ref zone) = pod.node_affinity_zone {
                    if &node.zone != zone {
                        return false;
                    }
                }
                // Node selector check
                if let Some(ref selector) = pod.node_selector {
                    if !node.name.contains(selector) {
                        return false;
                    }
                }
                true
            })
            .collect();

        // Sort candidates: favor nodes with more allocatable CPU to load-balance
        candidates.sort_by(|a, b| {
            b.cpu_allocatable
                .partial_cmp(&a.cpu_allocatable)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        candidates
            .first()
            .map(|node| node.id.clone())
            .ok_ok("unschedulable: insufficient resource footprint across all nodes".to_string())
    }
}

// Extension trait to map option to result with a clean helper
trait OptionExt<T> {
    fn ok_ok(self, err: String) -> Result<T, String>;
}

impl<T> OptionExt<T> for Option<T> {
    fn ok_ok(self, err: String) -> Result<T, String> {
        match self {
            Some(v) => Ok(v),
            None => Err(err),
        }
    }
}
