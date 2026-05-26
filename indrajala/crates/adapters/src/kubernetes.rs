use anyhow::Result;
use async_trait::async_trait;
use chrono::Utc;
use k8s_openapi::api::apps::v1::Deployment;
use k8s_openapi::api::core::v1::{
    Event, Namespace, Node, PersistentVolume, PersistentVolumeClaim, Pod, Service,
};
use kube::{
    api::{Api, ApiResource, DynamicObject, ListParams, Patch, PatchParams, ResourceExt},
    config::{KubeConfigOptions, Kubeconfig},
    Client, Config, Resource,
};
use serde_json::json;
use simd_json::prelude::{ValueAsArray, ValueAsScalar, ValueObjectAccess};
use tracing::{error, info, warn};
use uuid::Uuid;

use indrajala_core::{
    uil::Node as UilNode, EventSeverity, FastJsonParser, IndrajalaError, IndrajalaResult,
    InfraEvent, JsonPathExt, NetworkResource, NodeCondition, NodeRole, NodeStatus as UilNodeStatus,
    PlatformAdapter, PlatformIdentity, PlatformSnapshot, PlatformType, ResourceUsage,
    StorageResource, StorageStatus, Workload, WorkloadKind, WorkloadStatus,
};

pub struct KubernetesAdapter {
    identity: PlatformIdentity,
    client: Client,
    _is_openshift: bool,
}

impl KubernetesAdapter {
    /// Smart constructor. Accepts:
    ///   • Plain bearer token     (`Some(api_url)`, `Some(<opaque token>)`)
    ///   • Kubeconfig YAML        (any of `api_url`/`token` starts with `apiVersion:`,
    ///                              or `token` parses as a Kubeconfig document)
    ///   • Nothing                → falls back to `Config::infer()` (in-cluster
    ///                              service account or `~/.kube/config`).
    ///
    /// Always sets `accept_invalid_certs = true` because INDRAJĀLA targets
    /// on-prem / CRC / OKD clusters where the API server typically uses a
    /// self-signed certificate the host has not been told to trust.
    pub async fn new(
        name: impl Into<String>,
        api_url: Option<&str>,
        token: Option<&str>,
        _proxy: Option<&str>,
    ) -> Result<Self> {
        let config = Self::resolve_config(api_url, token).await?;
        Self::from_config(config, name).await
    }

    /// Build the adapter from a kubeconfig YAML string directly. Lets the
    /// caller skip the heuristics in `new()`.
    pub async fn from_kubeconfig_yaml(name: impl Into<String>, yaml: &str) -> Result<Self> {
        let kc = Kubeconfig::from_yaml(yaml)
            .map_err(|e| anyhow::anyhow!("kubeconfig parse error: {e}"))?;
        let mut config = Config::from_custom_kubeconfig(kc, &KubeConfigOptions::default())
            .await
            .map_err(|e| anyhow::anyhow!("kubeconfig load error: {e}"))?;
        config.accept_invalid_certs = true;
        Self::from_config(config, name).await
    }

    async fn resolve_config(api_url: Option<&str>, token: Option<&str>) -> Result<Config> {
        // 1. If the "token" actually looks like a Kubeconfig YAML, take that path.
        if let Some(raw) = token {
            if Self::looks_like_kubeconfig(raw) {
                let kc = Kubeconfig::from_yaml(raw)
                    .map_err(|e| anyhow::anyhow!("kubeconfig parse error: {e}"))?;
                let mut config = Config::from_custom_kubeconfig(kc, &KubeConfigOptions::default())
                    .await
                    .map_err(|e| anyhow::anyhow!("kubeconfig load error: {e}"))?;
                config.accept_invalid_certs = true;
                return Ok(config);
            }
        }

        // 2. URL + opaque bearer token.
        if let (Some(url), Some(tok)) = (api_url, token) {
            let parsed = url
                .parse()
                .map_err(|e| anyhow::anyhow!("invalid api_url '{url}': {e}"))?;
            let mut config = Config::new(parsed);
            config.auth_info.token = Some(tok.to_string().into());
            config.accept_invalid_certs = true;
            return Ok(config);
        }

        // 3. Nothing supplied — infer (in-cluster / ~/.kube/config).
        Config::infer()
            .await
            .map_err(|e| anyhow::anyhow!("Config::infer failed: {e}"))
    }

    fn looks_like_kubeconfig(s: &str) -> bool {
        let head = s.trim_start();
        // A Kubeconfig is YAML that contains `apiVersion:` and `kind: Config`.
        // Bearer tokens / JWTs never contain a colon-newline structure.
        head.starts_with("apiVersion:")
            || head.starts_with("kind: Config")
            || (head.contains("\napiVersion:") && head.contains("kind: Config"))
    }

    async fn from_config(config: Config, name: impl Into<String>) -> Result<Self> {
        let client = Client::try_from(config)
            .map_err(|e| anyhow::anyhow!("kube client init failed: {e}"))?;
        let identity = PlatformIdentity::new(name, PlatformType::Kubernetes);
        let is_openshift = Self::detect_openshift(&client).await;
        info!(
            cluster = %identity.name,
            openshift = is_openshift,
            "Kubernetes adapter initialized"
        );
        Ok(Self {
            identity,
            client,
            _is_openshift: is_openshift,
        })
    }

    /// Borrow the underlying kube::Client for ad-hoc operations such as the
    /// agentic tool handlers in `crates/web/src/handlers/tools.rs`. Cheap to
    /// clone; the Client wraps an Arc internally.
    pub fn client(&self) -> Client {
        self.client.clone()
    }

    async fn detect_openshift(client: &Client) -> bool {
        let ar = ApiResource {
            group: "config.openshift.io".to_string(),
            version: "v1".to_string(),
            api_version: "config.openshift.io/v1".to_string(),
            kind: "ClusterVersion".to_string(),
            plural: "clusterversions".to_string(),
        };
        let api: Api<DynamicObject> = Api::all_with(client.clone(), &ar);
        api.list(&ListParams::default()).await.is_ok()
    }

    async fn collect_nodes(&self) -> Vec<UilNode> {
        let nodes: Api<Node> = Api::all(self.client.clone());
        let list = match nodes.list(&ListParams::default().limit(500)).await {
            Ok(l) => l,
            Err(e) => {
                error!("Failed to list nodes: {e}");
                return vec![];
            }
        };

        list.items
            .iter()
            .map(|n| {
                let name = n.name_any();
                let status = n.status.as_ref();

                let ip_addresses = status
                    .and_then(|s| s.addresses.as_deref())
                    .unwrap_or(&[])
                    .iter()
                    .map(|a| a.address.clone())
                    .collect();

                let role = {
                    let labels = n.labels();
                    if labels.contains_key("node-role.kubernetes.io/master")
                        || labels.contains_key("node-role.kubernetes.io/control-plane")
                    {
                        NodeRole::Master
                    } else if labels.contains_key("node-role.kubernetes.io/infra") {
                        NodeRole::Infra
                    } else {
                        NodeRole::Worker
                    }
                };

                let ready = status
                    .and_then(|s| s.conditions.as_deref())
                    .unwrap_or(&[])
                    .iter()
                    .find(|c| c.type_ == "Ready")
                    .map(|c| c.status == "True")
                    .unwrap_or(false);

                let os_image = status
                    .and_then(|s| s.node_info.as_ref())
                    .map(|i| i.os_image.clone());
                let kernel = status
                    .and_then(|s| s.node_info.as_ref())
                    .map(|i| i.kernel_version.clone());
                let container_runtime = status
                    .and_then(|s| s.node_info.as_ref())
                    .map(|i| i.container_runtime_version.clone());

                let conditions = status
                    .and_then(|s| s.conditions.as_deref())
                    .unwrap_or(&[])
                    .iter()
                    .map(|condition| NodeCondition {
                        condition_type: condition.type_.clone(),
                        status: condition.status == "True",
                        reason: condition.reason.clone(),
                        message: condition.message.clone(),
                        last_transition: condition
                            .last_transition_time
                            .as_ref()
                            .map(|time| time.0)
                            .unwrap_or_else(Utc::now),
                    })
                    .collect();

                UilNode {
                    id: Uuid::new_v4(),
                    name: name.clone(),
                    hostname: name,
                    ip_addresses,
                    role,
                    status: if ready {
                        UilNodeStatus::Ready
                    } else {
                        UilNodeStatus::NotReady
                    },
                    platform_id: self.identity.id,
                    os_image,
                    kernel_version: kernel,
                    container_runtime,
                    hardware: None,
                    resource_usage: ResourceUsage {
                        cpu_limit: status
                            .and_then(|s| s.allocatable.as_ref())
                            .and_then(|allocatable| allocatable.get("cpu"))
                            .map(|quantity| parse_cpu_to_cores(&quantity.0))
                            .unwrap_or_default(),
                        memory_limit: status
                            .and_then(|s| s.allocatable.as_ref())
                            .and_then(|allocatable| allocatable.get("memory"))
                            .map(|quantity| parse_memory_to_bytes(&quantity.0))
                            .unwrap_or_default(),
                        ..ResourceUsage::default()
                    },
                    labels: n
                        .labels()
                        .into_iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                    region: n.labels().get("topology.kubernetes.io/region").cloned(),
                    zone: n.labels().get("topology.kubernetes.io/zone").cloned(),
                    instance_type: n.labels().get("node.kubernetes.io/instance-type").cloned(),
                    kubelet_version: n
                        .status
                        .as_ref()
                        .and_then(|s| s.node_info.as_ref())
                        .map(|i| i.kubelet_version.clone()),
                    conditions,
                    created_at: Utc::now(),
                    updated_at: Utc::now(),
                }
            })
            .collect()
    }

    async fn collect_workloads(&self) -> Vec<Workload> {
        let mut workloads = vec![];

        let pods: Api<Pod> = Api::all(self.client.clone());
        let list = match pods.list(&ListParams::default().limit(500)).await {
            Ok(l) => l,
            Err(e) => {
                error!("Failed to list pods: {e}");
                return workloads;
            }
        };

        for pod in &list.items {
            let phase = pod
                .status
                .as_ref()
                .and_then(|s| s.phase.as_deref())
                .unwrap_or("Unknown");

            let status = match phase {
                "Running" => WorkloadStatus::Running,
                "Pending" => WorkloadStatus::Pending,
                "Succeeded" => WorkloadStatus::Stopped,
                "Failed" => WorkloadStatus::Failed,
                _ => WorkloadStatus::Unknown,
            };

            let restart_count = pod
                .status
                .as_ref()
                .and_then(|s| s.container_statuses.as_deref())
                .unwrap_or(&[])
                .iter()
                .map(|cs| cs.restart_count as u32)
                .sum();

            let image = pod
                .spec
                .as_ref()
                .and_then(|s| s.containers.first())
                .and_then(|c| c.image.clone());

            let mut usage = ResourceUsage::default();
            if let Some(spec) = pod.spec.as_ref() {
                for container in &spec.containers {
                    if let Some(resources) = &container.resources {
                        if let Some(requests) = &resources.requests {
                            usage.cpu_cores += requests
                                .get("cpu")
                                .map(|quantity| parse_cpu_to_cores(&quantity.0))
                                .unwrap_or_default();
                            usage.memory_bytes += requests
                                .get("memory")
                                .map(|quantity| parse_memory_to_bytes(&quantity.0))
                                .unwrap_or_default();
                        }
                        if let Some(limits) = &resources.limits {
                            usage.cpu_limit += limits
                                .get("cpu")
                                .map(|quantity| parse_cpu_to_cores(&quantity.0))
                                .unwrap_or_default();
                            usage.memory_limit += limits
                                .get("memory")
                                .map(|quantity| parse_memory_to_bytes(&quantity.0))
                                .unwrap_or_default();
                        }
                    }
                }
            }

            workloads.push(Workload {
                id: Uuid::new_v4(),
                name: pod.name_any(),
                namespace: pod.namespace(),
                kind: WorkloadKind::Container,
                status,
                image,
                node: pod.spec.as_ref().and_then(|s| s.node_name.clone()),
                platform_id: self.identity.id,
                resource_usage: usage,
                labels: pod
                    .labels()
                    .into_iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
                annotations: pod
                    .annotations()
                    .into_iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
                restart_count,
                created_at: Utc::now(),
                updated_at: Utc::now(),
                health_checks: vec![],
            });
        }

        workloads
    }

    async fn collect_namespaces(&self) -> Vec<Workload> {
        let namespaces: Api<Namespace> = Api::all(self.client.clone());
        let list = match namespaces.list(&ListParams::default().limit(500)).await {
            Ok(l) => l,
            Err(e) => {
                warn!("Failed to list namespaces: {e}");
                return vec![];
            }
        };

        list.items
            .iter()
            .map(|namespace| Workload {
                id: Uuid::new_v4(),
                name: namespace.name_any(),
                namespace: None,
                kind: WorkloadKind::Project,
                status: namespace
                    .status
                    .as_ref()
                    .and_then(|status| status.phase.as_deref())
                    .map(|phase| {
                        if phase == "Active" {
                            WorkloadStatus::Running
                        } else {
                            WorkloadStatus::Unknown
                        }
                    })
                    .unwrap_or(WorkloadStatus::Unknown),
                image: None,
                node: None,
                platform_id: self.identity.id,
                resource_usage: ResourceUsage::default(),
                labels: namespace
                    .labels()
                    .into_iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
                annotations: namespace
                    .annotations()
                    .into_iter()
                    .map(|(k, v)| (k.clone(), v.clone()))
                    .collect(),
                restart_count: 0,
                created_at: namespace
                    .meta()
                    .creation_timestamp
                    .as_ref()
                    .map(|time| time.0)
                    .unwrap_or_else(Utc::now),
                updated_at: Utc::now(),
                health_checks: vec![],
            })
            .collect()
    }

    async fn collect_networks(&self) -> Vec<NetworkResource> {
        let services: Api<Service> = Api::all(self.client.clone());
        let list = match services.list(&ListParams::default().limit(500)).await {
            Ok(l) => l,
            Err(e) => {
                warn!("Failed to list services: {e}");
                return vec![];
            }
        };

        list.items
            .iter()
            .map(|service| {
                let spec = service.spec.as_ref();
                NetworkResource {
                    id: Uuid::new_v4(),
                    name: service.name_any(),
                    kind: spec
                        .and_then(|spec| spec.type_.clone())
                        .unwrap_or_else(|| "ClusterIP".to_string()),
                    namespace: service.namespace(),
                    platform_id: self.identity.id,
                    endpoints: spec
                        .and_then(|spec| spec.cluster_ip.clone())
                        .into_iter()
                        .collect(),
                    ports: spec
                        .and_then(|spec| spec.ports.as_deref())
                        .unwrap_or(&[])
                        .iter()
                        .filter_map(|port| u16::try_from(port.port).ok())
                        .collect(),
                    protocol: spec
                        .and_then(|spec| spec.ports.as_deref())
                        .and_then(|ports| ports.first())
                        .and_then(|port| port.protocol.clone()),
                    labels: service
                        .labels()
                        .into_iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                }
            })
            .collect()
    }

    async fn collect_storage(&self) -> Vec<StorageResource> {
        let mut storage = Vec::new();
        let pvcs: Api<PersistentVolumeClaim> = Api::all(self.client.clone());
        if let Ok(list) = pvcs.list(&ListParams::default().limit(500)).await {
            storage.extend(list.items.iter().map(|pvc| {
                let status = pvc.status.as_ref();
                StorageResource {
                    id: Uuid::new_v4(),
                    name: pvc.name_any(),
                    kind: "PersistentVolumeClaim".to_string(),
                    namespace: pvc.namespace(),
                    platform_id: self.identity.id,
                    capacity_bytes: status
                        .and_then(|status| status.capacity.as_ref())
                        .and_then(|capacity| capacity.get("storage"))
                        .map(|quantity| parse_memory_to_bytes(&quantity.0))
                        .unwrap_or_default(),
                    used_bytes: 0,
                    status: match status.and_then(|status| status.phase.as_deref()) {
                        Some("Bound") => StorageStatus::Bound,
                        Some("Lost") => StorageStatus::Failed,
                        Some("Pending") => StorageStatus::Unknown,
                        _ => StorageStatus::Unknown,
                    },
                    storage_class: pvc
                        .spec
                        .as_ref()
                        .and_then(|spec| spec.storage_class_name.clone()),
                    labels: pvc
                        .labels()
                        .into_iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                }
            }));
        }

        let pvs: Api<PersistentVolume> = Api::all(self.client.clone());
        if let Ok(list) = pvs.list(&ListParams::default().limit(500)).await {
            storage.extend(list.items.iter().map(|pv| {
                let status = pv.status.as_ref();
                StorageResource {
                    id: Uuid::new_v4(),
                    name: pv.name_any(),
                    kind: "PersistentVolume".to_string(),
                    namespace: None,
                    platform_id: self.identity.id,
                    capacity_bytes: pv
                        .spec
                        .as_ref()
                        .and_then(|spec| spec.capacity.as_ref())
                        .and_then(|capacity| capacity.get("storage"))
                        .map(|quantity| parse_memory_to_bytes(&quantity.0))
                        .unwrap_or_default(),
                    used_bytes: 0,
                    status: match status.and_then(|status| status.phase.as_deref()) {
                        Some("Available") => StorageStatus::Available,
                        Some("Bound") => StorageStatus::Bound,
                        Some("Released") => StorageStatus::Released,
                        Some("Failed") => StorageStatus::Failed,
                        _ => StorageStatus::Unknown,
                    },
                    storage_class: pv
                        .spec
                        .as_ref()
                        .and_then(|spec| spec.storage_class_name.clone()),
                    labels: pv
                        .labels()
                        .into_iter()
                        .map(|(k, v)| (k.clone(), v.clone()))
                        .collect(),
                }
            }));
        }

        storage
    }

    async fn collect_events(&self) -> Vec<InfraEvent> {
        let events: Api<Event> = Api::all(self.client.clone());
        let list = match events.list(&ListParams::default().limit(200)).await {
            Ok(l) => l,
            Err(e) => {
                error!("Failed to list events: {e}");
                return vec![];
            }
        };

        list.items
            .iter()
            .filter(|e| e.type_.as_deref() == Some("Warning"))
            .map(|e| {
                let severity = EventSeverity::Warning;
                let mut ev = InfraEvent::new(
                    self.identity.id,
                    e.reporting_component
                        .clone()
                        .unwrap_or_else(|| "kubernetes".to_string()),
                    e.reason.clone().unwrap_or_else(|| "Unknown".to_string()),
                    severity,
                    e.message.clone().unwrap_or_default(),
                );
                ev.resource_name = e.involved_object.name.clone();
                ev.namespace = e.namespace();
                ev.count = e.count.unwrap_or(1) as u32;
                ev
            })
            .collect()
    }

    async fn collect_openshift_status_events(&self) -> Vec<InfraEvent> {
        if !self._is_openshift {
            return Vec::new();
        }

        let mut events = Vec::new();
        events.extend(
            self.collect_openshift_resource_status(
                "ClusterOperator",
                "clusteroperators",
                "openshift.clusteroperator",
            )
            .await,
        );
        events.extend(
            self.collect_openshift_resource_status(
                "ClusterVersion",
                "clusterversions",
                "openshift.clusterversion",
            )
            .await,
        );
        events
    }

    async fn collect_openshift_resource_status(
        &self,
        kind: &str,
        plural: &str,
        source: &str,
    ) -> Vec<InfraEvent> {
        let ar = ApiResource {
            group: "config.openshift.io".to_string(),
            version: "v1".to_string(),
            api_version: "config.openshift.io/v1".to_string(),
            kind: kind.to_string(),
            plural: plural.to_string(),
        };
        let api: Api<DynamicObject> = Api::all_with(self.client.clone(), &ar);
        let list = match api.list(&ListParams::default().limit(200)).await {
            Ok(list) => list,
            Err(error) => {
                warn!("Failed to list OpenShift {kind}: {error}");
                return Vec::new();
            }
        };

        list.items
            .iter()
            .map(|object| {
                let name = object.name_any();
                let degraded = condition_status(&object.data, "Degraded")
                    .map(|status| status == "True")
                    .unwrap_or(false)
                    || condition_status(&object.data, "Failing")
                        .map(|status| status == "True")
                        .unwrap_or(false);
                let progressing = condition_status(&object.data, "Progressing")
                    .map(|status| status == "True")
                    .unwrap_or(false);
                let available = condition_status(&object.data, "Available")
                    .map(|status| status == "True")
                    .unwrap_or(true);
                let severity = if degraded {
                    EventSeverity::Error
                } else if progressing || !available {
                    EventSeverity::Warning
                } else {
                    EventSeverity::Info
                };
                let mut event = InfraEvent::new(
                    self.identity.id,
                    source,
                    kind,
                    severity,
                    format!("{kind} {name} status discovered"),
                );
                event.resource_name = Some(name.clone());
                event.raw = Some(serde_json::json!({
                    "apiVersion": "config.openshift.io/v1",
                    "kind": kind,
                    "metadata": { "name": name },
                    "data": object.data.clone(),
                }));
                event
            })
            .collect()
    }

    pub async fn collect_metrics_fast(
        &self,
        raw_metrics_json: &str,
    ) -> Result<Vec<(String, f64)>, Box<dyn std::error::Error>> {
        let mut parser = FastJsonParser::new();
        let mut buffer = FastJsonParser::pad_buffer(raw_metrics_json);
        let value = parser.parse_value(&mut buffer)?;

        let mut results = Vec::new();

        if let Some(items) = value.get("items").and_then(|i| i.as_array()) {
            for item in items.iter() {
                if let (Some(name), Some(usage)) = (
                    item.path("metadata.name").and_then(|n| n.as_str()),
                    item.path("usage.cpu").and_then(|u| u.as_str()),
                ) {
                    let cpu_cores = parse_cpu_to_cores(usage);
                    results.push((name.to_string(), cpu_cores));
                }
            }
        }

        Ok(results)
    }

    async fn cordon_node(&self, target: &str) -> IndrajalaResult<String> {
        let node_name = node_name_from_target(target)?;
        let nodes: Api<Node> = Api::all(self.client.clone());
        let patch = json!({ "spec": { "unschedulable": true } });
        nodes
            .patch(&node_name, &PatchParams::default(), &Patch::Merge(&patch))
            .await
            .map_err(|error| IndrajalaError::Kubernetes(error.to_string()))?;
        Ok(format!(
            "Cordoned node {node_name}; spec.unschedulable=true. Pod eviction/drain remains a separate approved step."
        ))
    }

    async fn restart_deployment(&self, target: &str) -> IndrajalaResult<String> {
        let (namespace, deployment_name) = deployment_ref_from_target(target)?;
        let deployments: Api<Deployment> = Api::namespaced(self.client.clone(), &namespace);
        let restarted_at = Utc::now().to_rfc3339();
        let patch = json!({
            "spec": {
                "template": {
                    "metadata": {
                        "annotations": {
                            "kubectl.kubernetes.io/restartedAt": restarted_at,
                            "indrajala.io/restarted-at": restarted_at,
                        }
                    }
                }
            }
        });
        deployments
            .patch(
                &deployment_name,
                &PatchParams::default(),
                &Patch::Merge(&patch),
            )
            .await
            .map_err(|error| IndrajalaError::Kubernetes(error.to_string()))?;
        Ok(format!(
            "Restarted deployment {namespace}/{deployment_name} with a pod-template annotation at {restarted_at}."
        ))
    }
}

fn condition_status(data: &serde_json::Value, condition_type: &str) -> Option<String> {
    data.get("status")
        .and_then(|status| status.get("conditions"))
        .and_then(|conditions| conditions.as_array())
        .and_then(|conditions| {
            conditions.iter().find_map(|condition| {
                let type_matches = condition
                    .get("type")
                    .and_then(|value| value.as_str())
                    .map(|value| value == condition_type)
                    .unwrap_or(false);
                if type_matches {
                    condition
                        .get("status")
                        .and_then(|value| value.as_str())
                        .map(|value| value.to_string())
                } else {
                    None
                }
            })
        })
}

async fn enrich_node_metrics(client: Client, nodes: &mut [UilNode]) {
    let ar = ApiResource {
        group: "metrics.k8s.io".to_string(),
        version: "v1beta1".to_string(),
        api_version: "metrics.k8s.io/v1beta1".to_string(),
        kind: "NodeMetrics".to_string(),
        plural: "nodes".to_string(),
    };
    let api: Api<DynamicObject> = Api::all_with(client, &ar);
    let Ok(metrics) = api.list(&ListParams::default().limit(500)).await else {
        return;
    };

    for metric in metrics.items {
        let name = metric.name_any();
        let Some(node) = nodes.iter_mut().find(|node| node.name == name) else {
            continue;
        };
        if let Some(usage) = metric.data.get("usage").and_then(|value| value.as_object()) {
            node.resource_usage.cpu_cores = usage
                .get("cpu")
                .and_then(|value| value.as_str())
                .map(parse_cpu_to_cores)
                .unwrap_or_default();
            node.resource_usage.memory_bytes = usage
                .get("memory")
                .and_then(|value| value.as_str())
                .map(parse_memory_to_bytes)
                .unwrap_or_default();
        }
    }
}

fn parse_cpu_to_cores(cpu_str: &str) -> f64 {
    cpu_str
        .trim_end_matches('n')
        .parse::<f64>()
        .map(|n| n / 1_000_000_000.0)
        .or_else(|_| {
            cpu_str
                .trim_end_matches('u')
                .parse::<f64>()
                .map(|u| u / 1_000_000.0)
        })
        .or_else(|_| {
            cpu_str
                .trim_end_matches('m')
                .parse::<f64>()
                .map(|m| m / 1000.0)
        })
        .unwrap_or_else(|_| cpu_str.parse::<f64>().unwrap_or(0.0))
}

fn parse_memory_to_bytes(memory_str: &str) -> u64 {
    let trimmed = memory_str.trim();
    let split_at = trimmed
        .find(|ch: char| !ch.is_ascii_digit() && ch != '.')
        .unwrap_or(trimmed.len());
    let number = trimmed[..split_at].parse::<f64>().unwrap_or_default();
    let unit = &trimmed[split_at..];
    let multiplier = match unit {
        "Ki" => 1024.0,
        "Mi" => 1024.0 * 1024.0,
        "Gi" => 1024.0 * 1024.0 * 1024.0,
        "Ti" => 1024.0 * 1024.0 * 1024.0 * 1024.0,
        "K" | "k" => 1_000.0,
        "M" => 1_000_000.0,
        "G" => 1_000_000_000.0,
        "T" => 1_000_000_000_000.0,
        _ => 1.0,
    };
    (number * multiplier).max(0.0) as u64
}

#[async_trait]
impl PlatformAdapter for KubernetesAdapter {
    fn identity(&self) -> &PlatformIdentity {
        &self.identity
    }

    async fn ping(&self) -> IndrajalaResult<bool> {
        let namespaces: Api<Namespace> = Api::all(self.client.clone());
        namespaces
            .list(&ListParams::default().limit(1))
            .await
            .map(|_| true)
            .map_err(|e| indrajala_core::IndrajalaError::Kubernetes(e.to_string()))
    }

    async fn scan(&self) -> IndrajalaResult<PlatformSnapshot> {
        let start = std::time::Instant::now();
        info!(platform = %self.identity.name, "Starting K8s scan");

        let mut snapshot = PlatformSnapshot::new(self.identity.clone());
        snapshot.nodes = self.collect_nodes().await;
        enrich_node_metrics(self.client.clone(), &mut snapshot.nodes).await;
        snapshot.workloads = self.collect_workloads().await;
        snapshot.workloads.extend(self.collect_namespaces().await);
        snapshot.networks = self.collect_networks().await;
        snapshot.storage = self.collect_storage().await;
        snapshot.events = self.collect_events().await;
        snapshot
            .events
            .extend(self.collect_openshift_status_events().await);
        snapshot.scan_duration_ms = start.elapsed().as_millis() as u64;

        info!(
            platform = %self.identity.name,
            nodes = snapshot.nodes.len(),
            workloads = snapshot.workloads.len(),
            events = snapshot.events.len(),
            duration_ms = snapshot.scan_duration_ms,
            "K8s scan complete"
        );

        Ok(snapshot)
    }

    async fn watch_events(
        &self,
        _tx: tokio::sync::mpsc::Sender<InfraEvent>,
    ) -> IndrajalaResult<()> {
        info!(platform = %self.identity.name, "Event watching not yet started (Phase 2)");
        Ok(())
    }

    async fn collect_diagnostics(&self, output_dir: &std::path::Path) -> IndrajalaResult<()> {
        info!(platform = %self.identity.name, output = %output_dir.display(), "Collecting K8s diagnostics");
        Ok(())
    }

    async fn execute_action(
        &self,
        action: &str,
        target: &str,
        dry_run: bool,
    ) -> IndrajalaResult<String> {
        let normalized = action.to_ascii_lowercase();
        if dry_run {
            return Ok(format!(
                "[DRY-RUN] Would execute '{action}' on '{target}'. Supported live actions: drain-node/cordon-node target node/<name>; restart-service/redeploy-workload target deployment/<namespace>/<name>."
            ));
        }

        warn!(action, target, "Executing K8s remediation");
        if normalized.contains("drain") || normalized.contains("cordon") {
            self.cordon_node(target).await
        } else if normalized.contains("redeploy") || normalized.contains("restart") {
            self.restart_deployment(target).await
        } else {
            Err(IndrajalaError::NotSupported {
                platform: "kubernetes".to_string(),
                feature: format!("live remediation action '{action}' on target '{target}'"),
            })
        }
    }
}

fn node_name_from_target(target: &str) -> IndrajalaResult<String> {
    let cleaned = target.trim().trim_matches('/');
    let parts: Vec<&str> = cleaned.split('/').filter(|part| !part.is_empty()).collect();
    let name = match parts.as_slice() {
        ["node", name] | ["nodes", name] => *name,
        [name] => *name,
        _ => {
            return Err(IndrajalaError::NotSupported {
                platform: "kubernetes".to_string(),
                feature: format!("node target format '{target}'"),
            });
        }
    };
    if name.trim().is_empty() || name == "unknown-node" {
        return Err(IndrajalaError::NotSupported {
            platform: "kubernetes".to_string(),
            feature: "node target requires a concrete node name".to_string(),
        });
    }
    Ok(name.to_string())
}

fn deployment_ref_from_target(target: &str) -> IndrajalaResult<(String, String)> {
    let cleaned = target.trim().trim_matches('/');
    let parts: Vec<&str> = cleaned.split('/').filter(|part| !part.is_empty()).collect();
    let (namespace, name) = match parts.as_slice() {
        ["deployment", namespace, name] | ["deployments", namespace, name] => (*namespace, *name),
        [namespace, name] => (*namespace, *name),
        _ => {
            return Err(IndrajalaError::NotSupported {
                platform: "kubernetes".to_string(),
                feature: format!("deployment target format '{target}'"),
            });
        }
    };
    if namespace.trim().is_empty()
        || name.trim().is_empty()
        || namespace == "unknown"
        || matches!(namespace, "deployment" | "deployments")
        || name.starts_with("unknown")
    {
        return Err(IndrajalaError::NotSupported {
            platform: "kubernetes".to_string(),
            feature: "deployment target requires namespace and deployment name".to_string(),
        });
    }
    Ok((namespace.to_string(), name.to_string()))
}
