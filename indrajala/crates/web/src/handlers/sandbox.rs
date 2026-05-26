use std::path::PathBuf;
use std::sync::Arc;

use axum::{
    extract::State,
    http::{HeaderMap, StatusCode},
    Json,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tracing::instrument;

use crate::models::{require_role, AppState, UserRole};
use indrajala_sandbox::pipeline::{run_pipeline, PipelineRequest};

/// POST /api/v1/sandbox/pipeline
#[derive(Debug, Deserialize)]
pub struct SandboxPipelineBody {
    pub manifest_yaml: String,
    pub namespace: Option<String>,
    /// When true, promote to target cluster on validate success.
    pub auto_promote: Option<bool>,
    /// Base64-encoded kubeconfig for the target cluster.
    pub target_kubeconfig_b64: Option<String>,
    pub target_platform: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct SandboxPipelineResponse {
    pub ok: bool,
    pub result: Value,
}

#[instrument(skip_all)]
pub async fn sandbox_pipeline_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SandboxPipelineBody>,
) -> Result<Json<SandboxPipelineResponse>, (StatusCode, Json<Value>)> {
    let session = require_role(&state, &headers, UserRole::Admin).await?;

    if body.manifest_yaml.trim().is_empty() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({"ok":false,"error":"manifest_yaml is required"})),
        ));
    }

    let template = cluster_template_path();
    let req = PipelineRequest {
        manifest_yaml: body.manifest_yaml,
        namespace: body.namespace.unwrap_or_else(|| "default".into()),
        auto_promote: body.auto_promote.unwrap_or(false),
        target_kubeconfig_b64: body.target_kubeconfig_b64,
        target_platform: body.target_platform,
        cluster_template: template,
    };

    tracing::info!(
        user = %session.user_id,
        namespace = %req.namespace,
        auto_promote = req.auto_promote,
        "sandbox pipeline requested"
    );

    match run_pipeline(req).await {
        Ok(result) => {
            let ok = result.validate.passed && result.promote.as_ref().is_none_or(|p| p.promoted);
            Ok(Json(SandboxPipelineResponse {
                ok,
                result: serde_json::to_value(&result).unwrap_or(Value::Null),
            }))
        }
        Err(e) => Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"ok": false, "error": e.to_string()})),
        )),
    }
}

/// GET /api/v1/sandbox/health — verify kind and kubectl are available.
pub async fn sandbox_health_handler() -> Json<Value> {
    let kind_ok = tokio::process::Command::new("kind")
        .arg("version")
        .output()
        .await
        .map(|o| o.status.success())
        .unwrap_or(false);

    let kubectl_ok = tokio::process::Command::new("kubectl")
        .arg("version")
        .arg("--client")
        .output()
        .await
        .map(|o| o.status.success())
        .unwrap_or(false);

    Json(json!({
        "ok": kind_ok && kubectl_ok,
        "kind": kind_ok,
        "kubectl": kubectl_ok,
    }))
}

fn cluster_template_path() -> PathBuf {
    if let Ok(p) = std::env::var("SANDBOX_KIND_TEMPLATE") {
        return PathBuf::from(p);
    }
    // Walk up from the binary location to find deploy/sandbox/kind-cluster.yaml.
    let candidates = [
        PathBuf::from("deploy/sandbox/kind-cluster.yaml"),
        PathBuf::from("/etc/indrajala/sandbox/kind-cluster.yaml"),
    ];
    candidates
        .into_iter()
        .find(|p| p.exists())
        .unwrap_or_else(|| PathBuf::from("deploy/sandbox/kind-cluster.yaml"))
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unnecessary_literal_unwrap)]
    use super::*;

    // ── cluster_template_path ─────────────────────────────────────────────────

    #[test]
    fn cluster_template_path_uses_env_var_when_set() {
        std::env::set_var("SANDBOX_KIND_TEMPLATE", "/custom/kind-cluster.yaml");
        let path = cluster_template_path();
        assert_eq!(path, PathBuf::from("/custom/kind-cluster.yaml"));
        std::env::remove_var("SANDBOX_KIND_TEMPLATE");
    }

    #[test]
    fn cluster_template_path_falls_back_to_default_when_env_unset_and_no_file_exists() {
        // Ensure the env var is absent and neither candidate file is present in
        // the test CWD (they won't be in a CI environment).
        std::env::remove_var("SANDBOX_KIND_TEMPLATE");
        let path = cluster_template_path();
        // The fallback must be the first candidate path.
        assert_eq!(path, PathBuf::from("deploy/sandbox/kind-cluster.yaml"));
    }

    #[test]
    fn cluster_template_path_env_var_with_spaces_preserves_path() {
        std::env::set_var("SANDBOX_KIND_TEMPLATE", "/home/user/my cluster/kind.yaml");
        let path = cluster_template_path();
        assert_eq!(path, PathBuf::from("/home/user/my cluster/kind.yaml"));
        std::env::remove_var("SANDBOX_KIND_TEMPLATE");
    }

    // ── SandboxPipelineBody deserialization ───────────────────────────────────

    #[test]
    fn sandbox_pipeline_body_deserializes_minimal_json() {
        let json = r#"{"manifest_yaml": "apiVersion: v1\nkind: Pod"}"#;
        let body: SandboxPipelineBody = serde_json::from_str(json).expect("deserialize");
        assert_eq!(body.manifest_yaml, "apiVersion: v1\nkind: Pod");
        assert!(body.namespace.is_none());
        assert!(body.auto_promote.is_none());
        assert!(body.target_kubeconfig_b64.is_none());
        assert!(body.target_platform.is_none());
    }

    #[test]
    fn sandbox_pipeline_body_deserializes_full_json() {
        let json = r#"{
            "manifest_yaml": "apiVersion: v1\nkind: Pod",
            "namespace": "staging",
            "auto_promote": true,
            "target_kubeconfig_b64": "dGVzdA==",
            "target_platform": "prod-k8s"
        }"#;
        let body: SandboxPipelineBody = serde_json::from_str(json).expect("deserialize");
        assert_eq!(body.namespace.as_deref(), Some("staging"));
        assert_eq!(body.auto_promote, Some(true));
        assert_eq!(body.target_kubeconfig_b64.as_deref(), Some("dGVzdA=="));
        assert_eq!(body.target_platform.as_deref(), Some("prod-k8s"));
    }

    // ── SandboxPipelineResponse serialization ─────────────────────────────────

    #[test]
    fn sandbox_pipeline_response_serializes_ok_true() {
        let resp = SandboxPipelineResponse {
            ok: true,
            result: serde_json::json!({"validate": {"passed": true}}),
        };
        let json = serde_json::to_string(&resp).expect("serialize");
        assert!(json.contains("\"ok\":true"));
        assert!(json.contains("\"passed\":true"));
    }

    #[test]
    fn sandbox_pipeline_response_serializes_ok_false() {
        let resp = SandboxPipelineResponse {
            ok: false,
            result: serde_json::json!({"error": "validation failed"}),
        };
        let json = serde_json::to_string(&resp).expect("serialize");
        assert!(json.contains("\"ok\":false"));
        assert!(json.contains("validation failed"));
    }

    // ── namespace defaulting logic ────────────────────────────────────────────

    #[test]
    fn namespace_defaults_to_default_string() {
        let namespace: Option<String> = None;
        let resolved = namespace.unwrap_or_else(|| "default".into());
        assert_eq!(resolved, "default");
    }

    #[test]
    fn auto_promote_defaults_to_false() {
        let auto_promote: Option<bool> = None;
        assert!(!auto_promote.unwrap_or(false));
    }

    #[test]
    fn empty_manifest_yaml_is_detected() {
        assert!("   ".trim().is_empty());
        assert!(!"apiVersion: v1".trim().is_empty());
    }
}
