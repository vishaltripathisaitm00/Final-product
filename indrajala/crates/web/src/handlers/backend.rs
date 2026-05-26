use axum::{
    body::Bytes,
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use hmac::{Hmac, KeyInit, Mac};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::path::{Path as FsPath, PathBuf};
use std::process::Stdio;
use std::sync::Arc;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;
use tokio::time::{timeout, Duration as TokioDuration};

use crate::backend::{
    backend_capabilities, AnsibleExecutionRecord, ApprovalLayer, ApprovalNotificationRecord,
    ApprovalRequest, ApprovalResponse, ApprovalStatus, BackgroundJob, BackupComponents,
    BackupRecord, CommandRunOutput, CostRecord, ExecutionPlanRecord, ExecutionStepRecord,
    ExportRecord, GeneratedConfigRecord, GeneratedDashboardRecord, GitOpsSyncRecord,
    ImpactAssessment, JobStatus, KnowledgeNode, NotificationChannelRecord, PlatformDiscoveryRecord,
    PluginDescriptor, PluginExecutionRecord, RollbackRevisionRecord, ScimGroupRecord,
    ScimReconciliationRecord, SecretRotationRecord, SecurityScanRecord, SlaRecord,
    StackUpdateRecord, TerraformRunRecord, VulnerabilityRecord, WebhookDelivery, WebhookEndpoint,
    WorkloadRestartRecord, WorkspacePolicy,
};
use crate::models::{
    audit, audit_with_details, parse_role_key, require_role, AppState, IndrajalaUser, UserRole,
};
use indrajala_core::{
    default_airgap_bundle_plan, default_managed_prerequisites, default_runtime_prerequisites,
    default_stack_update_targets, PrerequisiteInstallMode, PrerequisiteInstallOptions,
    PrerequisiteSpec, UpdateDecision, UpdateTarget,
};

const DEFAULT_WORKSPACE_ID: &str = "ws-prod";

#[derive(Debug, Deserialize)]
pub(crate) struct WorkspacePolicyPatch {
    pub autonomy_tier: Option<crate::backend::AutonomyTier>,
    pub read_only_default: Option<bool>,
    pub max_sessions_per_user: Option<u32>,
    pub session_timeout_minutes: Option<u32>,
    pub mfa_required: Option<bool>,
    pub allowed_mfa_methods: Option<Vec<String>>,
    pub ip_allowlist: Option<Vec<String>>,
    pub ip_blocklist: Option<Vec<String>>,
    pub platform_quota: Option<u32>,
    pub storage_quota_gb: Option<u64>,
    pub password_min_length: Option<u32>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateApprovalRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub action: String,
    pub target: String,
    #[serde(default)]
    pub impact: Option<ImpactAssessment>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateAgenticApprovalRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub objective: String,
    #[serde(default)]
    pub workflow_id: Option<String>,
    #[serde(default)]
    pub target_platform: Option<String>,
    #[serde(default)]
    pub environment: Option<String>,
    #[serde(default)]
    pub planner_output: Value,
    #[serde(default)]
    pub critic_report: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ApprovalResponseRequest {
    pub response: ApprovalResponse,
    #[serde(default)]
    pub layer: Option<ApprovalLayer>,
    #[serde(default)]
    pub evidence: Option<String>,
    #[serde(default)]
    pub modified_payload: Option<Value>,
    #[serde(default)]
    pub defer_minutes: Option<i64>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateJobRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub job_type: String,
    #[serde(default)]
    pub payload: Value,
    #[serde(default)]
    pub priority: Option<i32>,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct JobFailureRequest {
    pub error: String,
    #[serde(default)]
    pub retry: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateBackupRequest {
    pub platform_id: String,
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub components: Option<BackupComponents>,
    #[serde(default)]
    pub namespaces: Option<Vec<String>>,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RestoreRequest {
    pub backup_id: String,
    pub platform_id: String,
    pub approval_id: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateScanRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub platform_id: Option<String>,
    pub scan_type: String,
    #[serde(default = "default_scanner")]
    pub scanner_name: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateKnowledgeNodeRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub category: String,
    pub title: String,
    pub body: String,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub related: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateWebhookRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub name: String,
    pub url: String,
    #[serde(default)]
    pub secret: Option<String>,
    #[serde(default)]
    pub events: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreatePluginRequest {
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub platform_types: Vec<String>,
    #[serde(default = "default_plugin_runtime")]
    pub runtime: String,
    pub checksum: String,
    #[serde(default)]
    pub entrypoint: Option<String>,
    #[serde(default)]
    pub signature: Option<String>,
    #[serde(default = "default_plugin_sandbox")]
    pub sandbox: String,
    #[serde(default)]
    pub runtime_config: Value,
    #[serde(default)]
    pub enabled: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct SecretRotationRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub platform_id: String,
    pub secret_kind: String,
    pub approval_id: String,
    #[serde(default = "default_true")]
    pub zero_downtime: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct EnsurePrerequisiteRequest {
    pub spec: PrerequisiteSpec,
}

#[derive(Debug, Deserialize)]
pub(crate) struct EnsurePrerequisitesRequest {
    pub specs: Vec<PrerequisiteSpec>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct EnsureRuntimePrerequisitesRequest {
    #[serde(default)]
    pub ids: Vec<String>,
    #[serde(default)]
    pub mode: PrerequisiteInstallMode,
    #[serde(default)]
    pub dry_run: bool,
    #[serde(default = "default_true")]
    pub allow_sudo: bool,
    #[serde(default)]
    pub bundle_dirs: Vec<PathBuf>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct RuntimePrerequisiteBundleRequest {
    #[serde(default)]
    pub ids: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CheckStackUpdatesRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub targets: Vec<UpdateTarget>,
    #[serde(default)]
    pub auto_queue_jobs: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateExecutionPlanRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub title: String,
    pub goal: String,
    #[serde(default)]
    pub platform_id: Option<String>,
    #[serde(default)]
    pub steps: Vec<ExecutionStepRecord>,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateExportRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub format: String,
    pub destination: String,
    #[serde(default)]
    pub payload: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct TerraformRunRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub workspace_name: String,
    #[serde(default)]
    pub run_type: Option<String>,
    #[serde(default)]
    pub files: HashMap<String, String>,
    #[serde(default)]
    pub variables: Value,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AnsibleRunRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub platform_id: Option<String>,
    pub playbook_name: String,
    pub playbook_content: String,
    #[serde(default = "default_ansible_inventory")]
    pub inventory: String,
    #[serde(default)]
    pub extra_vars: Value,
    #[serde(default = "default_true")]
    pub check_mode: bool,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Serialize)]
struct SandboxRunRequest {
    commands: Vec<String>,
    files: HashMap<String, String>,
}

#[derive(Debug, Deserialize)]
struct SandboxCommandResult {
    command: String,
    exit_code: Option<i32>,
    #[serde(default)]
    stdout: String,
    #[serde(default)]
    stderr: String,
}

#[derive(Debug, Deserialize)]
struct SandboxRunResponse {
    #[serde(default)]
    results: Vec<SandboxCommandResult>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct GitOpsSyncRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default)]
    pub platform_id: Option<String>,
    pub repository_url: String,
    #[serde(default = "default_git_branch")]
    pub branch: String,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default = "default_true")]
    pub dry_run: bool,
    #[serde(default)]
    pub approval_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PluginInvokeRequest {
    #[serde(default)]
    pub execution_type: Option<String>,
    #[serde(default)]
    pub input: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimReconciliationRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    #[serde(default = "default_reconciliation_type")]
    pub reconciliation_type: String,
    #[serde(default)]
    pub apply_group_roles: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct PlatformDiscoveryRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub platform_type: String,
    #[serde(default)]
    pub endpoint: Option<String>,
    #[serde(default)]
    pub config: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateNotificationChannelRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub channel_type: String,
    pub name: String,
    pub target: String,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

#[derive(Debug, Deserialize)]
pub(crate) struct GenerateConfigRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub platform_type: String,
    #[serde(default = "default_yaml_format")]
    pub format: String,
    #[serde(default)]
    pub requirements: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct GenerateDashboardRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub name: String,
    #[serde(default)]
    pub platform_id: Option<String>,
    #[serde(default = "default_grafana_format")]
    pub format: String,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateRollbackRevisionRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub workload_id: String,
    pub revision: i32,
    #[serde(default)]
    pub manifest: Value,
    #[serde(default)]
    pub rollback_plan: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateWorkloadRestartRequest {
    #[serde(default)]
    pub workspace_id: Option<String>,
    pub workload_id: String,
    #[serde(default)]
    pub namespace: Option<String>,
    pub restart_count: u32,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimUserRequest {
    #[serde(rename = "userName")]
    pub user_name: String,
    #[serde(default)]
    pub active: Option<bool>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub name: Option<ScimName>,
    #[serde(default)]
    pub emails: Vec<ScimEmail>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimName {
    #[serde(default, rename = "formatted")]
    pub formatted: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimEmail {
    pub value: String,
    #[serde(default)]
    pub primary: Option<bool>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimGroupRequest {
    #[serde(rename = "displayName")]
    pub display_name: String,
    #[serde(default, rename = "externalId")]
    pub external_id: Option<String>,
    #[serde(default)]
    pub members: Vec<ScimMember>,
    #[serde(default)]
    pub role: Option<String>,
    #[serde(default)]
    pub active: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize, Clone)]
pub(crate) struct ScimMember {
    pub value: String,
    #[serde(default, rename = "$ref")]
    pub reference: Option<String>,
    #[serde(default)]
    pub display: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimPatchRequest {
    #[serde(default, rename = "Operations")]
    pub operations: Vec<ScimPatchOperation>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct ScimPatchOperation {
    #[serde(default, rename = "op")]
    pub op: String,
    #[serde(default)]
    pub path: Option<String>,
    #[serde(default)]
    pub value: Value,
}

fn default_scanner() -> String {
    "trivy".to_string()
}

fn default_plugin_runtime() -> String {
    "subprocess".to_string()
}

fn default_plugin_sandbox() -> String {
    "subprocess-jsonrpc-timeout-10s-readonly".to_string()
}

fn default_ansible_inventory() -> String {
    "localhost ansible_connection=local".to_string()
}

fn default_git_branch() -> String {
    "main".to_string()
}

fn default_reconciliation_type() -> String {
    "full".to_string()
}

fn default_yaml_format() -> String {
    "yaml".to_string()
}

fn default_grafana_format() -> String {
    "grafana".to_string()
}

fn default_true() -> bool {
    true
}

fn persist_backend_record<T: Serialize>(
    state: &Arc<AppState>,
    record_type: &str,
    id: &str,
    record: &T,
) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record(record_type, id, record);
    }
}

fn delete_backend_record(state: &Arc<AppState>, record_type: &str, id: &str) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.delete_backend_record(record_type, id);
    }
}

fn workspace_id(value: Option<String>) -> String {
    value.unwrap_or_else(|| DEFAULT_WORKSPACE_ID.to_string())
}

fn hash_secret(secret: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(secret.as_bytes());
    hex::encode(hasher.finalize())
}

fn webhook_signature(signing_key: &str, body: &[u8]) -> String {
    type HmacSha256 = Hmac<Sha256>;
    let mut mac =
        HmacSha256::new_from_slice(signing_key.as_bytes()).expect("HMAC accepts keys of any size");
    mac.update(body);
    format!("sha256={}", hex::encode(mac.finalize().into_bytes()))
}

fn approval_is_approved(state: &crate::backend::BackendControlPlane, approval_id: &str) -> bool {
    state
        .approvals
        .get(approval_id)
        .map(|approval| approval.status == ApprovalStatus::Approved)
        .unwrap_or(false)
}

fn mutation_blocked_response(approval_id: Option<&str>) -> axum::response::Response {
    (
        StatusCode::CONFLICT,
        Json(serde_json::json!({
            "error": "Approved five-layer approval token required for this mutation",
            "approval_id": approval_id,
            "read_only_default": true,
        })),
    )
        .into_response()
}

fn json_str(value: &Value, key: &str) -> Option<String> {
    value
        .get(key)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(ToString::to_string)
}

fn json_bool(value: &Value, key: &str) -> bool {
    value.get(key).and_then(Value::as_bool).unwrap_or(false)
}

fn value_string_list(value: Option<&Value>) -> Vec<String> {
    match value {
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(|item| {
                item.as_str()
                    .map(ToString::to_string)
                    .or_else(|| {
                        item.get("path")
                            .and_then(Value::as_str)
                            .map(ToString::to_string)
                    })
                    .or_else(|| {
                        item.get("name")
                            .and_then(Value::as_str)
                            .map(ToString::to_string)
                    })
            })
            .filter(|item| !item.trim().is_empty())
            .take(12)
            .collect(),
        Some(Value::String(value)) if !value.trim().is_empty() => vec![value.to_string()],
        _ => Vec::new(),
    }
}

fn agentic_impact(body: &CreateAgenticApprovalRequest, target: &str) -> ImpactAssessment {
    let environment = body.environment.as_deref().unwrap_or("production");
    let destructive = value_string_list(body.critic_report.get("destructive_patterns"));
    let required_tools = value_string_list(body.critic_report.get("required_tools"));
    let artifact_paths = value_string_list(body.planner_output.get("generated_artifacts"));
    let hitl_required = json_bool(&body.critic_report, "approval_required")
        || json_bool(&body.critic_report, "sandbox_required")
        || environment.eq_ignore_ascii_case("production");
    let risk_score = if !destructive.is_empty() {
        0.82
    } else if hitl_required {
        0.64
    } else {
        0.28
    };
    let mut evidence = vec![
        format!(
            "workflow_id={}",
            body.workflow_id.as_deref().unwrap_or("pending")
        ),
        format!("environment={environment}"),
        "sandbox_required=true".to_string(),
        "planner_critic_hitl=true".to_string(),
    ];
    evidence.extend(required_tools.iter().map(|tool| format!("validate:{tool}")));
    let mut rollback_plan = vec![
        "Persist generated artifacts, validation output, and approval payload before execution."
            .to_string(),
        "Run Ansible/Terraform/Kubernetes commands only in sandbox or approved execution endpoint."
            .to_string(),
        "Capture post-change screenshot and completion evidence before closing the approval."
            .to_string(),
    ];
    if let Some(strategy) = body
        .planner_output
        .get("rollback")
        .and_then(|rollback| rollback.get("strategy"))
        .and_then(Value::as_str)
    {
        rollback_plan.insert(0, strategy.to_string());
    }

    ImpactAssessment {
        summary: format!(
            "Agentic workflow approval for '{}' on {target}; live execution remains blocked until all approval layers pass.",
            body.objective
        ),
        risk_score,
        blast_radius: if environment.eq_ignore_ascii_case("production") {
            "production platform change; sandbox and five-layer approval required".to_string()
        } else {
            "non-production or dry-run workflow; sandbox still required".to_string()
        },
        affected_resources: if artifact_paths.is_empty() {
            vec![target.to_string()]
        } else {
            artifact_paths
        },
        estimated_downtime_seconds: if !destructive.is_empty() { 60 } else { 0 },
        reversible: true,
        rollback_plan,
        evidence,
    }
}

fn automation_root(state: &Arc<AppState>, scope: &str) -> PathBuf {
    state
        .config
        .storage
        .sqlite_path
        .parent()
        .unwrap_or_else(|| FsPath::new("."))
        .join("automation")
        .join(scope)
}

fn safe_segment(value: &str) -> String {
    let sanitized: String = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.') {
                ch
            } else {
                '-'
            }
        })
        .collect();
    sanitized.trim_matches('-').chars().take(72).collect()
}

fn hashed_segment(value: &str) -> String {
    let digest = hex::encode(Sha256::digest(value.as_bytes()));
    format!("{}-{}", safe_segment(value), &digest[..12])
}

async fn write_text_files(root: &FsPath, files: &HashMap<String, String>) -> Result<(), String> {
    tokio::fs::create_dir_all(root)
        .await
        .map_err(|error| error.to_string())?;
    for (relative, content) in files {
        let path = FsPath::new(relative);
        if path.is_absolute()
            || path
                .components()
                .any(|component| matches!(component, std::path::Component::ParentDir))
        {
            return Err(format!("unsafe relative path rejected: {relative}"));
        }
        let target = root.join(path);
        if let Some(parent) = target.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|error| error.to_string())?;
        }
        tokio::fs::write(target, content)
            .await
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

async fn run_command(
    cwd: &FsPath,
    program: &str,
    args: Vec<String>,
    stdin: Option<Vec<u8>>,
    timeout_seconds: u64,
) -> CommandRunOutput {
    let started_at = chrono::Utc::now();
    let mut command = Command::new(program);
    command
        .args(&args)
        .current_dir(cwd)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    if stdin.is_some() {
        command.stdin(Stdio::piped());
    }

    let result = async {
        let mut child = command.spawn()?;
        if let Some(input) = stdin {
            if let Some(mut child_stdin) = child.stdin.take() {
                child_stdin.write_all(&input).await?;
            }
        }
        child.wait_with_output().await
    };

    match timeout(TokioDuration::from_secs(timeout_seconds), result).await {
        Ok(Ok(output)) => CommandRunOutput {
            program: program.to_string(),
            args,
            cwd: cwd.display().to_string(),
            exit_code: output.status.code(),
            stdout: String::from_utf8_lossy(&output.stdout).to_string(),
            stderr: String::from_utf8_lossy(&output.stderr).to_string(),
            timed_out: false,
            started_at,
            finished_at: chrono::Utc::now(),
        },
        Ok(Err(error)) => CommandRunOutput {
            program: program.to_string(),
            args,
            cwd: cwd.display().to_string(),
            exit_code: None,
            stdout: String::new(),
            stderr: error.to_string(),
            timed_out: false,
            started_at,
            finished_at: chrono::Utc::now(),
        },
        Err(_) => CommandRunOutput {
            program: program.to_string(),
            args,
            cwd: cwd.display().to_string(),
            exit_code: None,
            stdout: String::new(),
            stderr: format!("command timed out after {timeout_seconds}s"),
            timed_out: true,
            started_at,
            finished_at: chrono::Utc::now(),
        },
    }
}

fn command_ok(output: &CommandRunOutput) -> bool {
    output.exit_code == Some(0)
}

fn command_error(outputs: &[CommandRunOutput]) -> Option<String> {
    outputs
        .iter()
        .find(|output| !command_ok(output))
        .map(|output| {
            if output.stderr.is_empty() {
                output.stdout.clone()
            } else {
                output.stderr.clone()
            }
        })
}

fn sandbox_runner_url() -> Option<String> {
    std::env::var("INDRAJALA_SANDBOX_RUNNER_URL")
        .ok()
        .map(|value| value.trim().trim_end_matches('/').to_string())
        .filter(|value| !value.is_empty())
}

fn split_command_for_log(command: &str) -> (String, Vec<String>) {
    let mut parts = command.split_whitespace().map(ToString::to_string);
    let program = parts.next().unwrap_or_else(|| "sandbox".to_string());
    (program, parts.collect())
}

async fn run_sandbox_commands(
    cwd_label: &str,
    files: HashMap<String, String>,
    commands: Vec<String>,
    timeout_seconds: u64,
) -> Option<Vec<CommandRunOutput>> {
    let url = sandbox_runner_url()?;
    let started_at = chrono::Utc::now();
    let response = reqwest::Client::new()
        .post(format!("{url}/run"))
        .timeout(std::time::Duration::from_secs(timeout_seconds + 10))
        .json(&SandboxRunRequest {
            commands: commands.clone(),
            files,
        })
        .send()
        .await;

    match response {
        Ok(response) => {
            let status = response.status();
            match response.json::<SandboxRunResponse>().await {
                Ok(payload) => {
                    let finished_at = chrono::Utc::now();
                    let outputs = payload
                        .results
                        .into_iter()
                        .map(|result| {
                            let (program, args) = split_command_for_log(&result.command);
                            CommandRunOutput {
                                program,
                                args,
                                cwd: cwd_label.to_string(),
                                exit_code: result.exit_code,
                                stdout: result.stdout,
                                stderr: result.stderr,
                                timed_out: result.exit_code == Some(124),
                                started_at,
                                finished_at,
                            }
                        })
                        .collect::<Vec<_>>();
                    if outputs.is_empty() {
                        Some(vec![CommandRunOutput {
                            program: "sandbox-runner".to_string(),
                            args: commands,
                            cwd: cwd_label.to_string(),
                            exit_code: if status.is_success() {
                                Some(0)
                            } else {
                                Some(1)
                            },
                            stdout: String::new(),
                            stderr: format!(
                                "sandbox runner returned {status} with no command results"
                            ),
                            timed_out: false,
                            started_at,
                            finished_at,
                        }])
                    } else {
                        Some(outputs)
                    }
                }
                Err(error) => Some(vec![CommandRunOutput {
                    program: "sandbox-runner".to_string(),
                    args: commands,
                    cwd: cwd_label.to_string(),
                    exit_code: Some(1),
                    stdout: String::new(),
                    stderr: format!("invalid sandbox runner response: {error}"),
                    timed_out: false,
                    started_at,
                    finished_at: chrono::Utc::now(),
                }]),
            }
        }
        Err(error) => Some(vec![CommandRunOutput {
            program: "sandbox-runner".to_string(),
            args: commands,
            cwd: cwd_label.to_string(),
            exit_code: Some(1),
            stdout: String::new(),
            stderr: format!("sandbox runner unavailable: {error}"),
            timed_out: error.is_timeout(),
            started_at,
            finished_at: chrono::Utc::now(),
        }]),
    }
}

fn terraform_var_args(variables: &Value) -> Vec<String> {
    let Some(object) = variables.as_object() else {
        return Vec::new();
    };
    object
        .iter()
        .flat_map(|(key, value)| {
            let value = value
                .as_str()
                .map(str::to_string)
                .unwrap_or_else(|| value.to_string());
            vec!["-var".to_string(), format!("{key}={value}")]
        })
        .collect()
}

fn parse_terraform_changes(plan_output: &str) -> Value {
    for line in plan_output.lines() {
        if let Some(rest) = line.trim().strip_prefix("Plan:") {
            return serde_json::json!({"summary": rest.trim().trim_end_matches('.')});
        }
    }
    serde_json::json!({"summary":"No Terraform change summary detected", "raw_excerpt": plan_output.lines().take(20).collect::<Vec<_>>()})
}

fn risky_ansible_modules(playbook: &str) -> Vec<String> {
    let risky = ["shell", "command", "raw", "script"];
    let mut found = Vec::new();
    for line in playbook.lines().map(str::trim) {
        for module in risky {
            if line.starts_with(&format!("{module}:")) || line.contains(&format!(" {module}:")) {
                let module = module.to_string();
                if !found.contains(&module) {
                    found.push(module);
                }
            }
        }
    }
    found
}

fn manifest_identity(value: &Value, source: &str) -> Value {
    serde_json::json!({
        "apiVersion": value.get("apiVersion").cloned().unwrap_or(Value::Null),
        "kind": value.get("kind").cloned().unwrap_or(Value::Null),
        "namespace": value.pointer("/metadata/namespace").cloned().unwrap_or(Value::Null),
        "name": value.pointer("/metadata/name").cloned().unwrap_or(Value::Null),
        "source": source,
    })
}

fn collect_manifest_identities(root: &FsPath) -> Vec<Value> {
    fn visit(path: &FsPath, out: &mut Vec<Value>) {
        let Ok(entries) = std::fs::read_dir(path) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                visit(&path, out);
                continue;
            }
            let Some(ext) = path.extension().and_then(|value| value.to_str()) else {
                continue;
            };
            if !matches!(ext, "yaml" | "yml" | "json") {
                continue;
            }
            let Ok(raw) = std::fs::read_to_string(&path) else {
                continue;
            };
            let source = path.display().to_string();
            if ext == "json" {
                if let Ok(value) = serde_json::from_str::<Value>(&raw) {
                    out.push(manifest_identity(&value, &source));
                }
            } else {
                for document in serde_yaml::Deserializer::from_str(&raw) {
                    if let Ok(value) = Value::deserialize(document) {
                        if value.is_object() {
                            out.push(manifest_identity(&value, &source));
                        }
                    }
                }
            }
        }
    }

    let mut out = Vec::new();
    visit(root, &mut out);
    out
}

fn bearer_token(headers: &HeaderMap) -> Option<String> {
    headers
        .get("Authorization")?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")
        .map(str::to_string)
}

async fn require_scim_or_super_admin(
    state: &Arc<AppState>,
    headers: &HeaderMap,
) -> Result<crate::models::SessionInfo, (StatusCode, Json<Value>)> {
    if let Some(token) = bearer_token(headers) {
        let raw_match = std::env::var("INDRAJALA_SCIM_BEARER_TOKEN")
            .ok()
            .map(|expected| expected == token)
            .unwrap_or(false);
        let hash_match = std::env::var("INDRAJALA_SCIM_BEARER_TOKEN_SHA256")
            .ok()
            .map(|expected| {
                expected.eq_ignore_ascii_case(&hex::encode(Sha256::digest(token.as_bytes())))
            })
            .unwrap_or(false);
        if raw_match || hash_match {
            return Ok(crate::models::SessionInfo {
                user_id: "scim-provisioner".to_string(),
                username: "scim-provisioner".to_string(),
                role: UserRole::SuperAdmin,
                expires_at: chrono::Utc::now() + chrono::Duration::minutes(15),
            });
        }
    }
    require_role(state, headers, UserRole::SuperAdmin).await
}

fn payload_title(payload: &Value) -> String {
    payload
        .get("title")
        .and_then(Value::as_str)
        .unwrap_or("INDRAJĀLA Export")
        .to_string()
}

fn export_extension(format: &str) -> &'static str {
    match format {
        "grafana" | "datadog" | "newrelic" | "json" => "json",
        "prometheus" => "yaml",
        "pdf" => "pdf",
        "png" => "png",
        "html" => "html",
        "csv" => "csv",
        "excel" => "xls",
        "markdown" => "md",
        "terraform" => "tf",
        "kubernetes" => "yaml",
        _ => "txt",
    }
}

fn minimal_pdf(title: &str, body: &str) -> Vec<u8> {
    let text = format!("{}\\n{}", title, body)
        .replace('\\', "\\\\")
        .replace('(', "\\(")
        .replace(')', "\\)")
        .lines()
        .take(24)
        .enumerate()
        .map(|(idx, line)| {
            format!(
                "BT /F1 10 Tf 50 {} Td ({}) Tj ET",
                760 - (idx as i32 * 18),
                line
            )
        })
        .collect::<Vec<_>>()
        .join("\n");
    let stream = text.into_bytes();
    let mut pdf = Vec::new();
    pdf.extend_from_slice(b"%PDF-1.4\n");
    let offsets = [
        pdf.len(),
        {
            pdf.extend_from_slice(b"1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
            pdf.len()
        },
        {
            pdf.extend_from_slice(b"2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n");
            pdf.len()
        },
        {
            pdf.extend_from_slice(b"3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >> endobj\n");
            pdf.len()
        },
        {
            pdf.extend_from_slice(
                b"4 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n",
            );
            pdf.len()
        },
    ];
    pdf.extend_from_slice(format!("5 0 obj << /Length {} >> stream\n", stream.len()).as_bytes());
    pdf.extend_from_slice(&stream);
    pdf.extend_from_slice(b"\nendstream endobj\n");
    let xref = pdf.len();
    pdf.extend_from_slice(b"xref\n0 6\n0000000000 65535 f \n");
    for offset in offsets {
        pdf.extend_from_slice(format!("{offset:010} 00000 n \n").as_bytes());
    }
    pdf.extend_from_slice(
        format!("trailer << /Root 1 0 R /Size 6 >>\nstartxref\n{xref}\n%%EOF\n").as_bytes(),
    );
    pdf
}

fn one_pixel_png() -> Vec<u8> {
    vec![
        137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
        0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 15, 4, 0, 9,
        251, 3, 253, 167, 166, 89, 224, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]
}

fn export_artifact_bytes(format: &str, payload: &Value) -> Result<Vec<u8>, String> {
    let title = payload_title(payload);
    let pretty = serde_json::to_string_pretty(payload).map_err(|error| error.to_string())?;
    let bytes = match format {
        "grafana" => serde_json::to_vec_pretty(&serde_json::json!({
            "title": title,
            "schemaVersion": 39,
            "version": 1,
            "refresh": "30s",
            "tags": ["indrajala", "generated"],
            "panels": payload.get("panels").cloned().unwrap_or_else(|| serde_json::json!([])),
            "templating": {"list": []}
        })).map_err(|error| error.to_string())?,
        "datadog" => serde_json::to_vec_pretty(&serde_json::json!({
            "title": title,
            "layout_type": "ordered",
            "description": "Generated by INDRAJĀLA",
            "widgets": payload.get("widgets").cloned().unwrap_or_else(|| serde_json::json!([]))
        })).map_err(|error| error.to_string())?,
        "newrelic" => serde_json::to_vec_pretty(&serde_json::json!({
            "name": title,
            "permissions": "PUBLIC_READ_WRITE",
            "pages": [{"name":"Overview", "widgets": payload.get("widgets").cloned().unwrap_or_else(|| serde_json::json!([]))}]
        })).map_err(|error| error.to_string())?,
        "prometheus" => format!("groups:\n- name: indrajala.generated\n  rules:\n  - record: indrajala_export_info\n    expr: vector(1)\n    labels:\n      title: {:?}\n", title).into_bytes(),
        "pdf" => minimal_pdf(&title, &pretty),
        "png" => one_pixel_png(),
        "html" => format!("<!doctype html><html><head><meta charset=\"utf-8\"><title>{}</title></head><body><h1>{}</h1><pre>{}</pre></body></html>", title, title, pretty).into_bytes(),
        "json" => pretty.into_bytes(),
        "csv" => b"key,value\nexporter,indrajala\nstatus,generated\n".to_vec(),
        "excel" => format!("<html><body><table><tr><th>Key</th><th>Value</th></tr><tr><td>title</td><td>{}</td></tr><tr><td>payload</td><td><pre>{}</pre></td></tr></table></body></html>", title, pretty).into_bytes(),
        "markdown" => format!("# {}\n\nGenerated by INDRAJĀLA.\n\n```json\n{}\n```\n", title, pretty).into_bytes(),
        "terraform" => format!("# Generated by INDRAJĀLA\nvariable \"dashboard_title\" {{ default = {:?} }}\n", title).into_bytes(),
        "kubernetes" => format!("apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: indrajala-generated-dashboard\ndata:\n  title: {:?}\n  payload.json: |\n{}\n", title, pretty.lines().map(|line| format!("    {line}")).collect::<Vec<_>>().join("\n")).into_bytes(),
        _ => return Err(format!("unsupported export format: {format}")),
    };
    Ok(bytes)
}

pub(crate) async fn capabilities_handler() -> Json<serde_json::Value> {
    Json(serde_json::json!({
        "capabilities": backend_capabilities(),
        "status": "ready",
        "read_only_default": true,
    }))
}

pub(crate) async fn list_workspaces_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let workspaces: Vec<&WorkspacePolicy> = backend.workspaces.values().collect();
            Json(serde_json::json!({"workspaces": workspaces, "count": workspaces.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn get_workspace_policy_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            match backend.workspaces.get(&id) {
                Some(policy) => Json(policy).into_response(),
                None => (
                    StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"error":"workspace not found"})),
                )
                    .into_response(),
            }
        }
    }
}

pub(crate) async fn update_workspace_policy_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<WorkspacePolicyPatch>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut backend = state.backend.write().await;
    let Some(policy) = backend.workspaces.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"workspace not found"})),
        )
            .into_response();
    };

    if let Some(value) = body.autonomy_tier {
        policy.autonomy_tier = value;
    }
    if let Some(value) = body.read_only_default {
        policy.read_only_default = value;
    }
    if let Some(value) = body.max_sessions_per_user {
        policy.max_sessions_per_user = value;
    }
    if let Some(value) = body.session_timeout_minutes {
        policy.session_timeout_minutes = value;
    }
    if let Some(value) = body.mfa_required {
        policy.mfa_required = value;
    }
    if let Some(value) = body.allowed_mfa_methods {
        policy.allowed_mfa_methods = value;
    }
    if let Some(value) = body.ip_allowlist {
        policy.ip_allowlist = value;
    }
    if let Some(value) = body.ip_blocklist {
        policy.ip_blocklist = value;
    }
    if let Some(value) = body.platform_quota {
        policy.platform_quota = value;
    }
    if let Some(value) = body.storage_quota_gb {
        policy.storage_quota_gb = value;
    }
    if let Some(value) = body.password_min_length {
        policy.password_min_length = value.max(8);
    }

    let response = policy.clone();
    drop(backend);
    persist_backend_record(&state, "workspaces", &id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "UPDATE_WORKSPACE_POLICY",
        &id,
        true,
    );
    Json(response).into_response()
}

pub(crate) async fn list_approvals_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let approvals: Vec<ApprovalRequest> = backend.approvals.values().cloned().collect();
            Json(serde_json::json!({"approvals": approvals, "count": approvals.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn create_approval_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateApprovalRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let approval = ApprovalRequest::new(
        workspace_id(body.workspace_id),
        body.action,
        body.target,
        session.username.clone(),
        body.impact,
    );
    let id = approval.id.clone();
    state
        .backend
        .write()
        .await
        .approvals
        .insert(id.clone(), approval.clone());
    persist_backend_record(&state, "approvals", &id, &approval);
    let _notifications = record_approval_notifications(&state, &approval, "approval.created").await;
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "CREATE_APPROVAL",
        &id,
        true,
        Some(format!(
            "target={} action={}",
            approval.target, approval.action
        )),
    );
    (StatusCode::CREATED, Json(approval)).into_response()
}

pub(crate) async fn create_agentic_approval_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateAgenticApprovalRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let action = format!(
        "agentic:{}",
        json_str(&body.planner_output, "artifact_type").unwrap_or_else(|| "workflow".to_string())
    );
    let target = body
        .target_platform
        .clone()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "kubernetes".to_string());
    let impact = agentic_impact(&body, &target);
    let mut approval = ApprovalRequest::new(
        workspace_id(body.workspace_id.clone()),
        action,
        target,
        session.username.clone(),
        Some(impact),
    );
    approval.modified_payload = Some(serde_json::json!({
        "workflow_id": body.workflow_id,
        "objective": body.objective,
        "target_platform": body.target_platform,
        "environment": body.environment,
        "planner_output": body.planner_output,
        "critic_report": body.critic_report,
        "handoff": {
            "terraform": "/api/v1/terraform/runs",
            "ansible": "/api/v1/ansible/executions",
            "healing": "/api/v1/healing/plans"
        }
    }));

    let id = approval.id.clone();
    state
        .backend
        .write()
        .await
        .approvals
        .insert(id.clone(), approval.clone());
    persist_backend_record(&state, "approvals", &id, &approval);
    let _notifications = record_approval_notifications(&state, &approval, "approval.created").await;
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "CREATE_AGENTIC_APPROVAL",
        &id,
        true,
        Some(format!(
            "workflow_id={} objective={}",
            body.workflow_id.unwrap_or_default(),
            approval
                .modified_payload
                .as_ref()
                .and_then(|payload| payload.get("objective"))
                .and_then(Value::as_str)
                .unwrap_or("")
        )),
    );
    (
        StatusCode::CREATED,
        Json(serde_json::json!({
            "approval": approval,
            "next_actions": {
                "approve": format!("/api/v1/approvals/{id}/respond"),
                "impact": format!("/api/v1/approvals/{id}/impact"),
                "execute_after_approval": [
                    "/api/v1/ansible/executions",
                    "/api/v1/terraform/runs",
                    "/api/v1/healing/plans"
                ]
            }
        })),
    )
        .into_response()
}

pub(crate) async fn respond_approval_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ApprovalResponseRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let mut backend = state.backend.write().await;
    let Some(approval) = backend.approvals.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"approval not found"})),
        )
            .into_response();
    };

    if !approval.is_active() && approval.status != ApprovalStatus::Approved {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"approval is not active", "status": approval.status})),
        )
            .into_response();
    }

    approval.respond(
        &session.username,
        body.response,
        body.layer,
        body.evidence,
        body.modified_payload,
        body.defer_minutes,
    );
    let response = approval.clone();
    drop(backend);
    persist_backend_record(&state, "approvals", &id, &response);
    let _notifications =
        record_approval_notifications(&state, &response, "approval.responded").await;
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "RESPOND_APPROVAL",
        &id,
        response.status == ApprovalStatus::Approved
            || response.status == ApprovalStatus::Pending
            || response.status == ApprovalStatus::Deferred,
        Some(format!("status={:?}", response.status)),
    );
    Json(response).into_response()
}

pub(crate) async fn get_approval_impact_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            match backend.approvals.get(&id) {
                Some(approval) => Json(&approval.impact).into_response(),
                None => (
                    StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"error":"approval not found"})),
                )
                    .into_response(),
            }
        }
    }
}

pub(crate) async fn list_jobs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let status_filter = query
                .get("status")
                .map(|status| status.to_ascii_lowercase());
            let backend = state.backend.read().await;
            let jobs: Vec<BackgroundJob> = backend
                .jobs
                .values()
                .filter(|job| {
                    status_filter
                        .as_ref()
                        .map(|filter| format!("{:?}", job.status).to_ascii_lowercase() == *filter)
                        .unwrap_or(true)
                })
                .cloned()
                .collect();
            Json(serde_json::json!({"jobs": jobs, "count": jobs.len()})).into_response()
        }
    }
}

pub(crate) async fn create_job_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateJobRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let is_mutating = body
        .payload
        .get("mutating")
        .and_then(Value::as_bool)
        .unwrap_or(false);
    if is_mutating {
        let backend = state.backend.read().await;
        if !body
            .approval_id
            .as_deref()
            .map(|id| approval_is_approved(&backend, id))
            .unwrap_or(false)
        {
            return mutation_blocked_response(body.approval_id.as_deref());
        }
    }

    let job = BackgroundJob::queued(
        workspace_id(body.workspace_id),
        body.job_type,
        body.payload,
        body.priority.unwrap_or(100),
    );
    let id = job.id.clone();
    state
        .backend
        .write()
        .await
        .jobs
        .insert(id.clone(), job.clone());
    persist_backend_record(&state, "jobs", &id, &job);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_JOB",
        &id,
        true,
    );
    (StatusCode::CREATED, Json(job)).into_response()
}

pub(crate) async fn start_job_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    let Some(job) = backend.jobs.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"job not found"})),
        )
            .into_response();
    };
    job.status = JobStatus::Running;
    job.attempts += 1;
    job.started_at = Some(chrono::Utc::now());
    let response = job.clone();
    drop(backend);
    persist_backend_record(&state, "jobs", &id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "START_JOB",
        &id,
        true,
    );
    Json(response).into_response()
}

pub(crate) async fn complete_job_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    let Some(job) = backend.jobs.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"job not found"})),
        )
            .into_response();
    };
    job.status = JobStatus::Completed;
    job.finished_at = Some(chrono::Utc::now());
    let response = job.clone();
    drop(backend);
    persist_backend_record(&state, "jobs", &id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "COMPLETE_JOB",
        &id,
        true,
    );
    Json(response).into_response()
}

pub(crate) async fn fail_job_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<JobFailureRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    let Some(job) = backend.jobs.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"job not found"})),
        )
            .into_response();
    };
    job.error = Some(body.error.clone());
    if body.retry && job.attempts < job.max_attempts {
        job.status = JobStatus::Retrying;
    } else {
        job.status = JobStatus::DeadLetter;
        job.dead_letter_reason = Some(body.error);
        job.finished_at = Some(chrono::Utc::now());
    }
    let response = job.clone();
    drop(backend);
    persist_backend_record(&state, "jobs", &id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "FAIL_JOB",
        &id,
        false,
    );
    Json(response).into_response()
}

pub(crate) async fn dead_letter_jobs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let jobs: Vec<BackgroundJob> = backend
                .jobs
                .values()
                .filter(|job| job.status == JobStatus::DeadLetter)
                .cloned()
                .collect();
            Json(serde_json::json!({"jobs": jobs, "count": jobs.len()})).into_response()
        }
    }
}

pub(crate) async fn list_backups_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let backups: Vec<BackupRecord> = backend.backups.values().cloned().collect();
            Json(serde_json::json!({"backups": backups, "count": backups.len()})).into_response()
        }
    }
}

pub(crate) async fn create_backup_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateBackupRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let job = BackgroundJob::queued(
        workspace_id.clone(),
        "backup".to_string(),
        serde_json::json!({
            "platform_id": body.platform_id,
            "components": body.components,
            "namespaces": body.namespaces,
            "mutating": false
        }),
        50,
    );
    let record = BackupRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        platform_id: body.platform_id,
        status: JobStatus::Queued,
        components: body.components.unwrap_or_default(),
        namespaces: body.namespaces.unwrap_or_default(),
        job_id: job.id.clone(),
        approval_id: body.approval_id,
        created_at: chrono::Utc::now(),
    };
    let job_snapshot = job.clone();
    let mut backend = state.backend.write().await;
    backend.jobs.insert(job.id.clone(), job);
    backend.backups.insert(record.id.clone(), record.clone());
    drop(backend);
    persist_backend_record(&state, "jobs", &job_snapshot.id, &job_snapshot);
    persist_backend_record(&state, "backups", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_BACKUP",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn create_restore_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<RestoreRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    if !approval_is_approved(&backend, &body.approval_id) {
        return mutation_blocked_response(Some(&body.approval_id));
    }
    let job = BackgroundJob::queued(
        DEFAULT_WORKSPACE_ID.to_string(),
        "restore".to_string(),
        serde_json::json!({
            "backup_id": body.backup_id,
            "platform_id": body.platform_id,
            "approval_id": body.approval_id,
            "mutating": true
        }),
        10,
    );
    let response = job.clone();
    backend.jobs.insert(job.id.clone(), job);
    drop(backend);
    persist_backend_record(&state, "jobs", &response.id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_RESTORE",
        &response.id,
        true,
    );
    (StatusCode::CREATED, Json(response)).into_response()
}

pub(crate) async fn list_scans_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let scans: Vec<SecurityScanRecord> = backend.scans.values().cloned().collect();
            Json(serde_json::json!({"scans": scans, "count": scans.len()})).into_response()
        }
    }
}

pub(crate) async fn create_scan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateScanRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let job = BackgroundJob::queued(
        workspace_id.clone(),
        "security_scan".to_string(),
        serde_json::json!({
            "platform_id": body.platform_id,
            "scan_type": body.scan_type,
            "scanner_name": body.scanner_name,
            "mutating": false
        }),
        40,
    );
    let scan = SecurityScanRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        platform_id: body.platform_id,
        scan_type: body.scan_type,
        scanner_name: body.scanner_name,
        status: JobStatus::Queued,
        job_id: job.id.clone(),
        created_at: chrono::Utc::now(),
    };
    let job_snapshot = job.clone();
    let mut backend = state.backend.write().await;
    backend.jobs.insert(job.id.clone(), job);
    backend.scans.insert(scan.id.clone(), scan.clone());
    drop(backend);
    persist_backend_record(&state, "jobs", &job_snapshot.id, &job_snapshot);
    persist_backend_record(&state, "scans", &scan.id, &scan);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_SECURITY_SCAN",
        &scan.id,
        true,
    );
    (StatusCode::CREATED, Json(scan)).into_response()
}

pub(crate) async fn list_vulnerabilities_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let vulnerabilities: Vec<VulnerabilityRecord> =
                backend.vulnerabilities.values().cloned().collect();
            Json(serde_json::json!({"vulnerabilities": vulnerabilities, "count": vulnerabilities.len()})).into_response()
        }
    }
}

pub(crate) async fn list_knowledge_nodes_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let nodes: Vec<KnowledgeNode> = backend.knowledge_nodes.values().cloned().collect();
            Json(serde_json::json!({"nodes": nodes, "count": nodes.len()})).into_response()
        }
    }
}

pub(crate) async fn create_knowledge_node_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateKnowledgeNodeRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let node = KnowledgeNode {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        category: body.category,
        title: body.title,
        body: body.body,
        tags: body.tags,
        related: body.related,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .knowledge_nodes
        .insert(node.id.clone(), node.clone());
    persist_backend_record(&state, "knowledge_nodes", &node.id, &node);
    audit(
        &state,
        &session.username,
        &session.role,
        "CREATE_KNOWLEDGE_NODE",
        &node.id,
        true,
    );
    (StatusCode::CREATED, Json(node)).into_response()
}

pub(crate) async fn search_knowledge_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(query): Query<HashMap<String, String>>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let needle = query
                .get("q")
                .cloned()
                .unwrap_or_default()
                .to_ascii_lowercase();
            let backend = state.backend.read().await;
            let nodes: Vec<KnowledgeNode> = backend
                .knowledge_nodes
                .values()
                .filter(|node| {
                    let haystack = format!(
                        "{} {} {} {}",
                        node.category,
                        node.title,
                        node.body,
                        node.tags.join(" ")
                    );
                    needle.is_empty() || haystack.to_ascii_lowercase().contains(&needle)
                })
                .cloned()
                .collect();
            Json(serde_json::json!({"nodes": nodes, "count": nodes.len(), "query": needle}))
                .into_response()
        }
    }
}

pub(crate) async fn list_webhooks_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let webhooks: Vec<WebhookEndpoint> = backend.webhooks.values().cloned().collect();
            Json(serde_json::json!({
                "webhooks": webhooks,
                "deliveries": backend.webhook_deliveries,
                "count": webhooks.len()
            }))
            .into_response()
        }
    }
}

pub(crate) async fn create_webhook_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateWebhookRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let secret = body
        .secret
        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
    let webhook = WebhookEndpoint {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        name: body.name,
        url: body.url,
        secret_hash: hash_secret(&secret),
        secret: secret.clone(),
        events: body.events,
        enabled: true,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .webhooks
        .insert(webhook.id.clone(), webhook.clone());
    persist_backend_record(&state, "webhooks", &webhook.id, &webhook);
    audit(
        &state,
        &session.username,
        &session.role,
        "CREATE_WEBHOOK",
        &webhook.id,
        true,
    );
    (
        StatusCode::CREATED,
        Json(serde_json::json!({
            "webhook": webhook,
            "signing_secret_once": secret,
            "signature_header": "x-indrajala-signature",
            "signature_algorithm": "hmac-sha256(signing_key=sha256(secret), body)"
        })),
    )
        .into_response()
}

pub(crate) async fn test_webhook_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    let Some(webhook) = backend.webhooks.get(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"webhook not found"})),
        )
            .into_response();
    };
    let delivery = WebhookDelivery {
        id: uuid::Uuid::new_v4().to_string(),
        webhook_id: webhook.id.clone(),
        event: "test".to_string(),
        status: JobStatus::Queued,
        attempts: 0,
        response_status: None,
        error: None,
        created_at: chrono::Utc::now(),
    };
    backend.webhook_deliveries.push(delivery.clone());
    drop(backend);
    persist_backend_record(&state, "webhook_deliveries", &delivery.id, &delivery);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_WEBHOOK_TEST",
        &id,
        true,
    );
    Json(delivery).into_response()
}

pub(crate) async fn incoming_webhook_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    body: Bytes,
) -> impl IntoResponse {
    let mut backend = state.backend.write().await;
    let Some(webhook) = backend.webhooks.get(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"error":"webhook not found"})),
        )
            .into_response();
    };
    if !webhook.enabled {
        return (
            StatusCode::GONE,
            Json(serde_json::json!({"error":"webhook disabled"})),
        )
            .into_response();
    }
    let expected = webhook_signature(&webhook.secret_hash, &body);
    let signature = headers
        .get("x-indrajala-signature")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    if signature != expected {
        return (
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"invalid webhook signature"})),
        )
            .into_response();
    }

    let payload: Value = serde_json::from_slice(&body)
        .unwrap_or_else(|_| serde_json::json!({"raw_bytes": body.len()}));
    let job = BackgroundJob::queued(
        webhook.workspace_id.clone(),
        "incoming_webhook".to_string(),
        payload,
        80,
    );
    backend.jobs.insert(job.id.clone(), job.clone());
    persist_backend_record(&state, "jobs", &job.id, &job);
    Json(serde_json::json!({"status":"accepted","job": job})).into_response()
}

pub(crate) async fn list_plugins_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let plugins: Vec<PluginDescriptor> = backend.plugins.values().cloned().collect();
            Json(serde_json::json!({"plugins": plugins, "count": plugins.len()})).into_response()
        }
    }
}

pub(crate) async fn create_plugin_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreatePluginRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let plugin = PluginDescriptor {
        id: uuid::Uuid::new_v4().to_string(),
        name: body.name,
        version: body.version,
        platform_types: body.platform_types,
        runtime: body.runtime,
        checksum: body.checksum,
        entrypoint: body.entrypoint,
        signature: body.signature,
        sandbox: body.sandbox,
        runtime_config: body.runtime_config,
        enabled: body.enabled,
    };
    state
        .backend
        .write()
        .await
        .plugins
        .insert(plugin.id.clone(), plugin.clone());
    persist_backend_record(&state, "plugins", &plugin.id, &plugin);
    audit(
        &state,
        &session.username,
        &session.role,
        "REGISTER_PLUGIN",
        &plugin.id,
        true,
    );
    (StatusCode::CREATED, Json(plugin)).into_response()
}

pub(crate) async fn create_secret_rotation_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<SecretRotationRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    if !approval_is_approved(&backend, &body.approval_id) {
        return mutation_blocked_response(Some(&body.approval_id));
    }
    let record = SecretRotationRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        platform_id: body.platform_id,
        secret_kind: body.secret_kind,
        status: JobStatus::Queued,
        approval_id: Some(body.approval_id),
        zero_downtime: body.zero_downtime,
        created_at: chrono::Utc::now(),
    };
    backend
        .secret_rotations
        .insert(record.id.clone(), record.clone());
    drop(backend);
    persist_backend_record(&state, "secret_rotations", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_SECRET_ROTATION",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_secret_rotations_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let records: Vec<SecretRotationRecord> =
                backend.secret_rotations.values().cloned().collect();
            Json(serde_json::json!({"rotations": records, "count": records.len()})).into_response()
        }
    }
}

pub(crate) async fn prerequisite_catalog_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let manifest = state.prerequisites.manifest().await.unwrap_or_default();
            Json(serde_json::json!({
                "root_dir": state.prerequisites.root_dir(),
                "managed_catalog": default_managed_prerequisites(),
                "runtime_catalog": default_runtime_prerequisites(),
                "runtime_status": state.prerequisites.runtime_catalog_status(),
                "airgap_bundle_plan": default_airgap_bundle_plan(),
                "installed": manifest.records,
            }))
            .into_response()
        }
    }
}

pub(crate) async fn runtime_prerequisite_catalog_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => Json(serde_json::json!({
            "root_dir": state.prerequisites.root_dir(),
            "catalog": default_runtime_prerequisites(),
            "status": state.prerequisites.runtime_catalog_status(),
            "airgap_bundle_plan": state.prerequisites.airgap_bundle_plan(&[]),
        }))
        .into_response(),
    }
}

pub(crate) async fn runtime_prerequisite_bundle_plan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<RuntimePrerequisiteBundleRequest>,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => Json(state.prerequisites.airgap_bundle_plan(&body.ids)).into_response(),
    }
}

pub(crate) async fn ensure_prerequisite_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<EnsurePrerequisiteRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match state.prerequisites.ensure(&body.spec).await {
        Ok(record) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "ENSURE_PREREQUISITE",
                &record.spec.name,
                true,
            );
            Json(serde_json::json!({"status":"ready", "record": record})).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"status":"error", "message": error.to_string()})),
        )
            .into_response(),
    }
}

pub(crate) async fn ensure_prerequisites_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<EnsurePrerequisitesRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    match state.prerequisites.ensure_all(&body.specs).await {
        Ok(records) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "ENSURE_PREREQUISITES",
                "managed-prerequisites",
                true,
            );
            Json(serde_json::json!({"status":"ready", "records": records})).into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"status":"error", "message": error.to_string()})),
        )
            .into_response(),
    }
}

pub(crate) async fn ensure_runtime_prerequisites_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<EnsureRuntimePrerequisitesRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let options = PrerequisiteInstallOptions {
        ids: body.ids,
        mode: body.mode,
        dry_run: body.dry_run,
        allow_sudo: body.allow_sudo,
        bundle_dirs: body.bundle_dirs,
    };
    match state
        .prerequisites
        .ensure_runtime_prerequisites(&options)
        .await
    {
        Ok(reports) => {
            audit(
                &state,
                &session.username,
                &session.role,
                "ENSURE_RUNTIME_PREREQUISITES",
                "runtime-prerequisites",
                true,
            );
            Json(serde_json::json!({
                "status": "ready",
                "mode": options.mode,
                "dry_run": options.dry_run,
                "reports": reports
            }))
            .into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({"status":"error", "message": error.to_string()})),
        )
            .into_response(),
    }
}

pub(crate) async fn list_stack_updates_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let updates: Vec<StackUpdateRecord> = state
                .backend
                .read()
                .await
                .stack_updates
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({
                "official_targets": default_stack_update_targets(),
                "updates": updates,
                "count": updates.len()
            }))
            .into_response()
        }
    }
}

pub(crate) async fn check_stack_updates_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CheckStackUpdatesRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let targets = if body.targets.is_empty() {
        default_stack_update_targets()
    } else {
        body.targets
    };
    let recommendations = state.version_updates.check_all(targets).await;
    let mut records = Vec::with_capacity(recommendations.len());
    let mut jobs = Vec::new();

    for recommendation in recommendations {
        let should_queue = body.auto_queue_jobs
            && recommendation.target.auto_apply
            && recommendation.decision == UpdateDecision::UpdateAvailable;
        let job = if should_queue {
            Some(BackgroundJob::queued(
                workspace_id.clone(),
                "stack_update".to_string(),
                serde_json::json!({
                    "target": recommendation.target,
                    "latest_stable_version": recommendation.latest_stable_version,
                    "source": "official_stable",
                    "mutating": false
                }),
                30,
            ))
        } else {
            None
        };
        let record = StackUpdateRecord {
            id: uuid::Uuid::new_v4().to_string(),
            workspace_id: workspace_id.clone(),
            target_name: recommendation.target.name.clone(),
            current_version: recommendation.target.current_version.clone(),
            latest_stable_version: recommendation.latest_stable_version.clone(),
            decision: format!("{:?}", recommendation.decision).to_ascii_lowercase(),
            official_site: recommendation.target.official_site.clone(),
            auto_apply: recommendation.target.auto_apply,
            status: if job.is_some() {
                JobStatus::Queued
            } else {
                JobStatus::Completed
            },
            job_id: job.as_ref().map(|job| job.id.clone()),
            checked_at: chrono::Utc::now(),
        };
        let mut backend = state.backend.write().await;
        if let Some(job) = job {
            jobs.push(job.clone());
            backend.jobs.insert(job.id.clone(), job);
        }
        backend
            .stack_updates
            .insert(record.id.clone(), record.clone());
        drop(backend);
        persist_backend_record(&state, "stack_updates", &record.id, &record);
        if let Some(job) = jobs.last() {
            persist_backend_record(&state, "jobs", &job.id, job);
        }
        records.push(record);
    }

    audit(
        &state,
        &session.username,
        &session.role,
        "CHECK_STACK_UPDATES",
        "official-stable-sources",
        true,
    );
    Json(serde_json::json!({"records": records, "queued_jobs": jobs, "count": records.len()}))
        .into_response()
}

pub(crate) async fn list_execution_plans_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let plans: Vec<ExecutionPlanRecord> = state
                .backend
                .read()
                .await
                .execution_plans
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"plans": plans, "count": plans.len()})).into_response()
        }
    }
}

pub(crate) async fn create_execution_plan_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateExecutionPlanRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let steps = if body.steps.is_empty() {
        vec![ExecutionStepRecord {
            step_number: 1,
            title: "Analyze goal and generate dry-run plan".to_string(),
            action_type: "verify".to_string(),
            action_payload: serde_json::json!({"goal": body.goal, "dry_run": true}),
            approval_required: false,
            rollback_action: None,
        }]
    } else {
        body.steps
    };
    let mutating = steps.iter().any(|step| step.approval_required);
    if mutating {
        let backend = state.backend.read().await;
        if !body
            .approval_id
            .as_deref()
            .map(|id| approval_is_approved(&backend, id))
            .unwrap_or(false)
        {
            return mutation_blocked_response(body.approval_id.as_deref());
        }
    }
    let plan = ExecutionPlanRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        title: body.title,
        goal: body.goal,
        platform_id: body.platform_id,
        steps,
        status: JobStatus::Queued,
        approval_id: body.approval_id,
        dry_run_result: serde_json::json!({
            "read_only_default": true,
            "mutation_guard": "five_layer_approval_required",
            "validated": true
        }),
        created_by: session.username.clone(),
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .execution_plans
        .insert(plan.id.clone(), plan.clone());
    persist_backend_record(&state, "execution_plans", &plan.id, &plan);
    audit(
        &state,
        &session.username,
        &session.role,
        "CREATE_EXECUTION_PLAN",
        &plan.id,
        true,
    );
    (StatusCode::CREATED, Json(plan)).into_response()
}

pub(crate) async fn list_exports_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let exports: Vec<ExportRecord> = state
                .backend
                .read()
                .await
                .exports
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"exports": exports, "count": exports.len()})).into_response()
        }
    }
}

pub(crate) async fn create_export_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateExportRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let allowed = backend_capabilities().export_formats;
    if !allowed.contains(&body.format) {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error":"unsupported export format", "allowed": allowed})),
        )
            .into_response();
    }
    let workspace_id = workspace_id(body.workspace_id);
    let job = BackgroundJob::queued(
        workspace_id.clone(),
        "export".to_string(),
        serde_json::json!({
            "format": body.format,
            "destination": body.destination,
            "payload": body.payload,
            "mutating": false
        }),
        70,
    );
    let export_id = uuid::Uuid::new_v4().to_string();
    let artifact = match export_artifact_bytes(&body.format, &body.payload) {
        Ok(bytes) => bytes,
        Err(error) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(serde_json::json!({"error": error})),
            )
                .into_response();
        }
    };
    let artifact_dir = automation_root(&state, "exports").join(&workspace_id);
    if let Err(error) = tokio::fs::create_dir_all(&artifact_dir).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response();
    }
    let artifact_path =
        artifact_dir.join(format!("{}.{}", export_id, export_extension(&body.format)));
    if let Err(error) = tokio::fs::write(&artifact_path, &artifact).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response();
    }
    let payload_with_artifact = serde_json::json!({
        "request_payload": body.payload,
        "artifact_path": artifact_path.display().to_string(),
        "artifact_bytes": artifact.len(),
        "generator": "indrajala-native"
    });
    let export = ExportRecord {
        id: export_id,
        workspace_id,
        format: body.format,
        destination: body.destination,
        status: JobStatus::Completed,
        job_id: job.id.clone(),
        payload: payload_with_artifact,
        created_at: chrono::Utc::now(),
    };
    let mut job_snapshot = job.clone();
    job_snapshot.status = JobStatus::Completed;
    job_snapshot.finished_at = Some(chrono::Utc::now());
    let mut backend = state.backend.write().await;
    backend
        .jobs
        .insert(job_snapshot.id.clone(), job_snapshot.clone());
    backend.exports.insert(export.id.clone(), export.clone());
    drop(backend);
    persist_backend_record(&state, "jobs", &job_snapshot.id, &job_snapshot);
    persist_backend_record(&state, "exports", &export.id, &export);
    audit(
        &state,
        &session.username,
        &session.role,
        "QUEUE_EXPORT",
        &export.id,
        true,
    );
    (StatusCode::CREATED, Json(export)).into_response()
}

pub(crate) async fn list_sla_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<SlaRecord> = state.backend.read().await.sla_records.clone();
            Json(serde_json::json!({"sla_records": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn list_costs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<CostRecord> = state.backend.read().await.cost_records.clone();
            Json(serde_json::json!({"cost_records": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn list_terraform_runs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let runs: Vec<TerraformRunRecord> = state
                .backend
                .read()
                .await
                .terraform_runs
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"terraform_runs": runs, "count": runs.len()})).into_response()
        }
    }
}

pub(crate) async fn run_terraform_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<TerraformRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let run_type = body.run_type.unwrap_or_else(|| "plan".to_string());
    if matches!(run_type.as_str(), "apply" | "destroy") {
        let backend = state.backend.read().await;
        if !body
            .approval_id
            .as_deref()
            .map(|id| approval_is_approved(&backend, id))
            .unwrap_or(false)
        {
            return mutation_blocked_response(body.approval_id.as_deref());
        }
    }
    let workspace_id = workspace_id(body.workspace_id);
    let run_id = uuid::Uuid::new_v4().to_string();
    let working_dir = automation_root(&state, "terraform").join(safe_segment(&body.workspace_name));
    if let Err(error) = write_text_files(&working_dir, &body.files).await {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error": error})),
        )
            .into_response();
    }
    if body.files.is_empty() && !working_dir.join("main.tf").exists() {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error":"terraform files are required for a new workspace"})),
        )
            .into_response();
    }

    let mut command_log = if sandbox_runner_url().is_some() && !body.files.is_empty() {
        let mut commands = vec!["terraform init -input=false -no-color".to_string()];
        let mut args = match run_type.as_str() {
            "apply" => vec![
                "apply".to_string(),
                "-input=false".to_string(),
                "-no-color".to_string(),
                "-auto-approve".to_string(),
            ],
            "destroy" => vec![
                "destroy".to_string(),
                "-input=false".to_string(),
                "-no-color".to_string(),
                "-auto-approve".to_string(),
            ],
            _ => vec![
                "plan".to_string(),
                "-input=false".to_string(),
                "-no-color".to_string(),
                "-out=plan.tfplan".to_string(),
            ],
        };
        args.extend(terraform_var_args(&body.variables));
        commands.push(format!("terraform {}", args.join(" ")));
        run_sandbox_commands(
            &format!("sandbox:terraform:{}", body.workspace_name),
            body.files.clone(),
            commands,
            420,
        )
        .await
        .unwrap_or_default()
    } else {
        let mut local_log = Vec::new();
        local_log.push(
            run_command(
                &working_dir,
                "terraform",
                vec![
                    "init".to_string(),
                    "-input=false".to_string(),
                    "-no-color".to_string(),
                ],
                None,
                120,
            )
            .await,
        );
        if command_ok(local_log.last().expect("init command exists")) {
            let mut args = match run_type.as_str() {
                "apply" => vec![
                    "apply".to_string(),
                    "-input=false".to_string(),
                    "-no-color".to_string(),
                    "-auto-approve".to_string(),
                ],
                "destroy" => vec![
                    "destroy".to_string(),
                    "-input=false".to_string(),
                    "-no-color".to_string(),
                    "-auto-approve".to_string(),
                ],
                _ => vec![
                    "plan".to_string(),
                    "-input=false".to_string(),
                    "-no-color".to_string(),
                    "-out=plan.tfplan".to_string(),
                ],
            };
            args.extend(terraform_var_args(&body.variables));
            local_log.push(run_command(&working_dir, "terraform", args, None, 300).await);
        }
        local_log
    };
    if command_log.is_empty() {
        command_log.push(CommandRunOutput {
            program: "sandbox-runner".to_string(),
            args: vec!["terraform".to_string()],
            cwd: format!("sandbox:terraform:{}", body.workspace_name),
            exit_code: Some(1),
            stdout: String::new(),
            stderr: "sandbox runner returned no output".to_string(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        });
    }
    let error = command_error(&command_log);
    let status = if error.is_some() {
        JobStatus::Failed
    } else {
        JobStatus::Completed
    };
    let plan_output = command_log
        .last()
        .map(|output| output.stdout.clone())
        .unwrap_or_default();
    let record = TerraformRunRecord {
        id: run_id,
        workspace_id,
        workspace_name: body.workspace_name,
        run_type,
        status,
        working_dir: working_dir.display().to_string(),
        variables: body.variables,
        approval_id: body.approval_id,
        plan_path: Some(working_dir.join("plan.tfplan").display().to_string()),
        state_path: Some(working_dir.join("terraform.tfstate").display().to_string()),
        resource_changes: parse_terraform_changes(&plan_output),
        command_log,
        error,
        created_by: session.username.clone(),
        created_at: chrono::Utc::now(),
        completed_at: Some(chrono::Utc::now()),
    };
    state
        .backend
        .write()
        .await
        .terraform_runs
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "terraform_runs", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "TERRAFORM_RUN",
        &record.id,
        record.status == JobStatus::Completed,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_ansible_executions_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let executions: Vec<AnsibleExecutionRecord> = state
                .backend
                .read()
                .await
                .ansible_executions
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"ansible_executions": executions, "count": executions.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn run_ansible_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<AnsibleRunRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let risky_modules = risky_ansible_modules(&body.playbook_content);
    if !body.check_mode || !risky_modules.is_empty() {
        let backend = state.backend.read().await;
        if !body
            .approval_id
            .as_deref()
            .map(|id| approval_is_approved(&backend, id))
            .unwrap_or(false)
        {
            return mutation_blocked_response(body.approval_id.as_deref());
        }
    }
    let workspace_id = workspace_id(body.workspace_id);
    let execution_id = uuid::Uuid::new_v4().to_string();
    let work_dir = automation_root(&state, "ansible").join(&execution_id);
    if let Err(error) = tokio::fs::create_dir_all(&work_dir).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response();
    }
    let playbook_path = work_dir.join("playbook.yml");
    let inventory_path = work_dir.join("inventory.ini");
    let extra_vars_path = work_dir.join("extra_vars.json");
    if let Err(error) = tokio::fs::write(&playbook_path, &body.playbook_content).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response();
    }
    if let Err(error) = tokio::fs::write(&inventory_path, &body.inventory).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(serde_json::json!({"error": error.to_string()})),
        )
            .into_response();
    }
    let _ = tokio::fs::write(&extra_vars_path, body.extra_vars.to_string()).await;
    let mut command_log = if sandbox_runner_url().is_some() {
        let mut files = HashMap::new();
        files.insert("playbook.yml".to_string(), body.playbook_content.clone());
        files.insert("inventory.ini".to_string(), body.inventory.clone());
        files.insert("extra_vars.json".to_string(), body.extra_vars.to_string());
        let mut commands =
            vec!["ansible-playbook --syntax-check -i inventory.ini playbook.yml".to_string()];
        let mut run =
            "ansible-playbook -i inventory.ini playbook.yml --extra-vars @extra_vars.json"
                .to_string();
        if body.check_mode {
            run.push_str(" --check --diff");
        }
        commands.push(run);
        run_sandbox_commands(
            &format!("sandbox:ansible:{execution_id}"),
            files,
            commands,
            720,
        )
        .await
        .unwrap_or_default()
    } else {
        let mut local_log = Vec::new();
        local_log.push(
            run_command(
                &work_dir,
                "ansible-playbook",
                vec![
                    "--syntax-check".to_string(),
                    "-i".to_string(),
                    inventory_path.display().to_string(),
                    playbook_path.display().to_string(),
                ],
                None,
                120,
            )
            .await,
        );
        if command_ok(local_log.last().expect("syntax command exists")) {
            let mut args = vec![
                "-i".to_string(),
                inventory_path.display().to_string(),
                playbook_path.display().to_string(),
                "--extra-vars".to_string(),
                format!("@{}", extra_vars_path.display()),
            ];
            if body.check_mode {
                args.push("--check".to_string());
                args.push("--diff".to_string());
            }
            local_log.push(run_command(&work_dir, "ansible-playbook", args, None, 600).await);
        }
        local_log
    };
    if command_log.is_empty() {
        command_log.push(CommandRunOutput {
            program: "sandbox-runner".to_string(),
            args: vec!["ansible-playbook".to_string()],
            cwd: format!("sandbox:ansible:{execution_id}"),
            exit_code: Some(1),
            stdout: String::new(),
            stderr: "sandbox runner returned no output".to_string(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        });
    }
    let error = command_error(&command_log);
    let status = if error.is_some() {
        JobStatus::Failed
    } else {
        JobStatus::Completed
    };
    let record = AnsibleExecutionRecord {
        id: execution_id,
        workspace_id,
        platform_id: body.platform_id,
        playbook_name: body.playbook_name,
        status,
        check_mode: body.check_mode,
        approval_id: body.approval_id,
        inventory_path: inventory_path.display().to_string(),
        playbook_path: playbook_path.display().to_string(),
        extra_vars: body.extra_vars,
        risk_level: if risky_modules.is_empty() {
            "low"
        } else {
            "high"
        }
        .to_string(),
        risky_modules,
        command_log,
        task_count: body.playbook_content.matches("- name:").count() as u32,
        error,
        created_by: session.username.clone(),
        created_at: chrono::Utc::now(),
        completed_at: Some(chrono::Utc::now()),
    };
    state
        .backend
        .write()
        .await
        .ansible_executions
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "ansible_executions", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "ANSIBLE_RUN",
        &record.id,
        record.status == JobStatus::Completed,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_gitops_syncs_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let syncs: Vec<GitOpsSyncRecord> = state
                .backend
                .read()
                .await
                .gitops_syncs
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"gitops_syncs": syncs, "count": syncs.len()})).into_response()
        }
    }
}

pub(crate) async fn run_gitops_sync_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<GitOpsSyncRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    if !body.dry_run {
        let backend = state.backend.read().await;
        if !body
            .approval_id
            .as_deref()
            .map(|id| approval_is_approved(&backend, id))
            .unwrap_or(false)
        {
            return mutation_blocked_response(body.approval_id.as_deref());
        }
    }
    let workspace_id = workspace_id(body.workspace_id);
    let sync_id = uuid::Uuid::new_v4().to_string();
    let local_path = automation_root(&state, "gitops").join(hashed_segment(&body.repository_url));
    if let Some(parent) = local_path.parent() {
        let _ = tokio::fs::create_dir_all(parent).await;
    }
    let mut command_log = Vec::new();
    if local_path.join(".git").exists() {
        command_log.push(
            run_command(
                &local_path,
                "git",
                vec![
                    "fetch".to_string(),
                    "--all".to_string(),
                    "--prune".to_string(),
                ],
                None,
                120,
            )
            .await,
        );
        command_log.push(
            run_command(
                &local_path,
                "git",
                vec!["checkout".to_string(), body.branch.clone()],
                None,
                60,
            )
            .await,
        );
        command_log.push(
            run_command(
                &local_path,
                "git",
                vec!["pull".to_string(), "--ff-only".to_string()],
                None,
                120,
            )
            .await,
        );
    } else {
        command_log.push(
            run_command(
                local_path.parent().unwrap_or_else(|| FsPath::new(".")),
                "git",
                vec![
                    "clone".to_string(),
                    "--branch".to_string(),
                    body.branch.clone(),
                    body.repository_url.clone(),
                    local_path.display().to_string(),
                ],
                None,
                300,
            )
            .await,
        );
    }
    let manifest_root = body
        .path
        .as_deref()
        .map(|path| local_path.join(path))
        .unwrap_or_else(|| local_path.clone());
    let desired_resources = collect_manifest_identities(&manifest_root);
    let mut drift = Vec::new();
    if command_log.iter().all(command_ok) && !desired_resources.is_empty() {
        let mut kubectl_args = if body.dry_run {
            vec![
                "diff".to_string(),
                "-f".to_string(),
                manifest_root.display().to_string(),
            ]
        } else {
            vec![
                "apply".to_string(),
                "--server-side".to_string(),
                "-f".to_string(),
                manifest_root.display().to_string(),
            ]
        };
        if body.dry_run {
            kubectl_args.push("--server-side".to_string());
        }
        let kubectl = run_command(&local_path, "kubectl", kubectl_args, None, 240).await;
        drift.push(serde_json::json!({
            "kubectl_stdout": kubectl.stdout.clone(),
            "kubectl_stderr": kubectl.stderr.clone(),
            "exit_code": kubectl.exit_code
        }));
        command_log.push(kubectl);
    }
    let commit = run_command(
        &local_path,
        "git",
        vec!["rev-parse".to_string(), "HEAD".to_string()],
        None,
        30,
    )
    .await;
    let commit_hash = if command_ok(&commit) {
        Some(commit.stdout.trim().to_string())
    } else {
        None
    };
    command_log.push(commit);
    let error = command_error(&command_log).filter(|_| desired_resources.is_empty());
    let status = if error.is_some() {
        JobStatus::Failed
    } else {
        JobStatus::Completed
    };
    let record = GitOpsSyncRecord {
        id: sync_id,
        workspace_id,
        platform_id: body.platform_id,
        repository_url: body.repository_url,
        branch: body.branch,
        local_path: local_path.display().to_string(),
        commit_hash,
        status,
        dry_run: body.dry_run,
        approval_id: body.approval_id,
        desired_resources,
        drift,
        command_log,
        error,
        created_by: session.username.clone(),
        created_at: chrono::Utc::now(),
        completed_at: Some(chrono::Utc::now()),
    };
    state
        .backend
        .write()
        .await
        .gitops_syncs
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "gitops_syncs", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "GITOPS_SYNC",
        &record.id,
        record.status == JobStatus::Completed,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_plugin_executions_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let executions: Vec<PluginExecutionRecord> = state
                .backend
                .read()
                .await
                .plugin_executions
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"plugin_executions": executions, "count": executions.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn invoke_plugin_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PluginInvokeRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let plugin = match state.backend.read().await.plugins.get(&id).cloned() {
        Some(plugin) => plugin,
        None => {
            return (
                StatusCode::NOT_FOUND,
                Json(serde_json::json!({"error":"plugin not found"})),
            )
                .into_response()
        }
    };
    if !plugin.enabled {
        return (
            StatusCode::CONFLICT,
            Json(serde_json::json!({"error":"plugin disabled"})),
        )
            .into_response();
    }
    if plugin.runtime != "subprocess" {
        return (StatusCode::BAD_REQUEST, Json(serde_json::json!({"error":"only subprocess plugins are enabled in this build", "runtime": plugin.runtime}))).into_response();
    }
    let Some(entrypoint) = plugin.entrypoint.clone() else {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error":"plugin entrypoint is required"})),
        )
            .into_response();
    };
    if let Ok(bytes) = tokio::fs::read(&entrypoint).await {
        let digest = format!("sha256:{}", hex::encode(Sha256::digest(&bytes)));
        if plugin.checksum.starts_with("sha256:") && !plugin.checksum.eq_ignore_ascii_case(&digest)
        {
            return (StatusCode::CONFLICT, Json(serde_json::json!({"error":"plugin checksum mismatch", "expected": plugin.checksum, "actual": digest}))).into_response();
        }
    }
    let input = serde_json::json!({
        "jsonrpc": "2.0",
        "id": uuid::Uuid::new_v4().to_string(),
        "method": body.execution_type.clone().unwrap_or_else(|| "handle".to_string()),
        "params": body.input,
        "sandbox": plugin.sandbox,
    });
    let cwd = FsPath::new(&entrypoint)
        .parent()
        .unwrap_or_else(|| FsPath::new("."));
    let command = run_command(
        cwd,
        &entrypoint,
        Vec::new(),
        Some(input.to_string().into_bytes()),
        10,
    )
    .await;
    let output = serde_json::from_str::<Value>(&command.stdout)
        .unwrap_or_else(|_| serde_json::json!({"stdout": command.stdout.clone()}));
    let error = if command_ok(&command) {
        None
    } else {
        Some(command.stderr.clone())
    };
    let record = PluginExecutionRecord {
        id: uuid::Uuid::new_v4().to_string(),
        plugin_id: id,
        execution_type: body.execution_type.unwrap_or_else(|| "handle".to_string()),
        status: if error.is_some() {
            JobStatus::Failed
        } else {
            JobStatus::Completed
        },
        input,
        output,
        command_log: vec![command],
        error,
        created_at: chrono::Utc::now(),
        completed_at: Some(chrono::Utc::now()),
    };
    state
        .backend
        .write()
        .await
        .plugin_executions
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "plugin_executions", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "PLUGIN_INVOKE",
        &record.id,
        record.status == JobStatus::Completed,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_scim_reconciliations_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_scim_or_super_admin(&state, &headers).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<ScimReconciliationRecord> = state
                .backend
                .read()
                .await
                .scim_reconciliations
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"scim_reconciliations": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn reconcile_scim_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimReconciliationRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let groups = state.backend.read().await.scim_groups.clone();
    let mut users = state.users.write().await;
    let mut users_checked = 0;
    let mut users_updated = 0;
    let mut actions = Vec::new();
    if body.apply_group_roles {
        for group in groups.values().filter(|group| group.active) {
            if let Some(role) = group.role.as_deref() {
                let mapped = parse_role_key(role);
                for member_id in &group.members {
                    users_checked += 1;
                    if let Some(user) = users.get_mut(member_id) {
                        if user.role != mapped {
                            user.role = mapped.clone();
                            users_updated += 1;
                            actions.push(format!(
                                "mapped user {} to role {} from group {}",
                                user.username, role, group.display_name
                            ));
                        }
                    }
                }
            }
        }
    } else {
        users_checked = users.len() as u32;
    }
    drop(users);
    let record = ScimReconciliationRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        reconciliation_type: body.reconciliation_type,
        status: JobStatus::Completed,
        users_checked,
        users_updated,
        groups_checked: groups.len() as u32,
        conflicts_found: 0,
        actions,
        error: None,
        created_at: chrono::Utc::now(),
        completed_at: Some(chrono::Utc::now()),
    };
    state
        .backend
        .write()
        .await
        .scim_reconciliations
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "scim_reconciliations", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_RECONCILE",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_platform_discoveries_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<PlatformDiscoveryRecord> = state
                .backend
                .read()
                .await
                .platform_discoveries
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"platform_discoveries": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn discover_platform_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<PlatformDiscoveryRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let platform_type = body.platform_type.to_ascii_lowercase();
    let matrix = backend_capabilities().platform_matrix;
    let supported = matrix
        .iter()
        .flat_map(|family| family.platforms.iter())
        .any(|platform| platform.key == platform_type);
    if !supported {
        return (StatusCode::BAD_REQUEST, Json(serde_json::json!({"error":"unsupported platform type", "platform_type": platform_type}))).into_response();
    }
    let mut summary = serde_json::json!({
        "platform_type": platform_type,
        "read_only_default": true,
        "adapter_mode": "native-or-generic-readonly",
        "actions": ["ping", "scan", "collect_diagnostics", "dry_run_execute", "approval_gated_execute"],
        "config_keys": body.config.as_object().map(|object| object.keys().cloned().collect::<Vec<_>>()).unwrap_or_default(),
    });
    let mut error = None;
    if let Some(endpoint) = body.endpoint.clone() {
        match reqwest::Client::builder()
            .timeout(std::time::Duration::from_secs(10))
            .build()
        {
            Ok(client) => match client.get(&endpoint).send().await {
                Ok(response) => {
                    summary["endpoint_status"] = serde_json::json!(response.status().as_u16());
                    summary["endpoint_success"] = serde_json::json!(response.status().is_success());
                }
                Err(err) => error = Some(err.to_string()),
            },
            Err(err) => error = Some(err.to_string()),
        }
    }
    let record = PlatformDiscoveryRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        platform_type,
        endpoint: body.endpoint,
        status: if error.is_some() {
            JobStatus::Failed
        } else {
            JobStatus::Completed
        },
        summary,
        command_log: Vec::new(),
        error,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .platform_discoveries
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "platform_discoveries", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "PLATFORM_DISCOVERY",
        &record.id,
        record.status == JobStatus::Completed,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

fn notification_payload(approval: &ApprovalRequest, event: &str) -> Value {
    serde_json::json!({
        "event": event,
        "approval_id": approval.id,
        "operation": approval.action,
        "target": approval.target,
        "status": approval.status,
        "risk_score": approval.impact.risk_score,
        "impact_summary": approval.impact.summary,
        "approve_url": format!("/api/v1/approvals/{}/respond", approval.id),
        "deny_url": format!("/api/v1/approvals/{}/respond", approval.id),
        "modify_url": format!("/api/v1/approvals/{}/respond", approval.id),
        "defer_url": format!("/api/v1/approvals/{}/respond", approval.id),
    })
}

async fn record_approval_notifications(
    state: &Arc<AppState>,
    approval: &ApprovalRequest,
    event: &str,
) -> Vec<ApprovalNotificationRecord> {
    let channels: Vec<NotificationChannelRecord> = state
        .backend
        .read()
        .await
        .notification_channels
        .values()
        .filter(|channel| channel.enabled && channel.workspace_id == approval.workspace_id)
        .cloned()
        .collect();
    let payload = notification_payload(approval, event);
    let mut records = Vec::new();
    let mut backend = state.backend.write().await;
    if channels.is_empty() {
        let record = ApprovalNotificationRecord {
            id: uuid::Uuid::new_v4().to_string(),
            approval_id: approval.id.clone(),
            channel_id: None,
            channel_type: "in_app".to_string(),
            status: JobStatus::Completed,
            payload: payload.clone(),
            error: None,
            created_at: chrono::Utc::now(),
        };
        backend
            .approval_notifications
            .insert(record.id.clone(), record.clone());
        records.push(record);
    } else {
        for channel in channels {
            let record = ApprovalNotificationRecord {
                id: uuid::Uuid::new_v4().to_string(),
                approval_id: approval.id.clone(),
                channel_id: Some(channel.id.clone()),
                channel_type: channel.channel_type.clone(),
                status: JobStatus::Queued,
                payload: serde_json::json!({"channel": channel, "message": payload}),
                error: None,
                created_at: chrono::Utc::now(),
            };
            backend
                .approval_notifications
                .insert(record.id.clone(), record.clone());
            records.push(record);
        }
    }
    drop(backend);
    for record in &records {
        persist_backend_record(state, "approval_notifications", &record.id, record);
    }
    records
}

pub(crate) async fn list_notification_channels_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let channels: Vec<NotificationChannelRecord> = state
                .backend
                .read()
                .await
                .notification_channels
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"channels": channels, "count": channels.len()})).into_response()
        }
    }
}

pub(crate) async fn create_notification_channel_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateNotificationChannelRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::SuperAdmin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let allowed = ["slack", "email", "teams", "pagerduty", "in_app"];
    if !allowed.contains(&body.channel_type.as_str()) {
        return (
            StatusCode::BAD_REQUEST,
            Json(serde_json::json!({"error":"unsupported channel type", "allowed": allowed})),
        )
            .into_response();
    }
    let record = NotificationChannelRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        channel_type: body.channel_type,
        name: body.name,
        target: body.target,
        enabled: body.enabled,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .notification_channels
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "notification_channels", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "CREATE_NOTIFICATION_CHANNEL",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_approval_notifications_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Admin).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<ApprovalNotificationRecord> = state
                .backend
                .read()
                .await
                .approval_notifications
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"notifications": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn generate_config_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<GenerateConfigRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let knowledge = state.backend.read().await.knowledge_nodes.clone();
    let source_nodes: Vec<String> = knowledge
        .values()
        .filter(|node| {
            node.body.to_ascii_lowercase().contains(&body.platform_type)
                || node
                    .tags
                    .iter()
                    .any(|tag| tag.eq_ignore_ascii_case(&body.platform_type))
        })
        .map(|node| node.id.clone())
        .collect();
    let content = if body.format == "json" {
        serde_json::json!({
            "platform_type": body.platform_type,
            "read_only_default": true,
            "requirements": body.requirements,
            "generated_by": "narada-knowledge-config-generator"
        })
        .to_string()
    } else {
        format!(
            "platform_type: {}\nread_only_default: true\ngenerated_by: narada-knowledge-config-generator\nrequirements:\n{}\n",
            body.platform_type,
            body.requirements
                .iter()
                .map(|item| format!("  - {item}"))
                .collect::<Vec<_>>()
                .join("\n")
        )
    };
    let record = GeneratedConfigRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        platform_type: body.platform_type,
        format: body.format,
        content,
        source_nodes,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .generated_configs
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "generated_configs", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "GENERATE_CONFIG",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn generate_dashboard_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<GenerateDashboardRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let workspace_id = workspace_id(body.workspace_id);
    let panels = vec![
        "platform_health".to_string(),
        "sla_breach_risk".to_string(),
        "cost_by_namespace".to_string(),
        "restart_count".to_string(),
        "security_findings".to_string(),
    ];
    let content = serde_json::json!({
        "title": body.name,
        "format": body.format,
        "tags": ["indrajala", "auto-discovered"],
        "panels": panels.iter().enumerate().map(|(idx, panel)| serde_json::json!({
            "id": idx + 1,
            "title": panel,
            "type": if panel.contains("cost") { "table" } else { "timeseries" }
        })).collect::<Vec<_>>()
    });
    let record = GeneratedDashboardRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id,
        name: body.name,
        platform_id: body.platform_id,
        format: body.format,
        content,
        discovered_panels: panels,
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .generated_dashboards
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "generated_dashboards", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "GENERATE_DASHBOARD",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_rollback_revisions_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<RollbackRevisionRecord> = state
                .backend
                .read()
                .await
                .rollback_revisions
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"rollback_revisions": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn create_rollback_revision_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateRollbackRevisionRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let record = RollbackRevisionRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        workload_id: body.workload_id,
        revision: body.revision,
        manifest: body.manifest,
        rollback_plan: if body.rollback_plan.is_empty() {
            vec!["apply stored manifest with server-side dry-run first".to_string()]
        } else {
            body.rollback_plan
        },
        created_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .rollback_revisions
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "rollback_revisions", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "CREATE_ROLLBACK_REVISION",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn list_workload_restarts_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_role(&state, &headers, UserRole::Viewer).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let records: Vec<WorkloadRestartRecord> = state
                .backend
                .read()
                .await
                .workload_restarts
                .values()
                .cloned()
                .collect();
            Json(serde_json::json!({"workload_restarts": records, "count": records.len()}))
                .into_response()
        }
    }
}

pub(crate) async fn create_workload_restart_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<CreateWorkloadRestartRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let record = WorkloadRestartRecord {
        id: uuid::Uuid::new_v4().to_string(),
        workspace_id: workspace_id(body.workspace_id),
        workload_id: body.workload_id,
        namespace: body.namespace,
        restart_count: body.restart_count,
        reason: body.reason,
        observed_at: chrono::Utc::now(),
    };
    state
        .backend
        .write()
        .await
        .workload_restarts
        .insert(record.id.clone(), record.clone());
    persist_backend_record(&state, "workload_restarts", &record.id, &record);
    audit(
        &state,
        &session.username,
        &session.role,
        "UPSERT_WORKLOAD_RESTART",
        &record.id,
        true,
    );
    (StatusCode::CREATED, Json(record)).into_response()
}

pub(crate) async fn scim_list_users_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_scim_or_super_admin(&state, &headers).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let users = state.users.read().await;
            let resources: Vec<Value> = users.values().map(scim_user_value).collect();
            Json(serde_json::json!({
                "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
                "totalResults": resources.len(),
                "Resources": resources,
                "startIndex": 1,
                "itemsPerPage": resources.len(),
            }))
            .into_response()
        }
    }
}

pub(crate) async fn scim_get_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_scim_or_super_admin(&state, &headers).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let users = state.users.read().await;
            match users.get(&id) {
                Some(user) => Json(scim_user_value(user)).into_response(),
                None => (
                    StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"detail":"SCIM user not found"})),
                )
                    .into_response(),
            }
        }
    }
}

pub(crate) async fn scim_create_user_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimUserRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let id = uuid::Uuid::new_v4().to_string();
    let user = scim_user_from_request(id.clone(), body);
    state.users.write().await.insert(id.clone(), user.clone());
    persist_backend_record(&state, "users", &id, &user);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_CREATE_USER",
        &id,
        true,
    );
    (StatusCode::CREATED, Json(scim_user_value(&user))).into_response()
}

pub(crate) async fn scim_replace_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimUserRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut users = state.users.write().await;
    let Some(existing) = users.get(&id).cloned() else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"detail":"SCIM user not found"})),
        )
            .into_response();
    };
    let mut replacement = scim_user_from_request(id.clone(), body);
    replacement.password_hash = existing.password_hash;
    replacement.created_at = existing.created_at;
    replacement.last_login = existing.last_login;
    users.insert(id.clone(), replacement.clone());
    drop(users);
    persist_backend_record(&state, "users", &id, &replacement);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_REPLACE_USER",
        &id,
        true,
    );
    Json(scim_user_value(&replacement)).into_response()
}

pub(crate) async fn scim_patch_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimPatchRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut users = state.users.write().await;
    let Some(user) = users.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"detail":"SCIM user not found"})),
        )
            .into_response();
    };
    apply_scim_user_patch(user, &body.operations);
    let response = scim_user_value(user);
    let persisted = user.clone();
    drop(users);
    persist_backend_record(&state, "users", &id, &persisted);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_PATCH_USER",
        &id,
        true,
    );
    Json(response).into_response()
}

pub(crate) async fn scim_delete_user_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let removed = state.users.write().await.remove(&id).is_some();
    if removed {
        delete_backend_record(&state, "users", &id);
    }
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_DELETE_USER",
        &id,
        removed,
    );
    Json(serde_json::json!({"removed": removed})).into_response()
}

pub(crate) async fn scim_list_groups_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_scim_or_super_admin(&state, &headers).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            let resources: Vec<Value> =
                backend.scim_groups.values().map(scim_group_value).collect();
            Json(serde_json::json!({
                "schemas": ["urn:ietf:params:scim:api:messages:2.0:ListResponse"],
                "totalResults": resources.len(),
                "Resources": resources,
                "startIndex": 1,
                "itemsPerPage": resources.len(),
            }))
            .into_response()
        }
    }
}

pub(crate) async fn scim_create_group_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimGroupRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let now = chrono::Utc::now();
    let group = ScimGroupRecord {
        id: uuid::Uuid::new_v4().to_string(),
        display_name: body.display_name,
        members: body
            .members
            .into_iter()
            .map(|member| member.value)
            .collect(),
        role: body.role,
        external_id: body.external_id,
        active: body.active.unwrap_or(true),
        created_at: now,
        updated_at: now,
    };
    state
        .backend
        .write()
        .await
        .scim_groups
        .insert(group.id.clone(), group.clone());
    persist_backend_record(&state, "scim_groups", &group.id, &group);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_CREATE_GROUP",
        &group.id,
        true,
    );
    (StatusCode::CREATED, Json(scim_group_value(&group))).into_response()
}

pub(crate) async fn scim_get_group_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    match require_scim_or_super_admin(&state, &headers).await {
        Err(error) => error.into_response(),
        Ok(_) => {
            let backend = state.backend.read().await;
            match backend.scim_groups.get(&id) {
                Some(group) => Json(scim_group_value(group)).into_response(),
                None => (
                    StatusCode::NOT_FOUND,
                    Json(serde_json::json!({"detail":"SCIM group not found"})),
                )
                    .into_response(),
            }
        }
    }
}

pub(crate) async fn scim_patch_group_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<ScimPatchRequest>,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let mut backend = state.backend.write().await;
    let Some(group) = backend.scim_groups.get_mut(&id) else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({"detail":"SCIM group not found"})),
        )
            .into_response();
    };
    apply_scim_group_patch(group, &body.operations);
    let response = group.clone();
    drop(backend);
    persist_backend_record(&state, "scim_groups", &id, &response);
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_PATCH_GROUP",
        &id,
        true,
    );
    Json(scim_group_value(&response)).into_response()
}

pub(crate) async fn scim_delete_group_handler(
    Path(id): Path<String>,
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_scim_or_super_admin(&state, &headers).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };
    let removed = state
        .backend
        .write()
        .await
        .scim_groups
        .remove(&id)
        .is_some();
    if removed {
        delete_backend_record(&state, "scim_groups", &id);
    }
    audit(
        &state,
        &session.username,
        &session.role,
        "SCIM_DELETE_GROUP",
        &id,
        removed,
    );
    Json(serde_json::json!({"removed": removed})).into_response()
}

fn scim_user_from_request(id: String, body: ScimUserRequest) -> IndrajalaUser {
    let email = body
        .emails
        .iter()
        .find(|email| email.primary.unwrap_or(false))
        .or_else(|| body.emails.first())
        .map(|email| email.value.clone());
    IndrajalaUser {
        id,
        username: body.user_name,
        password_hash: crate::models::hash_password(&uuid::Uuid::new_v4().to_string()),
        role: body
            .role
            .as_deref()
            .map(parse_role_key)
            .unwrap_or(UserRole::Viewer),
        email,
        display_name: body.name.and_then(|name| name.formatted),
        created_at: chrono::Utc::now().to_rfc3339(),
        active: body.active.unwrap_or(true),
        last_login: None,
        force_password_change: true,
        password_reset_token: None,
        password_reset_expires_at: None,
    }
}

fn apply_scim_user_patch(user: &mut IndrajalaUser, operations: &[ScimPatchOperation]) {
    for operation in operations {
        let op = operation.op.to_ascii_lowercase();
        let path = operation
            .path
            .as_deref()
            .unwrap_or_default()
            .to_ascii_lowercase();
        if op == "replace" || op == "add" {
            if path == "active" {
                if let Some(value) = operation.value.as_bool() {
                    user.active = value;
                }
            } else if path == "name.formatted" || path == "displayname" {
                if let Some(value) = operation.value.as_str() {
                    user.display_name = Some(value.to_string());
                }
            } else if path == "emails" {
                if let Some(email) = operation
                    .value
                    .as_array()
                    .and_then(|emails| emails.first())
                    .and_then(|email| email.get("value"))
                    .and_then(Value::as_str)
                {
                    user.email = Some(email.to_string());
                }
            } else if path.is_empty() {
                if let Some(active) = operation.value.get("active").and_then(Value::as_bool) {
                    user.active = active;
                }
                if let Some(display) = operation
                    .value
                    .get("name")
                    .and_then(|name| name.get("formatted"))
                    .and_then(Value::as_str)
                {
                    user.display_name = Some(display.to_string());
                }
            }
        }
    }
}

fn apply_scim_group_patch(group: &mut ScimGroupRecord, operations: &[ScimPatchOperation]) {
    for operation in operations {
        let op = operation.op.to_ascii_lowercase();
        let path = operation
            .path
            .as_deref()
            .unwrap_or_default()
            .to_ascii_lowercase();
        match (op.as_str(), path.as_str()) {
            ("replace", "displayname") => {
                if let Some(value) = operation.value.as_str() {
                    group.display_name = value.to_string();
                }
            }
            ("replace", "active") => {
                if let Some(value) = operation.value.as_bool() {
                    group.active = value;
                }
            }
            ("add", "members") => {
                if let Some(values) = operation.value.as_array() {
                    for member in values {
                        if let Some(value) = member.get("value").and_then(Value::as_str) {
                            if !group.members.contains(&value.to_string()) {
                                group.members.push(value.to_string());
                            }
                        }
                    }
                }
            }
            ("remove", "members") => {
                if let Some(value) = operation
                    .value
                    .get("value")
                    .and_then(Value::as_str)
                    .or_else(|| operation.value.as_str())
                {
                    group.members.retain(|member| member != value);
                }
            }
            _ => {}
        }
    }
    group.updated_at = chrono::Utc::now();
}

fn scim_user_value(user: &IndrajalaUser) -> Value {
    serde_json::json!({
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:User"],
        "id": user.id,
        "userName": user.username,
        "active": user.active,
        "name": {
            "formatted": user.display_name.clone().unwrap_or_else(|| user.username.clone())
        },
        "emails": user.email.as_ref().map(|email| vec![serde_json::json!({
            "value": email,
            "primary": true
        })]).unwrap_or_default(),
        "meta": {
            "resourceType": "User",
            "created": user.created_at,
            "lastModified": user.last_login,
        }
    })
}

fn scim_group_value(group: &ScimGroupRecord) -> Value {
    serde_json::json!({
        "schemas": ["urn:ietf:params:scim:schemas:core:2.0:Group"],
        "id": group.id,
        "displayName": group.display_name,
        "externalId": group.external_id,
        "active": group.active,
        "members": group.members.iter().map(|member| serde_json::json!({
            "value": member,
            "$ref": format!("/scim/v2/Users/{member}")
        })).collect::<Vec<_>>(),
        "urn:indrajala:scim:rbac:2.0:Group": {
            "role": group.role
        },
        "meta": {
            "resourceType": "Group",
            "created": group.created_at,
            "lastModified": group.updated_at,
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn webhook_signatures_are_stable() {
        let first = webhook_signature("secret", br#"{\"event\":\"test\"}"#);
        let second = webhook_signature("secret", br#"{\"event\":\"test\"}"#);
        assert_eq!(first, second);
        assert!(first.starts_with("sha256="));
    }

    #[test]
    fn export_generators_emit_expected_binary_headers() {
        let payload = serde_json::json!({"title":"Ops Report", "widgets": []});
        let pdf = export_artifact_bytes("pdf", &payload).unwrap();
        let png = export_artifact_bytes("png", &payload).unwrap();
        let grafana = export_artifact_bytes("grafana", &payload).unwrap();
        assert!(pdf.starts_with(b"%PDF-"));
        assert!(png.starts_with(&[137, 80, 78, 71]));
        assert!(String::from_utf8(grafana)
            .unwrap()
            .contains("schemaVersion"));
    }

    #[test]
    fn ansible_risk_detector_flags_shell_command_raw() {
        let playbook = r#"
- hosts: all
  tasks:
    - name: shell task
      shell: uptime
    - name: raw task
      raw: whoami
"#;
        let risky = risky_ansible_modules(playbook);
        assert!(risky.contains(&"shell".to_string()));
        assert!(risky.contains(&"raw".to_string()));
    }

    // ── safe_segment ──────────────────────────────────────────────────────────

    #[test]
    fn safe_segment_allows_alphanumeric_dash_underscore_dot() {
        assert_eq!(safe_segment("my-workspace_v1.0"), "my-workspace_v1.0");
    }

    #[test]
    fn safe_segment_replaces_special_chars_with_dash() {
        let result = safe_segment("prod/db:master");
        assert!(!result.contains('/'));
        assert!(!result.contains(':'));
    }

    #[test]
    fn safe_segment_trims_leading_trailing_dashes() {
        // Leading/trailing - chars are trimmed
        let result = safe_segment("!!hello!!");
        assert!(!result.starts_with('-'));
        assert!(!result.ends_with('-'));
    }

    #[test]
    fn safe_segment_truncates_to_72_chars() {
        let long = "a".repeat(100);
        assert_eq!(safe_segment(&long).len(), 72);
    }

    // ── hashed_segment ─────────────────────────────────────────────────────

    #[test]
    fn hashed_segment_appends_12_hex_chars() {
        let result = hashed_segment("my-workspace");
        let suffix = result.split('-').next_back().unwrap();
        assert_eq!(suffix.len(), 12);
        assert!(suffix.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn hashed_segment_is_deterministic() {
        assert_eq!(hashed_segment("foo"), hashed_segment("foo"));
    }

    // ── hash_secret ─────────────────────────────────────────────────────────

    #[test]
    fn hash_secret_is_64_hex_chars() {
        let h = hash_secret("my-secret");
        assert_eq!(h.len(), 64);
        assert!(h.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn hash_secret_is_deterministic() {
        assert_eq!(hash_secret("abc"), hash_secret("abc"));
    }

    #[test]
    fn hash_secret_different_inputs_produce_different_output() {
        assert_ne!(hash_secret("a"), hash_secret("b"));
    }

    // ── json_str / json_bool ─────────────────────────────────────────────────

    #[test]
    fn json_str_returns_some_for_nonempty_string() {
        let v = serde_json::json!({"key": "value"});
        assert_eq!(json_str(&v, "key"), Some("value".to_string()));
    }

    #[test]
    fn json_str_returns_none_for_empty_string() {
        let v = serde_json::json!({"key": "   "});
        assert!(json_str(&v, "key").is_none());
    }

    #[test]
    fn json_str_returns_none_for_missing_key() {
        let v = serde_json::json!({});
        assert!(json_str(&v, "missing").is_none());
    }

    #[test]
    fn json_bool_returns_value() {
        let v = serde_json::json!({"flag": true});
        assert!(json_bool(&v, "flag"));
    }

    #[test]
    fn json_bool_defaults_to_false() {
        let v = serde_json::json!({});
        assert!(!json_bool(&v, "missing"));
    }

    // ── value_string_list ────────────────────────────────────────────────────

    #[test]
    fn value_string_list_handles_string_array() {
        let v = serde_json::json!(["a", "b", "c"]);
        let list = value_string_list(Some(&v));
        assert_eq!(list, vec!["a", "b", "c"]);
    }

    #[test]
    fn value_string_list_handles_single_string() {
        let v = serde_json::json!("single");
        let list = value_string_list(Some(&v));
        assert_eq!(list, vec!["single"]);
    }

    #[test]
    fn value_string_list_returns_empty_for_none() {
        assert!(value_string_list(None).is_empty());
    }

    #[test]
    fn value_string_list_skips_empty_strings() {
        let v = serde_json::json!(["a", "", "c"]);
        let list = value_string_list(Some(&v));
        assert!(!list.contains(&"".to_string()));
    }

    #[test]
    fn value_string_list_extracts_path_field() {
        let v = serde_json::json!([{"path": "/etc/nginx.conf"}]);
        let list = value_string_list(Some(&v));
        assert_eq!(list, vec!["/etc/nginx.conf"]);
    }

    #[test]
    fn value_string_list_caps_at_twelve_entries() {
        let v: serde_json::Value =
            serde_json::json!((0..20).map(|i| format!("item{i}")).collect::<Vec<_>>());
        let list = value_string_list(Some(&v));
        assert_eq!(list.len(), 12);
    }

    // ── workspace_id ─────────────────────────────────────────────────────────

    #[test]
    fn workspace_id_returns_default_when_none() {
        assert_eq!(workspace_id(None), DEFAULT_WORKSPACE_ID);
    }

    #[test]
    fn workspace_id_returns_provided_value() {
        assert_eq!(workspace_id(Some("my-ws".to_string())), "my-ws");
    }

    // ── export_extension ─────────────────────────────────────────────────────

    #[test]
    fn export_extension_maps_known_formats() {
        assert_eq!(export_extension("grafana"), "json");
        assert_eq!(export_extension("prometheus"), "yaml");
        assert_eq!(export_extension("pdf"), "pdf");
        assert_eq!(export_extension("png"), "png");
        assert_eq!(export_extension("csv"), "csv");
        assert_eq!(export_extension("markdown"), "md");
        assert_eq!(export_extension("terraform"), "tf");
        assert_eq!(export_extension("kubernetes"), "yaml");
    }

    #[test]
    fn export_extension_unknown_format_returns_txt() {
        assert_eq!(export_extension("unknown-format"), "txt");
    }

    // ── export_artifact_bytes ─────────────────────────────────────────────────

    #[test]
    fn export_artifact_json_is_pretty_json() {
        let payload = serde_json::json!({"key": "value"});
        let bytes = export_artifact_bytes("json", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("key"));
    }

    #[test]
    fn export_artifact_html_starts_with_doctype() {
        let payload = serde_json::json!({"title": "Test Report"});
        let bytes = export_artifact_bytes("html", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.starts_with("<!doctype html>"));
        assert!(text.contains("Test Report"));
    }

    #[test]
    fn export_artifact_csv_contains_header_row() {
        let payload = serde_json::json!({});
        let bytes = export_artifact_bytes("csv", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("key,value"));
    }

    #[test]
    fn export_artifact_markdown_has_heading() {
        let payload = serde_json::json!({"title": "My Dashboard"});
        let bytes = export_artifact_bytes("markdown", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.starts_with("# My Dashboard"));
    }

    #[test]
    fn export_artifact_terraform_has_variable_block() {
        let payload = serde_json::json!({"title": "TF Test"});
        let bytes = export_artifact_bytes("terraform", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("variable"));
    }

    #[test]
    fn export_artifact_kubernetes_has_configmap_kind() {
        let payload = serde_json::json!({"title": "K8s Export"});
        let bytes = export_artifact_bytes("kubernetes", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("ConfigMap"));
    }

    #[test]
    fn export_artifact_datadog_has_layout_type() {
        let payload = serde_json::json!({"title": "DD"});
        let bytes = export_artifact_bytes("datadog", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("layout_type"));
    }

    #[test]
    fn export_artifact_newrelic_has_permissions_field() {
        let payload = serde_json::json!({"title": "NR"});
        let bytes = export_artifact_bytes("newrelic", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("permissions"));
    }

    #[test]
    fn export_artifact_prometheus_starts_with_groups() {
        let payload = serde_json::json!({"title": "Prom"});
        let bytes = export_artifact_bytes("prometheus", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.starts_with("groups:"));
    }

    #[test]
    fn export_artifact_excel_has_table_structure() {
        let payload = serde_json::json!({"title": "Excel"});
        let bytes = export_artifact_bytes("excel", &payload).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        assert!(text.contains("<table>"));
    }

    #[test]
    fn export_artifact_unknown_format_returns_err() {
        let payload = serde_json::json!({});
        assert!(export_artifact_bytes("unknown", &payload).is_err());
    }

    // ── terraform_var_args ────────────────────────────────────────────────────

    #[test]
    fn terraform_var_args_produces_flag_value_pairs() {
        let vars = serde_json::json!({"region": "us-east-1", "env": "prod"});
        let args = terraform_var_args(&vars);
        assert!(args.contains(&"-var".to_string()));
        assert!(args.contains(&"region=us-east-1".to_string()));
        assert!(args.contains(&"env=prod".to_string()));
    }

    #[test]
    fn terraform_var_args_empty_object_returns_empty() {
        let vars = serde_json::json!({});
        assert!(terraform_var_args(&vars).is_empty());
    }

    #[test]
    fn terraform_var_args_non_object_returns_empty() {
        assert!(terraform_var_args(&serde_json::json!("string")).is_empty());
    }

    // ── parse_terraform_changes ───────────────────────────────────────────────

    #[test]
    fn parse_terraform_changes_finds_plan_summary_line() {
        let output = "  + resource.foo (new)\nPlan: 3 to add, 0 to change, 0 to destroy.\n";
        let result = parse_terraform_changes(output);
        assert!(result["summary"].as_str().unwrap().contains("3 to add"));
    }

    #[test]
    fn parse_terraform_changes_falls_back_when_no_plan_line() {
        let output = "No plan line in this output";
        let result = parse_terraform_changes(output);
        assert!(result["summary"].as_str().unwrap().contains("No Terraform"));
    }

    // ── manifest_identity ─────────────────────────────────────────────────────

    #[test]
    fn manifest_identity_extracts_kind_and_name() {
        let v = serde_json::json!({
            "apiVersion": "apps/v1",
            "kind": "Deployment",
            "metadata": {"name": "nginx", "namespace": "default"}
        });
        let identity = manifest_identity(&v, "path/deploy.yaml");
        assert_eq!(identity["kind"], "Deployment");
        assert_eq!(identity["name"], "nginx");
        assert_eq!(identity["namespace"], "default");
        assert_eq!(identity["source"], "path/deploy.yaml");
    }

    // ── default_* helpers ────────────────────────────────────────────────────

    #[test]
    fn default_helpers_return_expected_values() {
        assert_eq!(default_scanner(), "trivy");
        assert_eq!(default_plugin_runtime(), "subprocess");
        assert_eq!(default_git_branch(), "main");
        assert_eq!(default_reconciliation_type(), "full");
        assert_eq!(default_yaml_format(), "yaml");
        assert_eq!(default_grafana_format(), "grafana");
        assert!(default_true());
    }

    // ── command_ok / command_error ────────────────────────────────────────────

    #[test]
    fn command_ok_returns_true_for_exit_zero() {
        let out = CommandRunOutput {
            program: "ls".into(),
            args: vec![],
            cwd: ".".into(),
            exit_code: Some(0),
            stdout: "ok".into(),
            stderr: "".into(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        };
        assert!(command_ok(&out));
    }

    #[test]
    fn command_ok_returns_false_for_nonzero_exit() {
        let out = CommandRunOutput {
            program: "false".into(),
            args: vec![],
            cwd: ".".into(),
            exit_code: Some(1),
            stdout: "".into(),
            stderr: "error".into(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        };
        assert!(!command_ok(&out));
    }

    #[test]
    fn command_error_returns_stderr_when_nonempty() {
        let out = CommandRunOutput {
            program: "cmd".into(),
            args: vec![],
            cwd: ".".into(),
            exit_code: Some(1),
            stdout: "some stdout".into(),
            stderr: "some error".into(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        };
        assert_eq!(command_error(&[out]), Some("some error".into()));
    }

    #[test]
    fn command_error_returns_stdout_when_stderr_empty() {
        let out = CommandRunOutput {
            program: "cmd".into(),
            args: vec![],
            cwd: ".".into(),
            exit_code: Some(2),
            stdout: "output text".into(),
            stderr: "".into(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        };
        assert_eq!(command_error(&[out]), Some("output text".into()));
    }

    #[test]
    fn command_error_returns_none_when_all_ok() {
        let out = CommandRunOutput {
            program: "echo".into(),
            args: vec!["hi".into()],
            cwd: ".".into(),
            exit_code: Some(0),
            stdout: "hi".into(),
            stderr: "".into(),
            timed_out: false,
            started_at: chrono::Utc::now(),
            finished_at: chrono::Utc::now(),
        };
        assert!(command_error(&[out]).is_none());
    }

    // ── split_command_for_log ─────────────────────────────────────────────────

    #[test]
    fn split_command_for_log_splits_program_from_args() {
        let (prog, args) = split_command_for_log("kubectl get pods -n default");
        assert_eq!(prog, "kubectl");
        assert_eq!(args, vec!["get", "pods", "-n", "default"]);
    }

    #[test]
    fn split_command_for_log_empty_string_uses_sandbox_default() {
        let (prog, args) = split_command_for_log("");
        assert_eq!(prog, "sandbox");
        assert!(args.is_empty());
    }

    // ── risky_ansible_modules edge cases ──────────────────────────────────────

    #[test]
    fn risky_ansible_modules_deduplicates() {
        let playbook = "  shell: cmd1\n  shell: cmd2\n";
        let risky = risky_ansible_modules(playbook);
        let shell_count = risky.iter().filter(|m| m.as_str() == "shell").count();
        assert_eq!(shell_count, 1);
    }

    #[test]
    fn risky_ansible_modules_returns_empty_for_safe_playbook() {
        let playbook = "  copy:\n    dest: /tmp/x\n  template:\n    src: x.j2\n";
        assert!(risky_ansible_modules(playbook).is_empty());
    }

    // ── payload_title ──────────────────────────────────────────────────────────

    #[test]
    fn payload_title_uses_title_field() {
        let payload = serde_json::json!({"title": "My Report"});
        assert_eq!(payload_title(&payload), "My Report");
    }

    #[test]
    fn payload_title_defaults_when_missing() {
        let payload = serde_json::json!({});
        assert!(payload_title(&payload).contains("INDRAJĀLA"));
    }

    // ── bearer_token ──────────────────────────────────────────────────────────

    #[test]
    fn bearer_token_extracts_from_authorization_header() {
        let mut headers = axum::http::HeaderMap::new();
        headers.insert(
            axum::http::header::AUTHORIZATION,
            "Bearer my-jwt-token".parse().unwrap(),
        );
        assert_eq!(bearer_token(&headers), Some("my-jwt-token".to_string()));
    }

    #[test]
    fn bearer_token_returns_none_without_header() {
        let headers = axum::http::HeaderMap::new();
        assert!(bearer_token(&headers).is_none());
    }

    #[test]
    fn bearer_token_returns_none_for_basic_auth() {
        let mut headers = axum::http::HeaderMap::new();
        headers.insert(
            axum::http::header::AUTHORIZATION,
            "Basic dXNlcjpwYXNz".parse().unwrap(),
        );
        assert!(bearer_token(&headers).is_none());
    }
}
