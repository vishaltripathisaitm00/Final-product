use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeModel {
    pub id: String,
    pub name: String,
    pub cpu_capacity: f64,
    pub cpu_allocatable: f64,
    pub memory_capacity_bytes: u64,
    pub memory_allocatable_bytes: u64,
    pub running_pods_count: u32,
    pub network_bandwidth_mbps: u64,
    pub zone: String,
    #[serde(default)]
    pub taints: Vec<String>,
}

impl NodeModel {
    pub fn new(
        id: String,
        name: String,
        cpu_capacity: f64,
        memory_capacity_bytes: u64,
        zone: String,
    ) -> Self {
        Self {
            id,
            name,
            cpu_capacity,
            cpu_allocatable: cpu_capacity,
            memory_capacity_bytes,
            memory_allocatable_bytes: memory_capacity_bytes,
            running_pods_count: 0,
            network_bandwidth_mbps: 10000,
            zone,
            taints: Vec::new(),
        }
    }

    pub fn allocate(&mut self, cpu: f64, mem_bytes: u64) -> Result<(), String> {
        if self.cpu_allocatable >= cpu && self.memory_allocatable_bytes >= mem_bytes {
            self.cpu_allocatable -= cpu;
            self.memory_allocatable_bytes -= mem_bytes;
            self.running_pods_count += 1;
            Ok(())
        } else {
            Err(format!(
                "Insufficient resources on node {}: requested CPU: {}, Allocatable: {}; requested Mem: {}, Allocatable: {}",
                self.name, cpu, self.cpu_allocatable, mem_bytes, self.memory_allocatable_bytes
            ))
        }
    }

    pub fn deallocate(&mut self, cpu: f64, mem_bytes: u64) {
        self.cpu_allocatable = (self.cpu_allocatable + cpu).min(self.cpu_capacity);
        self.memory_allocatable_bytes =
            (self.memory_allocatable_bytes + mem_bytes).min(self.memory_capacity_bytes);
        self.running_pods_count = self.running_pods_count.saturating_sub(1);
    }
}
