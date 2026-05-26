use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformFamily {
    pub category: String,
    pub platforms: Vec<PlatformSupport>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformSupport {
    pub key: String,
    pub label: String,
    pub scope: Vec<String>,
    pub read_only_default: bool,
    pub adapter: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackendCapabilities {
    pub core_laws: Vec<String>,
    pub platform_matrix: Vec<PlatformFamily>,
    pub ai_providers: Vec<String>,
    pub prediction_models: Vec<String>,
    pub auth_methods: Vec<String>,
    pub mfa_methods: Vec<String>,
    pub approval_layers: Vec<ApprovalLayer>,
    pub archive_formats: Vec<String>,
    pub security_scanners: Vec<String>,
    pub export_formats: Vec<String>,
    pub endpoints: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AutonomyTier {
    Manual,
    Assisted,
    ApprovalBased,
    Conditional,
    Autonomous,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkspacePolicy {
    pub id: String,
    pub name: String,
    pub slug: String,
    pub environment: String,
    pub autonomy_tier: AutonomyTier,
    pub read_only_default: bool,
    pub max_sessions_per_user: u32,
    pub session_timeout_minutes: u32,
    pub mfa_required: bool,
    pub allowed_mfa_methods: Vec<String>,
    pub ip_allowlist: Vec<String>,
    pub ip_blocklist: Vec<String>,
    pub platform_quota: u32,
    pub storage_quota_gb: u64,
    pub password_min_length: u32,
    pub password_require_upper: bool,
    pub password_require_digit: bool,
    pub password_require_symbol: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalLayer {
    Visual,
    ClickHold,
    TypeConfirm,
    Mfa,
    MultiSig,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalStatus {
    Pending,
    Approved,
    Rejected,
    Expired,
    Cancelled,
    Escalated,
    Deferred,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ApprovalResponse {
    Approve,
    Deny,
    Modify,
    Defer,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImpactAssessment {
    pub summary: String,
    pub risk_score: f64,
    pub blast_radius: String,
    pub affected_resources: Vec<String>,
    pub estimated_downtime_seconds: u64,
    pub reversible: bool,
    pub rollback_plan: Vec<String>,
    pub evidence: Vec<String>,
}

impl ImpactAssessment {
    pub fn low_risk(target: &str, action: &str) -> Self {
        Self {
            summary: format!(
                "{action} targets {target}; no live mutation executes before approval."
            ),
            risk_score: 0.18,
            blast_radius: "workspace-local control-plane record".to_string(),
            affected_resources: vec![target.to_string()],
            estimated_downtime_seconds: 0,
            reversible: true,
            rollback_plan: vec![
                "Keep previous runtime record until job completion.".to_string(),
                "Mark job failed without mutating connected platform on error.".to_string(),
                "Require a fresh approval token for any retry that can write.".to_string(),
            ],
            evidence: vec![
                "read_only_default=true".to_string(),
                "approval_layers=visual,click_hold,type_confirm,mfa,multi_sig".to_string(),
            ],
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalStep {
    pub layer: ApprovalLayer,
    pub actor: String,
    pub evidence: String,
    pub completed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalRequest {
    pub id: String,
    pub workspace_id: String,
    pub action: String,
    pub target: String,
    pub requested_by: String,
    pub status: ApprovalStatus,
    pub required_layers: Vec<ApprovalLayer>,
    pub completed_layers: Vec<ApprovalLayer>,
    pub steps: Vec<ApprovalStep>,
    pub impact: ImpactAssessment,
    pub response: Option<ApprovalResponse>,
    pub modified_payload: Option<Value>,
    pub defer_until: Option<DateTime<Utc>>,
    pub expires_at: DateTime<Utc>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub dry_run_output: Option<String>,
    pub required_approver_role: Option<String>,
}

impl ApprovalRequest {
    pub fn new(
        workspace_id: String,
        action: String,
        target: String,
        requested_by: String,
        impact: Option<ImpactAssessment>,
    ) -> Self {
        let now = Utc::now();
        let assessed = impact.unwrap_or_else(|| ImpactAssessment::low_risk(&target, &action));
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            workspace_id,
            action,
            target,
            requested_by,
            status: ApprovalStatus::Pending,
            required_layers: all_approval_layers(),
            completed_layers: Vec::new(),
            steps: Vec::new(),
            impact: assessed,
            response: None,
            modified_payload: None,
            defer_until: None,
            expires_at: now + Duration::minutes(15),
            created_at: now,
            updated_at: now,
            dry_run_output: None,
            required_approver_role: Some("admin".to_string()),
        }
    }

    pub fn is_active(&self) -> bool {
        matches!(
            self.status,
            ApprovalStatus::Pending | ApprovalStatus::Deferred
        ) && self.expires_at > Utc::now()
    }

    pub fn has_all_layers(&self) -> bool {
        self.required_layers
            .iter()
            .all(|layer| self.completed_layers.contains(layer))
    }

    pub fn record_step(&mut self, actor: &str, layer: ApprovalLayer, evidence: String) {
        if !self.completed_layers.contains(&layer) {
            self.completed_layers.push(layer.clone());
        }
        self.steps.push(ApprovalStep {
            layer,
            actor: actor.to_string(),
            evidence,
            completed_at: Utc::now(),
        });
        self.updated_at = Utc::now();
    }

    pub fn respond(
        &mut self,
        actor: &str,
        response: ApprovalResponse,
        layer: Option<ApprovalLayer>,
        evidence: Option<String>,
        modified_payload: Option<Value>,
        defer_minutes: Option<i64>,
    ) {
        if self.expires_at <= Utc::now() {
            self.status = ApprovalStatus::Expired;
            self.updated_at = Utc::now();
            return;
        }

        self.response = Some(response.clone());
        match response {
            ApprovalResponse::Approve => {
                if let Some(layer) = layer {
                    self.record_step(
                        actor,
                        layer,
                        evidence.unwrap_or_else(|| "operator approval".to_string()),
                    );
                }
                self.status = if self.has_all_layers() {
                    ApprovalStatus::Approved
                } else {
                    ApprovalStatus::Pending
                };
            }
            ApprovalResponse::Deny => {
                self.status = ApprovalStatus::Rejected;
            }
            ApprovalResponse::Modify => {
                self.modified_payload = modified_payload;
                self.status = ApprovalStatus::Pending;
            }
            ApprovalResponse::Defer => {
                let minutes = defer_minutes.unwrap_or(30).clamp(1, 1440);
                self.defer_until = Some(Utc::now() + Duration::minutes(minutes));
                self.status = ApprovalStatus::Deferred;
            }
        }
        self.updated_at = Utc::now();
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Queued,
    Running,
    Completed,
    Failed,
    Cancelled,
    Retrying,
    DeadLetter,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackgroundJob {
    pub id: String,
    pub workspace_id: String,
    pub job_type: String,
    pub status: JobStatus,
    pub priority: i32,
    pub payload: Value,
    pub attempts: u32,
    pub max_attempts: u32,
    pub scheduled_at: DateTime<Utc>,
    pub started_at: Option<DateTime<Utc>>,
    pub finished_at: Option<DateTime<Utc>>,
    pub error: Option<String>,
    pub dead_letter_reason: Option<String>,
    pub created_at: DateTime<Utc>,
}

impl BackgroundJob {
    pub fn queued(workspace_id: String, job_type: String, payload: Value, priority: i32) -> Self {
        let now = Utc::now();
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            workspace_id,
            job_type,
            status: JobStatus::Queued,
            priority,
            payload,
            attempts: 0,
            max_attempts: 3,
            scheduled_at: now,
            started_at: None,
            finished_at: None,
            error: None,
            dead_letter_reason: None,
            created_at: now,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupComponents {
    pub etcd: bool,
    pub workloads: bool,
    pub configmaps: bool,
    pub secrets: bool,
    pub rbac: bool,
    pub network_policies: bool,
    pub persistent_volumes: bool,
}

impl Default for BackupComponents {
    fn default() -> Self {
        Self {
            etcd: true,
            workloads: true,
            configmaps: true,
            secrets: true,
            rbac: true,
            network_policies: true,
            persistent_volumes: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackupRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_id: String,
    pub status: JobStatus,
    pub components: BackupComponents,
    pub namespaces: Vec<String>,
    pub job_id: String,
    pub approval_id: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityScanRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_id: Option<String>,
    pub scan_type: String,
    pub scanner_name: String,
    pub status: JobStatus,
    pub job_id: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VulnerabilityRecord {
    pub id: String,
    pub scan_id: String,
    pub cve_id: String,
    pub severity: String,
    pub package_name: String,
    pub installed_version: String,
    pub fixed_version: Option<String>,
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnowledgeNode {
    pub id: String,
    pub workspace_id: String,
    pub category: String,
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    pub related: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookEndpoint {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub url: String,
    pub secret_hash: String,
    #[serde(skip_serializing, default)]
    pub secret: String,
    pub events: Vec<String>,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WebhookDelivery {
    pub id: String,
    pub webhook_id: String,
    pub event: String,
    pub status: JobStatus,
    pub attempts: u32,
    pub response_status: Option<u16>,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginDescriptor {
    pub id: String,
    pub name: String,
    pub version: String,
    pub platform_types: Vec<String>,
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
    pub enabled: bool,
}

fn default_plugin_sandbox() -> String {
    "subprocess-jsonrpc-timeout-10s-readonly".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecretRotationRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_id: String,
    pub secret_kind: String,
    pub status: JobStatus,
    pub approval_id: Option<String>,
    pub zero_downtime: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SlaRecord {
    pub platform_id: String,
    pub target_percent: f64,
    pub current_percent: f64,
    pub breached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CostRecord {
    pub platform_id: String,
    pub namespace: String,
    pub team_label: String,
    pub month: String,
    pub estimated_cost_usd: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScimGroupRecord {
    pub id: String,
    pub display_name: String,
    pub members: Vec<String>,
    pub role: Option<String>,
    pub external_id: Option<String>,
    pub active: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionPlanRecord {
    pub id: String,
    pub workspace_id: String,
    pub title: String,
    pub goal: String,
    pub platform_id: Option<String>,
    pub steps: Vec<ExecutionStepRecord>,
    pub status: JobStatus,
    pub approval_id: Option<String>,
    pub dry_run_result: Value,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionStepRecord {
    pub step_number: u32,
    pub title: String,
    pub action_type: String,
    pub action_payload: Value,
    pub approval_required: bool,
    pub rollback_action: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExportRecord {
    pub id: String,
    pub workspace_id: String,
    pub format: String,
    pub destination: String,
    pub status: JobStatus,
    pub job_id: String,
    pub payload: Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StackUpdateRecord {
    pub id: String,
    pub workspace_id: String,
    pub target_name: String,
    pub current_version: String,
    pub latest_stable_version: Option<String>,
    pub decision: String,
    pub official_site: String,
    pub auto_apply: bool,
    pub status: JobStatus,
    pub job_id: Option<String>,
    pub checked_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandRunOutput {
    pub program: String,
    pub args: Vec<String>,
    pub cwd: String,
    pub exit_code: Option<i32>,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
    pub started_at: DateTime<Utc>,
    pub finished_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TerraformRunRecord {
    pub id: String,
    pub workspace_id: String,
    pub workspace_name: String,
    pub run_type: String,
    pub status: JobStatus,
    pub working_dir: String,
    pub variables: Value,
    pub approval_id: Option<String>,
    pub plan_path: Option<String>,
    pub state_path: Option<String>,
    pub resource_changes: Value,
    pub command_log: Vec<CommandRunOutput>,
    pub error: Option<String>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnsibleExecutionRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_id: Option<String>,
    pub playbook_name: String,
    pub status: JobStatus,
    pub check_mode: bool,
    pub approval_id: Option<String>,
    pub inventory_path: String,
    pub playbook_path: String,
    pub extra_vars: Value,
    pub risk_level: String,
    pub risky_modules: Vec<String>,
    pub command_log: Vec<CommandRunOutput>,
    pub task_count: u32,
    pub error: Option<String>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitOpsSyncRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_id: Option<String>,
    pub repository_url: String,
    pub branch: String,
    pub local_path: String,
    pub commit_hash: Option<String>,
    pub status: JobStatus,
    pub dry_run: bool,
    pub approval_id: Option<String>,
    pub desired_resources: Vec<Value>,
    pub drift: Vec<Value>,
    pub command_log: Vec<CommandRunOutput>,
    pub error: Option<String>,
    pub created_by: String,
    pub created_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginExecutionRecord {
    pub id: String,
    pub plugin_id: String,
    pub execution_type: String,
    pub status: JobStatus,
    pub input: Value,
    pub output: Value,
    pub command_log: Vec<CommandRunOutput>,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScimReconciliationRecord {
    pub id: String,
    pub workspace_id: String,
    pub reconciliation_type: String,
    pub status: JobStatus,
    pub users_checked: u32,
    pub users_updated: u32,
    pub groups_checked: u32,
    pub conflicts_found: u32,
    pub actions: Vec<String>,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
    pub completed_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformDiscoveryRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_type: String,
    pub endpoint: Option<String>,
    pub status: JobStatus,
    pub summary: Value,
    pub command_log: Vec<CommandRunOutput>,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationChannelRecord {
    pub id: String,
    pub workspace_id: String,
    pub channel_type: String,
    pub name: String,
    pub target: String,
    pub enabled: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApprovalNotificationRecord {
    pub id: String,
    pub approval_id: String,
    pub channel_id: Option<String>,
    pub channel_type: String,
    pub status: JobStatus,
    pub payload: Value,
    pub error: Option<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedConfigRecord {
    pub id: String,
    pub workspace_id: String,
    pub platform_type: String,
    pub format: String,
    pub content: String,
    pub source_nodes: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GeneratedDashboardRecord {
    pub id: String,
    pub workspace_id: String,
    pub name: String,
    pub platform_id: Option<String>,
    pub format: String,
    pub content: Value,
    pub discovered_panels: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RollbackRevisionRecord {
    pub id: String,
    pub workspace_id: String,
    pub workload_id: String,
    pub revision: i32,
    pub manifest: Value,
    pub rollback_plan: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkloadRestartRecord {
    pub id: String,
    pub workspace_id: String,
    pub workload_id: String,
    pub namespace: Option<String>,
    pub restart_count: u32,
    pub reason: Option<String>,
    pub observed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BackendControlPlane {
    pub workspaces: HashMap<String, WorkspacePolicy>,
    pub approvals: HashMap<String, ApprovalRequest>,
    pub jobs: HashMap<String, BackgroundJob>,
    pub backups: HashMap<String, BackupRecord>,
    pub scans: HashMap<String, SecurityScanRecord>,
    pub vulnerabilities: HashMap<String, VulnerabilityRecord>,
    pub knowledge_nodes: HashMap<String, KnowledgeNode>,
    pub webhooks: HashMap<String, WebhookEndpoint>,
    pub webhook_deliveries: Vec<WebhookDelivery>,
    pub plugins: HashMap<String, PluginDescriptor>,
    pub secret_rotations: HashMap<String, SecretRotationRecord>,
    pub scim_groups: HashMap<String, ScimGroupRecord>,
    pub execution_plans: HashMap<String, ExecutionPlanRecord>,
    pub exports: HashMap<String, ExportRecord>,
    pub stack_updates: HashMap<String, StackUpdateRecord>,
    pub terraform_runs: HashMap<String, TerraformRunRecord>,
    pub ansible_executions: HashMap<String, AnsibleExecutionRecord>,
    pub gitops_syncs: HashMap<String, GitOpsSyncRecord>,
    pub plugin_executions: HashMap<String, PluginExecutionRecord>,
    pub scim_reconciliations: HashMap<String, ScimReconciliationRecord>,
    pub platform_discoveries: HashMap<String, PlatformDiscoveryRecord>,
    pub notification_channels: HashMap<String, NotificationChannelRecord>,
    pub approval_notifications: HashMap<String, ApprovalNotificationRecord>,
    pub generated_configs: HashMap<String, GeneratedConfigRecord>,
    pub generated_dashboards: HashMap<String, GeneratedDashboardRecord>,
    pub rollback_revisions: HashMap<String, RollbackRevisionRecord>,
    pub workload_restarts: HashMap<String, WorkloadRestartRecord>,
    pub sla_records: Vec<SlaRecord>,
    pub cost_records: Vec<CostRecord>,
}

impl Default for BackendControlPlane {
    fn default() -> Self {
        let workspace = WorkspacePolicy {
            id: "ws-prod".to_string(),
            name: "Production".to_string(),
            slug: "prod-east".to_string(),
            environment: "production".to_string(),
            autonomy_tier: AutonomyTier::ApprovalBased,
            read_only_default: true,
            max_sessions_per_user: 5,
            session_timeout_minutes: 480,
            mfa_required: false,
            allowed_mfa_methods: vec!["totp".to_string(), "sms".to_string(), "email".to_string()],
            ip_allowlist: Vec::new(),
            ip_blocklist: Vec::new(),
            platform_quota: 50,
            storage_quota_gb: 1024,
            password_min_length: 12,
            password_require_upper: true,
            password_require_digit: true,
            password_require_symbol: true,
        };

        let mut workspaces = HashMap::new();
        workspaces.insert(workspace.id.clone(), workspace);

        let now = Utc::now();
        let mut knowledge_nodes = HashMap::new();
        for (category, title, body, tags) in [
            (
                "approval",
                "Five-layer mutation approval",
                "All live mutations require visual review, click-hold, typed confirmation, MFA, and multi-signature approval.",
                vec!["approval", "safety", "mutation"],
            ),
            (
                "backup",
                "Default Kubernetes backup components",
                "Backups include etcd, workloads, configmaps, secrets, RBAC, and network policies. Persistent volumes are opt-in.",
                vec!["backup", "kubernetes", "restore"],
            ),
            (
                "security",
                "CVE source priority",
                "Security findings normalize NVD, Red Hat OVAL, and GitHub Advisory data, with scanner compatibility for Trivy and Clair.",
                vec!["security", "cve", "scanner"],
            ),
        ] {
            let id = uuid::Uuid::new_v4().to_string();
            knowledge_nodes.insert(
                id.clone(),
                KnowledgeNode {
                    id,
                    workspace_id: "ws-prod".to_string(),
                    category: category.to_string(),
                    title: title.to_string(),
                    body: body.to_string(),
                    tags: tags.into_iter().map(str::to_string).collect(),
                    related: Vec::new(),
                    created_at: now,
                },
            );
        }

        let plugins = HashMap::from([(
            "plugin-kubernetes-inspector".to_string(),
            PluginDescriptor {
                id: "plugin-kubernetes-inspector".to_string(),
                name: "Kubernetes Inspector Plugin".to_string(),
                version: "0.1.0".to_string(),
                platform_types: vec![
                    "kubernetes".to_string(),
                    "eks".to_string(),
                    "aks".to_string(),
                    "gke".to_string(),
                    "openshift".to_string(),
                ],
                runtime: "subprocess".to_string(),
                checksum: "sha256:registration-only".to_string(),
                entrypoint: None,
                signature: None,
                sandbox: default_plugin_sandbox(),
                runtime_config: serde_json::json!({"mode":"registration_only"}),
                enabled: false,
            },
        )]);

        Self {
            workspaces,
            approvals: HashMap::new(),
            jobs: HashMap::new(),
            backups: HashMap::new(),
            scans: HashMap::new(),
            vulnerabilities: HashMap::new(),
            knowledge_nodes,
            webhooks: HashMap::new(),
            webhook_deliveries: Vec::new(),
            plugins,
            secret_rotations: HashMap::new(),
            scim_groups: HashMap::new(),
            execution_plans: HashMap::new(),
            exports: HashMap::new(),
            stack_updates: HashMap::new(),
            terraform_runs: HashMap::new(),
            ansible_executions: HashMap::new(),
            gitops_syncs: HashMap::new(),
            plugin_executions: HashMap::new(),
            scim_reconciliations: HashMap::new(),
            platform_discoveries: HashMap::new(),
            notification_channels: HashMap::new(),
            approval_notifications: HashMap::new(),
            generated_configs: HashMap::new(),
            generated_dashboards: HashMap::new(),
            rollback_revisions: HashMap::new(),
            workload_restarts: HashMap::new(),
            sla_records: vec![SlaRecord {
                platform_id: "prod-kubernetes-cluster".to_string(),
                target_percent: 99.9,
                current_percent: 99.95,
                breached: false,
            }],
            cost_records: vec![CostRecord {
                platform_id: "prod-kubernetes-cluster".to_string(),
                namespace: "payments".to_string(),
                team_label: "platform".to_string(),
                month: Utc::now().format("%Y-%m").to_string(),
                estimated_cost_usd: 1842.30,
            }],
        }
    }
}

pub fn all_approval_layers() -> Vec<ApprovalLayer> {
    vec![
        ApprovalLayer::Visual,
        ApprovalLayer::ClickHold,
        ApprovalLayer::TypeConfirm,
        ApprovalLayer::Mfa,
        ApprovalLayer::MultiSig,
    ]
}

pub fn backend_capabilities() -> BackendCapabilities {
    BackendCapabilities {
        core_laws: vec![
            "Read-only by default; no write without an approved token.".to_string(),
            "Zero impact on connected platforms; discovery paths stay low-load.".to_string(),
            "Every write is idempotent, auditable, reversible, and explainable.".to_string(),
            "Five-layer approval gates all live mutations.".to_string(),
        ],
        platform_matrix: platform_matrix(),
        ai_providers: vec!["braincore".to_string()],
        prediction_models: vec![
            "linear_regression".to_string(),
            "holt_winters".to_string(),
            "isolation_forest".to_string(),
            "markov_chain".to_string(),
            "prophet_stl".to_string(),
            "rule_based".to_string(),
            "ensemble".to_string(),
        ],
        auth_methods: vec![
            "token".to_string(),
            "username_password".to_string(),
            "kubeconfig".to_string(),
            "service_account".to_string(),
            "oidc".to_string(),
            "saml".to_string(),
            "ldap".to_string(),
            "htpasswd".to_string(),
            "irsa".to_string(),
            "workload_identity".to_string(),
            "api_key".to_string(),
        ],
        mfa_methods: vec!["totp".to_string(), "sms".to_string(), "email".to_string()],
        approval_layers: all_approval_layers(),
        archive_formats: vec![
            "zip".to_string(),
            "tar".to_string(),
            "gzip".to_string(),
            "bzip2".to_string(),
            "xz".to_string(),
            "zstd".to_string(),
        ],
        security_scanners: vec![
            "trivy".to_string(),
            "clair".to_string(),
            "semgrep".to_string(),
            "bandit".to_string(),
            "gosec".to_string(),
            "checkov".to_string(),
            "trufflehog".to_string(),
            "detect-secrets".to_string(),
            "nvd".to_string(),
            "red_hat_oval".to_string(),
            "github_advisory".to_string(),
            "osv".to_string(),
            "amazon_inspector".to_string(),
            "microsoft_msrc".to_string(),
        ],
        export_formats: vec![
            "grafana".to_string(),
            "datadog".to_string(),
            "newrelic".to_string(),
            "prometheus".to_string(),
            "pdf".to_string(),
            "png".to_string(),
            "html".to_string(),
            "json".to_string(),
            "csv".to_string(),
            "excel".to_string(),
            "markdown".to_string(),
            "terraform".to_string(),
            "kubernetes".to_string(),
        ],
        endpoints: vec![
            "/api/v1/backend/capabilities".to_string(),
            "/api/v1/workspaces".to_string(),
            "/api/v1/approvals".to_string(),
            "/api/v1/agentic/approval".to_string(),
            "/api/v1/jobs".to_string(),
            "/api/v1/backups".to_string(),
            "/api/v1/scans".to_string(),
            "/api/v1/knowledge/search".to_string(),
            "/api/v1/webhooks".to_string(),
            "/scim/v2/Users".to_string(),
            "/api/v1/scim/v2/Users".to_string(),
            "/api/v1/plugins".to_string(),
            "/api/v1/plugins/:id/invoke".to_string(),
            "/api/v1/terraform/runs".to_string(),
            "/api/v1/ansible/executions".to_string(),
            "/api/v1/gitops/syncs".to_string(),
            "/api/v1/platform-discoveries".to_string(),
            "/api/v1/scim/reconciliations".to_string(),
            "/api/v1/notifications/channels".to_string(),
            "/api/v1/notifications/approvals".to_string(),
            "/api/v1/configs/generate".to_string(),
            "/api/v1/dashboards/generate".to_string(),
            "/api/v1/rollback/revisions".to_string(),
            "/api/v1/workloads/restarts".to_string(),
            "/api/v1/secrets/rotations".to_string(),
        ],
    }
}

fn platform_matrix() -> Vec<PlatformFamily> {
    vec![family(
        "kubernetes_family",
        &[
            (
                "kubernetes",
                "Vanilla Kubernetes",
                "kubeadm, k3s, kind, minikube",
            ),
            ("eks", "EKS", "IRSA, node groups, Fargate"),
            ("aks", "AKS", "managed identity, addons"),
            ("gke", "GKE", "Workload Identity, Autopilot"),
            (
                "openshift",
                "Red Hat OpenShift",
                "SCC, OAuth, routes, buildconfigs",
            ),
        ],
        "kube-rs",
    )]
}

fn family(category: &str, rows: &[(&str, &str, &str)], adapter: &str) -> PlatformFamily {
    PlatformFamily {
        category: category.to_string(),
        platforms: rows
            .iter()
            .map(|(key, label, scope)| PlatformSupport {
                key: (*key).to_string(),
                label: (*label).to_string(),
                scope: scope
                    .split(',')
                    .map(|part| part.trim().to_string())
                    .collect(),
                read_only_default: true,
                adapter: adapter.to_string(),
            })
            .collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn approval_requires_all_layers_before_approved() {
        let mut approval = ApprovalRequest::new(
            "ws-prod".to_string(),
            "rotate_secret".to_string(),
            "prod-k8s".to_string(),
            "operator".to_string(),
            None,
        );

        approval.respond(
            "operator",
            ApprovalResponse::Approve,
            Some(ApprovalLayer::Visual),
            Some("reviewed diff".to_string()),
            None,
            None,
        );

        assert_eq!(approval.status, ApprovalStatus::Pending);

        for layer in [
            ApprovalLayer::ClickHold,
            ApprovalLayer::TypeConfirm,
            ApprovalLayer::Mfa,
            ApprovalLayer::MultiSig,
        ] {
            approval.respond(
                "operator",
                ApprovalResponse::Approve,
                Some(layer),
                Some("confirmed".to_string()),
                None,
                None,
            );
        }

        assert_eq!(approval.status, ApprovalStatus::Approved);
    }

    #[test]
    fn capability_matrix_is_kubernetes_only() {
        let keys: Vec<String> = backend_capabilities()
            .platform_matrix
            .into_iter()
            .flat_map(|family| family.platforms.into_iter().map(|platform| platform.key))
            .collect();

        assert_eq!(keys.len(), 5);
        for expected in ["kubernetes", "eks", "aks", "gke", "openshift"] {
            assert!(keys.contains(&expected.to_string()), "missing {expected}");
        }
    }

    #[test]
    fn capabilities_include_prompt_ai_prediction_security_and_exports() {
        let capabilities = backend_capabilities();

        let expected = "braincore";
        assert!(
            capabilities.ai_providers.contains(&expected.to_string()),
            "missing AI provider {expected}"
        );

        for expected in [
            "linear_regression",
            "holt_winters",
            "isolation_forest",
            "markov_chain",
            "prophet_stl",
            "rule_based",
        ] {
            assert!(
                capabilities
                    .prediction_models
                    .contains(&expected.to_string()),
                "missing prediction model {expected}"
            );
        }

        for expected in [
            "trivy",
            "clair",
            "semgrep",
            "bandit",
            "gosec",
            "checkov",
            "trufflehog",
            "detect-secrets",
            "nvd",
            "red_hat_oval",
            "github_advisory",
            "osv",
            "amazon_inspector",
            "microsoft_msrc",
        ] {
            assert!(
                capabilities
                    .security_scanners
                    .contains(&expected.to_string()),
                "missing scanner/source {expected}"
            );
        }

        for expected in [
            "grafana",
            "datadog",
            "newrelic",
            "prometheus",
            "pdf",
            "png",
            "html",
            "json",
            "csv",
            "excel",
            "markdown",
            "terraform",
            "kubernetes",
        ] {
            assert!(
                capabilities.export_formats.contains(&expected.to_string()),
                "missing export format {expected}"
            );
        }
    }

    #[test]
    fn approval_response_paths_cover_deny_modify_defer_and_expiry() {
        let mut approval = ApprovalRequest::new(
            "ws-prod".to_string(),
            "restart_workload".to_string(),
            "deploy/api".to_string(),
            "operator".to_string(),
            Some(ImpactAssessment::low_risk("deploy/api", "restart_workload")),
        );

        approval.respond(
            "operator",
            ApprovalResponse::Modify,
            None,
            None,
            Some(serde_json::json!({"replicas": 2})),
            None,
        );
        assert_eq!(approval.status, ApprovalStatus::Pending);
        assert_eq!(
            approval.modified_payload,
            Some(serde_json::json!({"replicas": 2}))
        );

        approval.respond(
            "operator",
            ApprovalResponse::Defer,
            None,
            None,
            None,
            Some(2_000),
        );
        assert_eq!(approval.status, ApprovalStatus::Deferred);
        assert!(approval.defer_until.expect("defer time") <= Utc::now() + Duration::minutes(1440));

        approval.respond("operator", ApprovalResponse::Deny, None, None, None, None);
        assert_eq!(approval.status, ApprovalStatus::Rejected);

        approval.expires_at = Utc::now() - Duration::minutes(1);
        approval.respond(
            "operator",
            ApprovalResponse::Approve,
            Some(ApprovalLayer::Visual),
            None,
            None,
            None,
        );
        assert_eq!(approval.status, ApprovalStatus::Expired);
    }

    #[test]
    fn background_job_and_backup_defaults_are_safe() {
        let job = BackgroundJob::queued(
            "ws-prod".to_string(),
            "terraform_plan".to_string(),
            serde_json::json!({"dry_run": true}),
            10,
        );
        assert_eq!(job.status, JobStatus::Queued);
        assert_eq!(job.attempts, 0);
        assert_eq!(job.max_attempts, 3);
        assert_eq!(job.priority, 10);

        let components = BackupComponents::default();
        assert!(components.etcd);
        assert!(components.workloads);
        assert!(components.secrets);
        assert!(!components.persistent_volumes);
    }

    #[test]
    fn impact_assessment_low_risk_is_reversible_and_auditable() {
        let impact = ImpactAssessment::low_risk("cluster/prod", "scan");
        assert!(impact.reversible);
        assert!(impact.risk_score < 0.2);
        assert!(impact
            .evidence
            .iter()
            .any(|item| item.contains("approval_layers")));
        assert!(impact
            .rollback_plan
            .iter()
            .any(|item| item.contains("fresh approval token")));
    }
}
