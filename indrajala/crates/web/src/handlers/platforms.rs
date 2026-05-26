use axum::{
    extract::{Path, State},
    http::HeaderMap,
    response::IntoResponse,
    Json,
};
use serde::Deserialize;
use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration as StdDuration, Instant},
};
use tracing::{info, warn};

use crate::models::{
    audit, push_runtime_event, require_role, AppState, ConnectedNode, ConnectedPlatform,
    RuntimeEvent, UserRole,
};

#[derive(Debug, Deserialize)]
pub(crate) struct ConnectRequest {
    pub name: String,
    pub platform_type: String,
    pub api_url: Option<String>,
    pub token: Option<String>,
    pub username: Option<String>,
    pub password: Option<String>,
    pub kubeconfig: Option<String>,
}

const PLATFORM_SYNC_INTERVAL_SECONDS: u64 = 15;
const PLATFORM_HISTORY_LIMIT: usize = 240;

#[derive(Debug, Clone)]
struct PlatformScanResult {
    status: String,
    node_count: u32,
    workload_count: u32,
    node_details: Vec<ConnectedNode>,
    error_msg: Option<String>,
    discovery: serde_json::Value,
    live_metrics: serde_json::Value,
    history_sample: serde_json::Value,
    sync_duration_ms: u64,
}

impl PlatformScanResult {
    fn error(message: String, sync_duration_ms: u64) -> Self {
        Self {
            status: "error".to_string(),
            node_count: 0,
            workload_count: 0,
            node_details: Vec::new(),
            error_msg: Some(message.clone()),
            discovery: serde_json::json!({
                "summary": { "status": "error" },
                "error": message,
            }),
            live_metrics: serde_json::json!({
                "status": "error",
                "error": message,
            }),
            history_sample: serde_json::json!({
                "ts": chrono::Utc::now().to_rfc3339(),
                "status": "error",
                "nodes_ready": 0,
                "nodes_not_ready": 0,
                "workloads": 0,
                "cpu_cores_used": 0.0,
                "memory_bytes_used": 0,
                "events": 0,
            }),
            sync_duration_ms,
        }
    }
}

fn normalize_supported_platform(platform_type: &str) -> Option<&'static str> {
    match platform_type
        .trim()
        .to_ascii_lowercase()
        .replace('-', "_")
        .as_str()
    {
        "kubernetes" | "vanilla_k8s" | "k8s" => Some("kubernetes"),
        "eks" | "amazon_eks" => Some("eks"),
        "aks" | "azure_aks" => Some("aks"),
        "gke" => Some("gke"),
        "openshift" | "red_hat_openshift" => Some("openshift"),
        "inbuilt" | "built_in" | "builtin" | "simulator" | "local_simulator"
        | "inbuilt_simulator" => Some("inbuilt"),
        _ => None,
    }
}

fn count_by<I>(items: I) -> HashMap<String, usize>
where
    I: IntoIterator<Item = String>,
{
    let mut counts = HashMap::new();
    for item in items {
        let key = if item.trim().is_empty() {
            "unknown".to_string()
        } else {
            item
        };
        *counts.entry(key).or_insert(0) += 1;
    }
    counts
}

fn json_array<T: serde::Serialize>(value: &T) -> serde_json::Value {
    serde_json::to_value(value).unwrap_or_else(|_| serde_json::json!([]))
}

fn light_impact_policy() -> serde_json::Value {
    serde_json::json!({
        "read_only": true,
        "mutating_requests_per_sync": 0,
        "sync_interval_seconds": PLATFORM_SYNC_INTERVAL_SECONDS,
        "mode": "bounded_cached_discovery",
        "estimated_api_requests_per_sync": {
            "base": 6,
            "optional_metrics": 1,
            "openshift_detection": 1
        },
        "page_limit_per_resource": 500,
        "dashboard_cluster_api_requests": 0,
        "cluster_safety": [
            "sequential API reads",
            "no exec or log scraping",
            "no writes to cluster resources",
            "dashboard reads cached backend snapshots",
            "last-known-good data is kept during transient API errors"
        ]
    })
}

fn light_impact_policy_for(platform_type: &str) -> serde_json::Value {
    let mut policy = light_impact_policy();
    if let Some(object) = policy.as_object_mut() {
        object.insert(
            "applies_to_platform_type".to_string(),
            serde_json::Value::String(platform_type.to_string()),
        );
        object.insert(
            "provider_profile".to_string(),
            provider_profile(platform_type),
        );
    }
    policy
}

pub(crate) async fn platforms_handler(
    State(state): State<Arc<AppState>>,
) -> Json<serde_json::Value> {
    state.metrics.inc_api_requests(1);
    let platforms: Vec<ConnectedPlatform> =
        state.platforms.read().await.values().cloned().collect();
    Json(serde_json::json!({ "platforms": platforms, "count": platforms.len() }))
}

fn node_details_from_snapshot(snapshot: &indrajala_core::PlatformSnapshot) -> Vec<ConnectedNode> {
    snapshot
        .nodes
        .iter()
        .map(|node| ConnectedNode {
            name: node.name.clone(),
            hostname: node.hostname.clone(),
            role: format!("{:?}", node.role),
            status: format!("{:?}", node.status),
            ip_addresses: node.ip_addresses.clone(),
            kubelet_version: node.kubelet_version.clone(),
            os_image: node.os_image.clone(),
            kernel_version: node.kernel_version.clone(),
            container_runtime: node.container_runtime.clone(),
            region: node.region.clone(),
            zone: node.zone.clone(),
            instance_type: node.instance_type.clone(),
        })
        .collect()
}

fn ready_nodes_from_snapshot(snapshot: &indrajala_core::PlatformSnapshot) -> u32 {
    snapshot
        .nodes
        .iter()
        .filter(|node| format!("{:?}", node.status) == "Ready")
        .count() as u32
}

fn discovery_payload(snapshot: &indrajala_core::PlatformSnapshot) -> serde_json::Value {
    let namespace_names: Vec<String> = snapshot
        .workloads
        .iter()
        .filter(|workload| format!("{:?}", workload.kind) == "Project")
        .map(|workload| workload.name.clone())
        .collect();
    let workload_items: Vec<&indrajala_core::uil::Workload> = snapshot
        .workloads
        .iter()
        .filter(|workload| format!("{:?}", workload.kind) != "Project")
        .collect();
    let workload_statuses = count_by(
        workload_items
            .iter()
            .map(|workload| format!("{:?}", workload.status)),
    );
    let workload_kinds = count_by(
        workload_items
            .iter()
            .map(|workload| format!("{:?}", workload.kind)),
    );
    let workloads_by_namespace = count_by(workload_items.iter().map(|workload| {
        workload
            .namespace
            .clone()
            .unwrap_or_else(|| "cluster-scope".to_string())
    }));
    let node_roles = count_by(snapshot.nodes.iter().map(|node| format!("{:?}", node.role)));
    let node_statuses = count_by(
        snapshot
            .nodes
            .iter()
            .map(|node| format!("{:?}", node.status)),
    );
    let server_os = count_by(snapshot.nodes.iter().map(|node| {
        node.os_image
            .clone()
            .unwrap_or_else(|| "unknown os".to_string())
    }));
    let kubelet_versions = count_by(snapshot.nodes.iter().map(|node| {
        node.kubelet_version
            .clone()
            .unwrap_or_else(|| "unknown kubelet".to_string())
    }));
    let container_runtimes = count_by(snapshot.nodes.iter().map(|node| {
        node.container_runtime
            .clone()
            .unwrap_or_else(|| "unknown runtime".to_string())
    }));
    let regions = count_by(snapshot.nodes.iter().map(|node| {
        node.region
            .clone()
            .unwrap_or_else(|| "unknown region".to_string())
    }));
    let zones = count_by(snapshot.nodes.iter().map(|node| {
        node.zone
            .clone()
            .unwrap_or_else(|| "unknown zone".to_string())
    }));
    let images = count_by(workload_items.iter().map(|workload| {
        workload
            .image
            .clone()
            .unwrap_or_else(|| "unknown image".to_string())
    }));
    let event_severities = count_by(
        snapshot
            .events
            .iter()
            .map(|event| format!("{:?}", event.severity)),
    );
    let event_sources = count_by(snapshot.events.iter().map(|event| event.source.clone()));
    let openshift_components = snapshot
        .events
        .iter()
        .filter(|event| event.source.starts_with("openshift."))
        .count();
    let storage_statuses = count_by(
        snapshot
            .storage
            .iter()
            .map(|storage| format!("{:?}", storage.status)),
    );
    let network_kinds = count_by(snapshot.networks.iter().map(|network| network.kind.clone()));

    serde_json::json!({
        "summary": {
            "snapshot_id": snapshot.id,
            "platform_id": snapshot.platform.id,
            "platform_name": snapshot.platform.name,
            "platform_type": format!("{:?}", snapshot.platform.platform_type),
            "snapshot_at": snapshot.snapshot_at.to_rfc3339(),
            "scan_duration_ms": snapshot.scan_duration_ms,
            "node_count": snapshot.nodes.len(),
            "nodes_ready": ready_nodes_from_snapshot(snapshot),
            "workload_count": workload_items.len(),
            "namespace_count": namespace_names.len(),
            "network_count": snapshot.networks.len(),
            "storage_count": snapshot.storage.len(),
            "event_count": snapshot.events.len(),
        },
        "component_counts": {
            "nodes": snapshot.nodes.len(),
            "namespaces": namespace_names.len(),
            "workloads": workload_items.len(),
            "services": snapshot.networks.len(),
            "storage": snapshot.storage.len(),
            "events": snapshot.events.len(),
            "images": images.len(),
            "openshift_components": openshift_components,
        },
        "breakdowns": {
            "node_roles": node_roles,
            "node_statuses": node_statuses,
            "server_os": server_os,
            "kubelet_versions": kubelet_versions,
            "container_runtimes": container_runtimes,
            "regions": regions,
            "zones": zones,
            "workload_statuses": workload_statuses,
            "workload_kinds": workload_kinds,
            "workloads_by_namespace": workloads_by_namespace,
            "images": images,
            "network_kinds": network_kinds,
            "storage_statuses": storage_statuses,
            "event_severities": event_severities,
            "event_sources": event_sources,
        },
        "nodes": json_array(&snapshot.nodes),
        "workloads": json_array(&workload_items),
        "namespaces": namespace_names,
        "networks": json_array(&snapshot.networks),
        "storage": json_array(&snapshot.storage),
        "events": json_array(&snapshot.events),
    })
}

fn live_metrics_payload(snapshot: &indrajala_core::PlatformSnapshot) -> serde_json::Value {
    let workload_items: Vec<&indrajala_core::uil::Workload> = snapshot
        .workloads
        .iter()
        .filter(|workload| format!("{:?}", workload.kind) != "Project")
        .collect();
    let nodes_ready = ready_nodes_from_snapshot(snapshot);
    let node_count = snapshot.nodes.len() as u32;
    let cpu_cores_used: f64 = snapshot
        .nodes
        .iter()
        .map(|node| node.resource_usage.cpu_cores)
        .sum();
    let cpu_cores_limit: f64 = snapshot
        .nodes
        .iter()
        .map(|node| node.resource_usage.cpu_limit)
        .sum();
    let memory_bytes_used: u64 = snapshot
        .nodes
        .iter()
        .map(|node| node.resource_usage.memory_bytes)
        .sum();
    let memory_bytes_limit: u64 = snapshot
        .nodes
        .iter()
        .map(|node| node.resource_usage.memory_limit)
        .sum();
    let restart_count: u32 = workload_items
        .iter()
        .map(|workload| workload.restart_count)
        .sum();
    let workload_statuses = count_by(
        workload_items
            .iter()
            .map(|workload| format!("{:?}", workload.status)),
    );

    serde_json::json!({
        "status": "connected",
        "sampled_at": snapshot.snapshot_at.to_rfc3339(),
        "nodes_ready": nodes_ready,
        "nodes_not_ready": node_count.saturating_sub(nodes_ready),
        "workloads": workload_items.len(),
        "events": snapshot.events.len(),
        "restart_count": restart_count,
        "cpu_cores_used": cpu_cores_used,
        "cpu_cores_limit": cpu_cores_limit,
        "cpu_usage_pct": if cpu_cores_limit > 0.0 { (cpu_cores_used / cpu_cores_limit) * 100.0 } else { 0.0 },
        "memory_bytes_used": memory_bytes_used,
        "memory_bytes_limit": memory_bytes_limit,
        "memory_usage_pct": if memory_bytes_limit > 0 { (memory_bytes_used as f64 / memory_bytes_limit as f64) * 100.0 } else { 0.0 },
        "workload_statuses": workload_statuses,
    })
}

fn history_sample(
    ts: String,
    status: &str,
    node_count: u32,
    nodes_ready: u32,
    workload_count: u32,
    event_count: usize,
    live_metrics: &serde_json::Value,
) -> serde_json::Value {
    serde_json::json!({
        "ts": ts,
        "status": status,
        "nodes_ready": nodes_ready,
        "nodes_not_ready": node_count.saturating_sub(nodes_ready),
        "workloads": workload_count,
        "cpu_cores_used": live_metrics.get("cpu_cores_used").and_then(|value| value.as_f64()).unwrap_or(0.0),
        "cpu_usage_pct": live_metrics.get("cpu_usage_pct").and_then(|value| value.as_f64()).unwrap_or(0.0),
        "memory_bytes_used": live_metrics.get("memory_bytes_used").and_then(|value| value.as_u64()).unwrap_or(0),
        "memory_usage_pct": live_metrics.get("memory_usage_pct").and_then(|value| value.as_f64()).unwrap_or(0.0),
        "events": event_count,
    })
}

fn scan_result_from_snapshot(snapshot: indrajala_core::PlatformSnapshot) -> PlatformScanResult {
    let node_count = snapshot.nodes.len() as u32;
    let nodes_ready = ready_nodes_from_snapshot(&snapshot);
    let workload_count = snapshot
        .workloads
        .iter()
        .filter(|workload| format!("{:?}", workload.kind) != "Project")
        .count() as u32;
    let event_count = snapshot.events.len();
    let discovery = discovery_payload(&snapshot);
    let live_metrics = live_metrics_payload(&snapshot);
    let history_sample = history_sample(
        snapshot.snapshot_at.to_rfc3339(),
        "connected",
        node_count,
        nodes_ready,
        workload_count,
        event_count,
        &live_metrics,
    );

    PlatformScanResult {
        status: "connected".to_string(),
        node_count,
        workload_count,
        node_details: node_details_from_snapshot(&snapshot),
        error_msg: None,
        discovery,
        live_metrics,
        history_sample,
        sync_duration_ms: snapshot.scan_duration_ms,
    }
}

fn platform_metrics_payload(platform: &ConnectedPlatform) -> serde_json::Value {
    let nodes_ready = platform
        .node_details
        .iter()
        .filter(|node| {
            let status = node.status.to_ascii_lowercase();
            status.contains("ready") && !status.contains("not")
        })
        .count() as u32;
    let ready_count = if platform.node_count > 0 && platform.node_details.is_empty() {
        platform.node_count
    } else {
        nodes_ready
    };
    serde_json::json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "platform_type": platform.platform_type,
        "status": platform.status,
        "node_count": platform.node_count,
        "nodes_ready": ready_count,
        "nodes_not_ready": platform.node_count.saturating_sub(ready_count),
        "workload_count": platform.workload_count,
        "pod_metrics": {
            "total": platform.workload_count,
            "running": if platform.status == "connected" { platform.workload_count } else { 0 },
            "pending": 0,
            "failed": if platform.status == "connected" { 0 } else { platform.workload_count },
        },
        "service_count": 0,
        "node_details": platform.node_details,
        "error_msg": platform.error_msg,
        "connected_at": platform.connected_at,
        "last_sync_at": platform.last_sync_at,
        "next_sync_at": platform.next_sync_at,
        "sync_interval_seconds": platform.sync_interval_seconds,
        "sync_duration_ms": platform.sync_duration_ms,
        "discovery": platform.discovery,
        "live_metrics": platform.live_metrics,
        "history": platform.history,
        "impact": platform.impact,
        "updated_at": chrono::Utc::now().to_rfc3339(),
    })
}

/// True if `s` looks like a Kubeconfig YAML (vs an opaque bearer token).
/// Same heuristic as the adapter — kept here so the handler can validate
/// the request shape before hitting the adapter.
fn is_yamlish(s: &str) -> bool {
    let head = s.trim_start();
    head.starts_with("apiVersion:")
        || head.starts_with("kind: Config")
        || (head.contains("\napiVersion:") && head.contains("kind: Config"))
}

fn inbuilt_scan(name: &str, api_url: Option<&str>) -> PlatformScanResult {
    let now = chrono::Utc::now();
    let nodes = vec![
        ConnectedNode {
            name: "inbuilt-control-plane".to_string(),
            hostname: "inbuilt-control-plane.local".to_string(),
            role: "ControlPlane".to_string(),
            status: "Ready".to_string(),
            ip_addresses: vec!["10.42.0.10".to_string()],
            kubelet_version: Some("v1.30.1-inbuilt".to_string()),
            os_image: Some("Indrajala Inbuilt OS".to_string()),
            kernel_version: Some("6.6.0-inbuilt".to_string()),
            container_runtime: Some("containerd://inbuilt".to_string()),
            region: Some("local".to_string()),
            zone: Some("local-a".to_string()),
            instance_type: Some("inbuilt.control".to_string()),
        },
        ConnectedNode {
            name: "inbuilt-worker-a".to_string(),
            hostname: "inbuilt-worker-a.local".to_string(),
            role: "Worker".to_string(),
            status: "Ready".to_string(),
            ip_addresses: vec!["10.42.0.21".to_string()],
            kubelet_version: Some("v1.30.1-inbuilt".to_string()),
            os_image: Some("Indrajala Inbuilt OS".to_string()),
            kernel_version: Some("6.6.0-inbuilt".to_string()),
            container_runtime: Some("containerd://inbuilt".to_string()),
            region: Some("local".to_string()),
            zone: Some("local-a".to_string()),
            instance_type: Some("inbuilt.worker".to_string()),
        },
        ConnectedNode {
            name: "inbuilt-worker-b".to_string(),
            hostname: "inbuilt-worker-b.local".to_string(),
            role: "Worker".to_string(),
            status: "Ready".to_string(),
            ip_addresses: vec!["10.42.0.22".to_string()],
            kubelet_version: Some("v1.30.1-inbuilt".to_string()),
            os_image: Some("Indrajala Inbuilt OS".to_string()),
            kernel_version: Some("6.6.0-inbuilt".to_string()),
            container_runtime: Some("containerd://inbuilt".to_string()),
            region: Some("local".to_string()),
            zone: Some("local-b".to_string()),
            instance_type: Some("inbuilt.worker".to_string()),
        },
    ];
    let workloads = serde_json::json!([
        {
            "kind": "Deployment",
            "name": "checkout-api",
            "namespace": "payments",
            "status": "Healthy",
            "replicas": 3,
            "ready_replicas": 3,
            "image": "registry.local/checkout-api:1.4.2"
        },
        {
            "kind": "StatefulSet",
            "name": "ledger-db",
            "namespace": "payments",
            "status": "Healthy",
            "replicas": 1,
            "ready_replicas": 1,
            "image": "registry.local/ledger-db:14.8"
        },
        {
            "kind": "Deployment",
            "name": "observability-agent",
            "namespace": "observability",
            "status": "Healthy",
            "replicas": 2,
            "ready_replicas": 2,
            "image": "registry.local/observability-agent:2.1.0"
        },
        {
            "kind": "Pod",
            "name": "legacy-worker-risky",
            "namespace": "payments",
            "status": "Running",
            "image": "legacy/worker:latest",
            "restart_count": 5
        }
    ]);
    let discovery = serde_json::json!({
        "summary": {
            "snapshot_id": format!("inbuilt-{}", now.timestamp()),
            "platform_id": "inbuilt",
            "platform_name": name,
            "platform_type": "Inbuilt",
            "snapshot_at": now.to_rfc3339(),
            "scan_duration_ms": 1,
            "node_count": nodes.len(),
            "nodes_ready": nodes.len(),
            "workload_count": workloads.as_array().map(|items| items.len()).unwrap_or_default(),
            "namespace_count": 3,
            "network_count": 2,
            "storage_count": 2,
            "event_count": 2,
            "source": api_url.unwrap_or("inbuilt://platform")
        },
        "component_counts": {
            "nodes": nodes.len(),
            "namespaces": 3,
            "workloads": workloads.as_array().map(|items| items.len()).unwrap_or_default(),
            "services": 2,
            "storage": 2,
            "events": 2,
            "images": 4,
            "openshift_components": 0
        },
        "breakdowns": {
            "node_roles": {"ControlPlane": 1, "Worker": 2},
            "node_statuses": {"Ready": 3},
            "server_os": {"Indrajala Inbuilt OS": 3},
            "kubelet_versions": {"v1.30.1-inbuilt": 3},
            "container_runtimes": {"containerd://inbuilt": 3},
            "regions": {"local": 3},
            "zones": {"local-a": 2, "local-b": 1},
            "workload_statuses": {"Healthy": 3, "Running": 1},
            "workload_kinds": {"Deployment": 2, "StatefulSet": 1, "Pod": 1},
            "workloads_by_namespace": {"payments": 3, "observability": 1},
            "images": {
                "registry.local/checkout-api:1.4.2": 1,
                "registry.local/ledger-db:14.8": 1,
                "registry.local/observability-agent:2.1.0": 1,
                "legacy/worker:latest": 1
            },
            "network_kinds": {"Service": 2},
            "storage_statuses": {"Bound": 2},
            "event_severities": {"Normal": 1, "Warning": 1},
            "event_sources": {"inbuilt.scheduler": 1, "inbuilt.security": 1}
        },
        "nodes": nodes,
        "workloads": workloads,
        "namespaces": ["default", "payments", "observability"],
        "networks": [
            {"kind": "Service", "name": "checkout-api", "namespace": "payments", "ports": [80, 443]},
            {"kind": "Service", "name": "ledger-db", "namespace": "payments", "ports": [5432]}
        ],
        "storage": [
            {"kind": "PersistentVolumeClaim", "name": "ledger-db-data", "namespace": "payments", "status": "Bound", "capacity_bytes": 10737418240i64},
            {"kind": "PersistentVolumeClaim", "name": "observability-cache", "namespace": "observability", "status": "Bound", "capacity_bytes": 2147483648i64}
        ],
        "events": [
            {"source": "inbuilt.scheduler", "reason": "Scheduled", "severity": "Normal", "message": "All inbuilt workloads scheduled."},
            {"source": "inbuilt.security", "reason": "MutableTag", "severity": "Warning", "message": "legacy-worker-risky uses a mutable image tag."}
        ]
    });
    let live_metrics = serde_json::json!({
        "status": "connected",
        "sampled_at": now.to_rfc3339(),
        "nodes_ready": nodes.len(),
        "nodes_not_ready": 0,
        "workloads": workloads.as_array().map(|items| items.len()).unwrap_or_default(),
        "events": 2,
        "restart_count": 5,
        "cpu_cores_used": 5.75,
        "cpu_cores_limit": 12.0,
        "cpu_usage_pct": 47.9,
        "memory_bytes_used": 9_395_240_960u64,
        "memory_bytes_limit": 25_769_803_776u64,
        "memory_usage_pct": 36.5,
        "workload_statuses": {"Healthy": 3, "Running": 1}
    });
    let history_sample = history_sample(
        now.to_rfc3339(),
        "connected",
        nodes.len() as u32,
        nodes.len() as u32,
        workloads
            .as_array()
            .map(|items| items.len())
            .unwrap_or_default() as u32,
        2,
        &live_metrics,
    );

    PlatformScanResult {
        status: "connected".to_string(),
        node_count: nodes.len() as u32,
        workload_count: workloads
            .as_array()
            .map(|items| items.len())
            .unwrap_or_default() as u32,
        node_details: nodes,
        error_msg: None,
        discovery,
        live_metrics,
        history_sample,
        sync_duration_ms: 1,
    }
}

async fn scan_kubernetes(
    name: &str,
    api_url: Option<&str>,
    token: Option<&str>,
) -> PlatformScanResult {
    let started = Instant::now();
    match indrajala_adapters::KubernetesAdapter::new(name, api_url, token, None).await {
        Ok(adapter) => {
            use indrajala_adapters::PlatformAdapter;
            match adapter.scan().await {
                Ok(snapshot) => scan_result_from_snapshot(snapshot),
                Err(error) => PlatformScanResult::error(
                    error.to_string(),
                    started.elapsed().as_millis() as u64,
                ),
            }
        }
        Err(error) => {
            PlatformScanResult::error(error.to_string(), started.elapsed().as_millis() as u64)
        }
    }
}

async fn scan_openshift(
    name: &str,
    api_url: Option<&str>,
    token: Option<&str>,
) -> PlatformScanResult {
    let started = Instant::now();
    match indrajala_adapters::KubernetesAdapter::new(name, api_url, token, None).await {
        Ok(adapter) => {
            use indrajala_adapters::PlatformAdapter;
            match adapter.scan().await {
                Ok(snapshot) => scan_result_from_snapshot(snapshot),
                Err(error) => PlatformScanResult::error(
                    error.to_string(),
                    started.elapsed().as_millis() as u64,
                ),
            }
        }
        Err(primary_error) => {
            match indrajala_adapters::OpenShiftAdapter::new(name, api_url, token).await {
                Ok(adapter) => {
                    use indrajala_adapters::PlatformAdapter;
                    match adapter.scan().await {
                        Ok(snapshot) => scan_result_from_snapshot(snapshot),
                        Err(error) => PlatformScanResult::error(
                            error.to_string(),
                            started.elapsed().as_millis() as u64,
                        ),
                    }
                }
                Err(error) => PlatformScanResult::error(
                    format!("{primary_error}; OpenShift fallback failed: {error}"),
                    started.elapsed().as_millis() as u64,
                ),
            }
        }
    }
}

async fn scan_platform(
    platform_type: &str,
    name: &str,
    api_url: Option<&str>,
    token: Option<&str>,
) -> PlatformScanResult {
    let mut result = match platform_type {
        "inbuilt" => inbuilt_scan(name, api_url),
        "openshift" => scan_openshift(name, api_url, token).await,
        _ => scan_kubernetes(name, api_url, token).await,
    };
    apply_provider_profile(&mut result, platform_type);
    result
}

fn provider_profile(platform_type: &str) -> serde_json::Value {
    match platform_type {
        "inbuilt" => serde_json::json!({
            "provider": "indrajala_inbuilt",
            "control_plane": "embedded_simulator",
            "production_checks": ["deterministic discovery", "safe dry-run mutations", "inbuilt diagnostics", "security posture fixtures", "cost and certificate gate fixtures"],
        }),
        "eks" => serde_json::json!({
            "provider": "amazon_eks",
            "control_plane": "managed",
            "production_checks": ["aws-node/cni health", "nodegroup drift", "iam authenticator/RBAC", "ebs-csi", "load balancer controller"],
        }),
        "aks" => serde_json::json!({
            "provider": "azure_aks",
            "control_plane": "managed",
            "production_checks": ["azure-cni/kubenet health", "node pool drift", "managed identity/RBAC", "disk-csi", "azure load balancer"],
        }),
        "gke" => serde_json::json!({
            "provider": "google_gke",
            "control_plane": "managed",
            "production_checks": ["gke metadata/workload identity", "node pool drift", "gce-pd-csi", "ingress/gateway controller", "release channel skew"],
        }),
        "openshift" => serde_json::json!({
            "provider": "red_hat_openshift",
            "control_plane": "operator_managed",
            "production_checks": ["ClusterOperator health", "ClusterVersion progressing/degraded", "machine config pools", "must-gather readiness", "OLM/catalog health"],
        }),
        _ => serde_json::json!({
            "provider": "vanilla_kubernetes",
            "control_plane": "self_or_distribution_managed",
            "production_checks": ["control-plane health", "etcd backup", "CNI health", "CSI health", "version skew"],
        }),
    }
}

fn apply_provider_profile(result: &mut PlatformScanResult, platform_type: &str) {
    let profile = provider_profile(platform_type);
    if let Some(summary) = result
        .discovery
        .get_mut("summary")
        .and_then(|value| value.as_object_mut())
    {
        summary.insert(
            "requested_platform_type".to_string(),
            serde_json::Value::String(platform_type.to_string()),
        );
        summary.insert("provider_profile".to_string(), profile.clone());
    }
}

async fn set_connected_platforms_metric(state: &AppState) {
    state.metrics.set_connected_platforms(
        state
            .platforms
            .read()
            .await
            .values()
            .filter(|platform| platform.status == "connected")
            .count() as u64,
    );
}

fn persist_platform_snapshot(state: &AppState, platform: &ConnectedPlatform) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        if let Err(error) = store.upsert_platform_config(
            &platform.id,
            &platform.name,
            &platform.platform_type,
            platform,
        ) {
            warn!(platform_id = %platform.id, %error, "Failed to persist platform config");
        }
        let metrics = platform_metrics_payload(platform);
        if let Err(error) = store.upsert_platform_metrics(&platform.id, &metrics) {
            warn!(platform_id = %platform.id, %error, "Failed to persist platform metrics");
        }
    }
}

fn apply_scan_result(platform: &mut ConnectedPlatform, scan: PlatformScanResult) {
    let now = chrono::Utc::now();
    let next = now + chrono::Duration::seconds(PLATFORM_SYNC_INTERVAL_SECONDS as i64);
    platform.last_sync_at = Some(now.to_rfc3339());
    platform.next_sync_at = Some(next.to_rfc3339());
    platform.sync_interval_seconds = PLATFORM_SYNC_INTERVAL_SECONDS;
    platform.sync_duration_ms = scan.sync_duration_ms;
    platform.impact = light_impact_policy_for(&platform.platform_type);

    if scan.status == "connected" {
        platform.status = scan.status;
        platform.node_count = scan.node_count;
        platform.workload_count = scan.workload_count;
        platform.node_details = scan.node_details;
        platform.error_msg = None;
        platform.discovery = scan.discovery;
        platform.live_metrics = scan.live_metrics;
    } else {
        platform.status = scan.status;
        platform.error_msg = scan.error_msg;
        if !platform.live_metrics.is_object() {
            platform.live_metrics = scan.live_metrics;
        }
        if !platform.discovery.is_object() {
            platform.discovery = scan.discovery;
        }
    }

    platform.history.push(scan.history_sample);
    if platform.history.len() > PLATFORM_HISTORY_LIMIT {
        let remove_count = platform.history.len() - PLATFORM_HISTORY_LIMIT;
        platform.history.drain(0..remove_count);
    }
}

async fn refresh_platform_once(state: Arc<AppState>, platform_id: String, reason: &str) -> bool {
    let platform = { state.platforms.read().await.get(&platform_id).cloned() };
    let Some(platform) = platform else {
        return false;
    };

    let scan = scan_platform(
        &platform.platform_type,
        &platform.name,
        platform.api_url.as_deref(),
        platform.auth_token.as_deref(),
    )
    .await;

    let updated = {
        let mut platforms = state.platforms.write().await;
        let Some(existing) = platforms.get_mut(&platform_id) else {
            return false;
        };
        apply_scan_result(existing, scan);
        existing.clone()
    };

    set_connected_platforms_metric(&state).await;
    persist_platform_snapshot(&state, &updated);
    if updated.status != "connected" {
        push_runtime_event(
            &state,
            RuntimeEvent {
                level: "WARN".into(),
                source: "platform".into(),
                message: format!(
                    "Platform {} sync reported {} during {}",
                    updated.name, updated.status, reason
                ),
                timestamp: chrono::Utc::now().to_rfc3339(),
            },
        );
    }
    true
}

/// Sync every platform restored from storage and start its recurring
/// sync task. Called once on backend boot so the operator never has to
/// click "Sync" by hand to get the dashboard out of "syncing" state.
///
/// Platforms are kicked **in parallel** — a slow first cluster cannot
/// block the rest. Each platform's recurring task is started once its
/// initial boot scan completes (success or failure).
pub(crate) async fn bootstrap_platform_sync(state: Arc<AppState>) {
    let ids: Vec<String> = {
        let map = state.platforms.read().await;
        map.keys().cloned().collect()
    };
    if ids.is_empty() {
        return;
    }
    push_runtime_event(
        &state,
        RuntimeEvent {
            level: "INFO".into(),
            source: "platform".into(),
            message: format!("Boot sync started for {} platform(s)", ids.len()),
            timestamp: chrono::Utc::now().to_rfc3339(),
        },
    );
    let mut handles = Vec::with_capacity(ids.len());
    for id in ids {
        let state = state.clone();
        handles.push(tokio::spawn(async move {
            let _ = refresh_platform_once(state.clone(), id.clone(), "boot").await;
            ensure_platform_sync_task(state, id).await;
        }));
    }
    // Best-effort wait so the runtime event log has the completion line.
    for h in handles {
        let _ = h.await;
    }
    push_runtime_event(
        &state,
        RuntimeEvent {
            level: "INFO".into(),
            source: "platform".into(),
            message: "Boot sync complete — recurring scan tasks running".into(),
            timestamp: chrono::Utc::now().to_rfc3339(),
        },
    );
}

async fn start_platform_informers(state: Arc<AppState>, platform_id: String) {
    let platform = {
        let platforms = state.platforms.read().await;
        platforms.get(&platform_id).cloned()
    };
    let Some(platform) = platform else {
        return;
    };

    if platform.platform_type == "inbuilt" {
        return;
    }

    let platform_id_str = platform.id.clone();
    let platform_uuid = match uuid::Uuid::parse_str(&platform.id) {
        Ok(u) => u,
        Err(_) => return,
    };

    let api_url = platform.api_url.clone();
    let auth_token = platform.auth_token.clone();

    tokio::spawn(async move {
        // Build the informer engine
        let engine = match indrajala_state_observer::informer::InformerEngine::new_with_credentials(
            platform_uuid,
            api_url.as_deref(),
            auth_token.as_deref(),
        )
        .await
        {
            Ok(e) => e,
            Err(err) => {
                warn!(platform_id = %platform_id_str, %err, "Failed to start platform informer engine");
                return;
            }
        };

        // Watch Pods
        let state_pods = state.clone();
        let pod_stream = engine.watch_pods();
        tokio::spawn(async move {
            use futures::StreamExt;
            tokio::pin!(pod_stream);
            while let Some(workload) = pod_stream.next().await {
                let event = indrajala_core::InfraEvent::new(
                    platform_uuid,
                    "state-observer".to_string(),
                    "PodObserved".to_string(),
                    indrajala_core::EventSeverity::Info,
                    format!(
                        "Pod {} in namespace {:?} observed",
                        workload.name, workload.namespace
                    ),
                );
                let msg = indrajala_core::IndrajalaMessage::EventDetected(Box::new(event));
                let _ = state_pods.event_bus.send(msg);
            }
        });

        // Watch Nodes
        let state_nodes = state.clone();
        let node_stream = engine.watch_nodes();
        tokio::spawn(async move {
            use futures::StreamExt;
            tokio::pin!(node_stream);
            while let Some(node) = node_stream.next().await {
                let event = indrajala_core::InfraEvent::new(
                    platform_uuid,
                    "state-observer".to_string(),
                    "NodeObserved".to_string(),
                    indrajala_core::EventSeverity::Info,
                    format!("Node {} observed", node.name),
                );
                let msg = indrajala_core::IndrajalaMessage::EventDetected(Box::new(event));
                let _ = state_nodes.event_bus.send(msg);
            }
        });

        // Watch Services
        let state_services = state.clone();
        let svc_stream = engine.watch_services();
        tokio::spawn(async move {
            use futures::StreamExt;
            tokio::pin!(svc_stream);
            while let Some(svc) = svc_stream.next().await {
                let event = indrajala_core::InfraEvent::new(
                    platform_uuid,
                    "state-observer".to_string(),
                    "ServiceObserved".to_string(),
                    indrajala_core::EventSeverity::Info,
                    format!(
                        "Service {} in namespace {:?} observed",
                        svc.name, svc.namespace
                    ),
                );
                let msg = indrajala_core::IndrajalaMessage::EventDetected(Box::new(event));
                let _ = state_services.event_bus.send(msg);
            }
        });

        // Watch Events
        let state_events = state.clone();
        let event_stream = engine.watch_events();
        tokio::spawn(async move {
            use futures::StreamExt;
            tokio::pin!(event_stream);
            while let Some(mut infra_event) = event_stream.next().await {
                infra_event.platform_id = platform_uuid;
                let msg = indrajala_core::IndrajalaMessage::EventDetected(Box::new(infra_event));
                let _ = state_events.event_bus.send(msg);
            }
        });
    });
}

async fn ensure_platform_sync_task(state: Arc<AppState>, platform_id: String) {
    {
        let mut tasks = state.platform_sync_tasks.write().await;
        if !tasks.insert(platform_id.clone()) {
            return;
        }
    }

    start_platform_informers(state.clone(), platform_id.clone()).await;

    tokio::spawn(async move {
        let mut interval =
            tokio::time::interval(StdDuration::from_secs(PLATFORM_SYNC_INTERVAL_SECONDS));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        interval.tick().await;
        loop {
            interval.tick().await;
            if !refresh_platform_once(state.clone(), platform_id.clone(), "scheduled").await {
                break;
            }
        }
        state.platform_sync_tasks.write().await.remove(&platform_id);
    });
}

fn platform_dashboard_payload(platform: &ConnectedPlatform) -> serde_json::Value {
    serde_json::json!({
        "platform": platform,
        "summary": {
            "id": platform.id,
            "name": platform.name,
            "type": platform.platform_type,
            "status": platform.status,
            "node_count": platform.node_count,
            "workload_count": platform.workload_count,
            "last_sync_at": platform.last_sync_at,
            "next_sync_at": platform.next_sync_at,
            "sync_interval_seconds": platform.sync_interval_seconds,
            "sync_duration_ms": platform.sync_duration_ms,
            "error_msg": platform.error_msg,
        },
        "discovery": platform.discovery,
        "live_metrics": platform.live_metrics,
        "history": platform.history,
        "impact": platform.impact,
        "editable_fields": {
            "local_alias": true,
            "operator_notes": true,
            "tags": true
        }
    })
}

pub(crate) async fn connect_platform_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ConnectRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let platform_type = match normalize_supported_platform(&body.platform_type) {
        Some(platform_type) => platform_type,
        None => {
            audit(
                &state,
                &session.username,
                &session.role,
                "CONNECT_PLATFORM_REJECTED",
                &body.platform_type,
                false,
            );
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(serde_json::json!({
                    "status": "error",
                    "message": "Only Kubernetes platforms are supported: kubernetes, eks, aks, gke, openshift, inbuilt"
                })),
            )
                .into_response();
        }
    };

    let id = uuid::Uuid::new_v4().to_string();
    let now = chrono::Utc::now().to_rfc3339();

    // ── Auth resolution ─────────────────────────────────────────────────
    //
    // The adapter accepts three shapes:
    //
    //   (a) `kubeconfig` — full YAML pasted by the operator. We detect this
    //       at the adapter layer (Kubeconfig::from_yaml) and short-circuit
    //       the api_url/token dance entirely.
    //
    //   (b) `token` — opaque service-account bearer. The adapter sends it
    //       as `Authorization: Bearer <token>`. Requires `api_url`.
    //
    //   (c) `username` + `password` — only meaningful for OpenShift. We run
    //       the OAuth challenge flow here to convert credentials into a real
    //       bearer token; everything else falls through to (b) as a token.
    //
    // The result is a single normalised pair `(api_url, credential)` that
    // the adapter understands without further guesswork.

    let mut auth_error: Option<String> = None;
    let mut effective_api_url = body.api_url.clone();
    let effective_token: Option<String>;

    if platform_type == "inbuilt" {
        effective_api_url = Some(
            body.api_url
                .clone()
                .unwrap_or_else(|| "inbuilt://platform".to_string()),
        );
        effective_token = None;
    } else if let Some(kc) = body.kubeconfig.clone() {
        // (a) Kubeconfig — adapter will parse YAML and ignore api_url+token.
        //     We still set `effective_token = Some(kc)` so the adapter's
        //     `looks_like_kubeconfig` detector picks it up.
        effective_token = Some(kc);
        effective_api_url = None; // server (cluster + auth) all come from the YAML
    } else if let Some(tok) = body.token.clone() {
        // (b) Bearer token. Require api_url unless the token *itself* is a
        //     pasted kubeconfig (operators paste both fields confusingly).
        if !is_yamlish(&tok) && body.api_url.is_none() {
            auth_error = Some("api_url is required when authenticating with a bearer token".into());
        }
        effective_token = Some(tok);
    } else if let (Some(username), Some(password)) =
        (body.username.as_deref(), body.password.as_deref())
    {
        if platform_type == "openshift" {
            match body.api_url.as_deref() {
                None => {
                    auth_error =
                        Some("api_url is required for OpenShift password login (e.g. https://api.crc.testing:6443)".into());
                    effective_token = None;
                }
                Some(api_for_oauth) => {
                    match indrajala_adapters::exchange_password_for_token(
                        api_for_oauth,
                        username,
                        password,
                    )
                    .await
                    {
                        Ok(token) => effective_token = Some(token),
                        Err(e) => {
                            auth_error = Some(format!("OpenShift OAuth login failed: {e}"));
                            effective_token = None;
                        }
                    }
                }
            }
        } else {
            auth_error = Some(
                "username/password is only supported for OpenShift. For Kubernetes / EKS / AKS / GKE, paste a kubeconfig or a service-account bearer token.".into(),
            );
            effective_token = None;
        }
    } else {
        auth_error = Some(
            "No credentials supplied. Provide either a kubeconfig, a bearer token, or (for OpenShift) username + password.".into(),
        );
        effective_token = None;
    }

    let initial_scan = if let Some(msg) = auth_error.clone() {
        PlatformScanResult::error(msg, 0)
    } else {
        scan_platform(
            platform_type,
            &body.name,
            effective_api_url.as_deref(),
            effective_token.as_deref(),
        )
        .await
    };

    let platform = ConnectedPlatform {
        id: id.clone(),
        name: body.name,
        platform_type: platform_type.to_string(),
        api_url: effective_api_url.clone().or(body.api_url),
        status: initial_scan.status.clone(),
        node_count: initial_scan.node_count,
        workload_count: initial_scan.workload_count,
        node_details: initial_scan.node_details.clone(),
        error_msg: initial_scan.error_msg.clone(),
        connected_at: now.clone(),
        last_sync_at: Some(now.clone()),
        next_sync_at: Some(
            (chrono::Utc::now() + chrono::Duration::seconds(PLATFORM_SYNC_INTERVAL_SECONDS as i64))
                .to_rfc3339(),
        ),
        sync_interval_seconds: PLATFORM_SYNC_INTERVAL_SECONDS,
        sync_duration_ms: initial_scan.sync_duration_ms,
        discovery: initial_scan.discovery.clone(),
        live_metrics: initial_scan.live_metrics.clone(),
        history: vec![initial_scan.history_sample.clone()],
        impact: light_impact_policy_for(platform_type),
        auth_token: effective_token,
    };

    state
        .platforms
        .write()
        .await
        .insert(id.clone(), platform.clone());
    set_connected_platforms_metric(&state).await;
    persist_platform_snapshot(&state, &platform);
    ensure_platform_sync_task(state.clone(), id.clone()).await;

    audit(
        &state,
        &session.username,
        &session.role,
        "CONNECT_PLATFORM",
        &format!("{}:{}", platform.platform_type, platform.name),
        platform.status == "connected",
    );
    push_runtime_event(
        &state,
        RuntimeEvent {
            level: if platform.status == "connected" {
                "INFO".into()
            } else {
                "ERROR".into()
            },
            source: "platform".into(),
            message: format!(
                "Platform {} ({}) recorded with status {}",
                platform.name, platform.platform_type, platform.status
            ),
            timestamp: chrono::Utc::now().to_rfc3339(),
        },
    );
    info!(id = %id, "Platform connected");
    (axum::http::StatusCode::CREATED, Json(platform)).into_response()
}

pub(crate) async fn platform_dashboard_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
) -> impl IntoResponse {
    state.metrics.inc_api_requests(1);
    match state.platforms.read().await.get(&id).cloned() {
        Some(platform) => Json(platform_dashboard_payload(&platform)).into_response(),
        None => (
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "status": "error",
                "message": "Platform not found"
            })),
        )
            .into_response(),
    }
}

pub(crate) async fn sync_platform_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    if !refresh_platform_once(state.clone(), id.clone(), "manual").await {
        audit(
            &state,
            &session.username,
            &session.role,
            "SYNC_PLATFORM",
            &id,
            false,
        );
        return (
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "status": "error",
                "message": "Platform not found"
            })),
        )
            .into_response();
    }

    let platform = state.platforms.read().await.get(&id).cloned();
    if let Some(platform) = platform {
        audit(
            &state,
            &session.username,
            &session.role,
            "SYNC_PLATFORM",
            &format!("{}:{}", platform.platform_type, platform.name),
            platform.status == "connected",
        );
        Json(platform_dashboard_payload(&platform)).into_response()
    } else {
        (
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "status": "error",
                "message": "Platform not found"
            })),
        )
            .into_response()
    }
}

pub(crate) async fn delete_platform_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let removed_platform = state.platforms.write().await.remove(&id);
    let removed = removed_platform.is_some();
    state.metrics.set_connected_platforms(
        state
            .platforms
            .read()
            .await
            .values()
            .filter(|platform| platform.status == "connected")
            .count() as u64,
    );

    if let Some(platform) = removed_platform {
        if let Ok(store) = state.storage.sqlite.try_lock() {
            if let Err(error) = store.delete_platform_config(&platform.id) {
                warn!(platform_id = %platform.id, %error, "Failed to delete persisted platform config");
            }
            if let Err(error) = store.delete_platform_metrics(&platform.id) {
                warn!(platform_id = %platform.id, %error, "Failed to delete persisted platform metrics");
            }
        }
        audit(
            &state,
            &session.username,
            &session.role,
            "DELETE_PLATFORM",
            &format!("{}:{}", platform.platform_type, platform.name),
            true,
        );
        push_runtime_event(
            &state,
            RuntimeEvent {
                level: "WARN".into(),
                source: "platform".into(),
                message: format!(
                    "Platform {} ({}) removed from runtime",
                    platform.name, platform.platform_type
                ),
                timestamp: chrono::Utc::now().to_rfc3339(),
            },
        );
    } else {
        audit(
            &state,
            &session.username,
            &session.role,
            "DELETE_PLATFORM",
            &id,
            false,
        );
    }

    Json(serde_json::json!({ "removed": removed })).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use indrajala_core::uil::{
        EventSeverity, InfraEvent, NetworkResource, Node, NodeRole, NodeStatus, PlatformIdentity,
        PlatformSnapshot, PlatformType, ResourceUsage, StorageResource, StorageStatus, Workload,
        WorkloadKind, WorkloadStatus,
    };
    use std::collections::HashMap;
    use uuid::Uuid;

    fn node(
        platform_id: Uuid,
        name: &str,
        role: NodeRole,
        status: NodeStatus,
        resource_usage: ResourceUsage,
    ) -> Node {
        Node {
            id: Uuid::new_v4(),
            name: name.to_string(),
            hostname: format!("{name}.cluster.local"),
            ip_addresses: vec!["10.0.0.1".to_string()],
            role,
            status,
            platform_id,
            os_image: Some("RHCOS".to_string()),
            kernel_version: Some("6.6".to_string()),
            container_runtime: Some("cri-o".to_string()),
            hardware: None,
            resource_usage,
            labels: HashMap::new(),
            region: Some("us-east-1".to_string()),
            zone: Some("us-east-1a".to_string()),
            instance_type: Some("m6i.large".to_string()),
            kubelet_version: Some("v1.30.1".to_string()),
            conditions: Vec::new(),
            created_at: Utc::now(),
            updated_at: Utc::now(),
        }
    }

    fn workload(
        platform_id: Uuid,
        name: &str,
        namespace: Option<&str>,
        kind: WorkloadKind,
        status: WorkloadStatus,
        restart_count: u32,
    ) -> Workload {
        Workload {
            id: Uuid::new_v4(),
            name: name.to_string(),
            namespace: namespace.map(str::to_string),
            kind,
            status,
            image: Some("registry.local/app:v1".to_string()),
            node: Some("worker-1".to_string()),
            platform_id,
            resource_usage: ResourceUsage::default(),
            labels: HashMap::new(),
            annotations: HashMap::new(),
            restart_count,
            created_at: Utc::now(),
            updated_at: Utc::now(),
            health_checks: Vec::new(),
        }
    }

    fn sample_snapshot() -> PlatformSnapshot {
        let platform = PlatformIdentity::new("prod", PlatformType::OpenShift);
        let platform_id = platform.id;
        let mut snapshot = PlatformSnapshot::new(platform);
        snapshot.scan_duration_ms = 321;
        snapshot.nodes = vec![
            node(
                platform_id,
                "master-1",
                NodeRole::Master,
                NodeStatus::Ready,
                ResourceUsage {
                    cpu_cores: 2.0,
                    cpu_limit: 4.0,
                    memory_bytes: 4_000,
                    memory_limit: 8_000,
                    ..ResourceUsage::default()
                },
            ),
            node(
                platform_id,
                "worker-1",
                NodeRole::Worker,
                NodeStatus::NotReady,
                ResourceUsage {
                    cpu_cores: 1.0,
                    cpu_limit: 4.0,
                    memory_bytes: 2_000,
                    memory_limit: 8_000,
                    ..ResourceUsage::default()
                },
            ),
        ];
        snapshot.workloads = vec![
            workload(
                platform_id,
                "web",
                Some("web"),
                WorkloadKind::Pod,
                WorkloadStatus::Running,
                2,
            ),
            workload(
                platform_id,
                "openshift-monitoring",
                None,
                WorkloadKind::Project,
                WorkloadStatus::Healthy,
                0,
            ),
        ];
        snapshot.networks = vec![NetworkResource {
            id: Uuid::new_v4(),
            name: "web".to_string(),
            kind: "Service".to_string(),
            namespace: Some("web".to_string()),
            platform_id,
            endpoints: vec!["10.0.0.10".to_string()],
            ports: vec![443],
            protocol: Some("TCP".to_string()),
            labels: HashMap::new(),
        }];
        snapshot.storage = vec![StorageResource {
            id: Uuid::new_v4(),
            name: "web-pvc".to_string(),
            kind: "PersistentVolumeClaim".to_string(),
            namespace: Some("web".to_string()),
            platform_id,
            capacity_bytes: 10_000,
            used_bytes: 4_000,
            status: StorageStatus::Bound,
            storage_class: Some("managed-csi".to_string()),
            labels: HashMap::new(),
        }];
        snapshot.events = vec![InfraEvent::new(
            platform_id,
            "openshift.clusteroperator",
            "Degraded",
            EventSeverity::Warning,
            "operator degraded",
        )];
        snapshot
    }

    fn connected_platform(status: &str) -> ConnectedPlatform {
        let now = Utc::now().to_rfc3339();
        ConnectedPlatform {
            id: "platform-1".to_string(),
            name: "prod".to_string(),
            platform_type: "openshift".to_string(),
            api_url: Some("https://api.cluster.test:6443".to_string()),
            status: status.to_string(),
            node_count: 2,
            workload_count: 1,
            node_details: vec![ConnectedNode {
                name: "master-1".to_string(),
                hostname: "master-1.cluster.local".to_string(),
                role: "Master".to_string(),
                status: "Ready".to_string(),
                ip_addresses: vec!["10.0.0.1".to_string()],
                kubelet_version: Some("v1.30.1".to_string()),
                os_image: Some("RHCOS".to_string()),
                kernel_version: Some("6.6".to_string()),
                container_runtime: Some("cri-o".to_string()),
                region: Some("us-east-1".to_string()),
                zone: Some("us-east-1a".to_string()),
                instance_type: Some("m6i.large".to_string()),
            }],
            error_msg: None,
            connected_at: now,
            last_sync_at: None,
            next_sync_at: None,
            sync_interval_seconds: 0,
            sync_duration_ms: 0,
            discovery: serde_json::json!({}),
            live_metrics: serde_json::json!({}),
            history: Vec::new(),
            impact: serde_json::json!({}),
            auth_token: Some("token".to_string()),
        }
    }

    #[test]
    fn platform_normalization_profiles_and_light_impact_policy_are_complete() {
        assert_eq!(
            normalize_supported_platform("vanilla-k8s"),
            Some("kubernetes")
        );
        assert_eq!(
            normalize_supported_platform("red_hat_openshift"),
            Some("openshift")
        );
        assert_eq!(
            normalize_supported_platform("local-simulator"),
            Some("inbuilt")
        );
        assert_eq!(normalize_supported_platform("unknown"), None);

        let counts = count_by(vec![
            "".to_string(),
            "Ready".to_string(),
            "Ready".to_string(),
        ]);
        assert_eq!(counts.get("unknown"), Some(&1));
        assert_eq!(counts.get("Ready"), Some(&2));

        for platform in ["eks", "aks", "gke", "openshift", "kubernetes", "inbuilt"] {
            let profile = provider_profile(platform);
            assert!(profile["production_checks"].as_array().unwrap().len() >= 4);
            let policy = light_impact_policy_for(platform);
            assert_eq!(policy["read_only"], true);
            assert_eq!(policy["applies_to_platform_type"], platform);
            assert!(policy["provider_profile"]["control_plane"].is_string());
        }

        assert!(is_yamlish("apiVersion: v1\nkind: Config\nclusters: []"));
        assert!(is_yamlish("kind: Config\nusers: []"));
        assert!(!is_yamlish("opaque-service-account-token"));

        let mut result = PlatformScanResult::error("dial tcp refused".to_string(), 12);
        apply_provider_profile(&mut result, "openshift");
        assert_eq!(result.status, "error");
        assert_eq!(
            result.discovery["summary"]["provider_profile"]["provider"],
            "red_hat_openshift"
        );

        let scan = inbuilt_scan("Local", Some("inbuilt://platform"));
        assert_eq!(scan.status, "connected");
        assert_eq!(scan.node_count, 3);
        assert!(scan.discovery["namespaces"]
            .as_array()
            .unwrap()
            .contains(&serde_json::json!("payments")));
        assert_eq!(
            scan.discovery["summary"]["source"],
            serde_json::json!("inbuilt://platform")
        );
    }

    #[test]
    fn snapshot_payloads_drive_dashboard_metrics_and_scan_application() {
        let snapshot = sample_snapshot();
        assert_eq!(ready_nodes_from_snapshot(&snapshot), 1);

        let nodes = node_details_from_snapshot(&snapshot);
        assert_eq!(nodes.len(), 2);
        assert_eq!(nodes[0].role, "Master");

        let discovery = discovery_payload(&snapshot);
        assert_eq!(discovery["summary"]["node_count"], 2);
        assert_eq!(discovery["summary"]["workload_count"], 1);
        assert_eq!(
            discovery["component_counts"]["openshift_components"],
            serde_json::json!(1)
        );
        assert_eq!(
            discovery["breakdowns"]["workloads_by_namespace"]["web"],
            serde_json::json!(1)
        );

        let live_metrics = live_metrics_payload(&snapshot);
        assert_eq!(live_metrics["nodes_ready"], 1);
        assert_eq!(live_metrics["restart_count"], 2);
        assert_eq!(live_metrics["cpu_usage_pct"], serde_json::json!(37.5));
        assert_eq!(live_metrics["memory_usage_pct"], serde_json::json!(37.5));

        let sample = history_sample("now".to_string(), "connected", 2, 1, 1, 1, &live_metrics);
        assert_eq!(sample["nodes_not_ready"], 1);
        assert_eq!(sample["events"], 1);

        let scan = scan_result_from_snapshot(snapshot);
        assert_eq!(scan.status, "connected");
        assert_eq!(scan.node_count, 2);
        assert_eq!(scan.workload_count, 1);
        assert_eq!(scan.sync_duration_ms, 321);

        let mut platform = connected_platform("syncing");
        apply_scan_result(&mut platform, scan);
        assert_eq!(platform.status, "connected");
        assert_eq!(platform.error_msg, None);
        assert_eq!(platform.history.len(), 1);
        assert_eq!(platform.impact["read_only"], true);

        let dashboard = platform_dashboard_payload(&platform);
        assert_eq!(dashboard["summary"]["status"], "connected");
        assert_eq!(dashboard["editable_fields"]["tags"], true);

        let metrics = platform_metrics_payload(&platform);
        assert_eq!(metrics["nodes_ready"], 1);
        assert_eq!(metrics["pod_metrics"]["running"], 1);

        let mut cached = connected_platform("connected");
        cached.discovery = serde_json::json!({"cached": true});
        cached.live_metrics = serde_json::json!({"cached": true});
        apply_scan_result(
            &mut cached,
            PlatformScanResult::error("temporary outage".to_string(), 7),
        );
        assert_eq!(cached.status, "error");
        assert_eq!(cached.discovery["cached"], true);
        assert_eq!(cached.live_metrics["cached"], true);
        assert!(cached.error_msg.unwrap().contains("temporary outage"));
    }

    #[test]
    fn platform_metrics_fallback_ready_count_uses_node_count_when_details_absent() {
        let mut platform = connected_platform("connected");
        platform.node_details.clear();
        platform.node_count = 3;
        platform.workload_count = 9;
        let metrics = platform_metrics_payload(&platform);
        assert_eq!(metrics["nodes_ready"], 3);
        assert_eq!(metrics["nodes_not_ready"], 0);
        assert_eq!(metrics["pod_metrics"]["running"], 9);

        platform.status = "error".to_string();
        let metrics = platform_metrics_payload(&platform);
        assert_eq!(metrics["pod_metrics"]["failed"], 9);
    }
}
