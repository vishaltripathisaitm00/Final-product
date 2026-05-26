// src/indrajala/kube/source.rs - Indrajala (c)

//! Shared Kubernetes HTTP API log collector.

use std::path::Path;

use async_trait::async_trait;
use k8s_openapi::api::core::v1::{ContainerState, Pod};
use kube::{
    api::{Api, ApiResource, DynamicObject, ListParams, LogParams, ResourceExt},
    config::{KubeConfigOptions, Kubeconfig},
    Client, Config,
};
use serde_json::Value;
use tracing::warn;

use crate::indrajala::{
    error::{IndrjalaError, IndrjalaResult},
    kube::{
        aks::AksLogSource, eks::EksLogSource, gke::GkeLogSource, k8s::KubernetesLogSource,
        openshift::OpenShiftLogSource,
    },
    models::KubePlatform,
};

const MAX_LOG_BYTES: usize = 64 * 1024;
const POD_LIMIT: u32 = 200;
const LOG_TAIL_LINES: i64 = 300;

const ANOMALY_KEYWORDS: [&str; 9] = [
    "ERROR",
    "WARN",
    "FATAL",
    "panic",
    "OOMKilled",
    "CrashLoopBackOff",
    "Evicted",
    "Failed",
    "killed",
];

/// Log source abstraction used by SEE phase ingestion.
#[async_trait]
pub trait LogSource: Send + Sync {
    /// Fetch bounded anomalous logs from a namespace.
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String>;

    /// Platform display name.
    fn platform_name(&self) -> &'static str;
}

/// Shared kube crate implementation used by all Kubernetes-family platforms.
pub struct KubeApiLogSource {
    platform: KubePlatform,
    client: Client,
}

impl KubeApiLogSource {
    /// Create a log source from the platform-specific kubeconfig environment variable.
    pub async fn new(platform: KubePlatform) -> IndrjalaResult<Self> {
        let config = load_config(platform).await?;
        let client = Client::try_from(config).map_err(|error| IndrjalaError::KubeError {
            platform: platform.display_name().to_string(),
            detail: error.to_string(),
        })?;
        Ok(Self { platform, client })
    }

    async fn fetch_pod_logs(&self, namespace: &str) -> IndrjalaResult<Vec<String>> {
        let pods: Api<Pod> = Api::namespaced(self.client.clone(), namespace);
        let list = pods
            .list(&ListParams::default().limit(POD_LIMIT))
            .await
            .map_err(|error| IndrjalaError::KubeError {
                platform: self.platform_name().to_string(),
                detail: error.to_string(),
            })?;

        let mut output = Vec::new();
        let mut bytes = 0_usize;

        for pod in list.items {
            if bytes >= MAX_LOG_BYTES {
                break;
            }

            let pod_name = pod.name_any();
            let phase = pod
                .status
                .as_ref()
                .and_then(|status| status.phase.as_deref())
                .unwrap_or("Unknown");
            let restart_count: i32 = pod
                .status
                .as_ref()
                .and_then(|status| status.container_statuses.as_deref())
                .unwrap_or(&[])
                .iter()
                .map(|status| status.restart_count)
                .sum();
            let anomalous_pod = phase != "Running" || restart_count > 0;

            if !anomalous_pod {
                continue;
            }

            let mut pod_emitted = false;
            for reason in container_state_reasons(&pod) {
                if bytes >= MAX_LOG_BYTES {
                    break;
                }
                let line = format!(
                    "[platform={} namespace={} pod={}] WARN pod phase={} restart_count={} state_reason={}",
                    self.platform_name(),
                    namespace,
                    pod_name,
                    phase,
                    restart_count,
                    reason
                );
                bytes = bytes.saturating_add(line.len());
                output.push(line);
                pod_emitted = true;
            }

            let containers: Vec<String> = pod
                .spec
                .as_ref()
                .map(|spec| {
                    spec.containers
                        .iter()
                        .map(|container| container.name.clone())
                        .collect()
                })
                .unwrap_or_default();

            if containers.is_empty() {
                let line = format!(
                    "[platform={} namespace={} pod={}] WARN pod phase={} restart_count={}",
                    self.platform_name(),
                    namespace,
                    pod_name,
                    phase,
                    restart_count
                );
                bytes = bytes.saturating_add(line.len());
                output.push(line);
                continue;
            }

            for container in containers {
                if bytes >= MAX_LOG_BYTES {
                    break;
                }
                let params = LogParams {
                    container: Some(container.clone()),
                    tail_lines: Some(LOG_TAIL_LINES),
                    timestamps: false,
                    ..LogParams::default()
                };
                match pods.logs(&pod_name, &params).await {
                    Ok(logs) => {
                        for line in logs.lines().filter(|line| anomalous_line(line)) {
                            if bytes >= MAX_LOG_BYTES {
                                break;
                            }
                            let formatted = format!(
                                "[platform={} namespace={} pod={} container={}] {}",
                                self.platform_name(),
                                namespace,
                                pod_name,
                                container,
                                line.trim()
                            );
                            bytes = bytes.saturating_add(formatted.len());
                            output.push(formatted);
                            pod_emitted = true;
                        }
                    }
                    Err(error) => {
                        warn!(
                            platform = self.platform_name(),
                            namespace,
                            pod = pod_name,
                            container,
                            %error,
                            "failed to fetch pod logs"
                        );
                        let line = format!(
                            "[platform={} namespace={} pod={} container={}] WARN log fetch failed: {}",
                            self.platform_name(),
                            namespace,
                            pod_name,
                            container,
                            error
                        );
                        bytes = bytes.saturating_add(line.len());
                        output.push(line);
                        pod_emitted = true;
                    }
                }
            }

            if !pod_emitted && anomalous_pod {
                let line = format!(
                    "[platform={} namespace={} pod={}] WARN pod phase={} restart_count={}",
                    self.platform_name(),
                    namespace,
                    pod_name,
                    phase,
                    restart_count
                );
                bytes = bytes.saturating_add(line.len());
                output.push(line);
            }
        }

        Ok(output)
    }

    async fn fetch_prometheus_rules(&self, namespace: &str) -> Vec<String> {
        if self.platform != KubePlatform::Openshift {
            return Vec::new();
        }

        let ar = ApiResource {
            group: "monitoring.coreos.com".to_string(),
            version: "v1".to_string(),
            api_version: "monitoring.coreos.com/v1".to_string(),
            kind: "PrometheusRule".to_string(),
            plural: "prometheusrules".to_string(),
        };
        let api: Api<DynamicObject> = Api::all_with(self.client.clone(), &ar);
        let Ok(list) = api.list(&ListParams::default().limit(200)).await else {
            return Vec::new();
        };

        let mut lines = Vec::new();
        for object in list.items {
            let rule_namespace = object.namespace().unwrap_or_else(|| namespace.to_string());
            let name = object.name_any();
            for rule in extract_alert_rules(&object.data) {
                lines.push(format!(
                    "[platform=OpenShift namespace={} prometheusrule={}] WARN alert_rule={} severity={} expr={}",
                    rule_namespace, name, rule.name, rule.severity, rule.expr
                ));
            }
        }
        lines
    }
}

#[async_trait]
impl LogSource for KubeApiLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        let mut lines = self.fetch_pod_logs(namespace).await?;
        lines.extend(self.fetch_prometheus_rules(namespace).await);
        Ok(lines.join("\n"))
    }

    fn platform_name(&self) -> &'static str {
        self.platform.display_name()
    }
}

/// Build a concrete log source for a selected platform.
pub async fn source_for_platform(platform: KubePlatform) -> IndrjalaResult<Box<dyn LogSource>> {
    match platform {
        KubePlatform::Gke => Ok(Box::new(GkeLogSource::new().await?)),
        KubePlatform::Eks => Ok(Box::new(EksLogSource::new().await?)),
        KubePlatform::Aks => Ok(Box::new(AksLogSource::new().await?)),
        KubePlatform::Kubernetes => Ok(Box::new(KubernetesLogSource::new().await?)),
        KubePlatform::Openshift => Ok(Box::new(OpenShiftLogSource::new().await?)),
    }
}

async fn load_config(platform: KubePlatform) -> IndrjalaResult<Config> {
    if let Ok(path) = std::env::var(platform.kubeconfig_env()) {
        let trimmed = path.trim();
        if !trimmed.is_empty() {
            let kubeconfig = Kubeconfig::read_from(Path::new(trimmed)).map_err(|error| {
                IndrjalaError::KubeError {
                    platform: platform.display_name().to_string(),
                    detail: format!(
                        "failed to read {}={trimmed}: {error}",
                        platform.kubeconfig_env()
                    ),
                }
            })?;
            return Config::from_custom_kubeconfig(kubeconfig, &KubeConfigOptions::default())
                .await
                .map_err(|error| IndrjalaError::KubeError {
                    platform: platform.display_name().to_string(),
                    detail: error.to_string(),
                });
        }
    }

    Config::infer()
        .await
        .map_err(|error| IndrjalaError::KubeError {
            platform: platform.display_name().to_string(),
            detail: error.to_string(),
        })
}

fn anomalous_line(line: &str) -> bool {
    let lower = line.to_ascii_lowercase();
    ANOMALY_KEYWORDS
        .iter()
        .any(|keyword| lower.contains(&keyword.to_ascii_lowercase()))
}

fn container_state_reasons(pod: &Pod) -> Vec<String> {
    pod.status
        .as_ref()
        .and_then(|status| status.container_statuses.as_deref())
        .unwrap_or(&[])
        .iter()
        .flat_map(|status| {
            let mut reasons = Vec::new();
            if let Some(reason) = status.state.as_ref().and_then(container_state_reason) {
                reasons.push(format!("{} current={}", status.name, reason));
            }
            if let Some(reason) = status.last_state.as_ref().and_then(container_state_reason) {
                reasons.push(format!("{} previous={}", status.name, reason));
            }
            reasons
        })
        .collect()
}

fn container_state_reason(state: &ContainerState) -> Option<String> {
    if let Some(waiting) = &state.waiting {
        return waiting
            .reason
            .as_ref()
            .or(waiting.message.as_ref())
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
    }
    if let Some(terminated) = &state.terminated {
        return terminated
            .reason
            .as_ref()
            .or(terminated.message.as_ref())
            .map(|value| value.trim().to_string())
            .filter(|value| !value.is_empty());
    }
    None
}

#[derive(Debug)]
struct AlertRule {
    name: String,
    severity: String,
    expr: String,
}

fn extract_alert_rules(data: &Value) -> Vec<AlertRule> {
    let Some(groups) = data
        .get("spec")
        .and_then(|spec| spec.get("groups"))
        .and_then(Value::as_array)
    else {
        return Vec::new();
    };

    let mut rules = Vec::new();
    for group in groups {
        let Some(group_rules) = group.get("rules").and_then(Value::as_array) else {
            continue;
        };
        for rule in group_rules {
            let Some(name) = rule.get("alert").and_then(Value::as_str) else {
                continue;
            };
            let severity = rule
                .get("labels")
                .and_then(|labels| labels.get("severity"))
                .and_then(Value::as_str)
                .unwrap_or("unknown");
            let expr = rule
                .get("expr")
                .and_then(Value::as_str)
                .unwrap_or("expr unavailable");
            rules.push(AlertRule {
                name: name.to_string(),
                severity: severity.to_string(),
                expr: expr.to_string(),
            });
        }
    }
    rules
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn anomalous_line_detects_keywords() {
        assert!(anomalous_line("ERROR: connection refused"));
        assert!(anomalous_line("WARN something Failed"));
        assert!(anomalous_line("pod is OOMKilled now"));
        assert!(anomalous_line("container in CrashLoopBackOff"));
        assert!(anomalous_line("pod was Evicted"));
        assert!(anomalous_line("process killed by signal"));
        assert!(anomalous_line("FATAL error encountered"));
        assert!(anomalous_line("container panic: index out of range"));
    }

    #[test]
    fn anomalous_line_case_insensitive() {
        assert!(anomalous_line("error: something bad"));
        assert!(anomalous_line("warn: low memory"));
    }

    #[test]
    fn anomalous_line_ignores_normal_logs() {
        assert!(!anomalous_line("INFO server started on :8080"));
        assert!(!anomalous_line("DEBUG health check passed"));
        assert!(!anomalous_line("request processed in 12ms"));
    }

    #[test]
    fn extract_alert_rules_empty_on_missing_spec() {
        let data = json!({});
        let rules = extract_alert_rules(&data);
        assert!(rules.is_empty());
    }

    #[test]
    fn extract_alert_rules_empty_on_missing_groups() {
        let data = json!({"spec": {}});
        let rules = extract_alert_rules(&data);
        assert!(rules.is_empty());
    }

    #[test]
    fn extract_alert_rules_skips_rules_without_alert_field() {
        let data = json!({
            "spec": {
                "groups": [{
                    "rules": [{"expr": "up == 0"}]
                }]
            }
        });
        let rules = extract_alert_rules(&data);
        assert!(rules.is_empty());
    }

    #[test]
    fn extract_alert_rules_parses_full_rule() {
        let data = json!({
            "spec": {
                "groups": [{
                    "rules": [{
                        "alert": "HighCPU",
                        "expr": "cpu_usage > 0.9",
                        "labels": {"severity": "critical"}
                    }]
                }]
            }
        });
        let rules = extract_alert_rules(&data);
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].name, "HighCPU");
        assert_eq!(rules[0].severity, "critical");
        assert_eq!(rules[0].expr, "cpu_usage > 0.9");
    }

    #[test]
    fn extract_alert_rules_defaults_when_labels_missing() {
        let data = json!({
            "spec": {
                "groups": [{
                    "rules": [{
                        "alert": "SomeAlert",
                        "expr": "some_metric > 0"
                    }]
                }]
            }
        });
        let rules = extract_alert_rules(&data);
        assert_eq!(rules.len(), 1);
        assert_eq!(rules[0].severity, "unknown");
        assert_eq!(rules[0].expr, "some_metric > 0");
    }

    #[test]
    fn extract_alert_rules_skips_group_without_rules() {
        let data = json!({
            "spec": {
                "groups": [{"name": "empty-group"}]
            }
        });
        let rules = extract_alert_rules(&data);
        assert!(rules.is_empty());
    }

    #[test]
    fn extract_alert_rules_multiple_rules() {
        let data = json!({
            "spec": {
                "groups": [{
                    "rules": [
                        {"alert": "Alert1", "expr": "a > 1", "labels": {"severity": "warning"}},
                        {"alert": "Alert2", "expr": "b > 2"}
                    ]
                }]
            }
        });
        let rules = extract_alert_rules(&data);
        assert_eq!(rules.len(), 2);
        assert_eq!(rules[0].name, "Alert1");
        assert_eq!(rules[1].name, "Alert2");
        assert_eq!(rules[1].severity, "unknown");
    }

    #[test]
    fn container_state_reason_returns_none_for_empty_state() {
        use k8s_openapi::api::core::v1::ContainerState;
        let state = ContainerState {
            running: None,
            terminated: None,
            waiting: None,
        };
        assert!(container_state_reason(&state).is_none());
    }
}
