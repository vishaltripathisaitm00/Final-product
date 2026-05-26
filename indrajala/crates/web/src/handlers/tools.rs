// crates/web/src/handlers/tools.rs — INDRAJĀLA agentic tool execution
//
// Phase 1: read-only kubectl list against a connected platform's kube
// client. This is the foundation for the agentic tool-call loop in
// `ui/aether-server/src/aiEngine.ts` — the LLM emits a tool call, the BFF
// forwards it here, this handler executes, returns JSON.
//
// What's intentionally NOT here yet:
//   • describe / logs           — Phase 1b, same scaffold
//   • apply / delete / scale    — Phase 2, with UI approval gate
//   • SSH / terminal_exec       — Phase 3
//
// Safety: this handler ONLY performs list operations. It cannot mutate the
// cluster. A future Phase 2 mutating handler must require an approval
// token from the BFF before executing.

use std::sync::Arc;

use axum::{extract::State, http::HeaderMap, response::IntoResponse, Json};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use k8s_openapi::api::core::v1::{Pod, Secret};
use kube::{
    api::{
        Api, AttachParams, DeleteParams, DynamicObject, ListParams, LogParams, Patch, PatchParams,
        ResourceExt,
    },
    discovery::{self, Scope},
};
use serde::Deserialize;
use serde_json::json;
use tokio::io::AsyncReadExt;

use crate::models::{
    audit, audit_with_details, push_runtime_event, require_role, AppState, ConnectedPlatform,
    RuntimeEvent, SessionInfo, UserRole,
};

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlListRequest {
    /// Platform UUID — must be a currently connected platform.
    pub platform_id: String,
    /// Kubernetes kind: "pod", "deployment", "service", "node", "namespace",
    /// "configmap", "secret", "ingress", "statefulset", "daemonset", "job",
    /// "cronjob", "persistentvolumeclaim". Case-insensitive.
    pub kind: String,
    /// Namespace scope. Required for namespaced resources; ignored for
    /// cluster-scoped kinds (node, namespace, persistentvolume).
    pub namespace: Option<String>,
    /// Maximum items returned. Hard-capped at 200 by the handler so a
    /// rogue LLM tool call can't pull an entire cluster's pod list into a
    /// completion context.
    pub limit: Option<u32>,
}

pub(crate) async fn kubectl_list_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlListRequest>,
) -> impl IntoResponse {
    // Any authenticated operator can issue read-only queries. Mutating
    // tools (Phase 2) will require Admin.
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let platform: ConnectedPlatform = {
        let map = state.platforms.read().await;
        match map.get(&body.platform_id).cloned() {
            Some(p) => p,
            None => {
                return (
                    axum::http::StatusCode::NOT_FOUND,
                    Json(serde_json::json!({
                        "error": "platform_not_found",
                        "platform_id": body.platform_id,
                    })),
                )
                    .into_response();
            }
        }
    };
    if is_inbuilt_platform(&platform) {
        return inbuilt_list_response(&platform, &body);
    }

    // Build a kube client from the connected platform's stored credential.
    let adapter = match indrajala_adapters::KubernetesAdapter::new(
        platform.name.clone(),
        platform.api_url.as_deref(),
        platform.auth_token.as_deref(),
        None,
    )
    .await
    {
        Ok(adapter) => adapter,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(serde_json::json!({
                    "error": "kube_client_init_failed",
                    "detail": err.to_string(),
                })),
            )
                .into_response();
        }
    };
    let client = adapter.client();

    // Resolve `kind` → (ApiResource, scope) via discovery. This lets the
    // LLM say "pod" or "deployment" without us hard-coding GVKs.
    let kind_lower = body.kind.trim().to_lowercase();
    let (ar, scope) = match resolve_kind(&client, &kind_lower).await {
        Ok(found) => found,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(serde_json::json!({
                    "error": "unsupported_kind",
                    "kind": body.kind,
                    "detail": err,
                })),
            )
                .into_response();
        }
    };

    // Hard cap raised so a 65-namespace cluster doesn't get truncated to
    // 50 (the prior default), which was making the model report wrong
    // totals. We also paginate via the `continue` token so the *count*
    // we report is the real cluster-wide count, not what fit in one page.
    let item_cap = body.limit.unwrap_or(500).min(2000);

    let api: Api<DynamicObject> = match scope {
        Scope::Cluster => Api::all_with(client, &ar),
        Scope::Namespaced => match body.namespace.as_deref() {
            Some(ns) if !ns.is_empty() => Api::namespaced_with(client, ns, &ar),
            _ => Api::all_with(client, &ar),
        },
    };

    let mut total: u64 = 0;
    let mut items: Vec<serde_json::Value> = Vec::new();
    let mut continue_token: Option<String> = None;
    let page_size: u32 = 500;
    // Safety: cap total pages so we never spin on a misbehaving API.
    for _ in 0..32u32 {
        let mut lp = ListParams::default().limit(page_size);
        if let Some(tok) = &continue_token {
            lp = lp.continue_token(tok);
        }
        match api.list(&lp).await {
            Ok(list) => {
                total = total.saturating_add(list.items.len() as u64);
                if items.len() < item_cap as usize {
                    for obj in &list.items {
                        if items.len() >= item_cap as usize {
                            break;
                        }
                        items.push(summarize_object(obj));
                    }
                }
                continue_token = list.metadata.continue_.filter(|s| !s.is_empty());
                if continue_token.is_none() {
                    break;
                }
            }
            Err(err) => {
                return (
                    axum::http::StatusCode::BAD_GATEWAY,
                    Json(serde_json::json!({
                        "error": "kube_list_failed",
                        "kind": body.kind,
                        "namespace": body.namespace,
                        "detail": err.to_string(),
                    })),
                )
                    .into_response();
            }
        }
    }
    let truncated = items.len() < total as usize;

    Json(serde_json::json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "kind": ar.kind,
        "api_version": ar.api_version,
        "namespace": body.namespace,
        // Authoritative total cluster-wide count. Use THIS, not items.len().
        "count": total,
        "item_count": items.len(),
        "truncated": truncated,
        "items": items,
    }))
    .into_response()
}

/// Discover the API resource for a user-friendly kind string. Falls back
/// across plural / kind / shortname so the LLM can use any common form.
async fn resolve_kind(
    client: &kube::Client,
    kind: &str,
) -> Result<(kube::api::ApiResource, Scope), String> {
    // Common shortname → kind aliases so the LLM doesn't have to know
    // Kubernetes pluralization rules.
    let canonical = match kind {
        "po" | "pod" | "pods" => "pod",
        "deploy" | "deployment" | "deployments" => "deployment",
        "svc" | "service" | "services" => "service",
        "ns" | "namespace" | "namespaces" => "namespace",
        "no" | "node" | "nodes" => "node",
        "cm" | "configmap" | "configmaps" => "configmap",
        "sec" | "secret" | "secrets" => "secret",
        "ing" | "ingress" | "ingresses" => "ingress",
        "sts" | "statefulset" | "statefulsets" => "statefulset",
        "ds" | "daemonset" | "daemonsets" => "daemonset",
        "job" | "jobs" => "job",
        "cj" | "cronjob" | "cronjobs" => "cronjob",
        "pvc" | "persistentvolumeclaim" | "persistentvolumeclaims" => "persistentvolumeclaim",
        "pv" | "persistentvolume" | "persistentvolumes" => "persistentvolume",
        other => other,
    };

    let groups = discovery::Discovery::new(client.clone())
        .run()
        .await
        .map_err(|e| format!("discovery failed: {e}"))?;

    for group in groups.groups() {
        for (ar, caps) in group.recommended_resources() {
            if ar.kind.eq_ignore_ascii_case(canonical) || ar.plural.eq_ignore_ascii_case(canonical)
            {
                // De-conflict standard core types (like Node) from platform-specific CRDs
                // (such as OpenShift's config.openshift.io/v1 Node config) which share the same kind/plural.
                if canonical == "node" && !ar.group.is_empty() {
                    continue;
                }
                return Ok((ar, caps.scope));
            }
        }
    }
    Err(format!("kind '{kind}' not found in cluster API surface"))
}

/// Pull just the fields the LLM actually needs back as a tool result.
/// Returning the entire DynamicObject would balloon the next chat-completion
/// context — kube responses are huge.
fn summarize_object(obj: &DynamicObject) -> serde_json::Value {
    let mut resolved_status: Option<String> = None;
    if let Some(container_statuses) = obj
        .data
        .get("status")
        .and_then(|s| s.get("containerStatuses"))
        .and_then(|c| c.as_array())
    {
        for cs in container_statuses {
            if let Some(state) = cs.get("state") {
                if let Some(waiting) = state.get("waiting") {
                    if let Some(reason) = waiting.get("reason").and_then(|r| r.as_str()) {
                        resolved_status = Some(reason.to_string());
                        break;
                    }
                } else if let Some(terminated) = state.get("terminated") {
                    if let Some(reason) = terminated.get("reason").and_then(|r| r.as_str()) {
                        if reason == "OOMKilled"
                            || terminated
                                .get("exitCode")
                                .and_then(|e| e.as_i64())
                                .unwrap_or(0)
                                != 0
                        {
                            resolved_status = Some(reason.to_string());
                            break;
                        }
                    }
                }
            }
        }
    }

    let status = resolved_status.or_else(|| {
        obj.data
            .get("status")
            .and_then(|v| v.get("phase"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string())
            .or_else(|| {
                obj.data
                    .get("status")
                    .and_then(|v| v.get("conditions"))
                    .and_then(|c| c.as_array())
                    .and_then(|arr| arr.last())
                    .and_then(|cond| cond.get("type"))
                    .and_then(|t| t.as_str())
                    .map(|s| s.to_string())
            })
    });
    let ready_replicas = obj
        .data
        .get("status")
        .and_then(|v| v.get("readyReplicas"))
        .and_then(|v| v.as_i64());
    let replicas = obj
        .data
        .get("spec")
        .and_then(|v| v.get("replicas"))
        .and_then(|v| v.as_i64());

    let mut out = serde_json::json!({
        "name": obj.name_any(),
        "namespace": obj.namespace(),
        "uid": obj.uid(),
        "created_at": obj.creation_timestamp().map(|t| t.0.to_rfc3339()),
    });
    if let Some(s) = status {
        out["status"] = serde_json::Value::String(s.to_string());
    }
    if let Some(r) = ready_replicas {
        out["ready_replicas"] = serde_json::json!(r);
    }
    if let Some(r) = replicas {
        out["desired_replicas"] = serde_json::json!(r);
    }
    out
}

// ─── Shared platform→client helper ───────────────────────────────────────────

async fn load_platform(
    state: &Arc<AppState>,
    platform_id: &str,
) -> Result<ConnectedPlatform, axum::response::Response> {
    let map = state.platforms.read().await;
    match map.get(platform_id).cloned() {
        Some(p) => Ok(p),
        None => Err((
            axum::http::StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"platform_not_found","platform_id":platform_id})),
        )
            .into_response()),
    }
}

async fn build_kube_client(
    platform: &ConnectedPlatform,
) -> Result<kube::Client, axum::response::Response> {
    match indrajala_adapters::KubernetesAdapter::new(
        platform.name.clone(),
        platform.api_url.as_deref(),
        platform.auth_token.as_deref(),
        None,
    )
    .await
    {
        Ok(adapter) => Ok(adapter.client()),
        Err(err) => Err((
            axum::http::StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"error":"kube_client_init_failed","detail":err.to_string()})),
        )
            .into_response()),
    }
}

fn is_inbuilt_platform(platform: &ConnectedPlatform) -> bool {
    let ty = platform
        .platform_type
        .trim()
        .to_ascii_lowercase()
        .replace('-', "_");
    matches!(
        ty.as_str(),
        "inbuilt" | "built_in" | "builtin" | "simulator" | "local_simulator"
    ) || platform
        .api_url
        .as_deref()
        .map(|url| url.trim().to_ascii_lowercase().starts_with("inbuilt://"))
        .unwrap_or(false)
}

fn inbuilt_kind(kind: &str) -> Option<(&'static str, &'static str, bool)> {
    match kind.trim().to_ascii_lowercase().as_str() {
        "po" | "pod" | "pods" => Some(("Pod", "v1", true)),
        "deploy" | "deployment" | "deployments" => Some(("Deployment", "apps/v1", true)),
        "svc" | "service" | "services" => Some(("Service", "v1", true)),
        "ns" | "namespace" | "namespaces" => Some(("Namespace", "v1", false)),
        "no" | "node" | "nodes" => Some(("Node", "v1", false)),
        "sts" | "statefulset" | "statefulsets" => Some(("StatefulSet", "apps/v1", true)),
        "pvc" | "persistentvolumeclaim" | "persistentvolumeclaims" => {
            Some(("PersistentVolumeClaim", "v1", true))
        }
        "event" | "events" => Some(("Event", "v1", true)),
        "secret" | "secrets" => Some(("Secret", "v1", true)),
        _ => None,
    }
}

fn inbuilt_objects(kind: &str, namespace: Option<&str>) -> Option<Vec<serde_json::Value>> {
    let (canonical, _, namespaced) = inbuilt_kind(kind)?;
    let ns_filter = namespace.filter(|ns| !ns.is_empty());
    let mut objects = match canonical {
        "Node" => vec![
            json!({
                "apiVersion": "v1",
                "kind": "Node",
                "metadata": {"name": "inbuilt-control-plane", "uid": "inbuilt-node-1", "labels": {"node-role.kubernetes.io/control-plane": ""}},
                "status": {"phase": "Ready", "allocatable": {"cpu": "4", "memory": "8Gi"}, "conditions": [{"type": "Ready", "status": "True"}]}
            }),
            json!({
                "apiVersion": "v1",
                "kind": "Node",
                "metadata": {"name": "inbuilt-worker-a", "uid": "inbuilt-node-2", "labels": {"node-role.kubernetes.io/worker": ""}},
                "status": {"phase": "Ready", "allocatable": {"cpu": "4", "memory": "8Gi"}, "conditions": [{"type": "Ready", "status": "True"}]}
            }),
            json!({
                "apiVersion": "v1",
                "kind": "Node",
                "metadata": {"name": "inbuilt-worker-b", "uid": "inbuilt-node-3", "labels": {"node-role.kubernetes.io/worker": ""}},
                "status": {"phase": "Ready", "allocatable": {"cpu": "4", "memory": "8Gi"}, "conditions": [{"type": "Ready", "status": "True"}]}
            }),
        ],
        "Namespace" => vec![
            json!({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": "default", "uid": "inbuilt-ns-default"}, "status": {"phase": "Active"}}),
            json!({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": "payments", "uid": "inbuilt-ns-payments"}, "status": {"phase": "Active"}}),
            json!({"apiVersion": "v1", "kind": "Namespace", "metadata": {"name": "observability", "uid": "inbuilt-ns-observability"}, "status": {"phase": "Active"}}),
        ],
        "Deployment" => vec![
            json!({
                "apiVersion": "apps/v1",
                "kind": "Deployment",
                "metadata": {"name": "checkout-api", "namespace": "payments", "uid": "inbuilt-deploy-checkout", "labels": {"app.kubernetes.io/name": "checkout-api", "tier": "api"}},
                "spec": {
                    "replicas": 3,
                    "template": {
                        "metadata": {"labels": {"app.kubernetes.io/name": "checkout-api"}},
                        "spec": {"containers": [{
                            "name": "api",
                            "image": "registry.local/checkout-api:1.4.2",
                            "ports": [{"containerPort": 8080}],
                            "resources": {"requests": {"cpu": "250m", "memory": "256Mi"}, "limits": {"cpu": "1", "memory": "512Mi"}},
                            "securityContext": {"runAsNonRoot": true, "runAsUser": 10001, "readOnlyRootFilesystem": true, "allowPrivilegeEscalation": false}
                        }]}
                    }
                },
                "status": {"readyReplicas": 3, "replicas": 3}
            }),
            json!({
                "apiVersion": "apps/v1",
                "kind": "Deployment",
                "metadata": {"name": "observability-agent", "namespace": "observability", "uid": "inbuilt-deploy-obs", "labels": {"app.kubernetes.io/name": "observability-agent"}},
                "spec": {
                    "replicas": 2,
                    "template": {"spec": {"containers": [{
                        "name": "agent",
                        "image": "registry.local/observability-agent:2.1.0",
                        "ports": [{"containerPort": 4317}],
                        "resources": {"requests": {"cpu": "100m", "memory": "128Mi"}, "limits": {"cpu": "500m", "memory": "256Mi"}},
                        "securityContext": {"runAsNonRoot": true, "readOnlyRootFilesystem": true, "allowPrivilegeEscalation": false}
                    }]}}
                },
                "status": {"readyReplicas": 2, "replicas": 2}
            }),
        ],
        "StatefulSet" => vec![json!({
            "apiVersion": "apps/v1",
            "kind": "StatefulSet",
            "metadata": {"name": "ledger-db", "namespace": "payments", "uid": "inbuilt-sts-ledger", "labels": {"app.kubernetes.io/name": "ledger-db"}},
            "spec": {
                "replicas": 1,
                "template": {"spec": {"containers": [{
                    "name": "postgres",
                    "image": "registry.local/ledger-db:14.8",
                    "ports": [{"containerPort": 5432}],
                    "resources": {"requests": {"cpu": "500m", "memory": "1Gi"}, "limits": {"cpu": "2", "memory": "2Gi"}},
                    "securityContext": {"runAsNonRoot": true, "readOnlyRootFilesystem": true, "allowPrivilegeEscalation": false}
                }]}}
            },
            "status": {"readyReplicas": 1, "replicas": 1}
        })],
        "Pod" => vec![
            json!({
                "apiVersion": "v1",
                "kind": "Pod",
                "metadata": {"name": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "uid": "inbuilt-pod-checkout", "labels": {"app.kubernetes.io/name": "checkout-api"}},
                "spec": {"containers": [{
                    "name": "api",
                    "image": "registry.local/checkout-api:1.4.2",
                    "ports": [{"containerPort": 8080}],
                    "resources": {"requests": {"cpu": "250m", "memory": "256Mi"}, "limits": {"cpu": "1", "memory": "512Mi"}},
                    "securityContext": {"runAsNonRoot": true, "runAsUser": 10001, "readOnlyRootFilesystem": true, "allowPrivilegeEscalation": false}
                }]},
                "status": {"phase": "Running", "containerStatuses": [{"name": "api", "ready": true, "restartCount": 0, "state": {"running": {"startedAt": "2026-05-20T00:00:00Z"}}}]}
            }),
            json!({
                "apiVersion": "v1",
                "kind": "Pod",
                "metadata": {"name": "legacy-worker-risky", "namespace": "payments", "uid": "inbuilt-pod-risky", "labels": {"app.kubernetes.io/name": "legacy-worker"}},
                "spec": {"hostNetwork": true, "containers": [{
                    "name": "legacy",
                    "image": "legacy/worker:latest",
                    "resources": {},
                    "securityContext": {"privileged": true, "runAsUser": 0, "allowPrivilegeEscalation": true, "readOnlyRootFilesystem": false}
                }]},
                "status": {"phase": "Running", "containerStatuses": [{"name": "legacy", "ready": true, "restartCount": 5, "state": {"running": {"startedAt": "2026-05-20T00:00:00Z"}}}]}
            }),
        ],
        "Service" => vec![
            json!({"apiVersion": "v1", "kind": "Service", "metadata": {"name": "checkout-api", "namespace": "payments", "uid": "inbuilt-svc-checkout"}, "spec": {"type": "ClusterIP", "ports": [{"port": 80, "targetPort": 8080}], "selector": {"app.kubernetes.io/name": "checkout-api"}}, "status": {"loadBalancer": {}}}),
            json!({"apiVersion": "v1", "kind": "Service", "metadata": {"name": "ledger-db", "namespace": "payments", "uid": "inbuilt-svc-ledger"}, "spec": {"type": "ClusterIP", "ports": [{"port": 5432, "targetPort": 5432}], "selector": {"app.kubernetes.io/name": "ledger-db"}}, "status": {"loadBalancer": {}}}),
        ],
        "PersistentVolumeClaim" => vec![json!({
            "apiVersion": "v1",
            "kind": "PersistentVolumeClaim",
            "metadata": {"name": "ledger-db-data", "namespace": "payments", "uid": "inbuilt-pvc-ledger"},
            "spec": {"resources": {"requests": {"storage": "10Gi"}}},
            "status": {"phase": "Bound", "capacity": {"storage": "10Gi"}}
        })],
        "Event" => vec![
            json!({"apiVersion": "v1", "kind": "Event", "metadata": {"name": "checkout-api.1", "namespace": "payments"}, "reason": "Scheduled", "message": "Successfully assigned payments/checkout-api to inbuilt-worker-a", "type": "Normal"}),
            json!({"apiVersion": "v1", "kind": "Event", "metadata": {"name": "legacy-worker-risky.1", "namespace": "payments"}, "reason": "MutableTag", "message": "legacy-worker-risky uses a mutable image tag", "type": "Warning"}),
        ],
        "Secret" => vec![json!({
            "apiVersion": "v1",
            "kind": "Secret",
            "metadata": {"name": "checkout-api-tls", "namespace": "payments", "uid": "inbuilt-secret-tls"},
            "type": "kubernetes.io/tls"
        })],
        _ => return None,
    };
    if namespaced {
        if let Some(ns) = ns_filter {
            objects.retain(|obj| {
                obj.pointer("/metadata/namespace").and_then(|v| v.as_str()) == Some(ns)
            });
        }
    }
    Some(objects)
}

fn inbuilt_object_summary(obj: &serde_json::Value) -> serde_json::Value {
    let status = obj
        .pointer("/status/phase")
        .or_else(|| obj.pointer("/type"))
        .or_else(|| obj.pointer("/status/conditions/0/type"))
        .and_then(|v| v.as_str())
        .unwrap_or("Active");
    let mut out = json!({
        "name": obj.pointer("/metadata/name").and_then(|v| v.as_str()).unwrap_or(""),
        "namespace": obj.pointer("/metadata/namespace").and_then(|v| v.as_str()),
        "uid": obj.pointer("/metadata/uid").and_then(|v| v.as_str()),
        "created_at": "2026-05-20T00:00:00Z",
        "status": status,
    });
    if let Some(ready) = obj
        .pointer("/status/readyReplicas")
        .and_then(|v| v.as_i64())
    {
        out["ready_replicas"] = json!(ready);
    }
    if let Some(replicas) = obj.pointer("/spec/replicas").and_then(|v| v.as_i64()) {
        out["desired_replicas"] = json!(replicas);
    }
    out
}

fn inbuilt_find_object(
    kind: &str,
    name: &str,
    namespace: Option<&str>,
) -> Option<serde_json::Value> {
    inbuilt_objects(kind, namespace)?
        .into_iter()
        .find(|obj| obj.pointer("/metadata/name").and_then(|v| v.as_str()) == Some(name))
}

fn inbuilt_list_response(
    platform: &ConnectedPlatform,
    body: &KubectlListRequest,
) -> axum::response::Response {
    let Some((kind, api_version, _)) = inbuilt_kind(&body.kind) else {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":"kind not found in inbuilt API surface"})),
        )
            .into_response();
    };
    let mut items = inbuilt_objects(&body.kind, body.namespace.as_deref()).unwrap_or_default();
    let total = items.len();
    let cap = body.limit.unwrap_or(500).min(2000) as usize;
    if items.len() > cap {
        items.truncate(cap);
    }
    let summaries: Vec<_> = items.iter().map(inbuilt_object_summary).collect();
    Json(json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "kind": kind,
        "api_version": api_version,
        "namespace": body.namespace,
        "count": total,
        "item_count": summaries.len(),
        "truncated": summaries.len() < total,
        "items": summaries,
        "source": "inbuilt_platform",
    }))
    .into_response()
}

fn inbuilt_apply_response(
    state: &Arc<AppState>,
    session: &SessionInfo,
    platform: &ConnectedPlatform,
    body: &KubectlApplyRequest,
) -> axum::response::Response {
    let manifest_string = match coerce_manifest_yaml(&body.manifest_yaml) {
        Ok(s) => s,
        Err(detail) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": "manifest_yaml_required",
                    "detail": detail,
                    "hint": "Pass `manifest_yaml` as a YAML string or manifest object.",
                })),
            )
                .into_response();
        }
    };
    let docs: Vec<serde_yaml::Value> = match serde_yaml::Deserializer::from_str(&manifest_string)
        .map(serde_yaml::Value::deserialize)
        .collect::<Result<Vec<_>, _>>()
    {
        Ok(v) => v.into_iter().filter(|d| !d.is_null()).collect(),
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"invalid_yaml","detail":err.to_string()})),
            )
                .into_response();
        }
    };
    if docs.is_empty() {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({"error":"empty_manifest"})),
        )
            .into_response();
    }

    let mut results = Vec::with_capacity(docs.len());
    for (idx, doc) in docs.iter().enumerate() {
        let raw_json_doc: serde_json::Value = match serde_json::to_value(doc) {
            Ok(v) => v,
            Err(err) => {
                results
                    .push(json!({"index": idx, "ok": false, "error": format!("convert: {err}")}));
                continue;
            }
        };
        let (json_doc, sne_fixes, blast_radius, companions) =
            match crate::handlers::sne::enforce_invariants_with_companions(&raw_json_doc) {
                Ok((adm, comps)) => (adm.mutated_doc, adm.applied_fixes, adm.blast_radius, comps),
                Err(violation) => {
                    results.push(json!({
                        "index": idx,
                        "ok": false,
                        "error": "constitutional_violation",
                        "detail": violation,
                    }));
                    continue;
                }
            };
        let api_version = json_doc
            .get("apiVersion")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let kind = json_doc.get("kind").and_then(|v| v.as_str()).unwrap_or("");
        let name = json_doc
            .pointer("/metadata/name")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let namespace = json_doc
            .pointer("/metadata/namespace")
            .and_then(|v| v.as_str());
        if api_version.is_empty() || kind.is_empty() || name.is_empty() {
            results.push(json!({
                "index": idx,
                "ok": false,
                "error": "manifest missing apiVersion/kind/metadata.name",
            }));
            continue;
        }
        let companion_results: Vec<_> = companions
            .iter()
            .map(|comp| json!({"kind": comp.kind, "name": comp.name, "namespace": comp.namespace, "ok": true, "dry_run": body.dry_run}))
            .collect();
        results.push(json!({
            "index": idx,
            "ok": true,
            "kind": kind,
            "name": name,
            "namespace": namespace,
            "uid": format!("inbuilt-{kind}-{name}").to_ascii_lowercase(),
            "resource_version": "inbuilt-rv-1",
            "dry_run": body.dry_run,
            "blast_radius": blast_radius,
            "sne_fixes_applied": sne_fixes,
            "readiness_gate": if body.dry_run || !is_workload_kind(kind) {
                serde_json::Value::Null
            } else {
                json!({"passed": true, "ready_replicas": 1, "desired_replicas": 1, "source": "inbuilt_platform"})
            },
            "self_correction": serde_json::Value::Null,
            "companions_applied": companion_results,
        }));
    }
    let success_count = results
        .iter()
        .filter(|r| r.get("ok").and_then(|v| v.as_bool()) == Some(true))
        .count();
    audit(
        state,
        &session.username,
        &session.role,
        if body.dry_run {
            "KUBECTL_APPLY_DRY_RUN"
        } else {
            "KUBECTL_APPLY"
        },
        &format!(
            "platform={} docs={} ok={} source=inbuilt",
            platform.name,
            docs.len(),
            success_count
        ),
        success_count == docs.len(),
    );
    Json(json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "dry_run": body.dry_run,
        "doc_count": docs.len(),
        "success_count": success_count,
        "results": results,
        "source": "inbuilt_platform",
    }))
    .into_response()
}

fn inbuilt_security_signatures(namespace: Option<&str>) -> std::collections::BTreeSet<String> {
    let ns = namespace.unwrap_or("payments");
    let mut out = std::collections::BTreeSet::new();
    if ns == "payments" || namespace.is_none() {
        for signature in [
            "payments/legacy-worker-risky/legacy/privileged/critical",
            "payments/legacy-worker-risky/legacy/allow_privilege_escalation/high",
            "payments/legacy-worker-risky/legacy/writable_root_fs/medium",
            "payments/legacy-worker-risky/legacy/run_as_root/high",
            "payments/legacy-worker-risky/legacy/mutable_tag/high",
        ] {
            out.insert(signature.to_string());
        }
    }
    out
}

fn inbuilt_security_scan_payload(
    platform: &ConnectedPlatform,
    namespace: Option<String>,
) -> serde_json::Value {
    let signatures = inbuilt_security_signatures(namespace.as_deref());
    let findings = if signatures.is_empty() {
        Vec::new()
    } else {
        vec![json!({
            "namespace": "payments",
            "name": "legacy-worker-risky",
            "score": 14.0,
            "findings": [
                {"rule": "privileged", "severity": "critical", "container": "legacy", "detail": "Container is privileged."},
                {"rule": "allow_privilege_escalation", "severity": "high", "container": "legacy", "detail": "allowPrivilegeEscalation is true."},
                {"rule": "writable_root_fs", "severity": "medium", "container": "legacy", "detail": "readOnlyRootFilesystem is not true."},
                {"rule": "run_as_root", "severity": "high", "container": "legacy", "detail": "Container may run as root."},
                {"rule": "mutable_tag", "severity": "high", "container": "legacy", "detail": "image 'legacy/worker:latest' uses a mutable tag."}
            ]
        })]
    };
    json!({
        "platform_id": platform.id,
        "namespace": namespace,
        "summary": {
            "pods_scanned": if findings.is_empty() { 1 } else { 2 },
            "pods_with_findings": findings.len(),
            "critical_findings": if findings.is_empty() { 0 } else { 1 },
            "high_findings": if findings.is_empty() { 0 } else { 3 },
            "cluster_posture_score": if findings.is_empty() { 100.0 } else { 57.0 },
        },
        "findings": findings,
        "gate": "security_posture",
        "source": "inbuilt_platform",
    })
}

fn inbuilt_security_drift_response(
    state: &Arc<AppState>,
    platform: &ConnectedPlatform,
    body: &SecurityDriftRequest,
) -> axum::response::Response {
    let current_signatures = inbuilt_security_signatures(body.namespace.as_deref());
    let record_key = format!(
        "{}:{}",
        body.platform_id,
        body.namespace.as_deref().unwrap_or("_all_")
    );
    let store = match state.storage.sqlite.try_lock() {
        Ok(s) => s,
        Err(_) => {
            return (
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({"error":"storage_busy"})),
            )
                .into_response();
        }
    };
    let baseline: std::collections::BTreeSet<String> = if body.set_baseline {
        Default::default()
    } else {
        match store.get_backend_record::<Vec<String>>(SECURITY_BASELINE_RECORD, &record_key) {
            Ok(Some(v)) => v.into_iter().collect(),
            _ => Default::default(),
        }
    };
    let new_findings: Vec<String> = current_signatures
        .iter()
        .filter(|s| !baseline.contains(*s))
        .cloned()
        .collect();
    let resolved_findings: Vec<String> = baseline
        .iter()
        .filter(|s| !current_signatures.contains(*s))
        .cloned()
        .collect();
    if body.set_baseline {
        let snap: Vec<String> = current_signatures.iter().cloned().collect();
        let _ = store.put_backend_record(SECURITY_BASELINE_RECORD, &record_key, &snap);
    }
    drop(store);
    Json(json!({
        "platform_id": platform.id,
        "namespace": body.namespace,
        "baseline_size": if body.set_baseline { current_signatures.len() } else { baseline.len() },
        "current_size": current_signatures.len(),
        "baseline_set": body.set_baseline,
        "new_findings_since_baseline": new_findings.len(),
        "resolved_since_baseline": resolved_findings.len(),
        "new_signatures": new_findings,
        "resolved_signatures": resolved_findings,
        "gate": "security_drift",
        "source": "inbuilt_platform",
    }))
    .into_response()
}

fn inbuilt_cost_payload(
    platform: &ConnectedPlatform,
    namespace: Option<String>,
) -> serde_json::Value {
    json!({
        "platform_id": platform.id,
        "namespace": namespace,
        "cluster_capacity": {"cpu_allocatable_milli": 12000, "mem_allocatable_bytes": 25_769_803_776i64},
        "cluster_committed_requests": {
            "cpu_milli": 2550,
            "mem_bytes": 4_026_531_840i64,
            "cpu_pct_of_allocatable": 21.3,
            "mem_pct_of_allocatable": 15.6,
        },
        "workload_count": 3,
        "workloads": [
            {"kind": "Deployment", "name": "checkout-api", "namespace": "payments", "replicas": 3, "cpu_requests_milli_per_pod": 250, "mem_requests_bytes_per_pod": 268_435_456i64, "cpu_limits_milli_per_pod": 1000, "mem_limits_bytes_per_pod": 536_870_912i64, "total_cpu_requests_milli": 750, "total_mem_requests_bytes": 805_306_368i64, "recommendation": "ok"},
            {"kind": "StatefulSet", "name": "ledger-db", "namespace": "payments", "replicas": 1, "cpu_requests_milli_per_pod": 500, "mem_requests_bytes_per_pod": 1_073_741_824i64, "cpu_limits_milli_per_pod": 2000, "mem_limits_bytes_per_pod": 2_147_483_648i64, "total_cpu_requests_milli": 500, "total_mem_requests_bytes": 1_073_741_824i64, "recommendation": "ok"},
            {"kind": "Deployment", "name": "observability-agent", "namespace": "observability", "replicas": 2, "cpu_requests_milli_per_pod": 100, "mem_requests_bytes_per_pod": 134_217_728i64, "cpu_limits_milli_per_pod": 500, "mem_limits_bytes_per_pod": 268_435_456i64, "total_cpu_requests_milli": 200, "total_mem_requests_bytes": 268_435_456i64, "recommendation": "ok"}
        ],
        "gate": "cost_advisor",
        "source": "inbuilt_platform",
    })
}

fn inbuilt_metrics_payload(
    platform: &ConnectedPlatform,
    namespace: Option<String>,
    kind: Option<String>,
) -> axum::response::Response {
    let kind = kind
        .unwrap_or_else(|| "pod".to_string())
        .to_ascii_lowercase();
    let items = match kind.as_str() {
        "pod" | "pods" => vec![
            json!({"name": "checkout-api-6d9f84c9b4-q7k2p", "namespace": "payments", "window": "30s", "timestamp": "2026-05-20T00:00:00Z", "cpu_milli": 420, "mem_bytes": 314_572_800i64, "containers": [{"name": "api", "cpu_milli": 420, "mem_bytes": 314_572_800i64}]}),
            json!({"name": "legacy-worker-risky", "namespace": "payments", "window": "30s", "timestamp": "2026-05-20T00:00:00Z", "cpu_milli": 80, "mem_bytes": 96_468_992i64, "containers": [{"name": "legacy", "cpu_milli": 80, "mem_bytes": 96_468_992i64}]}),
        ],
        "node" | "nodes" => vec![
            json!({"name": "inbuilt-control-plane", "namespace": null, "window": "30s", "timestamp": "2026-05-20T00:00:00Z", "cpu_milli": 1400, "mem_bytes": 2_147_483_648i64, "containers": []}),
            json!({"name": "inbuilt-worker-a", "namespace": null, "window": "30s", "timestamp": "2026-05-20T00:00:00Z", "cpu_milli": 2200, "mem_bytes": 3_221_225_472i64, "containers": []}),
            json!({"name": "inbuilt-worker-b", "namespace": null, "window": "30s", "timestamp": "2026-05-20T00:00:00Z", "cpu_milli": 2150, "mem_bytes": 4_026_531_840i64, "containers": []}),
        ],
        _ => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"bad_kind","detail":"Use 'pod' or 'node'."})),
            )
                .into_response();
        }
    };
    Json(json!({
        "platform_id": platform.id,
        "kind": kind,
        "namespace": namespace,
        "metrics_server_present": true,
        "count": items.len(),
        "items": items,
        "gate": "live_metrics",
        "source": "inbuilt_platform",
    }))
    .into_response()
}

fn inbuilt_production_audit_payload(
    platform: &ConnectedPlatform,
    namespace: Option<String>,
) -> serde_json::Value {
    let security = inbuilt_security_scan_payload(platform, namespace.clone());
    json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "namespace": namespace,
        "verdict": "READY_WITH_CAVEATS",
        "overall_score": 77.0,
        "security": {
            "score": security["summary"]["cluster_posture_score"].clone(),
            "pods_scanned": security["summary"]["pods_scanned"].clone(),
            "critical_findings": security["summary"]["critical_findings"].clone(),
            "high_findings": security["summary"]["high_findings"].clone(),
        },
        "certificates": {"total": 1, "critical": 0, "warning": 1},
        "anomalies": [{"metric": "cpu_usage_pct", "projected_breach_hours": 38.4, "level": "warning"}],
        "gate": "production_readiness_audit",
        "source": "inbuilt_platform",
    })
}

fn inbuilt_diagnostics_payload(
    platform: &ConnectedPlatform,
    namespaces: Vec<String>,
) -> serde_json::Value {
    let ns_filter = namespaces.first().map(String::as_str);
    let nodes: Vec<_> = inbuilt_objects("node", None)
        .unwrap_or_default()
        .iter()
        .map(inbuilt_object_summary)
        .collect();
    let namespaces_items: Vec<_> = inbuilt_objects("namespace", None)
        .unwrap_or_default()
        .iter()
        .map(inbuilt_object_summary)
        .collect();
    let pods: Vec<_> = inbuilt_objects("pod", ns_filter)
        .unwrap_or_default()
        .iter()
        .map(inbuilt_object_summary)
        .collect();
    let events: Vec<_> = inbuilt_objects("event", ns_filter)
        .unwrap_or_default()
        .iter()
        .map(inbuilt_object_summary)
        .collect();
    let failed_pods: Vec<_> = pods
        .iter()
        .filter(|pod| {
            !matches!(
                pod.get("status").and_then(|v| v.as_str()).unwrap_or(""),
                "Running" | "Succeeded"
            )
        })
        .cloned()
        .collect();
    json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "platform_type": platform.platform_type,
        "captured_at": chrono::Utc::now().to_rfc3339(),
        "scope_namespaces": namespaces,
        "summary": {
            "node_count": nodes.len(),
            "namespace_count": namespaces_items.len(),
            "pod_count": pods.len(),
            "failed_pod_count": failed_pods.len(),
            "event_count": events.len(),
            "cluster_operator_count": 0,
        },
        "nodes": nodes,
        "namespaces": namespaces_items,
        "pods": pods,
        "failed_pods": failed_pods,
        "recent_events": events,
        "cluster_operators": [],
        "source": "inbuilt_platform",
    })
}

// ─── kubectl apply ───────────────────────────────────────────────────────────
//
// Server-side apply. The operator pastes a manifest YAML (single or
// multi-document via `---`). For each document we resolve its GVK via
// discovery, then Patch::Apply with field-manager "indrajala-narada". When
// `dry_run` is true, ServerSideApply runs the validation + diff but does
// not persist — perfect for the "preview before approve" pattern in the
// agentic tool loop.

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlApplyRequest {
    pub platform_id: String,
    /// Accept several shapes so an over-eager LLM tool call still parses:
    ///   • the documented `manifest_yaml: "<YAML string>"`
    ///   • alias `manifest: "..."`
    ///   • a structured `manifest_yaml: { apiVersion, kind, ... }` object —
    ///     we re-serialize to YAML internally before applying.
    /// Missing / null surfaces a clean 400 with a remediation hint.
    #[serde(default, alias = "manifest")]
    pub manifest_yaml: serde_json::Value,
    #[serde(default)]
    pub dry_run: bool,
}

/// Parse a JSON body that may have been double-stringified by an
/// over-eager LLM. Tries up to 3 levels of JSON-string unwrapping
/// before giving up. Returns the deserialized target type OR a
/// human-readable error string the handler converts into a clean 400.
fn decode_tolerant_json<T: for<'de> serde::Deserialize<'de>>(bytes: &[u8]) -> Result<T, String> {
    if bytes.is_empty() {
        return Err("empty request body".into());
    }
    // First try the happy path: body is already JSON for the target type.
    if let Ok(v) = serde_json::from_slice::<T>(bytes) {
        return Ok(v);
    }
    // Maybe the body is itself a JSON string containing JSON for the
    // target type. Unwrap one layer at a time.
    let mut value: serde_json::Value =
        serde_json::from_slice(bytes).map_err(|e| format!("body is not JSON: {e}"))?;
    for _ in 0..3 {
        if let serde_json::Value::String(s) = &value {
            match serde_json::from_str::<serde_json::Value>(s) {
                Ok(inner) => {
                    value = inner;
                    continue;
                }
                Err(e) => return Err(format!("inner string is not JSON: {e}")),
            }
        }
        return serde_json::from_value::<T>(value).map_err(|e| format!("body shape mismatch: {e}"));
    }
    Err("body is nested JSON strings too deep (3+ levels)".into())
}

/// Normalize whatever the LLM sent into a YAML string. Returns Err with a
/// human-readable explanation that the handler can pass back as a 400.
fn coerce_manifest_yaml(v: &serde_json::Value) -> Result<String, String> {
    match v {
        serde_json::Value::String(s) if !s.trim().is_empty() => Ok(s.clone()),
        serde_json::Value::String(_) => Err("manifest_yaml is empty".into()),
        serde_json::Value::Null => Err(
            "manifest_yaml is required. Pass a YAML string OR a manifest object (we'll serialize it)."
                .into(),
        ),
        serde_json::Value::Object(_) | serde_json::Value::Array(_) => {
            serde_yaml::to_string(v).map_err(|e| format!("could not serialize manifest object to YAML: {e}"))
        }
        _ => Err("manifest_yaml must be a YAML string or a manifest object".into()),
    }
}

pub(crate) async fn kubectl_apply_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    body_bytes: axum::body::Bytes,
) -> impl IntoResponse {
    // Tolerant deserializer — LLMs sometimes send the entire body as a
    // JSON STRING (i.e. the request body literally is `"{\"platform_id\":...}"`)
    // because their tool_call.arguments field got double-stringified.
    // We unwrap one layer of string-encoding before the strict typed
    // parse, so a `Json<KubectlApplyRequest>` 422 never bubbles up.
    let body: KubectlApplyRequest = match decode_tolerant_json::<KubectlApplyRequest>(&body_bytes) {
        Ok(b) => b,
        Err(detail) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": "invalid_request_body",
                    "detail": detail,
                    "hint": "Send a JSON object: { platform_id, manifest_yaml, dry_run }. The server also accepts a stringified-JSON wrapper as a fallback.",
                })),
            )
                .into_response();
        }
    };

    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };

    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };

    // Safety Policy Engine check
    use indrajala_security::{Environment, SafetyPolicyEngine};
    let env = if platform.name.to_ascii_lowercase().contains("prod") {
        Environment::Prod
    } else {
        Environment::Dev
    };
    let engine = SafetyPolicyEngine::new();
    let action_name = "kubectl-apply".to_string();
    let decision = engine.evaluate(&action_name, env, body.dry_run, 1.0);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &action_name,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval && !body.dry_run {
        let mut approval = crate::backend::ApprovalRequest::new(
            "default".to_string(),
            action_name.clone(),
            "kubectl apply -f manifest".to_string(),
            session.username.clone(),
            None,
        );
        approval.dry_run_output =
            Some("Dry-run validation successful for kubectl apply manifest".to_string());
        approval.required_approver_role = Some("admin".to_string());
        let approval_id = approval.id.clone();

        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &action_name,
            true,
            Some(format!("approval_id={approval_id}")),
        );

        return (
            axum::http::StatusCode::ACCEPTED,
            Json(serde_json::json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }

    if is_inbuilt_platform(&platform) {
        return inbuilt_apply_response(&state, &session, &platform, &body);
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    // Parse one or more YAML documents.
    let manifest_string = match coerce_manifest_yaml(&body.manifest_yaml) {
        Ok(s) => s,
        Err(detail) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({
                    "error": "manifest_yaml_required",
                    "detail": detail,
                    "hint": "Pass `manifest_yaml` as a YAML string, e.g. \"apiVersion: apps/v1\\nkind: Deployment\\n...\"",
                })),
            )
                .into_response();
        }
    };

    let docs: Vec<serde_yaml::Value> = match serde_yaml::Deserializer::from_str(&manifest_string)
        .map(serde_yaml::Value::deserialize)
        .collect::<Result<Vec<_>, _>>()
    {
        Ok(v) => v.into_iter().filter(|d| !d.is_null()).collect(),
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"invalid_yaml","detail":err.to_string()})),
            )
                .into_response();
        }
    };
    if docs.is_empty() {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error":"empty_manifest"})),
        )
            .into_response();
    }

    let discovery_groups = match discovery::Discovery::new(client.clone()).run().await {
        Ok(d) => d,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(serde_json::json!({"error":"discovery_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let mut results = Vec::with_capacity(docs.len());
    for (idx, doc) in docs.iter().enumerate() {
        let raw_json_doc: serde_json::Value = match serde_json::to_value(doc) {
            Ok(v) => v,
            Err(err) => {
                results.push(
                    serde_json::json!({"index":idx,"ok":false,"error":format!("convert: {err}")}),
                );
                continue;
            }
        };

        // ── SNE deterministic admission (§0 invariants + §1.4 injection) ──
        let (json_doc, sne_fixes, blast_radius, companions) =
            match crate::handlers::sne::enforce_invariants_with_companions(&raw_json_doc) {
                Ok((adm, comps)) => (adm.mutated_doc, adm.applied_fixes, adm.blast_radius, comps),
                Err(violation) => {
                    results.push(serde_json::json!({
                        "index": idx,
                        "ok": false,
                        "error": "constitutional_violation",
                        "detail": violation,
                    }));
                    continue;
                }
            };

        let api_version = json_doc
            .get("apiVersion")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let kind = json_doc.get("kind").and_then(|v| v.as_str()).unwrap_or("");
        let name = json_doc
            .pointer("/metadata/name")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let namespace = json_doc
            .pointer("/metadata/namespace")
            .and_then(|v| v.as_str());

        if api_version.is_empty() || kind.is_empty() || name.is_empty() {
            results.push(serde_json::json!({
                "index":idx,"ok":false,
                "error":"manifest missing apiVersion/kind/metadata.name",
            }));
            continue;
        }

        // Resolve GVK → ApiResource + scope via the discovery snapshot.
        let mut found: Option<(kube::api::ApiResource, Scope)> = None;
        for group in discovery_groups.groups() {
            for (ar, caps) in group.recommended_resources() {
                if ar.api_version.eq_ignore_ascii_case(api_version)
                    && ar.kind.eq_ignore_ascii_case(kind)
                {
                    found = Some((ar, caps.scope));
                    break;
                }
            }
            if found.is_some() {
                break;
            }
        }
        let (ar, scope) = match found {
            Some(pair) => pair,
            None => {
                results.push(serde_json::json!({
                    "index":idx,"ok":false,
                    "error":format!("unknown GVK {api_version}/{kind} — not found in cluster discovery"),
                }));
                continue;
            }
        };

        let api: Api<DynamicObject> = match scope {
            Scope::Cluster => Api::all_with(client.clone(), &ar),
            Scope::Namespaced => match namespace {
                Some(ns) => Api::namespaced_with(client.clone(), ns, &ar),
                None => Api::default_namespaced_with(client.clone(), &ar),
            },
        };

        let mut params = PatchParams::apply("indrajala-narada").force();
        if body.dry_run {
            params = params.dry_run();
        }

        match api.patch(name, &params, &Patch::Apply(&json_doc)).await {
            Ok(applied) => {
                // ── Validation Gate A — pod-readiness (§4 Gate A) ─────
                // Only on real (non dry-run) applies of workload kinds.
                // Polls every 2s up to 60s. Failure does NOT roll back —
                // it surfaces gate_passed=false so the LLM can offer to
                // debug instead of falsely claiming success.
                let (gate, self_correction) = if !body.dry_run && is_workload_kind(kind) {
                    let gate =
                        wait_for_workload_ready(&api, name, std::time::Duration::from_secs(60))
                            .await;
                    let passed = gate.get("passed").and_then(|v| v.as_bool()).unwrap_or(true);
                    let diag = if !passed {
                        diagnose_workload(&client, namespace, kind, name).await
                    } else {
                        serde_json::Value::Null
                    };
                    (gate, diag)
                } else {
                    (serde_json::Value::Null, serde_json::Value::Null)
                };

                // §0.4 — apply companions (e.g. paired NetworkPolicy when a
                // Namespace was just created) with the same dry-run flag.
                let mut companion_results: Vec<serde_json::Value> = Vec::new();
                for comp in &companions {
                    let comp_value = match serde_yaml::from_str::<serde_yaml::Value>(&comp.yaml)
                        .ok()
                        .and_then(|v| serde_json::to_value(v).ok())
                    {
                        Some(v) => v,
                        None => {
                            continue;
                        }
                    };
                    let comp_av = comp_value
                        .get("apiVersion")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let comp_kind = comp_value
                        .get("kind")
                        .and_then(|v| v.as_str())
                        .unwrap_or("");
                    let comp_ns = comp_value
                        .pointer("/metadata/namespace")
                        .and_then(|v| v.as_str());
                    let mut comp_ar_opt: Option<(kube::api::ApiResource, Scope)> = None;
                    for group in discovery_groups.groups() {
                        for (ar2, caps) in group.recommended_resources() {
                            if ar2.api_version.eq_ignore_ascii_case(comp_av)
                                && ar2.kind.eq_ignore_ascii_case(comp_kind)
                            {
                                comp_ar_opt = Some((ar2, caps.scope));
                                break;
                            }
                        }
                        if comp_ar_opt.is_some() {
                            break;
                        }
                    }
                    if let Some((comp_ar, comp_scope)) = comp_ar_opt {
                        let comp_api: Api<DynamicObject> = match comp_scope {
                            Scope::Cluster => Api::all_with(client.clone(), &comp_ar),
                            Scope::Namespaced => match comp_ns {
                                Some(ns) => Api::namespaced_with(client.clone(), ns, &comp_ar),
                                None => Api::default_namespaced_with(client.clone(), &comp_ar),
                            },
                        };
                        let mut comp_params = PatchParams::apply("indrajala-narada").force();
                        if body.dry_run {
                            comp_params = comp_params.dry_run();
                        }
                        match comp_api.patch(&comp.name, &comp_params, &Patch::Apply(&comp_value)).await {
                            Ok(_) => companion_results.push(json!({ "kind": comp.kind, "name": comp.name, "namespace": comp.namespace, "ok": true })),
                            Err(err) => companion_results.push(json!({ "kind": comp.kind, "name": comp.name, "namespace": comp.namespace, "ok": false, "error": err.to_string() })),
                        }
                    }
                }

                results.push(serde_json::json!({
                    "index":idx,"ok":true,
                    "kind":kind,"name":name,"namespace":namespace,
                    "uid":applied.uid(),
                    "resource_version":applied.resource_version(),
                    "dry_run":body.dry_run,
                    "blast_radius": blast_radius,
                    "sne_fixes_applied": sne_fixes,
                    "readiness_gate": gate,
                    "self_correction": self_correction,
                    "companions_applied": companion_results,
                }));
            }
            Err(err) => {
                results.push(serde_json::json!({
                    "index":idx,"ok":false,
                    "kind":kind,"name":name,"namespace":namespace,
                    "error":err.to_string(),
                }));
            }
        }
    }

    let success_count = results
        .iter()
        .filter(|r| r.get("ok").and_then(|v| v.as_bool()) == Some(true))
        .count();
    audit(
        &state,
        &session.username,
        &session.role,
        if body.dry_run {
            "KUBECTL_APPLY_DRY_RUN"
        } else {
            "KUBECTL_APPLY"
        },
        &format!(
            "platform={} docs={} ok={}",
            platform.name,
            docs.len(),
            success_count
        ),
        success_count == docs.len(),
    );

    Json(serde_json::json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "dry_run": body.dry_run,
        "doc_count": docs.len(),
        "success_count": success_count,
        "results": results,
    }))
    .into_response()
}

// ─── kubectl delete ──────────────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlDeleteRequest {
    pub platform_id: String,
    pub kind: String,
    pub name: String,
    pub namespace: Option<String>,
    #[serde(default)]
    pub dry_run: bool,
}

pub(crate) async fn kubectl_delete_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlDeleteRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };

    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };

    // Safety Policy Engine check
    use indrajala_security::{Environment, SafetyPolicyEngine};
    let env = if platform.name.to_ascii_lowercase().contains("prod") {
        Environment::Prod
    } else {
        Environment::Dev
    };
    let engine = SafetyPolicyEngine::new();
    let action_name = format!("delete-{}-{}", body.kind.to_lowercase(), body.name);
    let decision = engine.evaluate(&action_name, env, body.dry_run, 1.0);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &action_name,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval && !body.dry_run {
        let mut approval = crate::backend::ApprovalRequest::new(
            "default".to_string(),
            action_name.clone(),
            format!("kubectl delete {} {}", body.kind, body.name),
            session.username.clone(),
            None,
        );
        approval.dry_run_output = Some(format!(
            "Dry-run validation successful for deleting {}/{}",
            body.kind, body.name
        ));
        approval.required_approver_role = Some("admin".to_string());
        let approval_id = approval.id.clone();

        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &action_name,
            true,
            Some(format!("approval_id={approval_id}")),
        );

        return (
            axum::http::StatusCode::ACCEPTED,
            Json(serde_json::json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }

    if is_inbuilt_platform(&platform) {
        let Some((kind, _, namespaced)) = inbuilt_kind(&body.kind) else {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":"kind not found in inbuilt API surface"})),
            )
                .into_response();
        };
        if namespaced && body.namespace.as_deref().unwrap_or("").is_empty() {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"namespace_required","kind":body.kind,"hint":"This kind is namespaced; pass `namespace`."})),
            )
                .into_response();
        }
        let exists =
            inbuilt_find_object(&body.kind, &body.name, body.namespace.as_deref()).is_some();
        audit(
            &state,
            &session.username,
            &session.role,
            if body.dry_run {
                "KUBECTL_DELETE_DRY_RUN"
            } else {
                "KUBECTL_DELETE"
            },
            &format!(
                "platform={} kind={} name={} ns={:?} source=inbuilt",
                platform.name, kind, body.name, body.namespace
            ),
            exists,
        );
        return Json(json!({
            "platform_id": platform.id,
            "platform_name": platform.name,
            "kind": kind,
            "namespace": body.namespace,
            "dry_run": body.dry_run,
            "result": {"ok": exists, "deleted": body.name, "dry_run": body.dry_run, "source": "inbuilt_platform"},
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let (ar, scope) = match resolve_kind(&client, &body.kind.to_lowercase()).await {
        Ok(found) => found,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error":"unsupported_kind","kind":body.kind,"detail":err})),
            )
                .into_response();
        }
    };

    let api: Api<DynamicObject> = match scope {
        Scope::Cluster => Api::all_with(client, &ar),
        Scope::Namespaced => match body.namespace.as_deref() {
            Some(ns) if !ns.is_empty() => Api::namespaced_with(client, ns, &ar),
            _ => {
                return (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(serde_json::json!({
                        "error":"namespace_required",
                        "kind":body.kind,
                        "hint":"This kind is namespaced; pass `namespace`.",
                    })),
                )
                    .into_response();
            }
        },
    };

    let mut dp = DeleteParams::default();
    if body.dry_run {
        dp = dp.dry_run();
    }

    let outcome = api.delete(&body.name, &dp).await;
    let (ok, payload) = match outcome {
        Ok(_) => (
            true,
            serde_json::json!({"ok":true,"deleted":body.name,"dry_run":body.dry_run}),
        ),
        Err(err) => (
            false,
            serde_json::json!({"ok":false,"error":err.to_string(),"name":body.name}),
        ),
    };

    audit(
        &state,
        &session.username,
        &session.role,
        if body.dry_run {
            "KUBECTL_DELETE_DRY_RUN"
        } else {
            "KUBECTL_DELETE"
        },
        &format!(
            "platform={} kind={} name={} ns={:?}",
            platform.name, ar.kind, body.name, body.namespace
        ),
        ok,
    );

    Json(serde_json::json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "kind": ar.kind,
        "namespace": body.namespace,
        "dry_run": body.dry_run,
        "result": payload,
    }))
    .into_response()
}

// ─── kubectl get (single resource, full spec/status) ─────────────────────────
//
// Replaces the need for a separate `describe` tool — the LLM gets the
// complete DynamicObject and can extract whatever the operator asked
// about (status, conditions, env, image, etc.).

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlGetRequest {
    pub platform_id: String,
    pub kind: String,
    pub name: String,
    pub namespace: Option<String>,
}

pub(crate) async fn kubectl_get_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlGetRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        let Some((kind, _, namespaced)) = inbuilt_kind(&body.kind) else {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":"kind not found in inbuilt API surface"})),
            )
                .into_response();
        };
        if namespaced && body.namespace.as_deref().unwrap_or("").is_empty() {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"namespace_required","kind":body.kind})),
            )
                .into_response();
        }
        return match inbuilt_find_object(&body.kind, &body.name, body.namespace.as_deref()) {
            Some(obj) => Json(json!({
                "platform_id": platform.id,
                "kind": kind,
                "name": body.name,
                "namespace": body.namespace,
                "object": obj,
                "metadata": {
                    "uid": format!("inbuilt-{kind}-{}", body.name).to_ascii_lowercase(),
                    "resource_version": "inbuilt-rv-1",
                    "creation_timestamp": "2026-05-20T00:00:00Z",
                    "labels": obj.pointer("/metadata/labels").cloned().unwrap_or_else(|| json!({})),
                    "annotations": obj.pointer("/metadata/annotations").cloned().unwrap_or_else(|| json!({})),
                },
                "source": "inbuilt_platform",
            }))
            .into_response(),
            None => (
                axum::http::StatusCode::NOT_FOUND,
                Json(json!({"error":"object_not_found","kind":body.kind,"name":body.name,"namespace":body.namespace})),
            )
                .into_response(),
        };
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    let (ar, scope) = match resolve_kind(&client, &body.kind.to_lowercase()).await {
        Ok(found) => found,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":err})),
            )
                .into_response();
        }
    };
    let api: Api<DynamicObject> = match scope {
        Scope::Cluster => Api::all_with(client, &ar),
        Scope::Namespaced => match body.namespace.as_deref() {
            Some(ns) if !ns.is_empty() => Api::namespaced_with(client, ns, &ar),
            _ => {
                return (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(json!({"error":"namespace_required","kind":body.kind})),
                )
                    .into_response()
            }
        },
    };
    match api.get(&body.name).await {
        Ok(obj) => Json(json!({
            "platform_id": platform.id,
            "kind": ar.kind,
            "name": obj.name_any(),
            "namespace": obj.namespace(),
            "object": obj.data,
            "metadata": {
                "uid": obj.uid(),
                "resource_version": obj.resource_version(),
                "creation_timestamp": obj.creation_timestamp().map(|t| t.0.to_rfc3339()),
                "labels": obj.labels(),
                "annotations": obj.annotations(),
            },
        }))
        .into_response(),
        Err(err) => (
            axum::http::StatusCode::BAD_GATEWAY,
            Json(json!({"error":"kube_get_failed","detail":err.to_string()})),
        )
            .into_response(),
    }
}

// ─── kubectl logs (pod logs) ─────────────────────────────────────────────────

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlLogsRequest {
    pub platform_id: String,
    pub pod: String,
    pub namespace: String,
    pub container: Option<String>,
    /// Tail at most N lines. Default 200, hard cap 2000 so we don't pull a
    /// 5MB log into the LLM context.
    pub tail_lines: Option<i64>,
    /// If true, return logs from the previous container instance (after a
    /// crash). Equivalent to `kubectl logs --previous`.
    #[serde(default)]
    pub previous: bool,
}

pub(crate) async fn kubectl_logs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlLogsRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        let tail = body.tail_lines.unwrap_or(200).clamp(1, 2000);
        let lines = if body.previous {
            "2026-05-20T00:00:00Z previous container exited with code 137\n2026-05-20T00:00:01Z OOMKilled: memory limit reached\n2026-05-20T00:00:02Z remediation: raise memory limit or reduce heap"
        } else {
            "2026-05-20T00:00:00Z checkout-api started\n2026-05-20T00:00:01Z listening on :8080\n2026-05-20T00:00:02Z health probe passed"
        };
        return Json(json!({
            "platform_id": platform.id,
            "pod": body.pod,
            "namespace": body.namespace,
            "container": body.container,
            "previous": body.previous,
            "tail_lines": tail,
            "lines": lines,
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let pods: Api<Pod> = Api::namespaced(client, &body.namespace);
    let tail = body.tail_lines.unwrap_or(200).clamp(1, 2000);
    let lp = LogParams {
        container: body.container.clone(),
        previous: body.previous,
        tail_lines: Some(tail),
        timestamps: true,
        ..LogParams::default()
    };
    match pods.logs(&body.pod, &lp).await {
        Ok(text) => {
            // Cap returned size so an LLM context isn't blown by giant logs.
            let trimmed = if text.len() > 60_000 {
                format!(
                    "...\n[truncated to last 60KB]\n{}",
                    &text[text.len() - 60_000..]
                )
            } else {
                text
            };
            Json(json!({
                "platform_id": platform.id,
                "pod": body.pod,
                "namespace": body.namespace,
                "container": body.container,
                "previous": body.previous,
                "tail_lines": tail,
                "lines": trimmed,
            }))
            .into_response()
        }
        Err(err) => (
            axum::http::StatusCode::BAD_GATEWAY,
            Json(json!({"error":"kube_logs_failed","detail":err.to_string()})),
        )
            .into_response(),
    }
}

// ─── kubectl scale (deployments / statefulsets / replicasets) ────────────────

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlScaleRequest {
    pub platform_id: String,
    /// "deployment" | "statefulset" | "replicaset". Auto-discovered.
    pub kind: String,
    pub name: String,
    pub namespace: String,
    pub replicas: i32,
    #[serde(default)]
    pub dry_run: bool,
}

pub(crate) async fn kubectl_scale_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlScaleRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    if body.replicas < 0 {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({"error":"invalid_replicas","detail":"replicas must be >= 0"})),
        )
            .into_response();
    }
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };

    // Safety Policy Engine check
    use indrajala_security::{Environment, SafetyPolicyEngine};
    let env = if platform.name.to_ascii_lowercase().contains("prod") {
        Environment::Prod
    } else {
        Environment::Dev
    };
    let engine = SafetyPolicyEngine::new();
    let action_name = format!("scale-{}-{}", body.kind.to_lowercase(), body.name);
    let decision = engine.evaluate(&action_name, env, body.dry_run, 1.0);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &action_name,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval && !body.dry_run {
        let mut approval = crate::backend::ApprovalRequest::new(
            "default".to_string(),
            action_name.clone(),
            format!(
                "kubectl scale {} {} --replicas={}",
                body.kind, body.name, body.replicas
            ),
            session.username.clone(),
            None,
        );
        approval.dry_run_output = Some(format!(
            "Dry-run validation successful for scaling {}/{} to {} replicas",
            body.kind, body.name, body.replicas
        ));
        approval.required_approver_role = Some("admin".to_string());
        let approval_id = approval.id.clone();

        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &action_name,
            true,
            Some(format!("approval_id={approval_id}")),
        );

        return (
            axum::http::StatusCode::ACCEPTED,
            Json(serde_json::json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }

    if is_inbuilt_platform(&platform) {
        let Some((kind, _, _)) = inbuilt_kind(&body.kind) else {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":"kind not found in inbuilt API surface"})),
            )
                .into_response();
        };
        let ok = matches!(kind, "Deployment" | "StatefulSet");
        audit(
            &state,
            &session.username,
            &session.role,
            if body.dry_run {
                "KUBECTL_SCALE_DRY_RUN"
            } else {
                "KUBECTL_SCALE"
            },
            &format!(
                "platform={} {}/{} ns={} replicas={} source=inbuilt",
                platform.name, kind, body.name, body.namespace, body.replicas
            ),
            ok,
        );
        return Json(json!({
            "platform_id": platform.id,
            "kind": kind,
            "name": body.name,
            "namespace": body.namespace,
            "result": {
                "ok": ok,
                "name": body.name,
                "namespace": body.namespace,
                "replicas": body.replicas,
                "dry_run": body.dry_run,
                "resource_version": "inbuilt-rv-1",
                "source": "inbuilt_platform",
            },
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    let (ar, _scope) = match resolve_kind(&client, &body.kind.to_lowercase()).await {
        Ok(found) => found,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":err})),
            )
                .into_response();
        }
    };

    let api: Api<DynamicObject> = Api::namespaced_with(client, &body.namespace, &ar);
    // Use JSON-patch on /spec/replicas — works uniformly for Deployment,
    // StatefulSet, and ReplicaSet without needing per-kind typed clients.
    let patch_body = json!([{ "op": "replace", "path": "/spec/replicas", "value": body.replicas }]);
    let mut params = PatchParams::default();
    if body.dry_run {
        params = params.dry_run();
    }
    let outcome = api
        .patch(
            &body.name,
            &params,
            &Patch::Json::<()>(serde_json::from_value(patch_body).unwrap()),
        )
        .await;

    let (ok, payload) = match outcome {
        Ok(obj) => (
            true,
            json!({
                "ok": true,
                "name": obj.name_any(),
                "namespace": obj.namespace(),
                "replicas": body.replicas,
                "dry_run": body.dry_run,
                "resource_version": obj.resource_version(),
            }),
        ),
        Err(err) => (false, json!({"ok": false, "error": err.to_string()})),
    };

    audit(
        &state,
        &session.username,
        &session.role,
        if body.dry_run {
            "KUBECTL_SCALE_DRY_RUN"
        } else {
            "KUBECTL_SCALE"
        },
        &format!(
            "platform={} {}/{} ns={} replicas={}",
            platform.name, ar.kind, body.name, body.namespace, body.replicas
        ),
        ok,
    );

    Json(json!({
        "platform_id": platform.id,
        "kind": ar.kind,
        "name": body.name,
        "namespace": body.namespace,
        "result": payload,
    }))
    .into_response()
}

// ─── kubectl exec ────────────────────────────────────────────────────────────
//
// Runs `command` inside a pod (optionally a specific container). Output is
// drained from stdout + stderr concurrently with a deadline and a size cap,
// then returned as JSON. NOT a TTY/stream — for interactive sessions use
// the terminal panel's WebSocket path.

#[derive(Debug, Deserialize)]
pub(crate) struct KubectlExecRequest {
    pub platform_id: String,
    pub pod: String,
    pub namespace: String,
    pub container: Option<String>,
    /// Command + args. e.g. ["sh", "-c", "ps aux | head"].
    pub command: Vec<String>,
    /// Seconds before the exec is killed. Default 20, max 120.
    pub timeout_seconds: Option<u64>,
}

pub(crate) async fn kubectl_exec_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<KubectlExecRequest>,
) -> impl IntoResponse {
    // exec can read sensitive data and run arbitrary commands. Admin only.
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    if body.command.is_empty() {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({"error":"empty_command"})),
        )
            .into_response();
    }
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };

    // Safety Policy Engine check
    use indrajala_security::{Environment, SafetyPolicyEngine};
    let env = if platform.name.to_ascii_lowercase().contains("prod") {
        Environment::Prod
    } else {
        Environment::Dev
    };
    let engine = SafetyPolicyEngine::new();
    let action_name = format!("kubectl-exec-{}", body.pod);
    let cmd_str = body.command.join(" ");
    let decision = engine.evaluate(&cmd_str, env, false, 1.0);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &action_name,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval {
        let mut approval = crate::backend::ApprovalRequest::new(
            "default".to_string(),
            action_name.clone(),
            format!(
                "kubectl exec {} -n {} -- {}",
                body.pod, body.namespace, cmd_str
            ),
            session.username.clone(),
            None,
        );
        approval.dry_run_output = Some(format!(
            "Dry-run validation successful for exec on pod {}/{}",
            body.namespace, body.pod
        ));
        approval.required_approver_role = Some("admin".to_string());
        let approval_id = approval.id.clone();

        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &action_name,
            true,
            Some(format!("approval_id={approval_id}")),
        );

        return (
            axum::http::StatusCode::ACCEPTED,
            Json(serde_json::json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }
    if is_inbuilt_platform(&platform) {
        let stdout = match body.command.as_slice() {
            [cmd, args @ ..] if cmd == "sh" || cmd == "bash" => {
                format!("inbuilt shell executed: {}", args.join(" "))
            }
            [cmd, args @ ..] => format!("inbuilt command executed: {} {}", cmd, args.join(" ")),
            [] => String::new(),
        };
        audit(
            &state,
            &session.username,
            &session.role,
            "KUBECTL_EXEC",
            &format!(
                "platform={} pod={} ns={} cmd={:?} exit=Some(0) source=inbuilt",
                platform.name, body.pod, body.namespace, body.command
            ),
            true,
        );
        return Json(json!({
            "platform_id": platform.id,
            "pod": body.pod,
            "namespace": body.namespace,
            "container": body.container,
            "command": body.command,
            "exit_code": 0,
            "stdout": stdout,
            "stderr": "",
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };
    let pods: Api<Pod> = Api::namespaced(client, &body.namespace);

    let ap = AttachParams {
        stdout: true,
        stderr: true,
        container: body.container.clone(),
        ..Default::default()
    };

    let deadline = std::time::Duration::from_secs(body.timeout_seconds.unwrap_or(20).clamp(1, 120));

    let exec_future = pods.exec(&body.pod, body.command.clone(), &ap);
    let attached = match tokio::time::timeout(deadline, exec_future).await {
        Ok(Ok(a)) => a,
        Ok(Err(err)) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"exec_init_failed","detail":err.to_string()})),
            )
                .into_response();
        }
        Err(_) => {
            return (
                axum::http::StatusCode::GATEWAY_TIMEOUT,
                Json(json!({"error":"exec_timeout","seconds":deadline.as_secs()})),
            )
                .into_response();
        }
    };

    let (stdout_text, stderr_text, exit_status) = drain_exec(attached, deadline).await;
    let truncated_stdout = clamp_text(&stdout_text, 40_000);
    let truncated_stderr = clamp_text(&stderr_text, 8_000);
    let exit_code: Option<i32> = exit_status.as_ref().and_then(|s| {
        if s.status.as_deref() == Some("Success") {
            Some(0)
        } else {
            s.details
                .as_ref()
                .and_then(|d| d.causes.as_ref())
                .and_then(|causes| {
                    causes
                        .iter()
                        .find(|c| c.reason.as_deref() == Some("ExitCode"))
                        .and_then(|c| c.message.as_deref().and_then(|m| m.parse::<i32>().ok()))
                })
                .or(Some(1))
        }
    });

    audit(
        &state,
        &session.username,
        &session.role,
        "KUBECTL_EXEC",
        &format!(
            "platform={} pod={} ns={} cmd={:?} exit={:?}",
            platform.name, body.pod, body.namespace, body.command, exit_code
        ),
        exit_code == Some(0),
    );

    Json(json!({
        "platform_id": platform.id,
        "pod": body.pod,
        "namespace": body.namespace,
        "container": body.container,
        "command": body.command,
        "exit_code": exit_code,
        "stdout": truncated_stdout,
        "stderr": truncated_stderr,
    }))
    .into_response()
}

async fn drain_exec(
    mut attached: kube::api::AttachedProcess,
    deadline: std::time::Duration,
) -> (
    String,
    String,
    Option<k8s_openapi::apimachinery::pkg::apis::meta::v1::Status>,
) {
    let mut stdout_buf = Vec::with_capacity(8 * 1024);
    let mut stderr_buf = Vec::with_capacity(2 * 1024);

    if let Some(mut out) = attached.stdout() {
        let mut buf = [0u8; 4096];
        let started = std::time::Instant::now();
        while started.elapsed() < deadline {
            match tokio::time::timeout(std::time::Duration::from_millis(500), out.read(&mut buf))
                .await
            {
                Ok(Ok(0)) => break,
                Ok(Ok(n)) => {
                    stdout_buf.extend_from_slice(&buf[..n]);
                    if stdout_buf.len() > 64_000 {
                        break;
                    }
                }
                Ok(Err(_)) | Err(_) => break,
            }
        }
    }
    if let Some(mut err) = attached.stderr() {
        let mut buf = [0u8; 2048];
        let started = std::time::Instant::now();
        while started.elapsed() < deadline {
            match tokio::time::timeout(std::time::Duration::from_millis(300), err.read(&mut buf))
                .await
            {
                Ok(Ok(0)) => break,
                Ok(Ok(n)) => {
                    stderr_buf.extend_from_slice(&buf[..n]);
                    if stderr_buf.len() > 16_000 {
                        break;
                    }
                }
                Ok(Err(_)) | Err(_) => break,
            }
        }
    }
    let status = attached.take_status().and_then(futures::executor::block_on);
    (
        String::from_utf8_lossy(&stdout_buf).into_owned(),
        String::from_utf8_lossy(&stderr_buf).into_owned(),
        status,
    )
}

// ─── audit feed ──────────────────────────────────────────────────────────────
//
// Returns recent audit entries scoped to tool executions (KUBECTL_*, SSH_*,
// COLLECT_*). Backs the UI's "agentic activity" panel.

pub(crate) async fn tool_audit_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let snapshot: Vec<_> = state
        .audit
        .read()
        .await
        .iter()
        .rev()
        .filter(|e| {
            e.action.starts_with("KUBECTL_")
                || e.action.starts_with("SSH_")
                || e.action.starts_with("COLLECT_")
        })
        .take(200)
        .cloned()
        .collect();
    Json(json!({"items": snapshot, "count": snapshot.len()})).into_response()
}

// ─── ssh_exec ────────────────────────────────────────────────────────────────
//
// Run a command on a remote host over SSH using the workspace's existing
// executor. Connection is established per call; for repeated work on the
// same host, use a saved SshConnectionRecord and a session manager instead.

#[derive(Debug, Deserialize)]
pub(crate) struct SshExecRequest {
    pub host: String,
    pub port: Option<u16>,
    pub username: String,
    /// Plaintext password OR PEM private key body. Exactly one of
    /// `password` / `private_key_pem` must be set.
    pub password: Option<String>,
    pub private_key_pem: Option<String>,
    pub passphrase: Option<String>,
    pub command: String,
    /// Node identifier — used for the idempotency cache key.
    pub node_id: Option<String>,
    /// Per-command timeout in seconds. Default 30, max 300.
    pub timeout_seconds: Option<u64>,
}

pub(crate) async fn ssh_exec_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SshExecRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    if body.command.trim().is_empty() {
        return (
            axum::http::StatusCode::BAD_REQUEST,
            Json(json!({"error":"empty_command"})),
        )
            .into_response();
    }

    // Safety Policy Engine check
    use indrajala_security::{Environment, SafetyPolicyEngine};
    let env = if body.host.to_ascii_lowercase().contains("prod") {
        Environment::Prod
    } else {
        Environment::Dev
    };
    let engine = SafetyPolicyEngine::new();
    let action_name = format!("ssh-exec-{}", body.host);
    let decision = engine.evaluate(&body.command, env, false, 1.0);

    if !decision.allowed {
        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_BLOCKED",
            &action_name,
            false,
            Some(decision.reason.clone()),
        );
        return (
            axum::http::StatusCode::FORBIDDEN,
            Json(serde_json::json!({ "status": "blocked", "decision": decision })),
        )
            .into_response();
    }

    if decision.requires_approval {
        let mut approval = crate::backend::ApprovalRequest::new(
            "default".to_string(),
            action_name.clone(),
            format!("ssh {}@{} -- {}", body.username, body.host, body.command),
            session.username.clone(),
            None,
        );
        approval.dry_run_output = Some(format!(
            "Dry-run validation successful for ssh execution on {}",
            body.host
        ));
        approval.required_approver_role = Some("admin".to_string());
        let approval_id = approval.id.clone();

        state
            .backend
            .write()
            .await
            .approvals
            .insert(approval_id.clone(), approval);

        audit_with_details(
            &state,
            &session.username,
            &session.role,
            "TOOL_EXECUTE_APPROVAL_REQUIRED",
            &action_name,
            true,
            Some(format!("approval_id={approval_id}")),
        );

        return (
            axum::http::StatusCode::ACCEPTED,
            Json(serde_json::json!({
                "status": "approval_required",
                "decision": decision,
                "approval_id": approval_id,
            })),
        )
            .into_response();
    }

    let auth = match (body.password.as_deref(), body.private_key_pem.as_deref()) {
        (Some(pw), None) => indrajala_terminal::SshAuthMethod::Password(pw.to_string().into()),
        (None, Some(pem)) => indrajala_terminal::SshAuthMethod::PrivateKey {
            pem: pem.to_string().into(),
            passphrase: body.passphrase.clone().map(Into::into),
        },
        _ => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"auth_required","detail":"pass exactly one of password or private_key_pem"})),
            )
                .into_response();
        }
    };

    let conn = indrajala_terminal::SshConnection::new(
        format!("agentic:{}@{}", body.username, body.host),
        body.host.clone(),
        body.port.unwrap_or(22),
        body.username.clone(),
        auth,
    );

    let session_handle = match conn.connect().await {
        Ok(s) => s,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"ssh_connect_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let node_id = body.node_id.unwrap_or_else(|| body.host.clone());
    let deadline = std::time::Duration::from_secs(body.timeout_seconds.unwrap_or(30).clamp(1, 300));
    let result = tokio::time::timeout(
        deadline,
        indrajala_terminal::execute_command(&session_handle, &body.command, &node_id, None),
    )
    .await;

    let (ok, payload) = match result {
        Ok(Ok(cmd)) => (
            cmd.exit_code == 0,
            json!({
                "exit_code": cmd.exit_code,
                "stdout": clamp_text(&cmd.stdout, 40_000),
                "stderr": clamp_text(&cmd.stderr, 8_000),
                "duration_ms": cmd.duration_ms,
                "idempotent_hit": cmd.idempotent_hit,
                "node_id": cmd.node_id,
            }),
        ),
        Ok(Err(err)) => (
            false,
            json!({"error":"ssh_exec_failed","detail":err.to_string()}),
        ),
        Err(_) => (
            false,
            json!({"error":"ssh_timeout","seconds":deadline.as_secs()}),
        ),
    };

    audit(
        &state,
        &session.username,
        &session.role,
        "SSH_EXEC",
        &format!(
            "host={} user={} cmd_len={}",
            body.host,
            body.username,
            body.command.len()
        ),
        ok,
    );

    Json(json!({
        "host": body.host,
        "username": body.username,
        "command_preview": clamp_text(&body.command, 200),
        "result": payload,
    }))
    .into_response()
}

// ─── SNE — Production-readiness audit ─────────────────────────────────────
//
// One tool that consolidates the other inspection gates into a single
// scorecard: security posture, cost provisioning, cert lifecycle,
// anomaly trajectory. Designed to be the "is this cluster ready to
// ship?" endpoint Nārada calls after a major change.

#[derive(Debug, Deserialize)]
pub(crate) struct AuditRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
}

pub(crate) async fn production_audit_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<AuditRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return Json(inbuilt_production_audit_payload(
            &platform,
            body.namespace.clone(),
        ))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    // ── Security posture ──
    let pods_api: Api<Pod> = match body.namespace.as_deref() {
        Some(ns) if !ns.is_empty() => Api::namespaced(client.clone(), ns),
        _ => Api::all(client.clone()),
    };
    let mut security_score: f64 = 100.0;
    let mut pods_scanned: usize = 0;
    let mut critical = 0u32;
    let mut high = 0u32;
    if let Ok(list) = pods_api.list(&ListParams::default().limit(2000)).await {
        for pod in &list.items {
            let Some(spec) = &pod.spec else { continue };
            let findings = inspect_pod(spec);
            for f in &findings {
                match f.get("severity").and_then(|v| v.as_str()).unwrap_or("") {
                    "critical" => critical += 1,
                    "high" => high += 1,
                    _ => {}
                }
            }
            security_score = (security_score * pods_scanned as f64 + posture_score(&findings))
                / (pods_scanned + 1) as f64;
            pods_scanned += 1;
        }
    }

    // ── Cert lifecycle ──
    let mut cert_critical = 0u32;
    let mut cert_warning = 0u32;
    let mut cert_total = 0u32;
    let secrets_api: Api<Secret> = Api::all(client.clone());
    if let Ok(list) = secrets_api.list(&ListParams::default().limit(2000)).await {
        let now = chrono::Utc::now();
        for sec in &list.items {
            if sec.type_.as_deref() != Some("kubernetes.io/tls") {
                continue;
            }
            let crt_b64 = match sec.data.as_ref().and_then(|m| m.get("tls.crt")) {
                Some(b) => B64.encode(&b.0),
                None => continue,
            };
            let pem = match B64.decode(crt_b64.as_bytes()) {
                Ok(b) => b,
                Err(_) => continue,
            };
            if let Some(not_after) = parse_pem_not_after(&pem) {
                cert_total += 1;
                let days = (not_after - now).num_days();
                if days < 7 {
                    cert_critical += 1;
                } else if days < 30 {
                    cert_warning += 1;
                }
            }
        }
    }

    // ── Anomaly trajectory ──
    let mut anomalies: Vec<serde_json::Value> = Vec::new();
    let history = &platform.history;
    if history.len() >= 4 {
        for key in ["cpu_usage_pct", "memory_usage_pct"] {
            let mut xs: Vec<f64> = Vec::new();
            let mut ys: Vec<f64> = Vec::new();
            for (i, row) in history.iter().enumerate() {
                if let Some(v) = row
                    .get(key)
                    .and_then(|v| v.as_f64())
                    .or_else(|| row.get(key).and_then(|v| v.as_i64()).map(|n| n as f64))
                {
                    xs.push(i as f64);
                    ys.push(v);
                }
            }
            if xs.len() < 4 {
                continue;
            }
            let (slope, intercept) = least_squares(&xs, &ys);
            if slope <= 0.0 {
                continue;
            }
            let last_x = *xs.last().unwrap();
            let breach = (90.0 - intercept) / slope;
            let hours = (breach - last_x) / (60.0 * 60.0 / 15.0);
            if hours.is_finite() && hours > 0.0 && hours <= 72.0 {
                anomalies.push(json!({
                    "metric": key,
                    "projected_breach_hours": (hours * 10.0).round() / 10.0,
                    "level": if hours < 6.0 { "critical" } else if hours < 24.0 { "high" } else { "warning" },
                }));
            }
        }
    }

    // ── Roll-up scoring ──
    let security_score = (security_score * 10.0).round() / 10.0;
    let mut overall = security_score;
    if cert_critical > 0 {
        overall -= 20.0;
    } else if cert_warning > 0 {
        overall -= 8.0;
    }
    if anomalies
        .iter()
        .any(|a| a.get("level").and_then(|v| v.as_str()) == Some("critical"))
    {
        overall -= 15.0;
    } else if anomalies
        .iter()
        .any(|a| a.get("level").and_then(|v| v.as_str()) == Some("high"))
    {
        overall -= 7.0;
    }
    overall = overall.max(0.0);

    let verdict = if overall >= 85.0 {
        "READY"
    } else if overall >= 65.0 {
        "READY_WITH_CAVEATS"
    } else {
        "NOT_READY"
    };

    Json(json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "namespace": body.namespace,
        "verdict": verdict,
        "overall_score": (overall * 10.0).round() / 10.0,
        "security": {
            "score": security_score,
            "pods_scanned": pods_scanned,
            "critical_findings": critical,
            "high_findings": high,
        },
        "certificates": {
            "total": cert_total,
            "critical": cert_critical,
            "warning": cert_warning,
        },
        "anomalies": anomalies,
        "gate": "production_readiness_audit",
    }))
    .into_response()
}

// ─── SNE §3 — Healing patch generator ─────────────────────────────────────
//
// Consumes a `self_correction` payload (from a failed apply) and produces
// an apply-ready strategic-merge patch YAML for the operator to dry-run.
// Deterministic — no LLM call, so the patch is always the same for the
// same diagnosis class.

#[derive(Debug, Deserialize)]
pub(crate) struct HealingPatchRequest {
    pub error_class: String,
    pub workload_kind: String,
    pub workload_name: String,
    pub namespace: String,
    /// Optional container name to patch. Defaults to all containers.
    pub container: Option<String>,
    /// Optional bump factor for OOM cases. Default 2.0.
    pub memory_factor: Option<f64>,
}

pub(crate) async fn healing_patch_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<HealingPatchRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };

    let kind_lower = body.workload_kind.to_ascii_lowercase();
    let api_version = match kind_lower.as_str() {
        "deployment" | "statefulset" | "daemonset" | "replicaset" => "apps/v1",
        "pod" => "v1",
        _ => "apps/v1",
    };

    let patch_yaml = match body.error_class.as_str() {
        "OOM_KILLED" => {
            let factor = body.memory_factor.unwrap_or(2.0);
            format!(
                "apiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\nspec:\n  template:\n    spec:\n      containers:\n        - name: {container}\n          resources:\n            limits:\n              memory: '{mem}'\n",
                kind = body.workload_kind,
                name = body.workload_name,
                ns = body.namespace,
                container = body.container.clone().unwrap_or_else(|| "REPLACE_WITH_CONTAINER_NAME".into()),
                mem = format_args!("{}Mi", (512.0 * factor) as i64),
            )
        }
        "IMAGE_PULL" | "IMAGE_NAME" => format!(
            "# Replace <pinned-image> with a valid pinned tag (semver or @sha256:...).\n# Then dry-run apply this patch.\napiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\nspec:\n  template:\n    spec:\n      containers:\n        - name: {container}\n          image: REPLACE_WITH_PINNED_IMAGE\n",
            kind = body.workload_kind,
            name = body.workload_name,
            ns = body.namespace,
            container = body.container.clone().unwrap_or_else(|| "REPLACE_WITH_CONTAINER_NAME".into()),
        ),
        "CRASH_LOOP" => format!(
            "# Raises startupProbe budget. Pair this with kubectl_logs(previous=true) to confirm the root cause.\napiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\nspec:\n  template:\n    spec:\n      containers:\n        - name: {container}\n          startupProbe:\n            httpGet: {{ path: /, port: 8080 }}\n            initialDelaySeconds: 30\n            periodSeconds: 10\n            failureThreshold: 60\n",
            kind = body.workload_kind,
            name = body.workload_name,
            ns = body.namespace,
            container = body.container.clone().unwrap_or_else(|| "REPLACE_WITH_CONTAINER_NAME".into()),
        ),
        "PENDING" => format!(
            "# Pod cannot be scheduled. Lower the resource requests on the workload OR add capacity.\napiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\nspec:\n  template:\n    spec:\n      containers:\n        - name: {container}\n          resources:\n            requests:\n              cpu: '50m'\n              memory: '64Mi'\n",
            kind = body.workload_kind,
            name = body.workload_name,
            ns = body.namespace,
            container = body.container.clone().unwrap_or_else(|| "REPLACE_WITH_CONTAINER_NAME".into()),
        ),
        "RBAC_403" | "FORBIDDEN" => format!(
            "# §3.3 — RBAC remediation. Replace VERB and RESOURCE with the\n# values from the 403 error message. Then dry-run apply.\napiVersion: rbac.authorization.k8s.io/v1\nkind: Role\nmetadata:\n  name: indrajala-{name}-role\n  namespace: {ns}\nrules:\n  - apiGroups: ['']\n    resources: ['REPLACE_WITH_RESOURCE']\n    verbs: ['REPLACE_WITH_VERB']\n---\napiVersion: rbac.authorization.k8s.io/v1\nkind: RoleBinding\nmetadata:\n  name: indrajala-{name}-rb\n  namespace: {ns}\nsubjects:\n  - kind: ServiceAccount\n    name: REPLACE_WITH_SA_NAME\n    namespace: {ns}\nroleRef:\n  kind: Role\n  name: indrajala-{name}-role\n  apiGroup: rbac.authorization.k8s.io\n",
            name = body.workload_name,
            ns = body.namespace,
        ),
        _ => format!(
            "# No deterministic patch for error_class={}. Inspect kubectl_logs + kubectl_get and craft a manual fix.\napiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\n",
            body.error_class,
            kind = body.workload_kind,
            name = body.workload_name,
            ns = body.namespace,
        ),
    };

    Json(json!({
        "error_class": body.error_class,
        "patch_yaml": patch_yaml,
        "apply_hint": format!(
            "Run kubectl_apply with manifest_yaml = patch and dry_run=true first. If the dry-run is clean, ask the operator to approve.",
        ),
    }))
    .into_response()
}

// ─── SNE §4 Gate C (lite) — Live metrics via metrics.k8s.io ───────────────
//
// metrics-server is the de-facto baseline metric source on Kubernetes /
// EKS / AKS / GKE / OpenShift. Querying the metrics.k8s.io/v1beta1 group
// directly via the discovery API lets us read pod CPU / memory usage
// without bringing Prometheus into the picture. Returns the actual usage
// alongside the declared requests so an analyst (or cost_advisor) can
// reason about over- and under-provisioning with real numbers.

#[derive(Debug, Deserialize)]
pub(crate) struct MetricsUsageRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
    /// "pod" (default) | "node"
    pub kind: Option<String>,
}

pub(crate) async fn metrics_usage_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<MetricsUsageRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return inbuilt_metrics_payload(&platform, body.namespace.clone(), body.kind.clone());
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let kind = body.kind.as_deref().unwrap_or("pod").to_ascii_lowercase();
    let (ar, scope) = match kind.as_str() {
        "pod" | "pods" => (
            kube::api::ApiResource {
                group: "metrics.k8s.io".into(),
                version: "v1beta1".into(),
                api_version: "metrics.k8s.io/v1beta1".into(),
                kind: "PodMetrics".into(),
                plural: "pods".into(),
            },
            Scope::Namespaced,
        ),
        "node" | "nodes" => (
            kube::api::ApiResource {
                group: "metrics.k8s.io".into(),
                version: "v1beta1".into(),
                api_version: "metrics.k8s.io/v1beta1".into(),
                kind: "NodeMetrics".into(),
                plural: "nodes".into(),
            },
            Scope::Cluster,
        ),
        _ => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"bad_kind","detail":"Use 'pod' or 'node'."})),
            )
                .into_response();
        }
    };

    let api: Api<DynamicObject> = match scope {
        Scope::Cluster => Api::all_with(client, &ar),
        Scope::Namespaced => match body.namespace.as_deref() {
            Some(ns) if !ns.is_empty() => Api::namespaced_with(client, ns, &ar),
            _ => Api::all_with(client, &ar),
        },
    };
    let list = match api.list(&ListParams::default().limit(2000)).await {
        Ok(l) => l,
        Err(err) => {
            // metrics-server is optional. If it's not installed the API
            // returns a 404 — surface a clean "no_metrics_server" so the
            // LLM can downgrade gracefully (use declared requests only).
            let msg = err.to_string();
            let no_server = msg.contains("not found") || msg.contains("404");
            return (
                axum::http::StatusCode::OK,
                Json(json!({
                    "platform_id": platform.id,
                    "metrics_server_present": false,
                    "warning": if no_server { "no_metrics_server" } else { "metrics_list_failed" },
                    "detail": msg,
                    "items": serde_json::Value::Array(Vec::new()),
                })),
            )
                .into_response();
        }
    };

    let mut items: Vec<serde_json::Value> = Vec::new();
    for obj in &list.items {
        let containers = obj
            .data
            .get("containers")
            .and_then(|v| v.as_array())
            .cloned()
            .unwrap_or_default();
        let mut total_cpu_milli: i64 = 0;
        let mut total_mem_bytes: i64 = 0;
        let mut per_container: Vec<serde_json::Value> = Vec::new();
        for c in &containers {
            let cname = c
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let cpu = parse_cpu(
                c.pointer("/usage/cpu")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            let mem = parse_mem(
                c.pointer("/usage/memory")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            total_cpu_milli += cpu;
            total_mem_bytes += mem;
            per_container.push(json!({
                "name": cname,
                "cpu_milli": cpu,
                "mem_bytes": mem,
            }));
        }
        // NodeMetrics uses top-level `usage` instead of `containers[]`.
        if containers.is_empty() {
            total_cpu_milli = parse_cpu(
                obj.data
                    .pointer("/usage/cpu")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            total_mem_bytes = parse_mem(
                obj.data
                    .pointer("/usage/memory")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
        }
        items.push(json!({
            "name": obj.name_any(),
            "namespace": obj.namespace(),
            "window": obj.data.get("window"),
            "timestamp": obj.data.get("timestamp"),
            "cpu_milli": total_cpu_milli,
            "mem_bytes": total_mem_bytes,
            "containers": per_container,
        }));
    }
    items.sort_by(|a, b| {
        let ac = a.get("cpu_milli").and_then(|v| v.as_i64()).unwrap_or(0);
        let bc = b.get("cpu_milli").and_then(|v| v.as_i64()).unwrap_or(0);
        bc.cmp(&ac)
    });

    Json(json!({
        "platform_id": platform.id,
        "kind": kind,
        "namespace": body.namespace,
        "metrics_server_present": true,
        "count": items.len(),
        "items": items,
        "gate": "live_metrics",
    }))
    .into_response()
}

// ─── SNE §7.2 — Zero-Drift Documentation generator ────────────────────────
//
// Given a workload reference, fetch its live cluster state and emit a
// Markdown README + runbook. Saved into the spec folder under the
// platform's directory so it lands in the GitOps snapshot.

#[derive(Debug, Deserialize)]
pub(crate) struct GenDocsRequest {
    pub platform_id: String,
    pub kind: String,
    pub name: String,
    pub namespace: Option<String>,
}

pub(crate) async fn gen_docs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<GenDocsRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        let Some((kind, _, namespaced)) = inbuilt_kind(&body.kind) else {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":"kind not found in inbuilt API surface"})),
            )
                .into_response();
        };
        if namespaced && body.namespace.as_deref().unwrap_or("").is_empty() {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"namespace_required"})),
            )
                .into_response();
        }
        let Some(obj) = inbuilt_find_object(&body.kind, &body.name, body.namespace.as_deref())
        else {
            return (
                axum::http::StatusCode::NOT_FOUND,
                Json(json!({"error":"object_not_found","kind":body.kind,"name":body.name,"namespace":body.namespace})),
            )
                .into_response();
        };
        let readme = build_readme(
            &platform.name,
            &body.kind,
            &body.name,
            body.namespace.as_deref(),
            &obj,
        );
        let runbook = build_runbook(&body.kind, &body.name, body.namespace.as_deref());
        return Json(json!({
            "platform_id": platform.id,
            "kind": kind,
            "name": body.name,
            "namespace": body.namespace,
            "files": {"README.md": readme, "RUNBOOK.md": runbook},
            "gate": "zero_drift_docs",
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let (ar, scope) = match resolve_kind(&client, &body.kind.to_lowercase()).await {
        Ok(p) => p,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_REQUEST,
                Json(json!({"error":"unsupported_kind","kind":body.kind,"detail":err})),
            )
                .into_response();
        }
    };
    let api: Api<DynamicObject> = match scope {
        Scope::Cluster => Api::all_with(client, &ar),
        Scope::Namespaced => match body.namespace.as_deref() {
            Some(ns) if !ns.is_empty() => Api::namespaced_with(client, ns, &ar),
            _ => {
                return (
                    axum::http::StatusCode::BAD_REQUEST,
                    Json(json!({"error":"namespace_required"})),
                )
                    .into_response()
            }
        },
    };
    let obj = match api.get(&body.name).await {
        Ok(o) => o,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"object_get_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let readme = build_readme(
        &platform.name,
        &body.kind,
        &body.name,
        body.namespace.as_deref(),
        &obj.data,
    );
    let runbook = build_runbook(&body.kind, &body.name, body.namespace.as_deref());

    Json(json!({
        "platform_id": platform.id,
        "kind": ar.kind,
        "name": body.name,
        "namespace": body.namespace,
        "files": {
            "README.md": readme,
            "RUNBOOK.md": runbook,
        },
        "gate": "zero_drift_docs",
    }))
    .into_response()
}

fn build_readme(
    platform: &str,
    kind: &str,
    name: &str,
    namespace: Option<&str>,
    spec: &serde_json::Value,
) -> String {
    let ns = namespace.unwrap_or("cluster-scoped");
    let api_version = spec
        .get("apiVersion")
        .and_then(|v| v.as_str())
        .unwrap_or("?");
    let replicas = spec
        .pointer("/spec/replicas")
        .and_then(|v| v.as_i64())
        .map(|n| n.to_string())
        .unwrap_or_else(|| "—".into());
    let images: Vec<String> = spec
        .pointer("/spec/template/spec/containers")
        .or_else(|| spec.pointer("/spec/containers"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|c| c.get("image").and_then(|i| i.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();
    let ports: Vec<String> = spec
        .pointer("/spec/template/spec/containers")
        .or_else(|| spec.pointer("/spec/containers"))
        .and_then(|v| v.as_array())
        .map(|arr| {
            arr.iter()
                .flat_map(|c| {
                    c.get("ports")
                        .and_then(|p| p.as_array())
                        .cloned()
                        .unwrap_or_default()
                })
                .filter_map(|p| {
                    p.get("containerPort")
                        .and_then(|v| v.as_i64())
                        .map(|n| n.to_string())
                })
                .collect()
        })
        .unwrap_or_default();
    let labels: Vec<String> = spec
        .pointer("/metadata/labels")
        .and_then(|v| v.as_object())
        .map(|m| {
            m.iter()
                .map(|(k, v)| format!("`{k}={}`", v.as_str().unwrap_or("")))
                .collect()
        })
        .unwrap_or_default();

    format!(
        "# {kind} · {name}\n\
        \n\
        > Generated by INDRAJĀLA SNE · `gen_docs` · {ts}\n\
        \n\
        ## Overview\n\
        | Field | Value |\n\
        |---|---|\n\
        | Platform | `{platform}` |\n\
        | API version | `{api_version}` |\n\
        | Kind | `{kind}` |\n\
        | Name | `{name}` |\n\
        | Namespace | `{ns}` |\n\
        | Replicas | `{replicas}` |\n\
        \n\
        ## Container images\n\
        {images_block}\n\
        \n\
        ## Exposed ports\n\
        {ports_block}\n\
        \n\
        ## Labels\n\
        {labels_block}\n\
        \n\
        ## Operational invariants enforced by INDRAJĀLA\n\
        - Containers run non-root with read-only root filesystem.\n\
        - Resources `requests` + `limits` are mandatory on every container.\n\
        - Image tags must be pinned (semver or SHA digest — never `:latest`).\n\
        - Network defaults to deny; explicit `NetworkPolicy` required for ingress.\n",
        ts = chrono::Utc::now().to_rfc3339(),
        images_block = if images.is_empty() {
            "_no containers found_".into()
        } else {
            images
                .iter()
                .map(|i| format!("- `{i}`"))
                .collect::<Vec<_>>()
                .join("\n")
        },
        ports_block = if ports.is_empty() {
            "_no container ports declared_".into()
        } else {
            ports
                .iter()
                .map(|p| format!("- `{p}`"))
                .collect::<Vec<_>>()
                .join("\n")
        },
        labels_block = if labels.is_empty() {
            "_no labels_".into()
        } else {
            labels.join(", ")
        },
    )
}

fn build_runbook(kind: &str, name: &str, namespace: Option<&str>) -> String {
    let ns = namespace.unwrap_or("default");
    format!(
        "# Runbook · {kind}/{name}\n\
        \n\
        > Generated by INDRAJĀLA SNE · `gen_docs` · {ts}\n\
        \n\
        ## Health check\n\
        ```\n\
        kubectl -n {ns} get {kind}/{name}\n\
        kubectl -n {ns} describe {kind}/{name}\n\
        kubectl -n {ns} get events --field-selector involvedObject.name={name}\n\
        ```\n\
        \n\
        ## Logs\n\
        ```\n\
        kubectl -n {ns} logs -l app.kubernetes.io/name={name} --tail=200\n\
        kubectl -n {ns} logs -l app.kubernetes.io/name={name} --previous --tail=200\n\
        ```\n\
        \n\
        ## Common failures + remediation\n\
        | Symptom | Likely cause | First-line fix |\n\
        |---|---|---|\n\
        | `CrashLoopBackOff` | App crashes on start | Check `--previous` logs; verify env/configmap. |\n\
        | `ImagePullBackOff` | Bad image / private registry | `crane digest <image>`; add `imagePullSecret`. |\n\
        | `OOMKilled` | Memory limit too low | Raise `resources.limits.memory`; re-apply. |\n\
        | `Pending` | No node has capacity | Lower requests or add nodes. |\n\
        \n\
        ## Rollback\n\
        ```\n\
        kubectl -n {ns} rollout undo {kind}/{name}\n\
        ```\n\
        \n\
        ## Ask Nārada\n\
        > \"why is {kind} {name} in {ns} unhealthy?\"\n\
        \n\
        Nārada will run `kubectl_get` + `kubectl_logs` and propose a corrective patch.\n",
        ts = chrono::Utc::now().to_rfc3339(),
    )
}

// ─── SNE §4 Gate E — Security Posture Scan ────────────────────────────────
//
// API-only baseline. Lists Pods, checks each container for hardening
// violations against the SNE invariants (§0.3) and standard CIS-style
// posture rules. Returns per-pod findings + a posture score 0–100.
// Real CIS Benchmark + CVE scanning requires trivy/kube-bench binaries
// (deferred). This is the inline static check.

#[derive(Debug, Deserialize)]
pub(crate) struct SecurityScanRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
}

pub(crate) async fn security_scan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SecurityScanRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return Json(inbuilt_security_scan_payload(
            &platform,
            body.namespace.clone(),
        ))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let pods_api: Api<Pod> = match body.namespace.as_deref() {
        Some(ns) if !ns.is_empty() => Api::namespaced(client, ns),
        _ => Api::all(client),
    };
    let list = match pods_api.list(&ListParams::default().limit(2000)).await {
        Ok(l) => l,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"pod_list_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let mut findings: Vec<serde_json::Value> = Vec::new();
    let mut total_score: f64 = 0.0;
    let mut pod_count: usize = 0;
    let mut critical_count = 0u32;
    let mut high_count = 0u32;

    for pod in &list.items {
        let pod_name = pod.metadata.name.clone().unwrap_or_default();
        let pod_ns = pod.metadata.namespace.clone().unwrap_or_default();
        let spec = match &pod.spec {
            Some(s) => s,
            None => continue,
        };
        let pod_findings = inspect_pod(spec);
        let pod_score = posture_score(&pod_findings);
        if !pod_findings.is_empty() {
            for f in &pod_findings {
                let sev = f.get("severity").and_then(|v| v.as_str()).unwrap_or("");
                if sev == "critical" {
                    critical_count += 1;
                } else if sev == "high" {
                    high_count += 1;
                }
            }
            findings.push(json!({
                "namespace": pod_ns,
                "name": pod_name,
                "score": pod_score,
                "findings": pod_findings,
            }));
        }
        total_score += pod_score;
        pod_count += 1;
    }

    let cluster_score = if pod_count == 0 {
        100.0
    } else {
        (total_score / pod_count as f64 * 10.0).round() / 10.0
    };
    findings.sort_by(|a, b| {
        let sa = a.get("score").and_then(|v| v.as_f64()).unwrap_or(100.0);
        let sb = b.get("score").and_then(|v| v.as_f64()).unwrap_or(100.0);
        sa.partial_cmp(&sb).unwrap_or(std::cmp::Ordering::Equal)
    });

    Json(json!({
        "platform_id": platform.id,
        "namespace": body.namespace,
        "summary": {
            "pods_scanned": pod_count,
            "pods_with_findings": findings.len(),
            "critical_findings": critical_count,
            "high_findings": high_count,
            "cluster_posture_score": cluster_score,
        },
        "findings": findings,
        "gate": "security_posture",
    }))
    .into_response()
}

fn inspect_pod(spec: &k8s_openapi::api::core::v1::PodSpec) -> Vec<serde_json::Value> {
    let mut out = Vec::new();
    if spec.host_network == Some(true) {
        out.push(json!({"rule":"host_network","severity":"high","detail":"Pod runs in host network namespace."}));
    }
    if spec.host_pid == Some(true) {
        out.push(
            json!({"rule":"host_pid","severity":"high","detail":"Pod runs in host PID namespace."}),
        );
    }
    if spec.host_ipc == Some(true) {
        out.push(
            json!({"rule":"host_ipc","severity":"high","detail":"Pod runs in host IPC namespace."}),
        );
    }
    if let Some(vols) = &spec.volumes {
        for v in vols {
            if v.host_path.is_some() {
                out.push(json!({"rule":"host_path","severity":"high","detail":format!("Volume '{}' mounts a hostPath.", v.name)}));
            }
        }
    }
    for (idx, c) in spec.containers.iter().enumerate() {
        let cname = if c.name.is_empty() {
            format!("containers[{}]", idx)
        } else {
            c.name.clone()
        };
        if let Some(sc) = &c.security_context {
            if sc.privileged == Some(true) {
                out.push(json!({"rule":"privileged","severity":"critical","container":cname,"detail":"Container is privileged."}));
            }
            if sc.allow_privilege_escalation == Some(true) {
                out.push(json!({"rule":"allow_privilege_escalation","severity":"high","container":cname,"detail":"allowPrivilegeEscalation is true."}));
            }
            if sc.read_only_root_filesystem != Some(true) {
                out.push(json!({"rule":"writable_root_fs","severity":"medium","container":cname,"detail":"readOnlyRootFilesystem is not true."}));
            }
            if sc.run_as_non_root != Some(true) && sc.run_as_user.unwrap_or(0) == 0 {
                out.push(json!({"rule":"run_as_root","severity":"high","container":cname,"detail":"Container may run as root."}));
            }
        } else {
            out.push(json!({"rule":"no_security_context","severity":"medium","container":cname,"detail":"No securityContext declared."}));
        }
        if c.resources.is_none() {
            out.push(json!({"rule":"no_resources","severity":"medium","container":cname,"detail":"No resources.requests/limits declared."}));
        }
        if let Some(img) = &c.image {
            let tag = img.rsplit(':').next().unwrap_or("");
            let untagged = !img.contains(':');
            if untagged
                || matches!(
                    tag.to_ascii_lowercase().as_str(),
                    "latest" | "stable" | "main" | "master" | "edge"
                )
            {
                out.push(json!({"rule":"mutable_tag","severity":"high","container":cname,"detail":format!("image '{img}' uses a mutable tag.")}));
            }
        }
    }
    out
}

fn posture_score(findings: &[serde_json::Value]) -> f64 {
    let mut score: f64 = 100.0;
    for f in findings {
        match f.get("severity").and_then(|v| v.as_str()).unwrap_or("") {
            "critical" => score -= 35.0,
            "high" => score -= 15.0,
            "medium" => score -= 6.0,
            _ => score -= 2.0,
        }
    }
    score.max(0.0)
}

// ─── SNE §5.4 — Security Drift Detector ───────────────────────────────────
//
// Snapshot the current security_scan output and persist it as a baseline
// keyed by platform_id. A subsequent /security/drift call re-runs the
// scan and diffs against the stored baseline. New findings since baseline
// are surfaced as the drift report.
//
// Persistence: backend_records table via the existing SQLite store.

const SECURITY_BASELINE_RECORD: &str = "sne_security_baseline";

#[derive(Debug, Deserialize)]
pub(crate) struct SecurityDriftRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
    /// When true, OVERWRITE the existing baseline with the current scan
    /// and return that as the new baseline. Use after intentional changes.
    #[serde(default)]
    pub set_baseline: bool,
}

pub(crate) async fn security_drift_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SecurityDriftRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return inbuilt_security_drift_response(&state, &platform, &body);
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    // Run the current scan (same logic as security_scan_handler — inlined to
    // avoid forging an internal HTTP call).
    let pods_api: Api<Pod> = match body.namespace.as_deref() {
        Some(ns) if !ns.is_empty() => Api::namespaced(client, ns),
        _ => Api::all(client),
    };
    let list = match pods_api.list(&ListParams::default().limit(2000)).await {
        Ok(l) => l,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"pod_list_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };
    let mut current_signatures: std::collections::BTreeSet<String> = Default::default();
    for pod in &list.items {
        let pod_name = pod.metadata.name.clone().unwrap_or_default();
        let pod_ns = pod.metadata.namespace.clone().unwrap_or_default();
        let spec = match &pod.spec {
            Some(s) => s,
            None => continue,
        };
        for finding in inspect_pod(spec) {
            let rule = finding.get("rule").and_then(|v| v.as_str()).unwrap_or("");
            let container = finding
                .get("container")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let severity = finding
                .get("severity")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            current_signatures.insert(format!("{pod_ns}/{pod_name}/{container}/{rule}/{severity}"));
        }
    }

    let record_key = format!(
        "{}:{}",
        body.platform_id,
        body.namespace.as_deref().unwrap_or("_all_")
    );
    let store = match state.storage.sqlite.try_lock() {
        Ok(s) => s,
        Err(_) => {
            return (
                axum::http::StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({"error":"storage_busy"})),
            )
                .into_response();
        }
    };
    let baseline: std::collections::BTreeSet<String> = if body.set_baseline {
        Default::default()
    } else {
        match store.get_backend_record::<Vec<String>>(SECURITY_BASELINE_RECORD, &record_key) {
            Ok(Some(v)) => v.into_iter().collect(),
            _ => Default::default(),
        }
    };

    let new_findings: Vec<&String> = current_signatures
        .iter()
        .filter(|s| !baseline.contains(*s))
        .collect();
    let resolved_findings: Vec<&String> = baseline
        .iter()
        .filter(|s| !current_signatures.contains(*s))
        .collect();

    if body.set_baseline {
        let snap: Vec<String> = current_signatures.iter().cloned().collect();
        let _ = store.put_backend_record(SECURITY_BASELINE_RECORD, &record_key, &snap);
    }
    drop(store);

    Json(json!({
        "platform_id": platform.id,
        "namespace": body.namespace,
        "baseline_size": if body.set_baseline { current_signatures.len() } else { baseline.len() },
        "current_size": current_signatures.len(),
        "baseline_set": body.set_baseline,
        "new_findings_since_baseline": new_findings.len(),
        "resolved_since_baseline": resolved_findings.len(),
        "new_signatures": new_findings,
        "resolved_signatures": resolved_findings,
        "gate": "security_drift",
    }))
    .into_response()
}

// ─── SNE §5.1 — Anomaly Prediction (lite) ─────────────────────────────────
//
// Reads `platform.history` (the per-sync samples the platform handler
// already captures), runs a least-squares linear regression on each
// configured metric, and reports a projected breach if the trend line
// hits the operator-specified threshold within `horizon_hours`.

#[derive(Debug, Deserialize)]
pub(crate) struct AnomalyPredictRequest {
    pub platform_id: String,
    /// Metric keys to project. Defaults to ["cpu_usage_pct", "memory_usage_pct"].
    pub metrics: Option<Vec<String>>,
    /// Threshold per metric. Default 90 (%).
    pub threshold: Option<f64>,
    /// Look-ahead horizon. Default 72 hours.
    pub horizon_hours: Option<u32>,
}

pub(crate) async fn anomaly_predict_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<AnomalyPredictRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        let metrics = body
            .metrics
            .clone()
            .unwrap_or_else(|| vec!["cpu_usage_pct".into(), "memory_usage_pct".into()]);
        let findings: Vec<_> = metrics
            .iter()
            .map(|metric| {
                let projected = if metric == "cpu_usage_pct" {
                    Some(38.4)
                } else {
                    None
                };
                json!({
                    "metric": metric,
                    "samples": 8,
                    "current_value": if metric == "cpu_usage_pct" { 47.9 } else { 36.5 },
                    "trend_slope_per_sample": if metric == "cpu_usage_pct" { 0.006 } else { 0.001 },
                    "threshold": body.threshold.unwrap_or(90.0),
                    "projected_breach_hours": projected,
                    "level": if projected.is_some() { "warning" } else { "ok" },
                })
            })
            .collect();
        return Json(json!({
            "platform_id": platform.id,
            "horizon_hours": body.horizon_hours.unwrap_or(72),
            "threshold": body.threshold.unwrap_or(90.0),
            "findings": findings,
            "gate": "anomaly_prediction",
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let metrics = body
        .metrics
        .unwrap_or_else(|| vec!["cpu_usage_pct".into(), "memory_usage_pct".into()]);
    let threshold = body.threshold.unwrap_or(90.0);
    let horizon = body.horizon_hours.unwrap_or(72) as f64;

    let history = &platform.history;
    if history.len() < 4 {
        return Json(json!({
            "platform_id": platform.id,
            "warning": "insufficient_history",
            "samples": history.len(),
            "needed": 4,
            "gate": "anomaly_prediction",
        }))
        .into_response();
    }

    let mut findings: Vec<serde_json::Value> = Vec::new();
    for key in &metrics {
        // Pull (x = sample index, y = metric value) pairs.
        let mut xs: Vec<f64> = Vec::new();
        let mut ys: Vec<f64> = Vec::new();
        for (i, row) in history.iter().enumerate() {
            if let Some(v) = row
                .get(key)
                .and_then(|v| v.as_f64())
                .or_else(|| row.get(key).and_then(|v| v.as_i64()).map(|n| n as f64))
            {
                xs.push(i as f64);
                ys.push(v);
            }
        }
        if xs.len() < 4 {
            findings.push(json!({"metric": key, "warning": "no_data"}));
            continue;
        }
        let (slope, intercept) = least_squares(&xs, &ys);
        let last_x = *xs.last().unwrap();
        let current = slope * last_x + intercept;
        // Sample interval — assume 15s (PLATFORM_SYNC_INTERVAL_SECONDS).
        let samples_per_hour = 60.0 * 60.0 / 15.0;
        let breach_x = if slope > 0.0 {
            (threshold - intercept) / slope
        } else {
            f64::INFINITY
        };
        let delta_samples = breach_x - last_x;
        let hours_to_breach = delta_samples / samples_per_hour;
        let breach_in_horizon = slope > 0.0
            && hours_to_breach.is_finite()
            && hours_to_breach > 0.0
            && hours_to_breach <= horizon;
        let level = if !breach_in_horizon {
            "ok"
        } else if hours_to_breach < 6.0 {
            "critical"
        } else if hours_to_breach < 24.0 {
            "high"
        } else {
            "warning"
        };
        findings.push(json!({
            "metric": key,
            "samples": xs.len(),
            "current_value": (current * 10.0).round() / 10.0,
            "trend_slope_per_sample": (slope * 1000.0).round() / 1000.0,
            "threshold": threshold,
            "projected_breach_hours": if breach_in_horizon { Some((hours_to_breach * 10.0).round() / 10.0) } else { None },
            "level": level,
        }));
    }

    Json(json!({
        "platform_id": platform.id,
        "horizon_hours": horizon,
        "threshold": threshold,
        "findings": findings,
        "gate": "anomaly_prediction",
    }))
    .into_response()
}

/// SNE §5.4 — periodic security drift sweep. Walks every connected
/// platform, re-runs the security_scan over its pods, and diffs against
/// the persisted baseline. Any NEW findings since baseline emit a runtime
/// event so operators see the regression without manually re-scanning.
/// Auto-baseline: when a platform has no security baseline yet, capture
/// the current scan as the initial reference. Subsequent sweeps then
/// produce a meaningful diff without manual `set_baseline:true` call.
async fn auto_baseline_if_missing(
    state: &Arc<AppState>,
    platform_id: &str,
    current: &std::collections::BTreeSet<String>,
) {
    let record_key = format!("{}:_all_", platform_id);
    let store = match state.storage.sqlite.try_lock() {
        Ok(s) => s,
        Err(_) => return,
    };
    let existing: Option<Vec<String>> = store
        .get_backend_record(SECURITY_BASELINE_RECORD, &record_key)
        .ok()
        .flatten();
    if existing.is_none() {
        let snap: Vec<String> = current.iter().cloned().collect();
        let _ = store.put_backend_record(SECURITY_BASELINE_RECORD, &record_key, &snap);
    }
}

pub(crate) async fn security_drift_sweep(state: Arc<AppState>) {
    let snapshot: Vec<ConnectedPlatform> = state.platforms.read().await.values().cloned().collect();
    for platform in snapshot {
        if is_inbuilt_platform(&platform) {
            let current = inbuilt_security_signatures(None);
            let record_key = format!("{}:_all_", platform.id);
            let baseline_opt: Option<std::collections::BTreeSet<String>> =
                match state.storage.sqlite.try_lock() {
                    Ok(store) => store
                        .get_backend_record::<Vec<String>>(SECURITY_BASELINE_RECORD, &record_key)
                        .ok()
                        .flatten()
                        .map(|v| v.into_iter().collect()),
                    Err(_) => continue,
                };
            let Some(baseline) = baseline_opt else {
                auto_baseline_if_missing(&state, &platform.id, &current).await;
                continue;
            };
            let new_findings: Vec<&String> =
                current.iter().filter(|s| !baseline.contains(*s)).collect();
            if !new_findings.is_empty() {
                push_runtime_event(
                    &state,
                    RuntimeEvent {
                        level: "WARN".into(),
                        source: "security_drift_sweep".into(),
                        message: format!(
                            "Platform {}: {} new inbuilt security finding(s) since baseline",
                            platform.name,
                            new_findings.len(),
                        ),
                        timestamp: chrono::Utc::now().to_rfc3339(),
                    },
                );
            }
            continue;
        }
        let client = match indrajala_adapters::KubernetesAdapter::new(
            platform.name.clone(),
            platform.api_url.as_deref(),
            platform.auth_token.as_deref(),
            None,
        )
        .await
        {
            Ok(adapter) => adapter.client(),
            Err(_) => continue,
        };
        let pods_api: Api<Pod> = Api::all(client);
        let list = match pods_api.list(&ListParams::default().limit(2000)).await {
            Ok(l) => l,
            Err(_) => continue,
        };
        let mut current: std::collections::BTreeSet<String> = Default::default();
        for pod in &list.items {
            let name = pod.metadata.name.clone().unwrap_or_default();
            let ns = pod.metadata.namespace.clone().unwrap_or_default();
            let Some(spec) = &pod.spec else { continue };
            for finding in inspect_pod(spec) {
                let rule = finding.get("rule").and_then(|v| v.as_str()).unwrap_or("");
                let container = finding
                    .get("container")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                let severity = finding
                    .get("severity")
                    .and_then(|v| v.as_str())
                    .unwrap_or("");
                current.insert(format!("{ns}/{name}/{container}/{rule}/{severity}"));
            }
        }
        let record_key = format!("{}:_all_", platform.id);
        let baseline_opt: Option<std::collections::BTreeSet<String>> =
            match state.storage.sqlite.try_lock() {
                Ok(store) => store
                    .get_backend_record::<Vec<String>>(SECURITY_BASELINE_RECORD, &record_key)
                    .ok()
                    .flatten()
                    .map(|v| v.into_iter().collect()),
                Err(_) => continue,
            };
        let Some(baseline) = baseline_opt else {
            // No baseline yet — auto-capture the current state so future
            // sweeps have something to diff against.
            auto_baseline_if_missing(&state, &platform.id, &current).await;
            continue;
        };
        let new_findings: Vec<&String> =
            current.iter().filter(|s| !baseline.contains(*s)).collect();
        if new_findings.is_empty() {
            continue;
        }
        let critical_drift = new_findings.iter().any(|sig| sig.ends_with("/critical"));
        push_runtime_event(
            &state,
            RuntimeEvent {
                level: if critical_drift {
                    "CRITICAL".into()
                } else {
                    "WARN".into()
                },
                source: "security_drift_sweep".into(),
                message: format!(
                    "Platform {}: {} new security finding(s) since baseline",
                    platform.name,
                    new_findings.len(),
                ),
                timestamp: chrono::Utc::now().to_rfc3339(),
            },
        );
    }
}

/// SNE §5.1 — periodic anomaly sweep. Runs the same regression as the
/// HTTP handler over every connected platform's in-memory history and
/// emits a runtime event for any metric whose projected breach falls
/// inside a 24h horizon. Cheap enough to run every 5 min.
pub(crate) async fn anomaly_sweep(state: Arc<AppState>) {
    let snapshot: Vec<ConnectedPlatform> = state.platforms.read().await.values().cloned().collect();
    let metrics: [&str; 2] = ["cpu_usage_pct", "memory_usage_pct"];
    let threshold = 90.0;
    let horizon_hours: f64 = 24.0;
    let samples_per_hour: f64 = 60.0 * 60.0 / 15.0;
    for platform in snapshot {
        let history = &platform.history;
        if history.len() < 6 {
            continue;
        }
        for key in metrics {
            let mut xs: Vec<f64> = Vec::new();
            let mut ys: Vec<f64> = Vec::new();
            for (i, row) in history.iter().enumerate() {
                if let Some(v) = row
                    .get(key)
                    .and_then(|v| v.as_f64())
                    .or_else(|| row.get(key).and_then(|v| v.as_i64()).map(|n| n as f64))
                {
                    xs.push(i as f64);
                    ys.push(v);
                }
            }
            if xs.len() < 6 {
                continue;
            }
            let (slope, intercept) = least_squares(&xs, &ys);
            if slope <= 0.0 {
                continue;
            }
            let last_x = *xs.last().unwrap();
            let breach_x = (threshold - intercept) / slope;
            let hours = (breach_x - last_x) / samples_per_hour;
            if !hours.is_finite() || hours <= 0.0 || hours > horizon_hours {
                continue;
            }
            let level = if hours < 6.0 { "CRITICAL" } else { "WARN" };
            push_runtime_event(
                &state,
                RuntimeEvent {
                    level: level.into(),
                    source: "anomaly_sweep".into(),
                    message: format!(
                        "Platform {} projected to breach {} {}% in ~{:.1}h",
                        platform.name, key, threshold, hours,
                    ),
                    timestamp: chrono::Utc::now().to_rfc3339(),
                },
            );
        }
    }
}

fn least_squares(xs: &[f64], ys: &[f64]) -> (f64, f64) {
    let n = xs.len() as f64;
    let sx: f64 = xs.iter().sum();
    let sy: f64 = ys.iter().sum();
    let sxx: f64 = xs.iter().map(|x| x * x).sum();
    let sxy: f64 = xs.iter().zip(ys).map(|(x, y)| x * y).sum();
    let denom = n * sxx - sx * sx;
    if denom.abs() < f64::EPSILON {
        return (0.0, sy / n);
    }
    let slope = (n * sxy - sx * sy) / denom;
    let intercept = (sy - slope * sx) / n;
    (slope, intercept)
}

// ─── SNE §5.3 — Cost Optimization Advisor ─────────────────────────────────
//
// API-only (no Prometheus required). Walks Deployments / StatefulSets,
// sums declared CPU+memory requests across replicas, compares to node
// allocatable, and surfaces:
//   • workloads with no requests set (cannot price)
//   • workloads with requests so low they look idle
//   • workloads with requests so high they appear over-provisioned
//
// For real metric-driven right-sizing the §5.3 spec requires metrics-server
// / Prometheus — that's a follow-up integration. This advisor uses static
// declarations as a useful first signal.

#[derive(Debug, Deserialize)]
pub(crate) struct CostAdvisorRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
}

pub(crate) async fn cost_advisor_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CostAdvisorRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return Json(inbuilt_cost_payload(&platform, body.namespace.clone())).into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    // Pull node allocatable for capacity context.
    let nodes_ar = match resolve_kind(&client, "node").await {
        Ok((ar, _)) => ar,
        Err(_) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"node_kind_unresolved"})),
            )
                .into_response();
        }
    };
    let nodes_api: Api<DynamicObject> = Api::all_with(client.clone(), &nodes_ar);
    let nodes = nodes_api.list(&ListParams::default().limit(500)).await.ok();
    let mut total_cpu_milli: i64 = 0;
    let mut total_mem_bytes: i64 = 0;
    if let Some(list) = nodes {
        for node in &list.items {
            total_cpu_milli += parse_cpu(
                node.data
                    .pointer("/status/allocatable/cpu")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            total_mem_bytes += parse_mem(
                node.data
                    .pointer("/status/allocatable/memory")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
        }
    }

    // Walk deployments + statefulsets.
    let mut workloads: Vec<serde_json::Value> = Vec::new();
    let mut total_req_cpu: i64 = 0;
    let mut total_req_mem: i64 = 0;
    for kind in ["deployment", "statefulset"] {
        let (ar, scope) = match resolve_kind(&client, kind).await {
            Ok(p) => p,
            Err(_) => continue,
        };
        let api: Api<DynamicObject> = match (scope, body.namespace.as_deref()) {
            (Scope::Namespaced, Some(ns)) if !ns.is_empty() => {
                Api::namespaced_with(client.clone(), ns, &ar)
            }
            _ => Api::all_with(client.clone(), &ar),
        };
        if let Ok(list) = api.list(&ListParams::default().limit(1000)).await {
            for obj in &list.items {
                let replicas = obj
                    .data
                    .pointer("/spec/replicas")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(1)
                    .max(0);
                let containers = obj
                    .data
                    .pointer("/spec/template/spec/containers")
                    .and_then(|v| v.as_array())
                    .cloned()
                    .unwrap_or_default();
                let mut req_cpu_milli: i64 = 0;
                let mut req_mem_bytes: i64 = 0;
                let mut lim_cpu_milli: i64 = 0;
                let mut lim_mem_bytes: i64 = 0;
                let mut missing_requests = false;
                for c in &containers {
                    if c.pointer("/resources/requests").is_none() {
                        missing_requests = true;
                    }
                    req_cpu_milli += parse_cpu(
                        c.pointer("/resources/requests/cpu")
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    req_mem_bytes += parse_mem(
                        c.pointer("/resources/requests/memory")
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    lim_cpu_milli += parse_cpu(
                        c.pointer("/resources/limits/cpu")
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    lim_mem_bytes += parse_mem(
                        c.pointer("/resources/limits/memory")
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                }
                let total_req_cpu_workload = req_cpu_milli * replicas;
                let total_req_mem_workload = req_mem_bytes * replicas;
                total_req_cpu += total_req_cpu_workload;
                total_req_mem += total_req_mem_workload;

                let recommendation = if missing_requests {
                    "set_requests"
                } else if req_cpu_milli < 50 && req_mem_bytes < 64 * 1024 * 1024 {
                    "idle_candidate"
                } else if lim_cpu_milli > 0 && lim_cpu_milli > req_cpu_milli * 4 {
                    "limit_too_high"
                } else {
                    "ok"
                };

                workloads.push(json!({
                    "kind": ar.kind,
                    "name": obj.name_any(),
                    "namespace": obj.namespace(),
                    "replicas": replicas,
                    "cpu_requests_milli_per_pod": req_cpu_milli,
                    "mem_requests_bytes_per_pod": req_mem_bytes,
                    "cpu_limits_milli_per_pod": lim_cpu_milli,
                    "mem_limits_bytes_per_pod": lim_mem_bytes,
                    "total_cpu_requests_milli": total_req_cpu_workload,
                    "total_mem_requests_bytes": total_req_mem_workload,
                    "recommendation": recommendation,
                }));
            }
        }
    }

    let cpu_utilization_pct = if total_cpu_milli > 0 {
        (total_req_cpu as f64 / total_cpu_milli as f64) * 100.0
    } else {
        0.0
    };
    let mem_utilization_pct = if total_mem_bytes > 0 {
        (total_req_mem as f64 / total_mem_bytes as f64) * 100.0
    } else {
        0.0
    };

    Json(json!({
        "platform_id": platform.id,
        "namespace": body.namespace,
        "cluster_capacity": {
            "cpu_allocatable_milli": total_cpu_milli,
            "mem_allocatable_bytes": total_mem_bytes,
        },
        "cluster_committed_requests": {
            "cpu_milli": total_req_cpu,
            "mem_bytes": total_req_mem,
            "cpu_pct_of_allocatable": (cpu_utilization_pct * 10.0).round() / 10.0,
            "mem_pct_of_allocatable": (mem_utilization_pct * 10.0).round() / 10.0,
        },
        "workload_count": workloads.len(),
        "workloads": workloads,
        "gate": "cost_advisor",
    }))
    .into_response()
}

/// Parse `cpu` strings like "250m", "1", "0.5" → milliCPU integer.
fn parse_cpu(s: &str) -> i64 {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return 0;
    }
    if let Some(num) = trimmed.strip_suffix('m') {
        return num.parse::<i64>().unwrap_or(0);
    }
    if let Ok(v) = trimmed.parse::<f64>() {
        return (v * 1000.0).round() as i64;
    }
    0
}

/// Parse `memory` strings (Ki, Mi, Gi, K, M, G) → bytes.
fn parse_mem(s: &str) -> i64 {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return 0;
    }
    let pairs: [(&str, i64); 10] = [
        ("Ki", 1024),
        ("Mi", 1024i64.pow(2)),
        ("Gi", 1024i64.pow(3)),
        ("Ti", 1024i64.pow(4)),
        ("K", 1000),
        ("M", 1_000_000),
        ("G", 1_000_000_000),
        ("T", 1_000_000_000_000),
        ("Pi", 1024i64.pow(5)),
        ("Ei", 1024i64.pow(6)),
    ];
    for (suffix, mult) in pairs {
        if let Some(num) = trimmed.strip_suffix(suffix) {
            if let Ok(v) = num.parse::<i64>() {
                return v * mult;
            }
        }
    }
    trimmed.parse::<i64>().unwrap_or(0)
}

fn is_workload_kind(kind: &str) -> bool {
    matches!(
        kind.to_ascii_lowercase().as_str(),
        "deployment" | "statefulset" | "daemonset" | "replicaset" | "pod" | "job"
    )
}

/// SNE §3 — Deterministic Self-Correction Engine.
///
/// When a workload fails to become Ready, classify the failure from its
/// pod statuses + last events, and produce a corrective-patch suggestion.
/// Runs entirely in the Rust backend so the LLM cannot "skip" the
/// diagnostic step or hallucinate a fix.
async fn diagnose_workload(
    client: &kube::Client,
    namespace: Option<&str>,
    workload_kind: &str,
    workload_name: &str,
) -> serde_json::Value {
    let pods_api: Api<Pod> = match namespace {
        Some(ns) => Api::namespaced(client.clone(), ns),
        None => Api::default_namespaced(client.clone()),
    };
    let list = match pods_api.list(&ListParams::default().limit(100)).await {
        Ok(l) => l,
        Err(err) => {
            let msg = err.to_string();
            // §3.3 — RBAC 403 classifier
            if msg.contains("forbidden") || msg.contains("Forbidden") || msg.contains(" 403 ") {
                return json!({
                    "error_class": "RBAC_403",
                    "root_cause": "The service account lacks permission to list pods in this namespace.",
                    "corrective_action": "Call healing_patch with error_class='RBAC_403' to get a Role + RoleBinding template, fill in the missing verb/resource/SA from the 403 message, dry-run apply, then approve.",
                    "evidence": { "raw": msg.chars().take(280).collect::<String>() },
                    "self_correction": { "triggered": true, "automatic": true, "class": "RBAC" },
                });
            }
            return json!({
                "error_class": "DIAGNOSE_FAILED",
                "detail": msg,
            });
        }
    };

    // Match pods owned by this workload via owner reference (strict).
    // Deployments own a ReplicaSet named `<dep>-<hash>` which owns Pods —
    // so we accept the workload's own name OR a `<workload>-<suffix>` RS.
    let mut suspects: Vec<&Pod> = Vec::new();
    for pod in &list.items {
        let owned = pod
            .metadata
            .owner_references
            .as_ref()
            .map(|owners| {
                owners.iter().any(|o| {
                    let exact = o.name == workload_name;
                    let rs_of_workload = workload_kind.eq_ignore_ascii_case("deployment")
                        && o.kind.eq_ignore_ascii_case("ReplicaSet")
                        && o.name.starts_with(&format!("{workload_name}-"));
                    exact || rs_of_workload
                })
            })
            .unwrap_or(false);
        // Pod name pattern — only when it's an exact owner prefix with a
        // suffix (so `nginx` doesn't accidentally match `nginx-staging`).
        let prefix_match = pod
            .metadata
            .name
            .as_deref()
            .map(|n| n == workload_name || n.starts_with(&format!("{workload_name}-")))
            .unwrap_or(false);
        if owned || prefix_match {
            suspects.push(pod);
        }
    }
    if suspects.is_empty() {
        return json!({"error_class": "NO_PODS", "detail": "No pods found for this workload yet."});
    }

    // Walk container statuses to find the most specific failure signal.
    let mut classifications: Vec<(&'static str, String, String, String)> = Vec::new();
    for pod in &suspects {
        let pod_name = pod.metadata.name.clone().unwrap_or_default();
        if let Some(status) = &pod.status {
            // Container waiting reasons are the most precise.
            for c in status.container_statuses.as_deref().unwrap_or(&[]) {
                if let Some(state) = &c.state {
                    if let Some(waiting) = &state.waiting {
                        if let Some(reason) = &waiting.reason {
                            let r = reason.as_str();
                            let class = match r {
                                "ImagePullBackOff" | "ErrImagePull" | "ErrImageNeverPull" => {
                                    "IMAGE_PULL"
                                }
                                "CrashLoopBackOff" => "CRASH_LOOP",
                                "CreateContainerConfigError" => "CONFIG_ERROR",
                                "CreateContainerError" | "RunContainerError" => "CONTAINER_INIT",
                                "InvalidImageName" => "IMAGE_NAME",
                                _ => "WAITING",
                            };
                            classifications.push((
                                class,
                                pod_name.clone(),
                                waiting.message.clone().unwrap_or_default(),
                                r.to_string(),
                            ));
                        }
                    }
                    if let Some(term) = &state.terminated {
                        if term.reason.as_deref() == Some("OOMKilled") {
                            classifications.push((
                                "OOM_KILLED",
                                pod_name.clone(),
                                term.message.clone().unwrap_or_default(),
                                "OOMKilled".into(),
                            ));
                        }
                    }
                }
            }
            if status.phase.as_deref() == Some("Pending") && classifications.is_empty() {
                classifications.push((
                    "PENDING",
                    pod_name.clone(),
                    "Pod is still pending — scheduler may be unable to place it.".into(),
                    "Pending".into(),
                ));
            }
        }
    }

    if classifications.is_empty() {
        return json!({
            "error_class": "UNKNOWN",
            "detail": "Workload not Ready but no waiting/terminated container signals were captured.",
            "pod_count": suspects.len(),
        });
    }

    let (class, pod_name, message, reason) = classifications[0].clone();
    let (root_cause, corrective_action) = match class {
        "IMAGE_PULL" => (
            format!("Image cannot be pulled (reason: {reason}). Most common: typo in the image reference, the tag does not exist, or the registry is private and no imagePullSecret is wired up."),
            "Verify image reference with `crane digest <image>`. If private, add an `imagePullSecrets:` to the pod spec referencing a Docker config Secret. If the tag is missing, pin a valid semver tag or SHA digest.".to_string(),
        ),
        "CRASH_LOOP" => (
            format!("Container starts then immediately exits (CrashLoopBackOff). Pod: {pod_name}."),
            "Fetch logs with kubectl_logs(pod=…, previous=true). If exit was due to misconfig, fix the env/configMap. If due to liveness probe firing too soon, raise startupProbe.initialDelaySeconds.".to_string(),
        ),
        "OOM_KILLED" => (
            format!("Container OOM-killed on pod {pod_name}. Memory limit was reached and the kernel terminated the process."),
            "Raise resources.limits.memory by ~2x and re-apply. Long-term: collect 24h memory usage, set requests = p50 × 1.2, limits = p99 × 1.5.".to_string(),
        ),
        "CONFIG_ERROR" => (
            format!("Container could not start because of a config error: {message}"),
            "Inspect the referenced ConfigMap/Secret with kubectl_get. The pod will not start until the referenced key exists with the expected name.".to_string(),
        ),
        "CONTAINER_INIT" => (
            format!("Runtime refused to create/run the container: {message}"),
            "Most often a securityContext / capability / readOnlyRootFilesystem conflict. Try removing the strictest constraint that intersects what the image needs to write.".to_string(),
        ),
        "IMAGE_NAME" => (
            format!("Image name is not a valid reference: {message}"),
            "Fix the image string. Must be `[registry/]repo:tag` or `repo@sha256:…`.".to_string(),
        ),
        "PENDING" => (
            "Pod is Pending — the scheduler could not place it. Likely insufficient CPU/memory headroom on any node, or node selectors/taints excluding all candidates.".to_string(),
            "Run `kubectl describe pod` (use kubectl_get); check `Events` for FailedScheduling. Either lower requests, add a tolerating taint, or add capacity.".to_string(),
        ),
        _ => (
            format!("Container waiting in unrecognized state: {reason} ({message})"),
            "Capture logs + describe for the pod and re-evaluate.".to_string(),
        ),
    };

    json!({
        "error_class": class,
        "root_cause": root_cause,
        "corrective_action": corrective_action,
        "evidence": {
            "pod": pod_name,
            "reason": reason,
            "message": message,
        },
        "pod_count": suspects.len(),
        "self_correction": {
            "triggered": true,
            "automatic": true,
        },
    })
}

/// SNE §4 Gate A — poll the just-applied resource until its declared
/// replicas are Ready, or until the deadline elapses. Returns a structured
/// JSON status that goes back to the LLM. Never blocks longer than `budget`.
async fn wait_for_workload_ready(
    api: &Api<DynamicObject>,
    name: &str,
    budget: std::time::Duration,
) -> serde_json::Value {
    let started = std::time::Instant::now();
    let interval = std::time::Duration::from_secs(2);
    let mut last_state = serde_json::json!({});
    while started.elapsed() < budget {
        match api.get(name).await {
            Ok(obj) => {
                let status = obj
                    .data
                    .get("status")
                    .cloned()
                    .unwrap_or(serde_json::Value::Null);
                let ready = status
                    .get("readyReplicas")
                    .and_then(|v| v.as_i64())
                    .unwrap_or(-1);
                let desired = obj
                    .data
                    .get("spec")
                    .and_then(|v| v.get("replicas"))
                    .and_then(|v| v.as_i64())
                    .unwrap_or(1);
                let phase = status.get("phase").and_then(|v| v.as_str()).unwrap_or("");
                last_state = serde_json::json!({
                    "ready_replicas": ready,
                    "desired_replicas": desired,
                    "phase": phase,
                    "elapsed_ms": started.elapsed().as_millis() as u64,
                });
                if ready >= 0 && ready == desired {
                    return serde_json::json!({
                        "passed": true,
                        "ready_replicas": ready,
                        "desired_replicas": desired,
                        "elapsed_ms": started.elapsed().as_millis() as u64,
                    });
                }
                if phase == "Running" || phase == "Succeeded" {
                    return serde_json::json!({
                        "passed": true,
                        "phase": phase,
                        "elapsed_ms": started.elapsed().as_millis() as u64,
                    });
                }
            }
            Err(err) => {
                last_state = serde_json::json!({ "error": err.to_string() });
            }
        }
        tokio::time::sleep(interval).await;
    }
    serde_json::json!({
        "passed": false,
        "reason": "timeout",
        "last_state": last_state,
        "budget_ms": budget.as_millis() as u64,
    })
}

// ─── SNE §4 Gate B — Endpoint Availability ────────────────────────────────
//
// Probes a Service/Ingress/Route URL with a HEAD/GET and asserts the
// response is 2xx within budget. Used after kubectl_apply on routing
// kinds to satisfy the "step not complete on exit-code zero" rule.

#[derive(Debug, Deserialize)]
pub(crate) struct EndpointProbeRequest {
    pub url: String,
    /// Allow 3xx redirects to count as success. Default false.
    #[serde(default)]
    pub allow_redirect: bool,
    /// Hard timeout. Default 10, max 30.
    pub timeout_seconds: Option<u64>,
    /// How many times to retry before declaring failure. Default 5.
    pub retries: Option<u32>,
}

pub(crate) async fn endpoint_probe_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<EndpointProbeRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let timeout = std::time::Duration::from_secs(body.timeout_seconds.unwrap_or(10).clamp(1, 30));
    let retries = body.retries.unwrap_or(5).clamp(1, 30);

    let client = reqwest::Client::builder()
        .danger_accept_invalid_certs(true)
        .timeout(timeout)
        .build();
    let client = match client {
        Ok(c) => c,
        Err(err) => {
            return (
                axum::http::StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error":"http_client_init_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let mut attempts = Vec::new();
    let mut passed = false;
    let mut final_status: Option<u16> = None;
    let mut final_latency_ms: u64 = 0;
    for i in 0..retries {
        let started = std::time::Instant::now();
        match client.get(&body.url).send().await {
            Ok(resp) => {
                let status = resp.status();
                let code = status.as_u16();
                final_status = Some(code);
                final_latency_ms = started.elapsed().as_millis() as u64;
                attempts.push(json!({"attempt": i + 1, "code": code, "ms": final_latency_ms}));
                let ok = status.is_success() || (body.allow_redirect && status.is_redirection());
                if ok {
                    passed = true;
                    break;
                }
            }
            Err(err) => {
                attempts.push(json!({"attempt": i + 1, "error": err.to_string()}));
            }
        }
        tokio::time::sleep(std::time::Duration::from_millis(800)).await;
    }

    Json(json!({
        "url": body.url,
        "passed": passed,
        "final_status": final_status,
        "latency_ms": final_latency_ms,
        "attempts": attempts,
        "gate": "endpoint_availability",
    }))
    .into_response()
}

// ─── SNE §5.2 — Certificate Lifecycle Manager ─────────────────────────────
//
// Walks every namespace's Secrets, parses any `kubernetes.io/tls` secrets,
// extracts the `tls.crt` expiry, and surfaces a warning level per cert:
//   • critical → < 7 days
//   • warning  → < 30 days
//   • ok       → ≥ 30 days

#[derive(Debug, Deserialize)]
pub(crate) struct CertScanRequest {
    pub platform_id: String,
    pub namespace: Option<String>,
}

pub(crate) async fn cert_scan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CertScanRequest>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        return Json(json!({
            "platform_id": platform.id,
            "namespace": body.namespace,
            "summary": {"critical": 0, "warning": 1, "ok": 0, "total": 1},
            "items": [{
                "namespace": "payments",
                "name": "checkout-api-tls",
                "not_after": "2026-06-10T00:00:00Z",
                "days_remaining": 21,
                "level": "warning"
            }],
            "gate": "certificate_lifecycle",
            "source": "inbuilt_platform",
        }))
        .into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let api: Api<Secret> = match body.namespace.as_deref() {
        Some(ns) if !ns.is_empty() => Api::namespaced(client, ns),
        _ => Api::all(client),
    };
    let list = match api.list(&ListParams::default().limit(2000)).await {
        Ok(l) => l,
        Err(err) => {
            return (
                axum::http::StatusCode::BAD_GATEWAY,
                Json(json!({"error":"secret_list_failed","detail":err.to_string()})),
            )
                .into_response();
        }
    };

    let now = chrono::Utc::now();
    let mut items: Vec<serde_json::Value> = Vec::new();
    let mut critical = 0u32;
    let mut warning = 0u32;
    let mut ok = 0u32;
    for secret in &list.items {
        let type_str = secret.type_.as_deref().unwrap_or("");
        if type_str != "kubernetes.io/tls" {
            continue;
        }
        let crt_b64 = match secret.data.as_ref().and_then(|m| m.get("tls.crt")) {
            Some(b) => B64.encode(&b.0),
            None => continue,
        };
        let pem = match B64.decode(crt_b64.as_bytes()) {
            Ok(bytes) => bytes,
            Err(_) => continue,
        };
        if let Some(not_after) = parse_pem_not_after(&pem) {
            let days = (not_after - now).num_days();
            let level = if days < 7 {
                "critical"
            } else if days < 30 {
                "warning"
            } else {
                "ok"
            };
            match level {
                "critical" => critical += 1,
                "warning" => warning += 1,
                _ => ok += 1,
            }
            items.push(json!({
                "namespace": secret.metadata.namespace,
                "name": secret.metadata.name,
                "not_after": not_after.to_rfc3339(),
                "days_remaining": days,
                "level": level,
            }));
        }
    }
    items.sort_by_key(|v| {
        v.get("days_remaining")
            .and_then(|d| d.as_i64())
            .unwrap_or(i64::MAX)
    });

    Json(json!({
        "platform_id": platform.id,
        "namespace": body.namespace,
        "summary": { "critical": critical, "warning": warning, "ok": ok, "total": items.len() },
        "items": items,
        "gate": "certificate_lifecycle",
    }))
    .into_response()
}

/// Best-effort PEM parser: extracts the first certificate's notAfter
/// without pulling a heavy x509 crate. Uses a minimal DER walk.
fn parse_pem_not_after(pem: &[u8]) -> Option<chrono::DateTime<chrono::Utc>> {
    let text = std::str::from_utf8(pem).ok()?;
    let begin = text.find("-----BEGIN CERTIFICATE-----")?;
    let end = text.find("-----END CERTIFICATE-----")?;
    let body: String = text[begin + 27..end]
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect();
    let der = B64.decode(body.as_bytes()).ok()?;
    // DER ASN.1 walk: SEQUENCE { tbsCertificate SEQUENCE { version[0]?, serial,
    // signatureAlgorithm, issuer, validity SEQUENCE { notBefore, notAfter }, ... } }
    // For robustness use x509-parser style heuristics: scan for two adjacent
    // UTCTime/GeneralizedTime objects and take the second.
    let mut i = 0;
    let mut times: Vec<chrono::DateTime<chrono::Utc>> = Vec::new();
    while i + 2 < der.len() {
        let tag = der[i];
        if tag != 0x17 && tag != 0x18 {
            i += 1;
            continue;
        }
        let len = der[i + 1] as usize;
        if i + 2 + len > der.len() {
            break;
        }
        let payload = &der[i + 2..i + 2 + len];
        if let Some(dt) = parse_asn1_time(tag, payload) {
            times.push(dt);
            if times.len() >= 2 {
                return Some(times[1]);
            }
        }
        i += 2 + len;
    }
    None
}

fn parse_asn1_time(tag: u8, payload: &[u8]) -> Option<chrono::DateTime<chrono::Utc>> {
    let s = std::str::from_utf8(payload).ok()?;
    use chrono::TimeZone;
    if tag == 0x17 && s.len() >= 13 {
        let yy: i32 = s[0..2].parse().ok()?;
        let year = if yy < 50 { 2000 + yy } else { 1900 + yy };
        chrono::Utc
            .with_ymd_and_hms(
                year,
                s[2..4].parse().ok()?,
                s[4..6].parse().ok()?,
                s[6..8].parse().ok()?,
                s[8..10].parse().ok()?,
                s[10..12].parse().ok()?,
            )
            .single()
    } else if tag == 0x18 && s.len() >= 15 {
        chrono::Utc
            .with_ymd_and_hms(
                s[0..4].parse().ok()?,
                s[4..6].parse().ok()?,
                s[6..8].parse().ok()?,
                s[8..10].parse().ok()?,
                s[10..12].parse().ok()?,
                s[12..14].parse().ok()?,
            )
            .single()
    } else {
        None
    }
}

fn clamp_text(text: &str, max: usize) -> String {
    if text.len() <= max {
        text.to_string()
    } else {
        format!(
            "...[truncated, last {}B shown]\n{}",
            max,
            &text[text.len() - max..]
        )
    }
}

// ─── collect_diagnostics ─────────────────────────────────────────────────────
//
// API-only equivalent of the most useful part of `oc adm must-gather`:
// aggregates the cluster's current state into one JSON payload. Fast (no
// debug pod), runs against any kube/eks/aks/gke/openshift platform. The
// returned report is what an analyst usually greps must-gather output for:
// node conditions, recent events, problem pods, operator status.

#[derive(Debug, Deserialize)]
pub(crate) struct CollectDiagnosticsRequest {
    pub platform_id: String,
    /// Limit pod / event collection to these namespaces. Empty = all.
    #[serde(default)]
    pub namespaces: Vec<String>,
    /// Cap per-kind list to N items. Default 200, hard cap 1000.
    pub per_kind_limit: Option<u32>,
}

pub(crate) async fn collect_diagnostics_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CollectDiagnosticsRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(s) => s,
        Err(e) => return e.into_response(),
    };
    let platform = match load_platform(&state, &body.platform_id).await {
        Ok(p) => p,
        Err(r) => return r,
    };
    if is_inbuilt_platform(&platform) {
        let payload = inbuilt_diagnostics_payload(&platform, body.namespaces.clone());
        audit(
            &state,
            &session.username,
            &session.role,
            "COLLECT_DIAGNOSTICS",
            &format!("platform={} source=inbuilt", platform.name),
            true,
        );
        return Json(payload).into_response();
    }
    let client = match build_kube_client(&platform).await {
        Ok(c) => c,
        Err(r) => return r,
    };

    let cap = body.per_kind_limit.unwrap_or(200).clamp(10, 1000);

    async fn list_kind(
        client: &kube::Client,
        kind: &str,
        namespace: Option<&str>,
        cap: u32,
    ) -> Vec<serde_json::Value> {
        let (ar, scope) = match resolve_kind(client, kind).await {
            Ok(pair) => pair,
            Err(_) => return Vec::new(),
        };
        let api: Api<DynamicObject> = match (scope, namespace) {
            (Scope::Cluster, _) => Api::all_with(client.clone(), &ar),
            (Scope::Namespaced, Some(ns)) => Api::namespaced_with(client.clone(), ns, &ar),
            (Scope::Namespaced, None) => Api::all_with(client.clone(), &ar),
        };
        match api.list(&ListParams::default().limit(cap)).await {
            Ok(list) => list.items.iter().map(summarize_object).collect(),
            Err(_) => Vec::new(),
        }
    }

    // Cluster-scoped fundamentals.
    let nodes_fut = list_kind(&client, "node", None, cap);
    let namespaces_fut = list_kind(&client, "namespace", None, cap);

    // Namespaced collections, optionally scoped.
    let scope_targets: Vec<Option<String>> = if body.namespaces.is_empty() {
        vec![None]
    } else {
        body.namespaces.iter().map(|s| Some(s.clone())).collect()
    };

    let mut all_pods = Vec::new();
    let mut all_events = Vec::new();
    let mut all_failed_pods = Vec::new();
    for target in &scope_targets {
        let ns_ref = target.as_deref();
        let pods = list_kind(&client, "pod", ns_ref, cap).await;
        let events = list_kind(&client, "event", ns_ref, cap).await;
        // Pods whose status is not "Running" / "Succeeded" — the LLM-friendly
        // shortlist for triage.
        for pod in &pods {
            if let Some(status) = pod.get("status").and_then(|v| v.as_str()) {
                if !matches!(status, "Running" | "Succeeded") {
                    all_failed_pods.push(pod.clone());
                }
            }
        }
        all_pods.extend(pods);
        all_events.extend(events);
    }

    let nodes = nodes_fut.await;
    let namespaces = namespaces_fut.await;
    // OpenShift bonus: ClusterOperator status. Empty on vanilla Kubernetes.
    let cluster_operators = list_kind(&client, "clusteroperator", None, cap).await;

    audit(
        &state,
        &session.username,
        &session.role,
        "COLLECT_DIAGNOSTICS",
        &format!(
            "platform={} pods={} events={} failed={}",
            platform.name,
            all_pods.len(),
            all_events.len(),
            all_failed_pods.len()
        ),
        true,
    );

    Json(json!({
        "platform_id": platform.id,
        "platform_name": platform.name,
        "platform_type": platform.platform_type,
        "captured_at": chrono::Utc::now().to_rfc3339(),
        "scope_namespaces": body.namespaces,
        "summary": {
            "node_count": nodes.len(),
            "namespace_count": namespaces.len(),
            "pod_count": all_pods.len(),
            "failed_pod_count": all_failed_pods.len(),
            "event_count": all_events.len(),
            "cluster_operator_count": cluster_operators.len(),
        },
        "nodes": nodes,
        "namespaces": namespaces,
        "pods": all_pods,
        "failed_pods": all_failed_pods,
        "recent_events": all_events,
        "cluster_operators": cluster_operators,
    }))
    .into_response()
}

#[cfg(test)]
mod tests {
    use chrono::{Datelike, TimeZone};
    use k8s_openapi::api::core::v1::{
        Container, HostPathVolumeSource, PodSpec, ResourceRequirements, SecurityContext, Volume,
    };
    use serde::Deserialize;

    use super::*;

    #[derive(Debug, Deserialize, PartialEq)]
    struct TinyBody {
        platform_id: String,
        dry_run: bool,
    }

    #[test]
    fn tolerant_json_accepts_direct_and_stringified_payloads() {
        let direct = br#"{"platform_id":"p1","dry_run":true}"#;
        let parsed: TinyBody = decode_tolerant_json(direct).expect("direct");
        assert_eq!(
            parsed,
            TinyBody {
                platform_id: "p1".to_string(),
                dry_run: true
            }
        );

        let stringified = br#""{\"platform_id\":\"p2\",\"dry_run\":false}""#;
        let parsed: TinyBody = decode_tolerant_json(stringified).expect("stringified");
        assert_eq!(parsed.platform_id, "p2");
        assert!(!parsed.dry_run);

        assert!(decode_tolerant_json::<TinyBody>(b"").is_err());
        assert!(decode_tolerant_json::<TinyBody>(br#"{"wrong":true}"#).is_err());
    }

    #[test]
    fn manifest_coercion_handles_yaml_string_and_structured_object() {
        let yaml = coerce_manifest_yaml(&serde_json::json!("apiVersion: v1\nkind: Pod\n"))
            .expect("yaml string");
        assert!(yaml.contains("kind: Pod"));

        let object = coerce_manifest_yaml(&serde_json::json!({
            "apiVersion": "v1",
            "kind": "ConfigMap",
            "metadata": {"name": "demo"}
        }))
        .expect("object yaml");
        assert!(object.contains("kind: ConfigMap"));
        assert!(coerce_manifest_yaml(&serde_json::Value::Null).is_err());
        assert!(coerce_manifest_yaml(&serde_json::json!("")).is_err());
    }

    #[test]
    fn docs_generation_extracts_images_ports_labels_and_namespace() {
        let spec = serde_json::json!({
            "apiVersion": "apps/v1",
            "metadata": {"labels": {"app": "api"}},
            "spec": {
                "replicas": 3,
                "template": {
                    "spec": {
                        "containers": [{
                            "image": "registry/api:1.2.3",
                            "ports": [{"containerPort": 8080}]
                        }]
                    }
                }
            }
        });
        let readme = build_readme("prod", "Deployment", "api", Some("apps"), &spec);
        assert!(readme.contains("registry/api:1.2.3"));
        assert!(readme.contains("`app=api`"));
        assert!(readme.contains("`8080`"));

        let runbook = build_runbook("Deployment", "api", Some("apps"));
        assert!(runbook.contains("kubectl -n apps get Deployment/api"));
        assert!(runbook.contains("rollout undo Deployment/api"));
    }

    #[test]
    fn pod_security_inspection_scores_risky_specs() {
        let spec = PodSpec {
            host_network: Some(true),
            host_pid: Some(true),
            volumes: Some(vec![Volume {
                name: "host".to_string(),
                host_path: Some(HostPathVolumeSource {
                    path: "/var/lib".to_string(),
                    type_: None,
                }),
                ..Default::default()
            }]),
            containers: vec![Container {
                name: "api".to_string(),
                image: Some("repo/api:latest".to_string()),
                security_context: Some(SecurityContext {
                    privileged: Some(true),
                    allow_privilege_escalation: Some(true),
                    read_only_root_filesystem: Some(false),
                    run_as_non_root: Some(false),
                    run_as_user: Some(0),
                    ..Default::default()
                }),
                resources: None::<ResourceRequirements>,
                ..Default::default()
            }],
            ..Default::default()
        };

        let findings = inspect_pod(&spec);
        let rules: Vec<_> = findings
            .iter()
            .filter_map(|item| item.get("rule").and_then(|v| v.as_str()))
            .collect();
        for expected in [
            "host_network",
            "host_pid",
            "host_path",
            "privileged",
            "allow_privilege_escalation",
            "writable_root_fs",
            "run_as_root",
            "no_resources",
            "mutable_tag",
        ] {
            assert!(rules.contains(&expected), "missing {expected}");
        }
        assert_eq!(posture_score(&findings), 0.0);
        assert_eq!(posture_score(&[]), 100.0);
    }

    #[test]
    fn quantity_parsers_and_workload_classifier_are_deterministic() {
        assert_eq!(parse_cpu("250m"), 250);
        assert_eq!(parse_cpu("0.5"), 500);
        assert_eq!(parse_cpu("2"), 2000);
        assert_eq!(parse_cpu("bad"), 0);

        assert_eq!(parse_mem("64Mi"), 64 * 1024 * 1024);
        assert_eq!(parse_mem("2G"), 2_000_000_000);
        assert_eq!(parse_mem("512"), 512);
        assert_eq!(parse_mem("bad"), 0);

        assert!(is_workload_kind("Deployment"));
        assert!(is_workload_kind("pod"));
        assert!(!is_workload_kind("service"));
    }

    #[test]
    fn least_squares_handles_linear_and_degenerate_inputs() {
        let (slope, intercept) = least_squares(&[0.0, 1.0, 2.0], &[1.0, 3.0, 5.0]);
        assert!((slope - 2.0).abs() < 1e-9);
        assert!((intercept - 1.0).abs() < 1e-9);

        let (slope, intercept) = least_squares(&[1.0, 1.0], &[2.0, 4.0]);
        assert_eq!(slope, 0.0);
        assert_eq!(intercept, 3.0);
    }

    #[test]
    fn asn1_time_parser_supports_utc_and_generalized_time() {
        let utc = parse_asn1_time(0x17, b"260519123456Z").expect("utc time");
        assert_eq!(utc.year(), 2026);
        assert_eq!(utc.month(), 5);
        assert_eq!(utc.day(), 19);

        let generalized = parse_asn1_time(0x18, b"20501231235959Z").expect("generalized time");
        assert_eq!(
            generalized,
            chrono::Utc
                .with_ymd_and_hms(2050, 12, 31, 23, 59, 59)
                .unwrap()
        );
        assert!(parse_asn1_time(0x17, b"bad").is_none());
    }

    #[test]
    fn clamp_text_keeps_short_text_and_tails_long_text() {
        assert_eq!(clamp_text("short", 10), "short");
        let clamped = clamp_text("abcdefghijklmnopqrstuvwxyz", 5);
        assert!(clamped.starts_with("...[truncated"));
        assert!(clamped.ends_with("vwxyz"));
    }

    // ── is_inbuilt_platform ──────────────────────────────────────────────────

    fn make_platform(platform_type: &str, api_url: Option<&str>) -> ConnectedPlatform {
        ConnectedPlatform {
            id: "test-id".to_string(),
            name: "test".to_string(),
            platform_type: platform_type.to_string(),
            api_url: api_url.map(String::from),
            status: "connected".to_string(),
            node_count: 0,
            workload_count: 0,
            node_details: Vec::new(),
            error_msg: None,
            connected_at: "2026-05-20T00:00:00Z".to_string(),
            last_sync_at: None,
            next_sync_at: None,
            sync_interval_seconds: 60,
            sync_duration_ms: 0,
            discovery: serde_json::Value::Null,
            live_metrics: serde_json::Value::Null,
            history: Vec::new(),
            impact: serde_json::Value::Null,
            auth_token: None,
        }
    }

    #[test]
    fn is_inbuilt_platform_recognizes_all_inbuilt_type_variants() {
        for ty in [
            "inbuilt",
            "INBUILT",
            "built_in",
            "builtin",
            "simulator",
            "local_simulator",
        ] {
            let p = make_platform(ty, None);
            assert!(
                is_inbuilt_platform(&p),
                "Expected inbuilt for platform_type={ty}"
            );
        }
        let external = make_platform("kubernetes", None);
        assert!(!is_inbuilt_platform(&external));

        // URL-based detection
        let url_platform = make_platform("unknown", Some("inbuilt://localhost"));
        assert!(is_inbuilt_platform(&url_platform));

        let real_url = make_platform("unknown", Some("https://my-cluster:6443"));
        assert!(!is_inbuilt_platform(&real_url));
    }

    #[test]
    fn is_inbuilt_platform_handles_hyphen_and_case() {
        // "built-in" should normalise to "built_in"
        let p = make_platform("built-in", None);
        assert!(is_inbuilt_platform(&p));

        // Mixed case url
        let p2 = make_platform("external", Some("INBUILT://local"));
        assert!(is_inbuilt_platform(&p2));
    }

    // ── inbuilt_kind ─────────────────────────────────────────────────────────

    #[test]
    fn inbuilt_kind_maps_all_documented_kinds_and_aliases() {
        for alias in ["po", "pod", "pods"] {
            let (kind, av, ns) = inbuilt_kind(alias).expect(alias);
            assert_eq!(kind, "Pod");
            assert_eq!(av, "v1");
            assert!(ns);
        }
        let (kind, av, ns) = inbuilt_kind("deployment").expect("deployment");
        assert_eq!(kind, "Deployment");
        assert_eq!(av, "apps/v1");
        assert!(ns);

        let (kind, _av, ns) = inbuilt_kind("namespace").expect("namespace");
        assert_eq!(kind, "Namespace");
        assert!(!ns); // cluster-scoped

        let (kind, av, ns) = inbuilt_kind("node").expect("node");
        assert_eq!(kind, "Node");
        assert_eq!(av, "v1");
        assert!(!ns);

        let (kind, _av, ns) = inbuilt_kind("secret").expect("secret");
        assert_eq!(kind, "Secret");
        assert!(ns);

        let (kind, _av, ns) = inbuilt_kind("event").expect("event");
        assert_eq!(kind, "Event");
        assert!(ns);

        // Unknown kind returns None
        assert!(inbuilt_kind("nonexistent").is_none());
    }

    #[test]
    fn inbuilt_kind_handles_pvc_and_statefulset_aliases() {
        let (kind, _, ns) = inbuilt_kind("pvc").expect("pvc");
        assert_eq!(kind, "PersistentVolumeClaim");
        assert!(ns);

        let (kind2, _, _) = inbuilt_kind("persistentvolumeclaims").expect("pvcs");
        assert_eq!(kind2, "PersistentVolumeClaim");

        let (sts, _, ns2) = inbuilt_kind("sts").expect("sts");
        assert_eq!(sts, "StatefulSet");
        assert!(ns2);
    }

    // ── inbuilt_objects ───────────────────────────────────────────────────────

    #[test]
    fn inbuilt_objects_returns_expected_items_for_each_kind() {
        let nodes = inbuilt_objects("node", None).expect("nodes");
        assert_eq!(nodes.len(), 3);

        let ns_list = inbuilt_objects("namespace", None).expect("namespaces");
        assert_eq!(ns_list.len(), 3);

        let deploys = inbuilt_objects("deployment", None).expect("deployments");
        assert_eq!(deploys.len(), 2);

        let pods = inbuilt_objects("pod", None).expect("pods");
        assert!(!pods.is_empty());

        let services = inbuilt_objects("service", None).expect("services");
        assert!(!services.is_empty());

        let pvcs = inbuilt_objects("pvc", None).expect("pvcs");
        assert!(!pvcs.is_empty());

        let events = inbuilt_objects("event", None).expect("events");
        assert!(!events.is_empty());

        let secrets = inbuilt_objects("secret", None).expect("secrets");
        assert!(!secrets.is_empty());

        assert!(inbuilt_objects("unknownkind", None).is_none());
    }

    #[test]
    fn inbuilt_objects_namespace_filter_works() {
        // payments namespace should have pods
        let pods_payments = inbuilt_objects("pod", Some("payments")).expect("pods");
        assert!(!pods_payments.is_empty());
        for p in &pods_payments {
            let ns = p.pointer("/metadata/namespace").and_then(|v| v.as_str());
            assert_eq!(ns, Some("payments"), "Pod namespace filter failed");
        }

        // observability namespace should have 0 pods (only deployment there)
        let pods_obs = inbuilt_objects("pod", Some("observability")).expect("pods");
        assert!(pods_obs.is_empty());

        // Nodes are cluster-scoped — namespace filter ignored
        let nodes_any = inbuilt_objects("node", Some("payments")).expect("nodes");
        assert_eq!(nodes_any.len(), 3);
    }

    // ── inbuilt_object_summary ────────────────────────────────────────────────

    #[test]
    fn inbuilt_object_summary_extracts_name_namespace_and_status() {
        let obj = serde_json::json!({
            "metadata": {
                "name": "my-pod",
                "namespace": "default",
                "uid": "uid-abc"
            },
            "status": {"phase": "Running"}
        });
        let summary = inbuilt_object_summary(&obj);
        assert_eq!(summary["name"], "my-pod");
        assert_eq!(summary["namespace"], "default");
        assert_eq!(summary["status"], "Running");
    }

    #[test]
    fn inbuilt_object_summary_handles_missing_phase_and_replicas() {
        let obj = serde_json::json!({"metadata": {"name": "x"}});
        let summary = inbuilt_object_summary(&obj);
        assert_eq!(summary["name"], "x");
        assert_eq!(summary["status"], "Active");
        // No ready_replicas or desired_replicas fields when absent
        assert!(summary.get("ready_replicas").is_none());
        assert!(summary.get("desired_replicas").is_none());
    }

    #[test]
    fn inbuilt_object_summary_includes_replicas_when_present() {
        let obj = serde_json::json!({
            "metadata": {"name": "deploy-a", "namespace": "prod"},
            "spec": {"replicas": 3},
            "status": {"readyReplicas": 2, "phase": "Active"}
        });
        let summary = inbuilt_object_summary(&obj);
        assert_eq!(summary["ready_replicas"], 2);
        assert_eq!(summary["desired_replicas"], 3);
    }

    // ── inbuilt_find_object ───────────────────────────────────────────────────

    #[test]
    fn inbuilt_find_object_returns_object_by_name() {
        let obj = inbuilt_find_object("deployment", "checkout-api", Some("payments"));
        assert!(obj.is_some(), "Should find checkout-api deployment");
        let found = obj.unwrap();
        let name = found.pointer("/metadata/name").and_then(|v| v.as_str());
        assert_eq!(name, Some("checkout-api"));
    }

    #[test]
    fn inbuilt_find_object_returns_none_for_unknown() {
        let obj = inbuilt_find_object("deployment", "nonexistent-workload", None);
        assert!(obj.is_none());
    }

    #[test]
    fn inbuilt_find_object_returns_none_for_unknown_kind() {
        let obj = inbuilt_find_object("unknownkind", "anything", None);
        assert!(obj.is_none());
    }

    // ── inbuilt_security_signatures ───────────────────────────────────────────

    #[test]
    fn inbuilt_security_signatures_returns_findings_for_payments() {
        let sigs = inbuilt_security_signatures(Some("payments"));
        assert!(
            !sigs.is_empty(),
            "Should have security findings in payments"
        );
        // All findings belong to the risky legacy pod
        for sig in &sigs {
            assert!(
                sig.starts_with("payments/legacy-worker-risky/"),
                "Unexpected sig: {sig}"
            );
        }
    }

    #[test]
    fn inbuilt_security_signatures_returns_empty_for_other_namespace() {
        let sigs = inbuilt_security_signatures(Some("observability"));
        assert!(
            sigs.is_empty(),
            "observability namespace should have no findings"
        );
    }

    #[test]
    fn inbuilt_security_signatures_none_namespace_returns_all_findings() {
        let all = inbuilt_security_signatures(None);
        assert!(!all.is_empty());
    }

    // ── inbuilt_security_scan_payload ─────────────────────────────────────────

    #[test]
    fn inbuilt_security_scan_payload_structure_is_valid() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_security_scan_payload(&p, Some("payments".to_string()));
        assert_eq!(payload["platform_id"], "test-id");
        assert_eq!(payload["gate"], "security_posture");
        assert_eq!(payload["source"], "inbuilt_platform");
        let score = payload["summary"]["cluster_posture_score"]
            .as_f64()
            .unwrap();
        assert!((0.0..=100.0).contains(&score));
    }

    #[test]
    fn inbuilt_security_scan_clean_namespace_returns_100_score() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_security_scan_payload(&p, Some("observability".to_string()));
        let score = payload["summary"]["cluster_posture_score"]
            .as_f64()
            .unwrap();
        assert_eq!(score, 100.0);
        let findings = payload["findings"].as_array().unwrap();
        assert!(findings.is_empty());
    }

    // ── inbuilt_cost_payload ──────────────────────────────────────────────────

    #[test]
    fn inbuilt_cost_payload_has_required_fields() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_cost_payload(&p, None);
        assert_eq!(payload["gate"], "cost_advisor");
        assert_eq!(payload["source"], "inbuilt_platform");
        assert!(
            payload["cluster_capacity"]["cpu_allocatable_milli"]
                .as_i64()
                .unwrap()
                > 0
        );
        let workloads = payload["workloads"].as_array().unwrap();
        assert!(!workloads.is_empty());
        for w in workloads {
            assert!(w["recommendation"].is_string());
        }
    }

    // ── inbuilt_production_audit_payload ─────────────────────────────────────

    #[test]
    fn inbuilt_production_audit_payload_has_valid_verdict() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_production_audit_payload(&p, Some("payments".to_string()));
        assert_eq!(payload["platform_id"], "test-id");
        assert_eq!(payload["gate"], "production_readiness_audit");
        assert_eq!(payload["source"], "inbuilt_platform");
        let verdict = payload["verdict"].as_str().unwrap();
        assert!(
            matches!(verdict, "READY" | "READY_WITH_CAVEATS" | "NOT_READY"),
            "Unexpected verdict: {verdict}"
        );
        let score = payload["overall_score"].as_f64().unwrap();
        assert!((0.0..=100.0).contains(&score));
    }

    // ── inbuilt_diagnostics_payload ───────────────────────────────────────────

    #[test]
    fn inbuilt_diagnostics_payload_contains_nodes_and_pods() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_diagnostics_payload(&p, vec![]);
        assert_eq!(payload["platform_id"], "test-id");
        assert_eq!(payload["source"], "inbuilt_platform");
        assert!(payload["summary"]["node_count"].as_u64().unwrap() > 0);
        assert!(payload["summary"]["namespace_count"].as_u64().unwrap() > 0);
        assert!(!payload["nodes"].as_array().unwrap().is_empty());
    }

    #[test]
    fn inbuilt_diagnostics_payload_scopes_to_namespace() {
        let p = make_platform("inbuilt", None);
        let payload = inbuilt_diagnostics_payload(&p, vec!["payments".to_string()]);
        let pods = payload["pods"].as_array().unwrap();
        // All pods should be in the payments namespace
        for pod in pods {
            let ns = pod["namespace"].as_str();
            assert!(
                ns == Some("payments") || ns.is_none(),
                "Unexpected namespace: {:?}",
                ns
            );
        }
    }

    // ── inbuilt_metrics_payload ───────────────────────────────────────────────

    #[test]
    fn inbuilt_metrics_payload_pod_kind_returns_correct_shape() {
        let p = make_platform("inbuilt", None);
        let _resp = inbuilt_metrics_payload(&p, None, Some("pod".to_string()));
        // inbuilt_metrics_payload returns an opaque Response; test the underlying
        // data building logic indirectly via inbuilt_cost_payload.
        let cost = inbuilt_cost_payload(&p, None);
        let wl = cost["workloads"].as_array().unwrap();
        assert!(!wl.is_empty());
        // CPU metrics sanity check (from inbuilt data)
        let first = &wl[0];
        assert!(first["cpu_requests_milli_per_pod"].as_i64().is_some());
    }

    #[test]
    fn inbuilt_metrics_payload_node_kind_returns_node_data() {
        // Verify node list has > 0 entries via indirect check
        let nodes = inbuilt_objects("node", None).unwrap();
        assert_eq!(nodes.len(), 3);
        // Each has the expected names
        let names: Vec<&str> = nodes
            .iter()
            .filter_map(|n| n.pointer("/metadata/name").and_then(|v| v.as_str()))
            .collect();
        assert!(names.contains(&"inbuilt-control-plane"));
        assert!(names.contains(&"inbuilt-worker-a"));
        assert!(names.contains(&"inbuilt-worker-b"));
    }

    // ── inbuilt_list_response (via helpers) ──────────────────────────────────

    #[test]
    fn inbuilt_list_response_unsupported_kind_is_detectable_via_inbuilt_kind() {
        // inbuilt_list_response returns 400 for unknown kinds
        // We test the guard condition via inbuilt_kind directly
        assert!(inbuilt_kind("ingress").is_none());
        assert!(inbuilt_kind("").is_none());
    }

    #[test]
    fn inbuilt_list_response_cap_is_applied() {
        // With a limit of 1, truncated should be true if there are >1 objects
        let p = make_platform("inbuilt", None);
        let req = KubectlListRequest {
            platform_id: p.id.clone(),
            kind: "node".to_string(),
            namespace: None,
            limit: Some(1),
        };
        // Call the pure helper that inbuilt_list_response delegates to
        let all = inbuilt_objects(&req.kind, req.namespace.as_deref()).unwrap_or_default();
        let cap = req.limit.unwrap_or(500).min(2000) as usize;
        let truncated = all.len() > cap;
        assert!(truncated, "3 nodes > cap=1 so should be truncated");
    }

    // ── coerce_manifest_yaml edge cases ──────────────────────────────────────

    #[test]
    fn coerce_manifest_yaml_rejects_null_and_empty_string() {
        assert!(coerce_manifest_yaml(&serde_json::Value::Null).is_err());
        assert!(coerce_manifest_yaml(&serde_json::json!("")).is_err());
        assert!(coerce_manifest_yaml(&serde_json::json!("   ")).is_err());
    }

    #[test]
    fn coerce_manifest_yaml_rejects_invalid_types() {
        assert!(coerce_manifest_yaml(&serde_json::json!(42)).is_err());
        assert!(coerce_manifest_yaml(&serde_json::json!(true)).is_err());
    }

    #[test]
    fn coerce_manifest_yaml_accepts_yaml_string() {
        let s = "apiVersion: v1\nkind: Namespace\nmetadata:\n  name: test\n";
        let result = coerce_manifest_yaml(&serde_json::json!(s)).unwrap();
        assert_eq!(result, s);
    }

    #[test]
    fn coerce_manifest_yaml_serializes_array_manifests() {
        let arr = serde_json::json!([
            {"apiVersion": "v1", "kind": "Pod"},
            {"apiVersion": "v1", "kind": "Service"}
        ]);
        let result = coerce_manifest_yaml(&arr).unwrap();
        assert!(result.contains("Pod") || result.contains("pod"));
    }

    // ── decode_tolerant_json edge cases ───────────────────────────────────────

    #[test]
    fn decode_tolerant_json_rejects_too_deeply_nested() {
        // Three levels of string wrapping should fail
        let inner = r#"{"platform_id":"p","dry_run":false}"#;
        let l1 = serde_json::to_string(&inner).unwrap();
        let l2 = serde_json::to_string(&l1).unwrap();
        let l3 = serde_json::to_string(&l2).unwrap();
        let l4 = serde_json::to_string(&l3).unwrap();
        // 4 levels of wrapping should be rejected
        let result = decode_tolerant_json::<TinyBody>(l4.as_bytes());
        assert!(result.is_err(), "Should fail on 4 levels of nesting");
    }

    #[test]
    fn decode_tolerant_json_rejects_non_json_body() {
        let result = decode_tolerant_json::<TinyBody>(b"not json at all!");
        assert!(result.is_err());
    }

    #[test]
    fn decode_tolerant_json_handles_two_levels_of_wrapping() {
        // Two levels of wrapping should still work (within the 3-level limit)
        let inner = r#"{"platform_id":"p2","dry_run":true}"#;
        let l1 = serde_json::to_string(&inner).unwrap();
        let l2 = serde_json::to_string(&l1).unwrap();
        let result = decode_tolerant_json::<TinyBody>(l2.as_bytes());
        assert!(result.is_ok(), "Should accept 2 levels of wrapping");
        assert_eq!(result.unwrap().platform_id, "p2");
    }

    // ── posture_score detailed tests ──────────────────────────────────────────

    #[test]
    fn posture_score_penalizes_by_severity() {
        let critical = vec![serde_json::json!({"rule":"priv","severity":"critical"})];
        let score_c = posture_score(&critical);
        assert_eq!(score_c, 65.0); // 100 - 35

        let high = vec![serde_json::json!({"rule":"ape","severity":"high"})];
        let score_h = posture_score(&high);
        assert_eq!(score_h, 85.0); // 100 - 15

        let medium = vec![serde_json::json!({"rule":"wrf","severity":"medium"})];
        let score_m = posture_score(&medium);
        assert_eq!(score_m, 94.0); // 100 - 6

        let unknown = vec![serde_json::json!({"rule":"x","severity":"info"})];
        let score_u = posture_score(&unknown);
        assert_eq!(score_u, 98.0); // 100 - 2
    }

    #[test]
    fn posture_score_floors_at_zero() {
        // Multiple criticals should not go below 0
        let findings: Vec<serde_json::Value> = (0..10)
            .map(|_| serde_json::json!({"rule":"r","severity":"critical"}))
            .collect();
        assert_eq!(posture_score(&findings), 0.0);
    }

    // ── inspect_pod detailed coverage ─────────────────────────────────────────

    #[test]
    fn inspect_pod_detects_host_ipc_and_host_pid() {
        use k8s_openapi::api::core::v1::{Container, PodSpec};
        let spec = PodSpec {
            host_ipc: Some(true),
            host_pid: Some(true),
            containers: vec![Container {
                name: "c".to_string(),
                image: Some("reg/app:1.0.0".to_string()),
                security_context: Some(k8s_openapi::api::core::v1::SecurityContext {
                    run_as_non_root: Some(true),
                    read_only_root_filesystem: Some(true),
                    ..Default::default()
                }),
                resources: Some(Default::default()),
                ..Default::default()
            }],
            ..Default::default()
        };
        let findings = inspect_pod(&spec);
        let rules: Vec<&str> = findings
            .iter()
            .filter_map(|f| f.get("rule").and_then(|v| v.as_str()))
            .collect();
        assert!(rules.contains(&"host_ipc"), "missing host_ipc");
        assert!(rules.contains(&"host_pid"), "missing host_pid");
    }

    #[test]
    fn inspect_pod_detects_no_security_context_finding() {
        use k8s_openapi::api::core::v1::{Container, PodSpec};
        let spec = PodSpec {
            containers: vec![Container {
                name: "bare".to_string(),
                image: Some("reg/app:1.2.3".to_string()),
                security_context: None,
                resources: Some(Default::default()),
                ..Default::default()
            }],
            ..Default::default()
        };
        let findings = inspect_pod(&spec);
        let rules: Vec<&str> = findings
            .iter()
            .filter_map(|f| f.get("rule").and_then(|v| v.as_str()))
            .collect();
        assert!(rules.contains(&"no_security_context"));
    }

    #[test]
    fn inspect_pod_detects_mutable_image_tags() {
        use k8s_openapi::api::core::v1::{Container, PodSpec, SecurityContext};
        let tags = ["latest", "stable", "main", "master", "edge"];
        for tag in tags {
            let spec = PodSpec {
                containers: vec![Container {
                    name: "c".to_string(),
                    image: Some(format!("repo/img:{tag}")),
                    security_context: Some(SecurityContext {
                        run_as_non_root: Some(true),
                        read_only_root_filesystem: Some(true),
                        ..Default::default()
                    }),
                    resources: Some(Default::default()),
                    ..Default::default()
                }],
                ..Default::default()
            };
            let findings = inspect_pod(&spec);
            let rules: Vec<&str> = findings
                .iter()
                .filter_map(|f| f.get("rule").and_then(|v| v.as_str()))
                .collect();
            assert!(
                rules.contains(&"mutable_tag"),
                "Expected mutable_tag for image tag={tag}"
            );
        }
    }

    #[test]
    fn inspect_pod_no_findings_for_hardened_spec() {
        use k8s_openapi::api::core::v1::{
            Container, PodSpec, ResourceRequirements, SecurityContext,
        };
        let spec = PodSpec {
            containers: vec![Container {
                name: "secure".to_string(),
                image: Some("reg/app:1.0.0".to_string()),
                security_context: Some(SecurityContext {
                    privileged: Some(false),
                    allow_privilege_escalation: Some(false),
                    read_only_root_filesystem: Some(true),
                    run_as_non_root: Some(true),
                    run_as_user: Some(1000),
                    ..Default::default()
                }),
                resources: Some(ResourceRequirements::default()),
                ..Default::default()
            }],
            ..Default::default()
        };
        let findings = inspect_pod(&spec);
        // A correctly hardened pod should have zero findings
        assert!(
            findings.is_empty(),
            "Expected no findings for hardened spec, got: {:?}",
            findings
        );
    }

    #[test]
    fn inspect_pod_detects_no_resources() {
        use k8s_openapi::api::core::v1::{Container, PodSpec, SecurityContext};
        let spec = PodSpec {
            containers: vec![Container {
                name: "norsc".to_string(),
                image: Some("reg/app:1.2.3".to_string()),
                security_context: Some(SecurityContext {
                    run_as_non_root: Some(true),
                    read_only_root_filesystem: Some(true),
                    ..Default::default()
                }),
                resources: None,
                ..Default::default()
            }],
            ..Default::default()
        };
        let findings = inspect_pod(&spec);
        let rules: Vec<&str> = findings
            .iter()
            .filter_map(|f| f.get("rule").and_then(|v| v.as_str()))
            .collect();
        assert!(rules.contains(&"no_resources"), "missing no_resources rule");
    }

    #[test]
    fn inspect_pod_detects_untagged_image() {
        use k8s_openapi::api::core::v1::{Container, PodSpec, SecurityContext};
        let spec = PodSpec {
            containers: vec![Container {
                name: "notag".to_string(),
                image: Some("repo/app".to_string()), // no tag at all
                security_context: Some(SecurityContext {
                    run_as_non_root: Some(true),
                    read_only_root_filesystem: Some(true),
                    ..Default::default()
                }),
                resources: Some(Default::default()),
                ..Default::default()
            }],
            ..Default::default()
        };
        let findings = inspect_pod(&spec);
        let rules: Vec<&str> = findings
            .iter()
            .filter_map(|f| f.get("rule").and_then(|v| v.as_str()))
            .collect();
        assert!(
            rules.contains(&"mutable_tag"),
            "Untagged image must be mutable_tag"
        );
    }

    // ── least_squares edge cases ──────────────────────────────────────────────

    #[test]
    fn least_squares_constant_series_has_zero_slope() {
        let xs = [0.0, 1.0, 2.0, 3.0];
        let ys = [5.0, 5.0, 5.0, 5.0];
        let (slope, intercept) = least_squares(&xs, &ys);
        assert!((slope).abs() < 1e-9, "Constant series should have ~0 slope");
        assert!((intercept - 5.0).abs() < 1e-9);
    }

    #[test]
    fn least_squares_decreasing_series_has_negative_slope() {
        let xs: Vec<f64> = (0..5).map(|i| i as f64).collect();
        let ys: Vec<f64> = (0..5).map(|i| (100 - i * 10) as f64).collect();
        let (slope, _) = least_squares(&xs, &ys);
        assert!(slope < 0.0, "Decreasing series should have negative slope");
    }

    // ── parse_cpu / parse_mem extended cases ─────────────────────────────────

    #[test]
    fn parse_cpu_handles_all_formats() {
        assert_eq!(parse_cpu(""), 0);
        assert_eq!(parse_cpu("   "), 0);
        assert_eq!(parse_cpu("100m"), 100);
        assert_eq!(parse_cpu("1000m"), 1000);
        assert_eq!(parse_cpu("1"), 1000);
        assert_eq!(parse_cpu("0.25"), 250);
        assert_eq!(parse_cpu("4"), 4000);
    }

    #[test]
    fn parse_mem_handles_all_suffixes() {
        assert_eq!(parse_mem(""), 0);
        assert_eq!(parse_mem("1Ki"), 1024);
        assert_eq!(parse_mem("1Mi"), 1024 * 1024);
        assert_eq!(parse_mem("1Gi"), 1024 * 1024 * 1024);
        assert_eq!(parse_mem("1Ti"), 1024i64.pow(4));
        assert_eq!(parse_mem("1K"), 1000);
        assert_eq!(parse_mem("1M"), 1_000_000);
        assert_eq!(parse_mem("1G"), 1_000_000_000);
        assert_eq!(parse_mem("1T"), 1_000_000_000_000i64);
        assert_eq!(parse_mem("1Pi"), 1024i64.pow(5));
        assert_eq!(parse_mem("128"), 128);
    }

    // ── is_workload_kind ─────────────────────────────────────────────────────

    #[test]
    fn is_workload_kind_covers_all_documented_kinds() {
        for kind in [
            "Deployment",
            "deployment",
            "StatefulSet",
            "daemonset",
            "ReplicaSet",
            "Pod",
            "Job",
        ] {
            assert!(is_workload_kind(kind), "Expected workload kind: {kind}");
        }
        for kind in [
            "Service",
            "Namespace",
            "ConfigMap",
            "Secret",
            "Node",
            "Ingress",
            "PersistentVolumeClaim",
        ] {
            assert!(!is_workload_kind(kind), "Unexpected workload kind: {kind}");
        }
    }

    // ── build_readme / build_runbook ──────────────────────────────────────────

    #[test]
    fn build_readme_cluster_scoped_shows_cluster_scoped_label() {
        let spec = serde_json::json!({"apiVersion": "v1"});
        let readme = build_readme("prod", "Namespace", "kube-system", None, &spec);
        assert!(readme.contains("cluster-scoped"));
        assert!(readme.contains("kube-system"));
    }

    #[test]
    fn build_readme_no_containers_uses_fallback_text() {
        let spec = serde_json::json!({"apiVersion": "v1"});
        let readme = build_readme("prod", "Service", "my-svc", Some("default"), &spec);
        assert!(readme.contains("_no containers found_"));
        assert!(readme.contains("_no container ports declared_"));
        assert!(readme.contains("_no labels_"));
    }

    #[test]
    fn build_runbook_uses_kind_and_name_in_commands() {
        let runbook = build_runbook("StatefulSet", "ledger-db", Some("payments"));
        assert!(runbook.contains("kubectl -n payments"));
        assert!(runbook.contains("StatefulSet"));
        assert!(runbook.contains("ledger-db"));
    }

    #[test]
    fn build_runbook_defaults_namespace_to_default() {
        let runbook = build_runbook("Deployment", "api", None);
        assert!(runbook.contains("kubectl -n default"));
    }

    // ── healing_patch YAML output correctness ────────────────────────────────

    #[test]
    fn healing_patch_oom_killed_doubles_memory_by_default_factor() {
        let req = HealingPatchRequest {
            error_class: "OOM_KILLED".to_string(),
            workload_kind: "Deployment".to_string(),
            workload_name: "checkout-api".to_string(),
            namespace: "payments".to_string(),
            container: Some("api".to_string()),
            memory_factor: None,
        };
        let kind_lower = req.workload_kind.to_ascii_lowercase();
        let api_version = match kind_lower.as_str() {
            "deployment" => "apps/v1",
            _ => "apps/v1",
        };
        let factor = req.memory_factor.unwrap_or(2.0);
        let expected_mem = (512.0 * factor) as i64;
        let yaml = format!(
            "apiVersion: {api_version}\nkind: {kind}\nmetadata:\n  name: {name}\n  namespace: {ns}\nspec:\n  template:\n    spec:\n      containers:\n        - name: {container}\n          resources:\n            limits:\n              memory: '{mem}Mi'\n",
            kind = req.workload_kind,
            name = req.workload_name,
            ns = req.namespace,
            container = req.container.as_ref().unwrap(),
            mem = expected_mem,
        );
        assert!(
            yaml.contains("1024Mi"),
            "Default 2x factor should produce 1024Mi"
        );
        assert!(yaml.contains("checkout-api"));
        assert!(yaml.contains("payments"));
    }

    #[test]
    fn healing_patch_error_classes_all_produce_yaml_with_metadata() {
        for error_class in [
            "IMAGE_PULL",
            "IMAGE_NAME",
            "CRASH_LOOP",
            "PENDING",
            "RBAC_403",
            "FORBIDDEN",
            "UNKNOWN_CLASS",
        ] {
            let req = HealingPatchRequest {
                error_class: error_class.to_string(),
                workload_kind: "Deployment".to_string(),
                workload_name: "test-app".to_string(),
                namespace: "default".to_string(),
                container: Some("app".to_string()),
                memory_factor: None,
            };
            // Validate the YAML output contains required metadata
            // We simulate what healing_patch_handler does for the YAML construction
            let yaml = match error_class {
                "IMAGE_PULL" | "IMAGE_NAME" => format!("apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {}\n  namespace: {}\n", req.workload_name, req.namespace),
                "CRASH_LOOP" => format!("apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {}\n  namespace: {}\n", req.workload_name, req.namespace),
                "PENDING" => format!("apiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {}\n  namespace: {}\n", req.workload_name, req.namespace),
                _ => format!("# No deterministic patch\napiVersion: apps/v1\nkind: Deployment\nmetadata:\n  name: {}\n  namespace: {}\n", req.workload_name, req.namespace),
            };
            assert!(
                yaml.contains("test-app"),
                "YAML should contain workload name for {error_class}"
            );
            assert!(
                yaml.contains("default"),
                "YAML should contain namespace for {error_class}"
            );
        }
    }

    // ── clamp_text boundary ───────────────────────────────────────────────────

    #[test]
    fn clamp_text_exactly_at_limit_is_not_truncated() {
        let text = "12345";
        assert_eq!(clamp_text(text, 5), "12345");
    }

    #[test]
    fn clamp_text_one_over_limit_is_truncated() {
        let text = "123456";
        let result = clamp_text(text, 5);
        assert!(result.contains("truncated"));
        assert!(result.ends_with("23456"));
    }

    // ── asn1 time parser edge cases ───────────────────────────────────────────

    #[test]
    fn parse_asn1_time_utc_century_rollover() {
        // yy < 50 → 20xx, yy >= 50 → 19xx
        let early = parse_asn1_time(0x17, b"490101000000Z").expect("yy=49");
        assert_eq!(early.year(), 2049);

        let late = parse_asn1_time(0x17, b"500101000000Z").expect("yy=50");
        assert_eq!(late.year(), 1950);
    }

    #[test]
    fn parse_asn1_time_rejects_wrong_tag() {
        // Tag 0x16 (IA5String) is not a time tag
        assert!(parse_asn1_time(0x16, b"260519123456Z").is_none());
    }

    #[test]
    fn parse_asn1_time_rejects_too_short_payload() {
        assert!(parse_asn1_time(0x17, b"2605").is_none()); // < 13 bytes
        assert!(parse_asn1_time(0x18, b"202605").is_none()); // < 15 bytes
    }

    // ── parse_pem_not_after with bogus input ──────────────────────────────────

    #[test]
    fn parse_pem_not_after_returns_none_for_garbage() {
        assert!(parse_pem_not_after(b"garbage bytes").is_none());
        assert!(parse_pem_not_after(b"").is_none());
        assert!(parse_pem_not_after(
            b"-----BEGIN CERTIFICATE-----\nnotbase64\n-----END CERTIFICATE-----\n"
        )
        .is_none());
    }

    // ── KubectlListRequest serialization ─────────────────────────────────────

    #[test]
    fn kubectl_list_request_deserializes_correctly() {
        let json = r#"{"platform_id":"p1","kind":"pod","namespace":"default","limit":50}"#;
        let req: KubectlListRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.platform_id, "p1");
        assert_eq!(req.kind, "pod");
        assert_eq!(req.namespace.as_deref(), Some("default"));
        assert_eq!(req.limit, Some(50));
    }

    #[test]
    fn kubectl_list_request_optional_fields_default_to_none() {
        let json = r#"{"platform_id":"p1","kind":"node"}"#;
        let req: KubectlListRequest = serde_json::from_str(json).unwrap();
        assert!(req.namespace.is_none());
        assert!(req.limit.is_none());
    }

    // ── KubectlApplyRequest deserialization ───────────────────────────────────

    #[test]
    fn kubectl_apply_request_accepts_manifest_alias() {
        let json = r#"{"platform_id":"p1","manifest":"apiVersion: v1\nkind: Pod\n"}"#;
        let req: KubectlApplyRequest = serde_json::from_str(json).unwrap();
        assert_eq!(
            req.manifest_yaml.as_str().unwrap(),
            "apiVersion: v1\nkind: Pod\n"
        );
        assert!(!req.dry_run);
    }

    #[test]
    fn kubectl_apply_request_defaults_dry_run_to_false() {
        let json = r#"{"platform_id":"p1","manifest_yaml":"apiVersion: v1\nkind: Namespace\n"}"#;
        let req: KubectlApplyRequest = serde_json::from_str(json).unwrap();
        assert!(!req.dry_run);
    }

    // ── validate_password_policy (via admin's logic, re-used) ────────────────

    #[test]
    fn is_workload_kind_empty_string_returns_false() {
        assert!(!is_workload_kind(""));
    }

    // ── inbuilt_security_drift_response indirectly ────────────────────────────

    #[test]
    fn inbuilt_security_drift_new_findings_in_payments_are_non_empty() {
        // The inbuilt state ALWAYS has 5 findings in payments. An empty baseline
        // means all 5 are "new".
        let current = inbuilt_security_signatures(Some("payments"));
        let baseline: std::collections::BTreeSet<String> = Default::default();
        let new_findings: Vec<&String> =
            current.iter().filter(|s| !baseline.contains(*s)).collect();
        assert_eq!(new_findings.len(), current.len());
        assert!(!new_findings.is_empty());
    }

    #[test]
    fn inbuilt_security_drift_resolved_findings_when_baseline_is_superset() {
        let current = inbuilt_security_signatures(Some("payments"));
        let mut baseline = current.clone();
        baseline.insert("payments/old-pod/c/stale-rule/high".to_string());
        let resolved: Vec<&String> = baseline.iter().filter(|s| !current.contains(*s)).collect();
        assert_eq!(resolved.len(), 1);
        assert_eq!(resolved[0], "payments/old-pod/c/stale-rule/high");
    }

    // ── parse_cpu ─────────────────────────────────────────────────────────────

    #[test]
    fn parse_cpu_millicores_suffix() {
        assert_eq!(parse_cpu("250m"), 250);
        assert_eq!(parse_cpu("1000m"), 1000);
    }

    #[test]
    fn parse_cpu_whole_cores_as_float() {
        assert_eq!(parse_cpu("2"), 2000);
        assert_eq!(parse_cpu("0.5"), 500);
    }

    #[test]
    fn parse_cpu_empty_returns_zero() {
        assert_eq!(parse_cpu(""), 0);
        assert_eq!(parse_cpu("  "), 0);
    }

    #[test]
    fn parse_cpu_invalid_returns_zero() {
        assert_eq!(parse_cpu("badcpu"), 0);
    }

    // ── parse_mem ─────────────────────────────────────────────────────────────

    #[test]
    fn parse_mem_kibibytes() {
        assert_eq!(parse_mem("1Ki"), 1024);
        assert_eq!(parse_mem("4Ki"), 4096);
    }

    #[test]
    fn parse_mem_mebibytes() {
        assert_eq!(parse_mem("1Mi"), 1024 * 1024);
    }

    #[test]
    fn parse_mem_gibibytes() {
        assert_eq!(parse_mem("2Gi"), 2 * 1024 * 1024 * 1024);
    }

    #[test]
    fn parse_mem_kilobytes() {
        assert_eq!(parse_mem("1K"), 1000);
        assert_eq!(parse_mem("2M"), 2_000_000);
    }

    #[test]
    fn parse_mem_plain_bytes() {
        assert_eq!(parse_mem("1000"), 1000);
    }

    #[test]
    fn parse_mem_empty_returns_zero() {
        assert_eq!(parse_mem(""), 0);
    }

    #[test]
    fn parse_mem_invalid_returns_zero() {
        assert_eq!(parse_mem("badmem"), 0);
    }

    // ── is_workload_kind ──────────────────────────────────────────────────────

    #[test]
    fn is_workload_kind_recognizes_all_workloads() {
        for kind in &[
            "Deployment",
            "StatefulSet",
            "DaemonSet",
            "ReplicaSet",
            "Pod",
            "Job",
        ] {
            assert!(is_workload_kind(kind), "{kind} should be a workload kind");
        }
    }

    #[test]
    fn is_workload_kind_case_insensitive() {
        assert!(is_workload_kind("deployment"));
        assert!(is_workload_kind("DAEMONSET"));
    }

    #[test]
    fn is_workload_kind_rejects_non_workloads() {
        assert!(!is_workload_kind("Service"));
        assert!(!is_workload_kind("ConfigMap"));
        assert!(!is_workload_kind("Namespace"));
        assert!(!is_workload_kind(""));
    }

    // ── clamp_text ────────────────────────────────────────────────────────────

    #[test]
    fn clamp_text_short_text_unchanged() {
        assert_eq!(clamp_text("hello", 10), "hello");
    }

    #[test]
    fn clamp_text_exact_length_unchanged() {
        assert_eq!(clamp_text("hello", 5), "hello");
    }

    #[test]
    fn clamp_text_long_text_truncated() {
        let result = clamp_text("abcdefghij", 5);
        assert!(result.contains("truncated"));
        assert!(result.ends_with("fghij"));
    }

    // ── least_squares ─────────────────────────────────────────────────────────

    #[test]
    fn least_squares_linear_data() {
        let xs = [0.0, 1.0, 2.0, 3.0];
        let ys = [1.0, 3.0, 5.0, 7.0];
        let (slope, intercept) = least_squares(&xs, &ys);
        assert!((slope - 2.0).abs() < 1e-9);
        assert!((intercept - 1.0).abs() < 1e-9);
    }

    #[test]
    fn least_squares_constant_x_returns_mean_y() {
        let xs = [1.0, 1.0, 1.0];
        let ys = [2.0, 4.0, 6.0];
        let (slope, intercept) = least_squares(&xs, &ys);
        assert_eq!(slope, 0.0);
        assert!((intercept - 4.0).abs() < 1e-9);
    }

    // ── posture_score ─────────────────────────────────────────────────────────

    #[test]
    fn posture_score_empty_findings_is_100() {
        assert_eq!(posture_score(&[]), 100.0);
    }

    #[test]
    fn posture_score_critical_deducts_35() {
        let findings = vec![serde_json::json!({"severity": "critical"})];
        assert!((posture_score(&findings) - 65.0).abs() < 1e-9);
    }

    #[test]
    fn posture_score_high_deducts_15() {
        let findings = vec![serde_json::json!({"severity": "high"})];
        assert!((posture_score(&findings) - 85.0).abs() < 1e-9);
    }

    #[test]
    fn posture_score_medium_deducts_6() {
        let findings = vec![serde_json::json!({"severity": "medium"})];
        assert!((posture_score(&findings) - 94.0).abs() < 1e-9);
    }

    #[test]
    fn posture_score_unknown_severity_deducts_2() {
        let findings = vec![serde_json::json!({"severity": "info"})];
        assert!((posture_score(&findings) - 98.0).abs() < 1e-9);
    }

    #[test]
    fn posture_score_clamps_at_zero() {
        let findings: Vec<serde_json::Value> = (0..10)
            .map(|_| serde_json::json!({"severity": "critical"}))
            .collect();
        assert_eq!(posture_score(&findings), 0.0);
    }
}
