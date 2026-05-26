use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PodModel {
    pub id: String,
    pub name: String,
    pub namespace: String,
    pub requested_cpu: f64,
    pub requested_memory_bytes: u64,
    pub node_selector: Option<String>,
    pub node_affinity_zone: Option<String>,
    pub liveness_probe_status: String,
    pub scheduled_node_id: Option<String>,
    #[serde(default)]
    pub priority: i32,
    #[serde(default)]
    pub anti_affinity_label: Option<String>,
    #[serde(default)]
    pub tolerations: Vec<String>,
}

impl PodModel {
    pub fn new(
        id: String,
        name: String,
        namespace: String,
        requested_cpu: f64,
        requested_memory_bytes: u64,
    ) -> Self {
        Self {
            id,
            name,
            namespace,
            requested_cpu,
            requested_memory_bytes,
            node_selector: None,
            node_affinity_zone: None,
            liveness_probe_status: "Healthy".to_string(),
            scheduled_node_id: None,
            priority: 0,
            anti_affinity_label: None,
            tolerations: Vec::new(),
        }
    }
}
