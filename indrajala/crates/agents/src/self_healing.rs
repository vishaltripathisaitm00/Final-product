//! Phase 5 self-healing and self-building control plane.
//!
//! This module keeps the safety-critical decisions in Rust: health thresholds,
//! deterministic repair planning, dashboard JSON patch validation, and
//! cryptographic human sign-off for engine self-modification.

use std::{collections::BTreeSet, path::PathBuf, time::Duration};

use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use chrono::{DateTime, Utc};
use ed25519_dalek::{Signature, Verifier, VerifyingKey};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::{process::Command, time::Instant};

const DEFAULT_BRAINCORE_URL: &str = "http://127.0.0.1:8081";
const DEFAULT_VECTOR_DB_PATH: &str = "/chromadb";
const DEFAULT_MEMORY_WARNING_MB: f64 = 2048.0;
const DEFAULT_MEMORY_CRITICAL_MB: f64 = 4096.0;
const DEFAULT_DISK_WARNING_PERCENT: f64 = 82.0;
const DEFAULT_DISK_CRITICAL_PERCENT: f64 = 92.0;
const DEFAULT_LATENCY_WARNING_MS: u64 = 1500;
const DEFAULT_LATENCY_CRITICAL_MS: u64 = 5000;
const DEFAULT_FAILURE_WARNING_PERCENT: f64 = 8.0;
const DEFAULT_FAILURE_CRITICAL_PERCENT: f64 = 20.0;
const MAX_PATCH_NODES: usize = 512;
const MAX_PATCH_STRING_CHARS: usize = 16_384;

#[derive(Debug, thiserror::Error)]
pub enum SelfHealingError {
    #[error("invalid self-healing request: {0}")]
    InvalidRequest(String),
    #[error("health probe failed: {0}")]
    Probe(String),
    #[error("dashboard patch rejected: {0}")]
    PatchRejected(String),
}

pub type SelfHealingResult<T> = Result<T, SelfHealingError>;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum HealthStatus {
    Healthy,
    Degraded,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HealthMetric {
    pub name: String,
    pub value: f64,
    pub unit: String,
    pub status: HealthStatus,
    pub warning_threshold: f64,
    pub critical_threshold: f64,
    pub evidence: String,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RepairActionKind {
    Noop,
    RestartPythonSidecar,
    SwitchLlmProvider,
    CompactVectorMemory,
    FreeVectorDisk,
    RequireHumanApproval,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RepairAction {
    pub action_id: String,
    pub kind: RepairActionKind,
    pub summary: String,
    pub reason: String,
    pub requires_approval: bool,
    pub command_preview: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfHealthRequest {
    #[serde(default)]
    pub braincore_url: Option<String>,
    #[serde(default)]
    pub vector_db_path: Option<String>,
    #[serde(default)]
    pub recent_llm_calls: u64,
    #[serde(default)]
    pub recent_llm_failures: u64,
    #[serde(default = "default_memory_warning_mb")]
    pub memory_warning_mb: f64,
    #[serde(default = "default_memory_critical_mb")]
    pub memory_critical_mb: f64,
    #[serde(default = "default_disk_warning_percent")]
    pub disk_warning_percent: f64,
    #[serde(default = "default_disk_critical_percent")]
    pub disk_critical_percent: f64,
    #[serde(default = "default_latency_warning_ms")]
    pub sidecar_latency_warning_ms: u64,
    #[serde(default = "default_latency_critical_ms")]
    pub sidecar_latency_critical_ms: u64,
}

impl Default for SelfHealthRequest {
    fn default() -> Self {
        Self {
            braincore_url: None,
            vector_db_path: None,
            recent_llm_calls: 0,
            recent_llm_failures: 0,
            memory_warning_mb: default_memory_warning_mb(),
            memory_critical_mb: default_memory_critical_mb(),
            disk_warning_percent: default_disk_warning_percent(),
            disk_critical_percent: default_disk_critical_percent(),
            sidecar_latency_warning_ms: default_latency_warning_ms(),
            sidecar_latency_critical_ms: default_latency_critical_ms(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SelfHealthReport {
    pub status: HealthStatus,
    pub metrics: Vec<HealthMetric>,
    pub repair_plan: Vec<RepairAction>,
    pub sampled_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardPatchRequest {
    pub current_config: Value,
    pub merge_patch: Value,
    #[serde(default)]
    pub approved: bool,
    #[serde(default)]
    pub approver: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DashboardPatchReview {
    pub accepted: bool,
    pub requires_preview: bool,
    pub requires_approval: bool,
    pub config_hash: String,
    pub patched_config: Option<Value>,
    pub findings: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProposedFileChange {
    pub path: String,
    pub action: String,
    pub content: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CryptoSignoff {
    pub signer: String,
    pub public_key_b64: String,
    pub signature_b64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineModificationRequest {
    pub title: String,
    pub summary: String,
    pub files: Vec<ProposedFileChange>,
    #[serde(default)]
    pub approved: bool,
    #[serde(default)]
    pub signoff: Option<CryptoSignoff>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineModificationReview {
    pub accepted: bool,
    pub blocked: bool,
    pub requires_human_signature: bool,
    pub payload_hash: String,
    pub findings: Vec<String>,
}

#[derive(Clone)]
pub struct SelfHealingEngine {
    http: Client,
    timeout: Duration,
    internal_token: Option<String>,
}

impl Default for SelfHealingEngine {
    fn default() -> Self {
        Self::new()
    }
}

impl SelfHealingEngine {
    pub fn new() -> Self {
        Self {
            http: Client::new(),
            timeout: Duration::from_secs(8),
            internal_token: std::env::var("BRAINCORE_INTERNAL_TOKEN")
                .ok()
                .filter(|value| !value.trim().is_empty()),
        }
    }

    pub async fn run_health_check(
        &self,
        request: SelfHealthRequest,
    ) -> SelfHealingResult<SelfHealthReport> {
        validate_thresholds(&request)?;
        let mut metrics = Vec::new();

        metrics.push(sample_process_memory(
            request.memory_warning_mb,
            request.memory_critical_mb,
        )?);

        let disk_path = request
            .vector_db_path
            .clone()
            .unwrap_or_else(|| DEFAULT_VECTOR_DB_PATH.to_string());
        if let Some(metric) = sample_disk_usage(
            &disk_path,
            request.disk_warning_percent,
            request.disk_critical_percent,
        )
        .await?
        {
            metrics.push(metric);
        }

        metrics.push(
            self.sample_sidecar_latency(
                request
                    .braincore_url
                    .clone()
                    .unwrap_or_else(|| DEFAULT_BRAINCORE_URL.to_string()),
                request.sidecar_latency_warning_ms,
                request.sidecar_latency_critical_ms,
            )
            .await,
        );

        metrics.push(sample_failure_rate(
            request.recent_llm_calls,
            request.recent_llm_failures,
        ));

        let status = metrics
            .iter()
            .map(|metric| metric.status)
            .max()
            .unwrap_or(HealthStatus::Healthy);
        let repair_plan = plan_repairs(&metrics);

        Ok(SelfHealthReport {
            status,
            metrics,
            repair_plan,
            sampled_at: Utc::now(),
        })
    }

    pub fn review_dashboard_patch(
        &self,
        request: DashboardPatchRequest,
    ) -> SelfHealingResult<DashboardPatchReview> {
        validate_json_patch_shape(&request.merge_patch)?;
        let mut findings = scan_forbidden_dashboard_content(&request.merge_patch);
        let mut patched = request.current_config.clone();
        apply_merge_patch(&mut patched, &request.merge_patch);
        let hash = stable_hash_json(&patched);

        let unsafe_patch = !findings.is_empty();
        if !request.approved {
            findings.push("Headless-browser preview and operator approval are required before the dashboard config can be committed.".to_string());
        }
        if let Some(approver) = request
            .approver
            .as_ref()
            .filter(|value| !value.trim().is_empty())
        {
            findings.push(format!("approval_recorded_by={approver}"));
        }

        Ok(DashboardPatchReview {
            accepted: request.approved && !unsafe_patch,
            requires_preview: true,
            requires_approval: !request.approved || unsafe_patch,
            config_hash: hash,
            patched_config: if unsafe_patch { None } else { Some(patched) },
            findings,
        })
    }

    pub fn review_engine_modification(
        &self,
        request: EngineModificationRequest,
    ) -> EngineModificationReview {
        let mut findings = validate_file_changes(&request.files);
        let payload_hash = engine_modification_payload_hash(&request);
        let signature_ok = request
            .signoff
            .as_ref()
            .map(|signoff| verify_ed25519_signoff(&payload_hash, signoff))
            .unwrap_or(false);

        if !request.approved {
            findings.push("Human approval flag is missing.".to_string());
        }
        if !signature_ok {
            findings.push(
                "Valid Ed25519/YubiKey-style sign-off over the payload hash is required."
                    .to_string(),
            );
        }

        let blocked = !findings.is_empty();
        EngineModificationReview {
            accepted: !blocked,
            blocked,
            requires_human_signature: !signature_ok,
            payload_hash,
            findings,
        }
    }

    async fn sample_sidecar_latency(
        &self,
        braincore_url: String,
        warning_ms: u64,
        critical_ms: u64,
    ) -> HealthMetric {
        let url = format!("{}/api/v1/health", braincore_url.trim_end_matches('/'));
        let started = Instant::now();
        let mut builder = self.http.get(url).timeout(self.timeout);
        if let Some(token) = &self.internal_token {
            builder = builder.header("X-Internal-Token", token);
        }
        match builder.send().await {
            Ok(response) if response.status().is_success() => {
                let elapsed = started.elapsed().as_millis() as f64;
                HealthMetric {
                    name: "python_sidecar_latency".to_string(),
                    value: elapsed,
                    unit: "ms".to_string(),
                    status: classify(elapsed, warning_ms as f64, critical_ms as f64),
                    warning_threshold: warning_ms as f64,
                    critical_threshold: critical_ms as f64,
                    evidence: "BrainCore /api/v1/health responded".to_string(),
                }
            }
            Ok(response) => HealthMetric {
                name: "python_sidecar_latency".to_string(),
                value: critical_ms as f64,
                unit: "ms".to_string(),
                status: HealthStatus::Critical,
                warning_threshold: warning_ms as f64,
                critical_threshold: critical_ms as f64,
                evidence: format!("BrainCore health returned HTTP {}", response.status()),
            },
            Err(error) => HealthMetric {
                name: "python_sidecar_latency".to_string(),
                value: critical_ms as f64,
                unit: "ms".to_string(),
                status: HealthStatus::Critical,
                warning_threshold: warning_ms as f64,
                critical_threshold: critical_ms as f64,
                evidence: format!("BrainCore health probe failed: {error}"),
            },
        }
    }
}

fn validate_thresholds(request: &SelfHealthRequest) -> SelfHealingResult<()> {
    let valid = request.memory_warning_mb > 0.0
        && request.memory_warning_mb <= request.memory_critical_mb
        && request.disk_warning_percent > 0.0
        && request.disk_warning_percent <= request.disk_critical_percent
        && request.sidecar_latency_warning_ms <= request.sidecar_latency_critical_ms;
    if valid {
        Ok(())
    } else {
        Err(SelfHealingError::InvalidRequest(
            "warning thresholds must be positive and less than critical thresholds".to_string(),
        ))
    }
}

fn sample_process_memory(warning: f64, critical: f64) -> SelfHealingResult<HealthMetric> {
    let status = std::fs::read_to_string("/proc/self/status")
        .map_err(|error| SelfHealingError::Probe(error.to_string()))?;
    let rss_kb = status
        .lines()
        .find_map(|line| line.strip_prefix("VmRSS:"))
        .and_then(|line| line.split_whitespace().next())
        .and_then(|value| value.parse::<f64>().ok())
        .unwrap_or(0.0);
    let mb = rss_kb / 1024.0;
    Ok(HealthMetric {
        name: "rust_process_memory".to_string(),
        value: mb,
        unit: "MiB".to_string(),
        status: classify(mb, warning, critical),
        warning_threshold: warning,
        critical_threshold: critical,
        evidence: "/proc/self/status VmRSS".to_string(),
    })
}

async fn sample_disk_usage(
    path: &str,
    warning: f64,
    critical: f64,
) -> SelfHealingResult<Option<HealthMetric>> {
    let path = PathBuf::from(path);
    if !path.exists() {
        return Ok(None);
    }
    let output = Command::new("df")
        .arg("-Pk")
        .arg(&path)
        .output()
        .await
        .map_err(|error| SelfHealingError::Probe(error.to_string()))?;
    if !output.status.success() {
        return Err(SelfHealingError::Probe(
            String::from_utf8_lossy(&output.stderr).to_string(),
        ));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    let used_percent = stdout
        .lines()
        .nth(1)
        .and_then(|line| line.split_whitespace().nth(4))
        .and_then(|value| value.trim_end_matches('%').parse::<f64>().ok())
        .unwrap_or(0.0);
    Ok(Some(HealthMetric {
        name: "vector_db_disk_usage".to_string(),
        value: used_percent,
        unit: "%".to_string(),
        status: classify(used_percent, warning, critical),
        warning_threshold: warning,
        critical_threshold: critical,
        evidence: format!("df -Pk {}", path.display()),
    }))
}

fn sample_failure_rate(calls: u64, failures: u64) -> HealthMetric {
    let rate = if calls == 0 {
        0.0
    } else {
        (failures.min(calls) as f64 / calls as f64) * 100.0
    };
    HealthMetric {
        name: "llm_failure_rate".to_string(),
        value: rate,
        unit: "%".to_string(),
        status: classify(
            rate,
            DEFAULT_FAILURE_WARNING_PERCENT,
            DEFAULT_FAILURE_CRITICAL_PERCENT,
        ),
        warning_threshold: DEFAULT_FAILURE_WARNING_PERCENT,
        critical_threshold: DEFAULT_FAILURE_CRITICAL_PERCENT,
        evidence: format!("{failures}/{calls} recent LLM calls failed"),
    }
}

fn classify(value: f64, warning: f64, critical: f64) -> HealthStatus {
    if value >= critical {
        HealthStatus::Critical
    } else if value >= warning {
        HealthStatus::Degraded
    } else {
        HealthStatus::Healthy
    }
}

fn plan_repairs(metrics: &[HealthMetric]) -> Vec<RepairAction> {
    let mut actions = Vec::new();
    for metric in metrics {
        match (metric.name.as_str(), metric.status) {
            ("python_sidecar_latency", HealthStatus::Critical) => actions.push(repair_action(
                RepairActionKind::RestartPythonSidecar,
                "Restart the Python sidecar after approval",
                &metric.evidence,
                true,
                Some(vec![
                    "systemctl".into(),
                    "restart".into(),
                    "braincore".into(),
                ]),
            )),
            ("python_sidecar_latency", HealthStatus::Degraded) => actions.push(repair_action(
                RepairActionKind::SwitchLlmProvider,
                "Switch to the next configured LLM provider for future calls",
                &metric.evidence,
                false,
                None,
            )),
            ("vector_db_disk_usage", HealthStatus::Critical) => actions.push(repair_action(
                RepairActionKind::FreeVectorDisk,
                "Pause writes and compact or archive vector database files after approval",
                &metric.evidence,
                true,
                None,
            )),
            ("vector_db_disk_usage", HealthStatus::Degraded) => actions.push(repair_action(
                RepairActionKind::CompactVectorMemory,
                "Schedule vector-memory compaction",
                &metric.evidence,
                false,
                None,
            )),
            ("llm_failure_rate", HealthStatus::Degraded | HealthStatus::Critical) => {
                actions.push(repair_action(
                    RepairActionKind::SwitchLlmProvider,
                    "Move requests to the next provider in the fallback chain",
                    &metric.evidence,
                    false,
                    None,
                ))
            }
            ("rust_process_memory", HealthStatus::Critical) => actions.push(repair_action(
                RepairActionKind::RequireHumanApproval,
                "Capture heap diagnostics and restart only after operator approval",
                &metric.evidence,
                true,
                None,
            )),
            _ => {}
        }
    }
    if actions.is_empty() {
        actions.push(repair_action(
            RepairActionKind::Noop,
            "No repair action needed",
            "All sampled metrics are below warning thresholds.",
            false,
            None,
        ));
    }
    actions
}

fn repair_action(
    kind: RepairActionKind,
    summary: &str,
    reason: &str,
    requires_approval: bool,
    command_preview: Option<Vec<String>>,
) -> RepairAction {
    RepairAction {
        action_id: uuid::Uuid::new_v4().to_string(),
        kind,
        summary: summary.to_string(),
        reason: reason.to_string(),
        requires_approval,
        command_preview,
    }
}

fn apply_merge_patch(target: &mut Value, patch: &Value) {
    match (target, patch) {
        (Value::Object(target_map), Value::Object(patch_map)) => {
            for (key, value) in patch_map {
                if value.is_null() {
                    target_map.remove(key);
                } else {
                    apply_merge_patch(target_map.entry(key).or_insert(Value::Null), value);
                }
            }
        }
        (target, patch) => *target = patch.clone(),
    }
}

fn validate_json_patch_shape(patch: &Value) -> SelfHealingResult<()> {
    let mut stack = vec![patch];
    let mut nodes = 0usize;
    while let Some(value) = stack.pop() {
        nodes += 1;
        if nodes > MAX_PATCH_NODES {
            return Err(SelfHealingError::PatchRejected(
                "dashboard patch is too large".to_string(),
            ));
        }
        match value {
            Value::String(text) if text.chars().count() > MAX_PATCH_STRING_CHARS => {
                return Err(SelfHealingError::PatchRejected(
                    "dashboard patch contains an oversized string".to_string(),
                ));
            }
            Value::Array(items) => stack.extend(items),
            Value::Object(map) => stack.extend(map.values()),
            _ => {}
        }
    }
    Ok(())
}

fn scan_forbidden_dashboard_content(value: &Value) -> Vec<String> {
    let mut findings = BTreeSet::new();
    scan_value(value, "$", &mut findings);
    findings.into_iter().collect()
}

fn scan_value(value: &Value, path: &str, findings: &mut BTreeSet<String>) {
    match value {
        Value::Object(map) => {
            for (key, child) in map {
                let lower = key.to_ascii_lowercase();
                if matches!(
                    lower.as_str(),
                    "script" | "scripts" | "secret" | "secrets" | "dangerouslysetinnerhtml"
                ) {
                    findings.insert(format!("Forbidden dashboard config key at {path}.{key}"));
                }
                scan_value(child, &format!("{path}.{key}"), findings);
            }
        }
        Value::Array(items) => {
            for (index, child) in items.iter().enumerate() {
                scan_value(child, &format!("{path}[{index}]"), findings);
            }
        }
        Value::String(text) => {
            let lower = text.to_ascii_lowercase();
            if lower.contains("<script") || lower.contains("javascript:") || lower.contains("eval(")
            {
                findings.insert(format!("Forbidden executable content at {path}"));
            }
        }
        _ => {}
    }
}

fn stable_hash_json(value: &Value) -> String {
    blake3::hash(json_deterministic(value).as_bytes())
        .to_hex()
        .to_string()
}

fn json_deterministic(value: &Value) -> String {
    serde_json::to_string(value).unwrap_or_else(|_| "null".to_string())
}

fn validate_file_changes(files: &[ProposedFileChange]) -> Vec<String> {
    let mut findings = Vec::new();
    if files.is_empty() {
        findings.push("At least one proposed file change is required.".to_string());
    }
    for file in files {
        if file.path.trim().is_empty() || file.path.contains("..") || file.path.starts_with('/') {
            findings.push(format!("Unsafe file path `{}`.", file.path));
        }
        let action = file.action.to_ascii_lowercase();
        if !matches!(action.as_str(), "add" | "modify" | "delete") {
            findings.push(format!("Unsupported file action `{}`.", file.action));
        }
        let lower = file.content.to_ascii_lowercase();
        if lower.contains("api_key") || lower.contains("password") || lower.contains("private key")
        {
            findings.push(format!(
                "Potential secret material detected in proposed change `{}`.",
                file.path
            ));
        }
    }
    findings
}

fn engine_modification_payload_hash(request: &EngineModificationRequest) -> String {
    let mut files = request.files.clone();
    files.sort_by(|left, right| {
        left.path
            .cmp(&right.path)
            .then(left.action.cmp(&right.action))
    });
    let payload = json!({
        "title": request.title,
        "summary": request.summary,
        "files": files,
    });
    stable_hash_json(&payload)
}

fn verify_ed25519_signoff(payload_hash: &str, signoff: &CryptoSignoff) -> bool {
    let Ok(public_key_bytes) = B64.decode(signoff.public_key_b64.trim()) else {
        return false;
    };
    let Ok(signature_bytes) = B64.decode(signoff.signature_b64.trim()) else {
        return false;
    };
    let Ok(public_key_array) = <[u8; 32]>::try_from(public_key_bytes.as_slice()) else {
        return false;
    };
    let Ok(signature_array) = <[u8; 64]>::try_from(signature_bytes.as_slice()) else {
        return false;
    };
    let Ok(verifying_key) = VerifyingKey::from_bytes(&public_key_array) else {
        return false;
    };
    let signature = Signature::from_bytes(&signature_array);
    verifying_key
        .verify(payload_hash.as_bytes(), &signature)
        .is_ok()
}

fn default_memory_warning_mb() -> f64 {
    DEFAULT_MEMORY_WARNING_MB
}

fn default_memory_critical_mb() -> f64 {
    DEFAULT_MEMORY_CRITICAL_MB
}

fn default_disk_warning_percent() -> f64 {
    DEFAULT_DISK_WARNING_PERCENT
}

fn default_disk_critical_percent() -> f64 {
    DEFAULT_DISK_CRITICAL_PERCENT
}

fn default_latency_warning_ms() -> u64 {
    DEFAULT_LATENCY_WARNING_MS
}

fn default_latency_critical_ms() -> u64 {
    DEFAULT_LATENCY_CRITICAL_MS
}

// ==========================================
// Phase 6: High-Fidelity SRE Anomaly Remediation Planner
// ==========================================

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum K8sAnomalyType {
    CrashLoopBackOff,
    OomKilled,
    ImagePullBackOff,
    NodeNotReady,
    OperatorDegraded,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SreAnomaly {
    pub anomaly_id: String,
    pub anomaly_type: K8sAnomalyType,
    pub namespace: String,
    pub resource_name: String,
    pub cluster: String,
    pub details: String,
    pub detected_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RemediationStepKind {
    IncreaseMemoryLimit,
    RestartDeploymentRollout,
    UpdateImageTag,
    CordonAndDrainNode,
    ReconcileOperatorCRD,
    VerifyRecoveryState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemediationStep {
    pub step_id: String,
    pub kind: RemediationStepKind,
    pub description: String,
    pub command: String,
    pub requires_operator_signoff: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SreRemediationPlan {
    pub plan_id: String,
    pub target_anomaly: SreAnomaly,
    pub steps: Vec<RemediationStep>,
    pub verification_queries: Vec<String>,
    pub created_at: DateTime<Utc>,
}

impl SelfHealingEngine {
    pub fn plan_k8s_remediation(&self, anomaly: SreAnomaly) -> SreRemediationPlan {
        let plan_id = uuid::Uuid::new_v4().to_string();
        let mut steps = Vec::new();
        let mut verification_queries = Vec::new();

        match anomaly.anomaly_type {
            K8sAnomalyType::CrashLoopBackOff => {
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::RestartDeploymentRollout,
                    description: format!("Rollout restart deployment {} in namespace {} to clear corrupted in-memory state", anomaly.resource_name, anomaly.namespace),
                    command: format!("kubectl rollout restart deployment/{} -n {}", anomaly.resource_name, anomaly.namespace),
                    requires_operator_signoff: false,
                });
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::VerifyRecoveryState,
                    description: format!("Perform fresh read-only validation check on pod rollout status for deployment {}", anomaly.resource_name),
                    command: format!("kubectl rollout status deployment/{} -n {}", anomaly.resource_name, anomaly.namespace),
                    requires_operator_signoff: false,
                });
                verification_queries.push(format!(
                    "kubectl get pods -n {} -l app={}",
                    anomaly.namespace, anomaly.resource_name
                ));
            }
            K8sAnomalyType::OomKilled => {
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::IncreaseMemoryLimit,
                    description: format!("Dynamically scale up memory resource limit for deployment {} container limits to 2Gi", anomaly.resource_name),
                    command: format!("kubectl set resources deployment/{} -n {} --limits=memory=2Gi", anomaly.resource_name, anomaly.namespace),
                    requires_operator_signoff: true,
                });
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::RestartDeploymentRollout,
                    description:
                        "Restart deployment to apply new memory limit specifications cleanly"
                            .to_string(),
                    command: format!(
                        "kubectl rollout restart deployment/{} -n {}",
                        anomaly.resource_name, anomaly.namespace
                    ),
                    requires_operator_signoff: false,
                });
                verification_queries.push(format!(
                    "kubectl top pods -n {} -l app={}",
                    anomaly.namespace, anomaly.resource_name
                ));
                verification_queries.push(format!("kubectl get deployment/{} -n {} -o jsonpath='{{.spec.template.spec.containers[*].resources.limits.memory}}'", anomaly.resource_name, anomaly.namespace));
            }
            K8sAnomalyType::ImagePullBackOff => {
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::UpdateImageTag,
                    description: format!("Reset image reference of deployment {} to a verified tag reference or standard fallback version", anomaly.resource_name),
                    command: format!("kubectl set image deployment/{} *=nginx:stable -n {}", anomaly.resource_name, anomaly.namespace),
                    requires_operator_signoff: true,
                });
                verification_queries.push(format!("kubectl get pods -n {} -o jsonpath='{{.items[*].status.containerStatuses[*].state.waiting.reason}}'", anomaly.namespace));
            }
            K8sAnomalyType::NodeNotReady => {
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::CordonAndDrainNode,
                    description: format!(
                        "Safely cordon node {} to block new workload assignments",
                        anomaly.resource_name
                    ),
                    command: format!("kubectl cordon {}", anomaly.resource_name),
                    requires_operator_signoff: true,
                });
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::CordonAndDrainNode,
                    description: format!(
                        "Drain active pods from node {} ignoring daemonsets and empty dirs",
                        anomaly.resource_name
                    ),
                    command: format!(
                        "kubectl drain {} --ignore-daemonsets --delete-emptydir-data --force",
                        anomaly.resource_name
                    ),
                    requires_operator_signoff: true,
                });
                verification_queries.push(format!("kubectl get nodes -o custom-columns=NAME:.metadata.name,STATUS:.status.conditions[?(@.type==\"Ready\")].status"));
            }
            K8sAnomalyType::OperatorDegraded => {
                steps.push(RemediationStep {
                    step_id: uuid::Uuid::new_v4().to_string(),
                    kind: RemediationStepKind::ReconcileOperatorCRD,
                    description: format!("Trigger reconciliation logic for degraded operator {} by redeploying its manager", anomaly.resource_name),
                    command: format!("kubectl rollout restart deployment/{} -n {}", anomaly.resource_name, anomaly.namespace),
                    requires_operator_signoff: false,
                });
                verification_queries.push("kubectl get clusteroperators -o json".to_string());
            }
        }

        SreRemediationPlan {
            plan_id,
            target_anomaly: anomaly,
            steps,
            verification_queries,
            created_at: Utc::now(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dashboard_patch_merge_is_deterministic() {
        let engine = SelfHealingEngine::new();
        let review = engine
            .review_dashboard_patch(DashboardPatchRequest {
                current_config: json!({"layout": {"cards": ["cpu"], "theme": "dark"}}),
                merge_patch: json!({"layout": {"cards": ["cpu", "memory"]}}),
                approved: true,
                approver: Some("operator".to_string()),
            })
            .unwrap();
        assert!(review.accepted);
        assert_eq!(
            review.patched_config.unwrap(),
            json!({"layout": {"cards": ["cpu", "memory"], "theme": "dark"}})
        );
    }

    #[test]
    fn dashboard_patch_blocks_executable_content() {
        let engine = SelfHealingEngine::new();
        let review = engine
            .review_dashboard_patch(DashboardPatchRequest {
                current_config: json!({}),
                merge_patch: json!({"widgets": [{"url": "javascript:alert(1)"}]}),
                approved: true,
                approver: None,
            })
            .unwrap();
        assert!(!review.accepted);
        assert!(review.requires_approval);
        assert!(!review.findings.is_empty());
    }

    #[test]
    fn engine_modification_requires_signature() {
        let engine = SelfHealingEngine::new();
        let review = engine.review_engine_modification(EngineModificationRequest {
            title: "Improve router".to_string(),
            summary: "Add a branch".to_string(),
            files: vec![ProposedFileChange {
                path: "crates/agents/src/reasoning.rs".to_string(),
                action: "modify".to_string(),
                content: "fn example() {}".to_string(),
            }],
            approved: true,
            signoff: None,
        });
        assert!(review.blocked);
        assert!(review.requires_human_signature);
        assert_eq!(review.payload_hash.len(), 64);
    }

    #[test]
    fn repair_planner_switches_provider_on_failure_rate() {
        let metric = sample_failure_rate(10, 3);
        let plan = plan_repairs(&[metric]);
        assert!(plan
            .iter()
            .any(|action| action.kind == RepairActionKind::SwitchLlmProvider));
    }

    #[test]
    fn test_k8s_anomalies_remediation_plans() {
        let engine = SelfHealingEngine::new();

        // 1. CrashLoopBackOff Anomaly
        let crash_anomaly = SreAnomaly {
            anomaly_id: "a-123".to_string(),
            anomaly_type: K8sAnomalyType::CrashLoopBackOff,
            namespace: "default".to_string(),
            resource_name: "payment-api".to_string(),
            cluster: "prod-cluster".to_string(),
            details: "Back-off restarting failed container".to_string(),
            detected_at: Utc::now(),
        };
        let plan = engine.plan_k8s_remediation(crash_anomaly);
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(
            plan.steps[0].kind,
            RemediationStepKind::RestartDeploymentRollout
        );
        assert_eq!(plan.steps[1].kind, RemediationStepKind::VerifyRecoveryState);
        assert!(!plan.verification_queries.is_empty());

        // 2. OomKilled Anomaly
        let oom_anomaly = SreAnomaly {
            anomaly_id: "a-456".to_string(),
            anomaly_type: K8sAnomalyType::OomKilled,
            namespace: "default".to_string(),
            resource_name: "billing-service".to_string(),
            cluster: "prod-cluster".to_string(),
            details: "Container limit exceeded".to_string(),
            detected_at: Utc::now(),
        };
        let plan = engine.plan_k8s_remediation(oom_anomaly);
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[0].kind, RemediationStepKind::IncreaseMemoryLimit);
        assert!(plan.steps[0].requires_operator_signoff);

        // 3. NodeNotReady Anomaly
        let node_anomaly = SreAnomaly {
            anomaly_id: "a-789".to_string(),
            anomaly_type: K8sAnomalyType::NodeNotReady,
            namespace: "kube-system".to_string(),
            resource_name: "worker-node-1".to_string(),
            cluster: "prod-cluster".to_string(),
            details: "Kubelet stopped posting status".to_string(),
            detected_at: Utc::now(),
        };
        let plan = engine.plan_k8s_remediation(node_anomaly);
        assert_eq!(plan.steps.len(), 2);
        assert_eq!(plan.steps[0].kind, RemediationStepKind::CordonAndDrainNode);
    }
}
