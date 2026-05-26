use chrono::Utc;
use futures::StreamExt;
use indrajala_core::uil::{
    EventSeverity, InfraEvent, NetworkResource, Node as UilNode, NodeRole, NodeStatus,
    ResourceUsage, Workload, WorkloadKind, WorkloadStatus,
};
use k8s_openapi::api::core::v1::{Event, Node as K8sNode, Pod, Service};
use kube::api::Api;
use kube::runtime::{watcher, WatchStreamExt};
use kube::Client;
use std::collections::HashMap;
use tracing::warn;
use uuid::Uuid;

pub struct InformerEngine {
    client: Client,
    platform_id: Uuid,
}

impl InformerEngine {
    pub async fn new(platform_id: Uuid) -> anyhow::Result<Self> {
        let client = Client::try_default().await?;
        Ok(Self {
            client,
            platform_id,
        })
    }

    pub async fn new_with_credentials(
        platform_id: Uuid,
        api_url: Option<&str>,
        token: Option<&str>,
    ) -> anyhow::Result<Self> {
        let client = if api_url.is_none() && token.is_none() {
            Client::try_default().await?
        } else {
            let config = resolve_config(api_url, token).await?;
            Client::try_from(config)?
        };
        Ok(Self {
            client,
            platform_id,
        })
    }

    /// Watch Pod events and map them to UIL Workload format.
    pub fn watch_pods(&self) -> impl futures::Stream<Item = Workload> {
        let api = Api::<Pod>::all(self.client.clone());
        let watcher_config = watcher::Config::default();
        let platform_id = self.platform_id;

        watcher(api, watcher_config)
            .default_backoff()
            .touched_objects()
            .filter_map(move |res| {
                let platform_id = platform_id;
                async move {
                    match res {
                        Ok(pod) => Some(map_pod_to_workload(&pod, platform_id)),
                        Err(e) => {
                            warn!("State-observer pods watcher error: {}", e);
                            None
                        }
                    }
                }
            })
    }

    /// Watch Node events and map them to UIL Node format.
    pub fn watch_nodes(&self) -> impl futures::Stream<Item = UilNode> {
        let api = Api::<K8sNode>::all(self.client.clone());
        let watcher_config = watcher::Config::default();
        let platform_id = self.platform_id;

        watcher(api, watcher_config)
            .default_backoff()
            .touched_objects()
            .filter_map(move |res| {
                let platform_id = platform_id;
                async move {
                    match res {
                        Ok(node) => Some(map_node_to_uil_node(&node, platform_id)),
                        Err(e) => {
                            warn!("State-observer nodes watcher error: {}", e);
                            None
                        }
                    }
                }
            })
    }

    /// Watch Service events and map them to UIL NetworkResource format.
    pub fn watch_services(&self) -> impl futures::Stream<Item = NetworkResource> {
        let api = Api::<Service>::all(self.client.clone());
        let watcher_config = watcher::Config::default();
        let platform_id = self.platform_id;

        watcher(api, watcher_config)
            .default_backoff()
            .touched_objects()
            .filter_map(move |res| {
                let platform_id = platform_id;
                async move {
                    match res {
                        Ok(svc) => Some(map_service_to_network_resource(&svc, platform_id)),
                        Err(e) => {
                            warn!("State-observer services watcher error: {}", e);
                            None
                        }
                    }
                }
            })
    }

    /// Watch Event events and map them to UIL InfraEvent format.
    pub fn watch_events(&self) -> impl futures::Stream<Item = InfraEvent> {
        let api = Api::<Event>::all(self.client.clone());
        let watcher_config = watcher::Config::default();
        let platform_id = self.platform_id;

        watcher(api, watcher_config)
            .default_backoff()
            .touched_objects()
            .filter_map(move |res| {
                let platform_id = platform_id;
                async move {
                    match res {
                        Ok(event) => Some(map_event_to_infra_event(&event, platform_id)),
                        Err(e) => {
                            warn!("State-observer events watcher error: {}", e);
                            None
                        }
                    }
                }
            })
    }
}

// ── Mapper Functions ──────────────────────────────────────────────────────

fn map_pod_to_workload(pod: &Pod, platform_id: Uuid) -> Workload {
    let name = pod
        .metadata
        .name
        .clone()
        .unwrap_or_else(|| "unknown".to_string());
    let namespace = pod.metadata.namespace.clone();

    let status = if let Some(ref status) = pod.status {
        match status.phase.as_deref() {
            Some("Running") => WorkloadStatus::Running,
            Some("Pending") => WorkloadStatus::Pending,
            Some("Failed") => WorkloadStatus::Failed,
            Some("Succeeded") => WorkloadStatus::Success,
            _ => WorkloadStatus::Unknown,
        }
    } else {
        WorkloadStatus::Unknown
    };

    let image = pod
        .spec
        .as_ref()
        .and_then(|spec| spec.containers.first())
        .map(|c| c.image.clone().unwrap_or_default());

    let node = pod.spec.as_ref().and_then(|spec| spec.node_name.clone());

    let labels = pod
        .metadata
        .labels
        .clone()
        .unwrap_or_default()
        .into_iter()
        .collect();
    let annotations = pod
        .metadata
        .annotations
        .clone()
        .unwrap_or_default()
        .into_iter()
        .collect();

    let created_at = pod
        .metadata
        .creation_timestamp
        .as_ref()
        .map(|t| t.0)
        .unwrap_or_else(Utc::now);

    Workload {
        id: Uuid::new_v4(),
        name,
        namespace,
        kind: WorkloadKind::Pod,
        status,
        image,
        node,
        platform_id,
        resource_usage: ResourceUsage::default(),
        labels,
        annotations,
        restart_count: 0,
        created_at,
        updated_at: Utc::now(),
        health_checks: Vec::new(),
    }
}

fn map_node_to_uil_node(node: &K8sNode, platform_id: Uuid) -> UilNode {
    let name = node
        .metadata
        .name
        .clone()
        .unwrap_or_else(|| "unknown".to_string());
    let hostname = name.clone();

    let mut ip_addresses = Vec::new();
    let mut status = NodeStatus::Unknown;

    if let Some(ref status_info) = node.status {
        if let Some(ref addresses) = status_info.addresses {
            for addr in addresses {
                ip_addresses.push(addr.address.clone());
            }
        }
        if let Some(ref conditions) = status_info.conditions {
            for cond in conditions {
                if cond.type_ == "Ready" {
                    if cond.status == "True" {
                        status = NodeStatus::Ready;
                    } else {
                        status = NodeStatus::NotReady;
                    }
                }
            }
        }
    }

    let labels = node
        .metadata
        .labels
        .clone()
        .unwrap_or_default()
        .into_iter()
        .collect();

    let created_at = node
        .metadata
        .creation_timestamp
        .as_ref()
        .map(|t| t.0)
        .unwrap_or_else(Utc::now);

    UilNode {
        id: Uuid::new_v4(),
        name,
        hostname,
        ip_addresses,
        role: NodeRole::Worker,
        status,
        platform_id,
        os_image: None,
        kernel_version: None,
        container_runtime: None,
        hardware: None,
        resource_usage: ResourceUsage::default(),
        labels,
        region: None,
        zone: None,
        instance_type: None,
        kubelet_version: None,
        conditions: Vec::new(),
        created_at,
        updated_at: Utc::now(),
    }
}

fn map_service_to_network_resource(svc: &Service, platform_id: Uuid) -> NetworkResource {
    let name = svc
        .metadata
        .name
        .clone()
        .unwrap_or_else(|| "unknown".to_string());
    let namespace = svc.metadata.namespace.clone();

    let mut ports = Vec::new();
    if let Some(ref spec) = svc.spec {
        if let Some(ref svc_ports) = spec.ports {
            for p in svc_ports {
                ports.push(p.port as u16);
            }
        }
    }

    let labels = svc
        .metadata
        .labels
        .clone()
        .unwrap_or_default()
        .into_iter()
        .collect();

    NetworkResource {
        id: Uuid::new_v4(),
        name,
        kind: "Service".to_string(),
        namespace,
        platform_id,
        endpoints: Vec::new(),
        ports,
        protocol: Some("TCP".to_string()),
        labels,
    }
}

fn map_event_to_infra_event(event: &Event, platform_id: Uuid) -> InfraEvent {
    let message = event.message.clone().unwrap_or_default();
    let source = event
        .source
        .as_ref()
        .and_then(|s| s.component.clone())
        .unwrap_or_else(|| "unknown".to_string());
    let kind = event.reason.clone().unwrap_or_else(|| "Event".to_string());

    let severity = match event.type_.as_deref() {
        Some("Warning") => EventSeverity::Warning,
        Some("Error") => EventSeverity::Error,
        _ => EventSeverity::Info,
    };

    let resource_name = event.involved_object.name.clone();
    let namespace = event.involved_object.namespace.clone();

    let occurred_at = event
        .last_timestamp
        .as_ref()
        .map(|t| t.0)
        .unwrap_or_else(Utc::now);

    let count = event.count.unwrap_or(1) as u32;

    InfraEvent {
        id: Uuid::new_v4(),
        platform_id,
        source,
        kind,
        severity,
        message,
        metadata: HashMap::new(),
        resource_name,
        namespace,
        raw: None,
        occurred_at,
        count,
    }
}

async fn resolve_config(
    api_url: Option<&str>,
    token: Option<&str>,
) -> anyhow::Result<kube::Config> {
    if let Some(raw) = token {
        if looks_like_kubeconfig(raw) {
            let kc = kube::config::Kubeconfig::from_yaml(raw)
                .map_err(|e| anyhow::anyhow!("kubeconfig parse error: {e}"))?;
            let mut config = kube::Config::from_custom_kubeconfig(
                kc,
                &kube::config::KubeConfigOptions::default(),
            )
            .await
            .map_err(|e| anyhow::anyhow!("kubeconfig load error: {e}"))?;
            config.accept_invalid_certs = true;
            return Ok(config);
        }
    }

    if let (Some(url), Some(tok)) = (api_url, token) {
        let parsed = url
            .parse()
            .map_err(|e| anyhow::anyhow!("invalid api_url '{url}': {e}"))?;
        let mut config = kube::Config::new(parsed);
        config.auth_info.token = Some(tok.to_string().into());
        config.accept_invalid_certs = true;
        return Ok(config);
    }

    kube::Config::infer()
        .await
        .map_err(|e| anyhow::anyhow!("Config::infer failed: {e}"))
}

fn looks_like_kubeconfig(s: &str) -> bool {
    let head = s.trim_start();
    head.starts_with("apiVersion:")
        || head.starts_with("kind: Config")
        || (head.contains("\napiVersion:") && head.contains("kind: Config"))
}
