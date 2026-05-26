use anyhow::Result;
use async_trait::async_trait;
use chrono::Utc;
use k8s_openapi::api::core::v1::{Node, Pod};
use kube::api::{ListParams, ResourceExt};
use kube::config::{KubeConfigOptions, Kubeconfig};
use kube::Config;
use kube::{Api, Client};
use tracing::{error, info};
use uuid::Uuid;

use indrajala_core::{
    IndrajalaError, IndrajalaResult, InfraEvent, NodeRole, NodeStatus, PlatformAdapter,
    PlatformIdentity, PlatformSnapshot, PlatformType, ResourceUsage, Workload, WorkloadKind,
    WorkloadStatus,
};

pub struct OpenShiftAdapter {
    identity: PlatformIdentity,
    client: Client,
    _is_admin: bool,
}

impl OpenShiftAdapter {
    pub async fn new(
        name: impl Into<String>,
        api_url: Option<&str>,
        token: Option<&str>,
    ) -> Result<Self> {
        let config = if let (Some(url), Some(tok)) = (api_url, token) {
            let mut config = Config::new(url.parse()?);
            config.auth_info.token = Some(tok.to_string().into());
            config.accept_invalid_certs = true;
            config
        } else {
            Config::infer().await?
        };
        let client = Client::try_from(config)?;
        let identity = PlatformIdentity::new(name, PlatformType::OpenShift);

        info!("OpenShift adapter initialized for {}", identity.name);

        Ok(Self {
            identity,
            client,
            _is_admin: true,
        })
    }

    pub async fn with_config(
        name: impl Into<String>,
        kubeconfig_path: &std::path::Path,
    ) -> Result<Self> {
        let options = KubeConfigOptions::default();
        let config = match Kubeconfig::read_from(kubeconfig_path) {
            Ok(kubeconfig) => Config::from_custom_kubeconfig(kubeconfig, &options).await,
            Err(_) => Config::from_kubeconfig(&options).await,
        };
        let config = match config {
            Ok(config) => config,
            Err(_) => Config::infer().await?,
        };
        let client = Client::try_from(config)?;
        let identity = PlatformIdentity::new(name, PlatformType::OpenShift);

        info!(
            "OpenShift adapter initialized from kubeconfig for {}",
            identity.name
        );

        Ok(Self {
            identity,
            client,
            _is_admin: false,
        })
    }

    async fn collect_nodes(&self) -> Vec<indrajala_core::uil::Node> {
        let nodes: Api<Node> = Api::all(self.client.clone());
        let list = match nodes.list(&ListParams::default()).await {
            Ok(l) => l,
            Err(e) => {
                error!("Failed to list OpenShift nodes: {}", e);
                return vec![];
            }
        };

        list.iter()
            .map(|n| {
                let role = if n.labels().contains_key("node-role.kubernetes.io/master") {
                    NodeRole::Master
                } else if n.labels().contains_key("node-role.kubernetes.io/worker") {
                    NodeRole::Worker
                } else {
                    NodeRole::Unknown
                };

                let status = if n
                    .status
                    .as_ref()
                    .and_then(|s| s.conditions.as_ref())
                    .map_or(false, |conds| {
                        conds
                            .iter()
                            .any(|c| c.type_ == "Ready" && c.status == "True")
                    }) {
                    NodeStatus::Ready
                } else {
                    NodeStatus::NotReady
                };

                indrajala_core::uil::Node {
                    id: Uuid::new_v4(),
                    name: n.name_any(),
                    hostname: n.name_any(),
                    ip_addresses: vec![],
                    role,
                    status,
                    platform_id: self.identity.id,
                    region: n.labels().get("topology.kubernetes.io/region").cloned(),
                    zone: n.labels().get("topology.kubernetes.io/zone").cloned(),
                    instance_type: n.labels().get("node.kubernetes.io/instance-type").cloned(),
                    kubelet_version: n
                        .status
                        .as_ref()
                        .and_then(|s| s.node_info.as_ref())
                        .map(|i| i.kubelet_version.clone()),
                    os_image: n
                        .status
                        .as_ref()
                        .and_then(|s| s.node_info.as_ref())
                        .map(|i| i.os_image.clone()),
                    kernel_version: None,
                    container_runtime: None,
                    hardware: None,
                    resource_usage: ResourceUsage::default(),
                    labels: n
                        .labels()
                        .iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                    conditions: vec![],
                    updated_at: Utc::now(),
                    created_at: Utc::now(),
                }
            })
            .collect()
    }

    async fn collect_pods(&self) -> Vec<Workload> {
        let pods: Api<Pod> = Api::all(self.client.clone());
        let list = match pods.list(&ListParams::default()).await {
            Ok(l) => l,
            Err(e) => {
                error!("Failed to list OpenShift pods: {}", e);
                return vec![];
            }
        };

        list.iter()
            .map(|p| {
                let phase = p
                    .status
                    .as_ref()
                    .and_then(|s| s.phase.as_ref())
                    .map(|p| p.as_str())
                    .unwrap_or("Unknown");
                let status = match phase {
                    "Running" => WorkloadStatus::Healthy,
                    "Pending" => WorkloadStatus::Warning,
                    "Failed" => WorkloadStatus::Critical,
                    "Succeeded" => WorkloadStatus::Success,
                    _ => WorkloadStatus::Unknown,
                };

                let restarts = p
                    .status
                    .as_ref()
                    .and_then(|s| s.container_statuses.as_ref())
                    .map_or(0, |cs| cs.iter().map(|c| c.restart_count).sum());

                Workload {
                    id: Uuid::new_v4(),
                    name: p.name_any(),
                    namespace: p.namespace(),
                    kind: WorkloadKind::Pod,
                    status,
                    image: p
                        .spec
                        .as_ref()
                        .and_then(|s| s.containers.first())
                        .and_then(|c| c.image.clone()),
                    node: p.spec.as_ref().and_then(|s| s.node_name.clone()),
                    platform_id: self.identity.id,
                    resource_usage: ResourceUsage::default(),
                    labels: p
                        .labels()
                        .iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                    annotations: p
                        .annotations()
                        .iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                    restart_count: restarts as u32,
                    created_at: Utc::now(),
                    updated_at: Utc::now(),
                    health_checks: vec![],
                }
            })
            .collect()
    }
}

#[async_trait]
impl PlatformAdapter for OpenShiftAdapter {
    fn identity(&self) -> &PlatformIdentity {
        &self.identity
    }

    async fn ping(&self) -> IndrajalaResult<bool> {
        let nodes: Api<Node> = Api::all(self.client.clone());
        nodes
            .list(&ListParams::default().limit(1))
            .await
            .map(|_| true)
            .map_err(|e| indrajala_core::IndrajalaError::Kubernetes(e.to_string()))
    }

    async fn scan(&self) -> IndrajalaResult<PlatformSnapshot> {
        let start = std::time::Instant::now();
        info!(platform = %self.identity.name, "Starting OpenShift scan");

        let mut snapshot = PlatformSnapshot::new(self.identity.clone());
        snapshot.nodes = self.collect_nodes().await;
        snapshot.workloads = self.collect_pods().await;
        snapshot.scan_duration_ms = start.elapsed().as_millis() as u64;

        info!(
            platform = %self.identity.name,
            nodes = snapshot.nodes.len(),
            workloads = snapshot.workloads.len(),
            duration_ms = snapshot.scan_duration_ms,
            "OpenShift scan complete"
        );

        Ok(snapshot)
    }

    async fn watch_events(
        &self,
        _tx: tokio::sync::mpsc::Sender<InfraEvent>,
    ) -> IndrajalaResult<()> {
        Ok(())
    }

    async fn collect_diagnostics(&self, output_dir: &std::path::Path) -> IndrajalaResult<()> {
        info!(platform = %self.identity.name, output = %output_dir.display(), "Collecting OpenShift diagnostics");
        Ok(())
    }

    async fn execute_action(
        &self,
        action: &str,
        target: &str,
        dry_run: bool,
    ) -> IndrajalaResult<String> {
        if dry_run {
            return Ok(format!("[DRY-RUN] Would execute on {}: {}", target, action));
        }
        Err(IndrajalaError::NotSupported {
            platform: "openshift".to_string(),
            feature: "live mutation through OpenShift fallback adapter; use the Kubernetes-compatible adapter path with approval".to_string(),
        })
    }
}
