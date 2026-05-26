use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::FromRow;
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum UserRole {
    Owner,
    Admin,
    Operator,
    Viewer,
    Auditor,
    Readonly,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum UserStatus {
    Active,
    Inactive,
    Suspended,
    Pending,
    Locked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum MfaMethod {
    Totp,
    Sms,
    Email,
    Webauthn,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum AuthMethod {
    Token,
    UsernamePassword,
    Kubeconfig,
    ServiceAccount,
    Oidc,
    Saml,
    Ldap,
    Irsa,
    WorkloadIdentity,
    ApiKey,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum PlatformType {
    Kubernetes,
    Openshift,
    Eks,
    Aks,
    Gke,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum PlatformStatus {
    Healthy,
    Degraded,
    Critical,
    Unreachable,
    Unknown,
    Provisioning,
    Maintenance,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum BackupStatus {
    Pending,
    Running,
    Completed,
    Failed,
    Partial,
    Expired,
    Verifying,
    Verified,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum ScanType {
    Sast,
    Dast,
    Sca,
    Container,
    Secrets,
    Infra,
    Compliance,
    Cve,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum Severity {
    Info,
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
    Cancelled,
    Escalated,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum ApprovalLayer {
    Visual,
    ClickHold,
    TypeConfirm,
    Mfa,
    MultiSig,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum ApprovalResponse {
    Approve,
    Deny,
    Modify,
    Defer,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum AutonomyTier {
    Manual,
    Assisted,
    ApprovalBased,
    Conditional,
    Autonomous,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, sqlx::Type)]
#[sqlx(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
    Retrying,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Workspace {
    pub id: Uuid,
    pub name: String,
    pub slug: String,
    pub environment: String,
    pub plan: String,
    pub owner_id: Option<Uuid>,
    pub autonomy_tier: String,
    pub settings: Value,
    pub metadata: Value,
    pub ip_allowlist: Vec<String>,
    pub ip_blocklist: Vec<String>,
    pub allowed_domains: Vec<String>,
    pub max_sessions_per_user: i32,
    pub session_timeout_mins: i32,
    pub password_min_length: i32,
    pub password_require_upper: bool,
    pub password_require_digit: bool,
    pub password_require_symbol: bool,
    pub password_expiry_days: Option<i32>,
    pub mfa_required: bool,
    pub allowed_mfa_methods: Vec<String>,
    pub storage_quota_gb: i64,
    pub platform_quota: i32,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct User {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub email: String,
    pub username: String,
    pub full_name: String,
    pub password_hash: Option<String>,
    pub password_changed_at: Option<DateTime<Utc>>,
    pub role: String,
    pub status: String,
    pub mfa_enabled: bool,
    pub mfa_methods: Vec<String>,
    pub totp_secret: Option<Vec<u8>>,
    pub phone_number: Option<String>,
    pub mfa_backup_codes: Option<Vec<String>>,
    pub sso_provider: Option<String>,
    pub sso_subject: Option<String>,
    pub avatar_url: Option<String>,
    pub timezone: Option<String>,
    pub locale: Option<String>,
    pub preferences: Value,
    pub failed_login_count: i32,
    pub locked_until: Option<DateTime<Utc>>,
    pub last_login_at: Option<DateTime<Utc>>,
    pub last_active_at: Option<DateTime<Utc>>,
    pub last_login_ip: Option<String>,
    pub scim_external_id: Option<String>,
    pub scim_groups: Value,
    pub metadata: Value,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Platform {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub name: String,
    pub display_name: Option<String>,
    pub cluster_name: Option<String>,
    pub platform_type: String,
    pub environment: Option<String>,
    pub status: String,
    pub api_endpoint: Option<String>,
    pub auth_method: String,
    pub credentials: Option<Vec<u8>>,
    pub kubeconfig: Option<Vec<u8>>,
    pub version: Option<String>,
    pub region: Option<String>,
    pub provider_region: Option<String>,
    pub tags: Vec<String>,
    pub labels: Value,
    pub settings: Value,
    pub last_seen_at: Option<DateTime<Utc>>,
    pub last_scan_at: Option<DateTime<Utc>>,
    pub health_score: Option<f64>,
    pub node_count: Option<i32>,
    pub pod_count: Option<i32>,
    pub namespace_count: Option<i32>,
    pub cpu_usage: Option<f64>,
    pub memory_usage: Option<f64>,
    pub disk_usage: Option<f64>,
    pub sla_target_percent: f64,
    pub current_uptime_percent: Option<f64>,
    pub sla_breached: bool,
    pub read_only: bool,
    pub is_active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Backup {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub platform_id: Option<Uuid>,
    pub schedule_id: Option<Uuid>,
    pub name: String,
    pub backup_type: String,
    pub status: String,
    pub backup_etcd: bool,
    pub backup_workloads: bool,
    pub backup_configmaps: bool,
    pub backup_secrets: bool,
    pub backup_rbac: bool,
    pub backup_network_policies: bool,
    pub backup_persistent_volumes: bool,
    pub namespaces: Vec<String>,
    pub size_bytes: Option<i64>,
    pub object_count: Option<i32>,
    pub storage_path: Option<String>,
    pub checksum: Option<String>,
    pub encryption_key_id: Option<String>,
    pub progress_percent: i32,
    pub current_phase: Option<String>,
    pub error_message: Option<String>,
    pub started_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub expires_at: Option<DateTime<Utc>>,
    pub created_by: Option<Uuid>,
    pub idempotency_key: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Approval {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub operation: String,
    pub resource_type: String,
    pub resource_id: Option<Uuid>,
    pub title: String,
    pub description: Option<String>,
    pub risk_level: String,
    pub required_layers: Vec<String>,
    pub completed_layers: Vec<String>,
    pub status: String,
    pub impact_severity: Option<String>,
    pub estimated_downtime_secs: Option<i32>,
    pub data_loss_risk: bool,
    pub rollback_possible: bool,
    pub estimated_duration_secs: Option<i32>,
    pub rollback_plan: Option<Value>,
    pub response: Option<String>,
    pub modifications: Option<Value>,
    pub deferred_until: Option<DateTime<Utc>>,
    pub expires_at: DateTime<Utc>,
    pub payload: Value,
    pub dry_run_result: Option<Value>,
    pub requested_by: Uuid,
    pub approved_by: Option<Uuid>,
    pub rejected_by: Option<Uuid>,
    pub rejection_reason: Option<String>,
    pub required_approvers: Vec<Uuid>,
    pub completed_approvers: Vec<Uuid>,
    pub idempotency_key: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct AuditLog {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub user_id: Option<Uuid>,
    pub session_id: Option<Uuid>,
    pub action: String,
    pub resource_type: String,
    pub resource_id: Option<Uuid>,
    pub resource_name: Option<String>,
    pub outcome: String,
    pub ip_address: Option<String>,
    pub user_agent: Option<String>,
    pub request_id: Option<String>,
    pub diff: Option<Value>,
    pub metadata: Value,
    pub previous_hash: Option<String>,
    pub hash: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct BackgroundJob {
    pub id: Uuid,
    pub workspace_id: Option<Uuid>,
    pub job_type: String,
    pub payload: Value,
    pub status: String,
    pub priority: i32,
    pub attempts: i32,
    pub max_attempts: i32,
    pub last_error: Option<String>,
    pub scheduled_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub completed_at: Option<DateTime<Utc>>,
    pub dead_lettered_at: Option<DateTime<Utc>>,
    pub dead_letter_reason: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct Prediction {
    pub id: Uuid,
    pub workspace_id: Uuid,
    pub platform_id: Option<Uuid>,
    pub title: String,
    pub description: Option<String>,
    pub severity: String,
    pub confidence: f64,
    pub eta_seconds: Option<i32>,
    pub business_impact_score: Option<f64>,
    pub affected_services: Vec<String>,
    pub root_cause: Option<String>,
    pub auto_heal: bool,
    pub auto_heal_plan: Option<Value>,
    pub model_name: Option<String>,
    pub model_version: Option<String>,
    pub features: Value,
    pub status: String,
    pub resolved_at: Option<DateTime<Utc>>,
    pub created_at: DateTime<Utc>,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct ApiKey {
    pub id: Uuid,
    pub user_id: Uuid,
    pub workspace_id: Uuid,
    pub name: String,
    pub prefix: String,
    pub key_hash: String,
    pub scopes: Vec<String>,
    pub expires_at: Option<DateTime<Utc>>,
    pub last_used_at: Option<DateTime<Utc>>,
    pub last_used_ip: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateWorkspaceRequest {
    pub name: String,
    pub slug: String,
    pub environment: Option<String>,
    pub plan: Option<String>,
    pub settings: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateUserRequest {
    pub email: String,
    pub username: String,
    pub full_name: String,
    pub password: Option<String>,
    pub role: Option<UserRole>,
    pub mfa_enabled: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreatePlatformRequest {
    pub name: String,
    pub platform_type: PlatformType,
    pub environment: Option<String>,
    pub api_endpoint: Option<String>,
    pub auth_method: Option<AuthMethod>,
    pub credentials: Option<Vec<u8>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateBackupRequest {
    pub name: String,
    pub platform_id: Option<Uuid>,
    pub backup_etcd: Option<bool>,
    pub backup_workloads: Option<bool>,
    pub backup_configmaps: Option<bool>,
    pub backup_secrets: Option<bool>,
    pub namespaces: Option<Vec<String>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateApprovalRequest {
    pub operation: String,
    pub resource_type: String,
    pub resource_id: Option<Uuid>,
    pub title: String,
    pub description: Option<String>,
    pub risk_level: Option<String>,
    pub required_layers: Vec<ApprovalLayer>,
    pub payload: Value,
}
