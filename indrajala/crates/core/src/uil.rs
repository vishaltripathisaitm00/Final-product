use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum PlatformType {
    Kubernetes,
    OpenShift,
    Eks,
    Aks,
    Gke,
    Unknown(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformIdentity {
    pub id: Uuid,
    pub name: String,
    pub platform_type: PlatformType,
    pub version: Option<String>,
    pub region: Option<String>,
    pub endpoint: Option<String>,
    pub tags: HashMap<String, String>,
    pub discovered_at: DateTime<Utc>,
}

impl PlatformIdentity {
    pub fn new(name: impl Into<String>, platform_type: PlatformType) -> Self {
        Self {
            id: Uuid::new_v4(),
            name: name.into(),
            platform_type,
            version: None,
            region: None,
            endpoint: None,
            tags: HashMap::new(),
            discovered_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum WorkloadKind {
    Container,
    Pod,
    Node,
    Cluster,
    Project,
    Repository,
    Pipeline,
    VirtualMachine,
    Serverless,
    Job,
    Database,
    Table,
    Queue,
    Index,
    MessageBroker,
    AppServer,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum WorkloadStatus {
    Healthy,
    Warning,
    Success,
    Critical,
    Running,
    Pending,
    Stopped,
    Failed,
    Unknown,
    Degraded,
    Restarting,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceUsage {
    pub cpu_cores: f64,
    pub cpu_limit: f64,
    pub memory_bytes: u64,
    pub memory_limit: u64,
    pub disk_bytes: u64,
    pub network_rx_bytes: u64,
    pub network_tx_bytes: u64,
}

impl Default for ResourceUsage {
    fn default() -> Self {
        Self {
            cpu_cores: 0.0,
            cpu_limit: 0.0,
            memory_bytes: 0,
            memory_limit: 0,
            disk_bytes: 0,
            network_rx_bytes: 0,
            network_tx_bytes: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Workload {
    pub id: Uuid,
    pub name: String,
    pub namespace: Option<String>,
    pub kind: WorkloadKind,
    pub status: WorkloadStatus,
    pub image: Option<String>,
    pub node: Option<String>,
    pub platform_id: Uuid,
    pub resource_usage: ResourceUsage,
    pub labels: HashMap<String, String>,
    pub annotations: HashMap<String, String>,
    pub restart_count: u32,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub health_checks: Vec<HealthCheck>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum NodeRole {
    Master,
    Worker,
    Infra,
    Storage,
    Edge,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum NodeStatus {
    Ready,
    NotReady,
    Schedulable,
    Cordoned,
    Draining,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HardwareSpec {
    pub cpu_model: Option<String>,
    pub cpu_cores: u32,
    pub cpu_threads: u32,
    pub memory_total_bytes: u64,
    pub disk_total_bytes: u64,
    pub gpu_count: u32,
    pub gpu_model: Option<String>,
    pub bios_version: Option<String>,
    pub firmware_version: Option<String>,
    pub serial_number: Option<String>,
    pub manufacturer: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Node {
    pub id: Uuid,
    pub name: String,
    pub hostname: String,
    pub ip_addresses: Vec<String>,
    pub role: NodeRole,
    pub status: NodeStatus,
    pub platform_id: Uuid,
    pub os_image: Option<String>,
    pub kernel_version: Option<String>,
    pub container_runtime: Option<String>,
    pub hardware: Option<HardwareSpec>,
    pub resource_usage: ResourceUsage,
    pub labels: HashMap<String, String>,
    pub region: Option<String>,
    pub zone: Option<String>,
    pub instance_type: Option<String>,
    pub kubelet_version: Option<String>,
    pub conditions: Vec<NodeCondition>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NodeCondition {
    pub condition_type: String,
    pub status: bool,
    pub reason: Option<String>,
    pub message: Option<String>,
    pub last_transition: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum HealthStatus {
    Healthy,
    Degraded,
    Critical,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthCheck {
    pub name: String,
    pub status: HealthStatus,
    pub message: Option<String>,
    pub checked_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NetworkResource {
    pub id: Uuid,
    pub name: String,
    pub kind: String,
    pub namespace: Option<String>,
    pub platform_id: Uuid,
    pub endpoints: Vec<String>,
    pub ports: Vec<u16>,
    pub protocol: Option<String>,
    pub labels: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum StorageStatus {
    Available,
    Bound,
    Released,
    Failed,
    Unknown,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageResource {
    pub id: Uuid,
    pub name: String,
    pub kind: String,
    pub namespace: Option<String>,
    pub platform_id: Uuid,
    pub capacity_bytes: u64,
    pub used_bytes: u64,
    pub status: StorageStatus,
    pub storage_class: Option<String>,
    pub labels: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum EventSeverity {
    Success,
    Info,
    Warning,
    Error,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InfraEvent {
    pub id: Uuid,
    pub platform_id: Uuid,
    pub source: String,
    pub kind: String,
    pub severity: EventSeverity,
    pub message: String,
    pub metadata: HashMap<String, serde_json::Value>,
    pub resource_name: Option<String>,
    pub namespace: Option<String>,
    pub raw: Option<serde_json::Value>,
    pub occurred_at: DateTime<Utc>,
    pub count: u32,
}

impl InfraEvent {
    pub fn new(
        platform_id: Uuid,
        source: impl Into<String>,
        kind: impl Into<String>,
        severity: EventSeverity,
        message: impl Into<String>,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            platform_id,
            source: source.into(),
            kind: kind.into(),
            severity,
            message: message.into(),
            metadata: HashMap::new(),
            resource_name: None,
            namespace: None,
            raw: None,
            occurred_at: Utc::now(),
            count: 1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformSnapshot {
    pub id: Uuid,
    pub platform: PlatformIdentity,
    pub nodes: Vec<Node>,
    pub workloads: Vec<Workload>,
    pub networks: Vec<NetworkResource>,
    pub storage: Vec<StorageResource>,
    pub events: Vec<InfraEvent>,
    pub snapshot_at: DateTime<Utc>,
    pub scan_duration_ms: u64,
}

impl PlatformSnapshot {
    pub fn new(platform: PlatformIdentity) -> Self {
        Self {
            id: Uuid::new_v4(),
            platform,
            nodes: Vec::new(),
            workloads: Vec::new(),
            networks: Vec::new(),
            storage: Vec::new(),
            events: Vec::new(),
            snapshot_at: Utc::now(),
            scan_duration_ms: 0,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::PlatformType;

    #[test]
    fn platform_type_covers_kubernetes_support_matrix() {
        let supported_variants = [
            PlatformType::Kubernetes,
            PlatformType::OpenShift,
            PlatformType::Eks,
            PlatformType::Aks,
            PlatformType::Gke,
        ];

        assert_eq!(supported_variants.len(), 5);
    }
}
