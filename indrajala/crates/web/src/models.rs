use axum::http::HeaderMap;
use axum::{http::StatusCode, Json};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{HashMap, HashSet};
use std::sync::Arc;
use tokio::sync::{broadcast, RwLock};

use crate::backend::BackendControlPlane;
use indrajala_agents::indrajala::InferenceAppState;
use indrajala_core::{
    IndrajalaConfig, IndrajalaMessage, PrerequisiteManager, RuntimeMetrics, VersionUpdateManager,
};
use indrajala_healing::{HealingExecution, HealingExecutor, HealingPlan};
use indrajala_narada::NaradaEngine;
use indrajala_oracle::OracleEngine;
use indrajala_security::AuthManager;
use indrajala_storage::{AuditEntry as DurableAuditEntry, IndrajalaStorage};

use crate::terminal_subsystem::TerminalSubsystem;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectedPlatform {
    pub id: String,
    pub name: String,
    pub platform_type: String,
    pub api_url: Option<String>,
    pub status: String,
    pub node_count: u32,
    #[serde(default)]
    pub workload_count: u32,
    #[serde(default)]
    pub node_details: Vec<ConnectedNode>,
    pub error_msg: Option<String>,
    pub connected_at: String,
    #[serde(default)]
    pub last_sync_at: Option<String>,
    #[serde(default)]
    pub next_sync_at: Option<String>,
    #[serde(default)]
    pub sync_interval_seconds: u64,
    #[serde(default)]
    pub sync_duration_ms: u64,
    #[serde(default)]
    pub discovery: serde_json::Value,
    #[serde(default)]
    pub live_metrics: serde_json::Value,
    #[serde(default)]
    pub history: Vec<serde_json::Value>,
    #[serde(default)]
    pub impact: serde_json::Value,
    #[serde(skip_serializing, skip_deserializing, default)]
    pub auth_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectedNode {
    pub name: String,
    pub hostname: String,
    pub role: String,
    pub status: String,
    pub ip_addresses: Vec<String>,
    pub kubelet_version: Option<String>,
    pub os_image: Option<String>,
    pub kernel_version: Option<String>,
    pub container_runtime: Option<String>,
    pub region: Option<String>,
    pub zone: Option<String>,
    pub instance_type: Option<String>,
}

#[derive(Clone)]
pub struct AppState {
    pub config: Arc<IndrajalaConfig>,
    pub storage: Arc<IndrajalaStorage>,
    pub auth_manager: Arc<AuthManager>,
    pub narada: Arc<NaradaEngine>,
    pub oracle: Arc<OracleEngine>,
    pub event_bus: broadcast::Sender<IndrajalaMessage>,
    pub platforms: Arc<RwLock<HashMap<String, ConnectedPlatform>>>,
    pub platform_sync_tasks: Arc<RwLock<HashSet<String>>>,
    pub users: Arc<RwLock<HashMap<String, IndrajalaUser>>>,
    pub sessions: Arc<RwLock<HashMap<String, SessionInfo>>>,
    pub security: Arc<RwLock<SecuritySettings>>,
    pub audit: Arc<RwLock<Vec<AuditEntry>>>,
    pub runtime_events: Arc<RwLock<Vec<RuntimeEvent>>>,
    pub healing_executor: Arc<HealingExecutor>,
    pub healing_plans: Arc<RwLock<HashMap<String, HealingPlan>>>,
    pub healing_executions: Arc<RwLock<Vec<HealingExecution>>>,
    pub backend: Arc<RwLock<BackendControlPlane>>,
    pub prerequisites: Arc<PrerequisiteManager>,
    pub version_updates: Arc<VersionUpdateManager>,
    pub metrics: Arc<RuntimeMetrics>,
    pub ai_engine: Arc<InferenceAppState>,
    pub terminal: Arc<TerminalSubsystem>,
    pub conversations: Arc<RwLock<HashMap<uuid::Uuid, ConversationRecord>>>,
    pub messages: Arc<RwLock<HashMap<uuid::Uuid, MessageRecord>>>,
    pub agent_runs: Arc<RwLock<HashMap<uuid::Uuid, AgentRunRecord>>>,
    pub user_memory_store: Arc<indrajala_memory::UserMemoryStore>,
    pub service_memory_store: Arc<indrajala_memory::ServiceMemoryStore>,
    pub decision_memory_store: Arc<indrajala_memory::DecisionMemoryStore>,
    pub learning_candidate_store: Arc<indrajala_memory::LearningCandidateStore>,
    pub feedback_memory_store: Arc<indrajala_memory::FeedbackMemoryStore>,
    pub document_memory_store: Arc<indrajala_memory::DocumentMemoryStore>,
    pub runbook_memory_store: Arc<indrajala_memory::RunbookMemoryStore>,
    pub incident_memory_store: Arc<indrajala_memory::IncidentMemoryStore>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct ConversationRecord {
    pub id: uuid::Uuid,
    pub tenant_id: String,
    pub user_id: String,
    pub environment: String,
    pub incident_id: Option<String>,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub message_ids: Vec<uuid::Uuid>,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum MessageRole {
    User,
    Assistant,
    System,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct MessageRecord {
    pub id: uuid::Uuid,
    pub conversation_id: uuid::Uuid,
    pub request_id: uuid::Uuid,
    pub role: MessageRole,
    pub content: String,
    pub created_at: DateTime<Utc>,
    #[serde(default)]
    pub metadata: serde_json::Value,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum AgentRunStatus {
    Completed,
    RequiresApproval,
    Failed,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct AgentRunRecord {
    pub run_id: uuid::Uuid,
    pub request_id: uuid::Uuid,
    pub conversation_id: Option<uuid::Uuid>,
    pub summary: String,
    pub intent: String,
    pub environment: String,
    pub confidence: f32,
    pub status: AgentRunStatus,
    pub approval_required: bool,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
    pub trace: Vec<String>,
}

#[derive(Clone, Serialize, Deserialize, Debug, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum UserRole {
    SuperAdmin,
    Admin,
    Viewer,
}

impl UserRole {
    pub(crate) fn level(&self) -> u8 {
        match self {
            Self::SuperAdmin => 3,
            Self::Admin => 2,
            Self::Viewer => 1,
        }
    }

    pub(crate) fn label(&self) -> &'static str {
        match self {
            Self::SuperAdmin => "SUPER ADMIN",
            Self::Admin => "ADMIN",
            Self::Viewer => "VIEWER",
        }
    }

    pub(crate) fn key(&self) -> &'static str {
        match self {
            Self::SuperAdmin => "super_admin",
            Self::Admin => "admin",
            Self::Viewer => "viewer",
        }
    }
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct IndrajalaUser {
    pub id: String,
    pub username: String,
    pub password_hash: String,
    pub role: UserRole,
    pub email: Option<String>,
    pub display_name: Option<String>,
    pub created_at: String,
    pub active: bool,
    pub last_login: Option<String>,
    #[serde(default)]
    pub force_password_change: bool,
    pub password_reset_token: Option<String>,
    pub password_reset_expires_at: Option<String>,
}

#[derive(Clone, Debug)]
pub struct SessionInfo {
    pub user_id: String,
    pub username: String,
    pub role: UserRole,
    pub expires_at: DateTime<Utc>,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct SecuritySettings {
    pub session_timeout_minutes: u32,
    pub max_login_attempts: u32,
    pub mfa_required: bool,
    pub audit_log_enabled: bool,
    pub rbac_strict_mode: bool,
    pub api_rate_limit_per_min: u32,
    pub require_https: bool,
    pub password_min_length: u32,
}

impl Default for SecuritySettings {
    fn default() -> Self {
        Self {
            session_timeout_minutes: 480,
            max_login_attempts: 5,
            mfa_required: false,
            audit_log_enabled: true,
            rbac_strict_mode: true,
            api_rate_limit_per_min: 60,
            require_https: false,
            password_min_length: 8,
        }
    }
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct AuditEntry {
    pub id: String,
    pub timestamp: String,
    pub username: String,
    pub role: String,
    pub action: String,
    pub resource: String,
    pub result: String,
}

#[derive(Clone, Serialize, Deserialize, Debug)]
pub struct RuntimeEvent {
    pub level: String,
    pub source: String,
    pub message: String,
    pub timestamp: String,
}

impl From<DurableAuditEntry> for AuditEntry {
    fn from(value: DurableAuditEntry) -> Self {
        Self {
            id: value.id,
            timestamp: value.timestamp.to_rfc3339(),
            username: value.user,
            role: "AUDIT".to_string(),
            action: value.action,
            resource: value.resource,
            result: value.outcome,
        }
    }
}

impl RuntimeEvent {
    pub fn from_audit_entry(entry: &AuditEntry) -> Self {
        Self {
            level: if entry.result == "OK" {
                "INFO".into()
            } else {
                "WARN".into()
            },
            source: "audit".into(),
            message: format!(
                "{} · {} · {} ({})",
                entry.username, entry.action, entry.resource, entry.result
            ),
            timestamp: entry.timestamp.clone(),
        }
    }

    pub fn from_message(message: &IndrajalaMessage) -> Option<Self> {
        let now = chrono::Utc::now().to_rfc3339();
        match message {
            IndrajalaMessage::ScanCompleted {
                platform_id,
                snapshot,
            } => Some(Self {
                level: "INFO".into(),
                source: "scanner".into(),
                message: format!(
                    "Scan completed for {} · {} nodes · {} workloads",
                    platform_id,
                    snapshot.nodes.len(),
                    snapshot.workloads.len()
                ),
                timestamp: snapshot.snapshot_at.to_rfc3339(),
            }),
            IndrajalaMessage::EventDetected(event) => Some(Self {
                level: format!("{:?}", event.severity).to_uppercase(),
                source: event.source.clone(),
                message: event.message.clone(),
                timestamp: event.occurred_at.to_rfc3339(),
            }),
            IndrajalaMessage::PredictionGenerated {
                platform_id,
                kind,
                confidence,
                description,
            } => Some(Self {
                level: "INFO".into(),
                source: "prediction".into(),
                message: format!(
                    "{} forecast for {} at {:.0}% confidence · {}",
                    kind,
                    platform_id,
                    confidence * 100.0,
                    description
                ),
                timestamp: now,
            }),
            IndrajalaMessage::RemediationProposed {
                action,
                target,
                dry_run,
            } => Some(Self {
                level: if *dry_run {
                    "INFO".into()
                } else {
                    "WARN".into()
                },
                source: "healing".into(),
                message: format!(
                    "Remediation proposed · {} on {} ({})",
                    action,
                    target,
                    if *dry_run { "dry-run" } else { "live" }
                ),
                timestamp: now,
            }),
            IndrajalaMessage::NaradaResponse {
                query_id,
                response,
                confidence,
            } => Some(Self {
                level: "INFO".into(),
                source: "narada".into(),
                message: format!(
                    "NĀRADA response {} at {:.0}% confidence · {}",
                    query_id,
                    confidence * 100.0,
                    response.chars().take(96).collect::<String>()
                ),
                timestamp: now,
            }),
            IndrajalaMessage::SystemHealthChanged {
                component,
                healthy,
                message,
            } => Some(Self {
                level: if *healthy {
                    "INFO".into()
                } else {
                    "ERROR".into()
                },
                source: component.clone(),
                message: message.clone(),
                timestamp: now,
            }),
            IndrajalaMessage::SecurityAlert { severity, message } => Some(Self {
                level: severity.to_uppercase(),
                source: "security".into(),
                message: message.clone(),
                timestamp: now,
            }),
            IndrajalaMessage::Shutdown => Some(Self {
                level: "WARN".into(),
                source: "system".into(),
                message: "Shutdown signal received".into(),
                timestamp: now,
            }),
        }
    }
}

pub(crate) fn push_runtime_event(state: &Arc<AppState>, event: RuntimeEvent) {
    if let Ok(mut events) = state.runtime_events.try_write() {
        events.push(event);
        if events.len() > 1000 {
            events.drain(0..100);
        }
    }
    state.metrics.inc_events_ingested(1);
}

pub(crate) fn hash_password(password: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(b"indrajala_salt_v1:");
    hasher.update(password.as_bytes());
    hex::encode(hasher.finalize())
}

pub(crate) fn audit(
    state: &Arc<AppState>,
    username: &str,
    role: &UserRole,
    action: &str,
    resource: &str,
    ok: bool,
) {
    audit_with_details(state, username, role, action, resource, ok, None);
}

pub(crate) fn persist_state_record<T: Serialize>(
    state: &Arc<AppState>,
    record_type: &str,
    id: &str,
    record: &T,
) {
    if let Ok(store) = state.storage.sqlite.try_lock() {
        let _ = store.put_backend_record(record_type, id, record);
    }
}

pub(crate) fn audit_with_details(
    state: &Arc<AppState>,
    username: &str,
    role: &UserRole,
    action: &str,
    resource: &str,
    ok: bool,
    details: Option<String>,
) {
    let result = if ok { "OK" } else { "DENIED" }.to_string();
    let entry = AuditEntry {
        id: uuid::Uuid::new_v4().to_string(),
        timestamp: chrono::Utc::now().to_rfc3339(),
        username: username.to_string(),
        role: role.label().to_string(),
        action: action.to_string(),
        resource: resource.to_string(),
        result: result.clone(),
    };

    if let Ok(mut audit_log) = state.audit.try_write() {
        audit_log.push(entry.clone());
        if audit_log.len() > 1000 {
            audit_log.drain(0..100);
        }
    }

    if state.config.logging.audit_log_enabled {
        if let Ok(store) = state.storage.sqlite.try_lock() {
            let durable = DurableAuditEntry::new(action, resource, username, &result)
                .with_details(details.unwrap_or_else(|| role.label().to_string()));
            let _ = store.record_audit(&durable);
        }
    }

    push_runtime_event(
        state,
        RuntimeEvent {
            level: if ok { "INFO".into() } else { "WARN".into() },
            source: "audit".into(),
            message: format!("{} · {} · {}", username, action, resource),
            timestamp: entry.timestamp,
        },
    );
}

pub(crate) async fn get_session(state: &Arc<AppState>, headers: &HeaderMap) -> Option<SessionInfo> {
    let token = headers
        .get("Authorization")?
        .to_str()
        .ok()?
        .strip_prefix("Bearer ")?;
    let session = state.sessions.read().await.get(token).cloned()?;
    if crate::state::session_expired(&session.expires_at) {
        return None;
    }
    Some(session)
}

pub(crate) async fn require_role(
    state: &Arc<AppState>,
    headers: &HeaderMap,
    min_role: UserRole,
) -> Result<SessionInfo, (StatusCode, Json<serde_json::Value>)> {
    match get_session(state, headers).await {
        Some(session) if session.role.level() >= min_role.level() => Ok(session),
        Some(session) => {
            audit_with_details(
                state,
                &session.username,
                &session.role,
                "ACCESS_DENIED",
                &format!("requires {}", min_role.key()),
                false,
                Some(format!("Required role: {}", min_role.label())),
            );
            Err((
                StatusCode::FORBIDDEN,
                Json(serde_json::json!({
                    "error": "Insufficient permissions",
                    "message": format!("Requires {} role", min_role.label()),
                    "required": min_role.label(),
                    "required_role": min_role.key(),
                    "current_role": session.role.key(),
                })),
            ))
        }
        None => Err((
            StatusCode::UNAUTHORIZED,
            Json(serde_json::json!({"error":"Authentication required"})),
        )),
    }
}

pub(crate) fn parse_role_key(role: &str) -> UserRole {
    match role {
        "super_admin" | "super-admin" => UserRole::SuperAdmin,
        "admin" => UserRole::Admin,
        _ => UserRole::Viewer,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use indrajala_core::uil::{
        EventSeverity, InfraEvent, PlatformIdentity, PlatformSnapshot, PlatformType,
    };
    use uuid::Uuid;

    #[test]
    fn role_metadata_hashing_and_security_defaults_are_stable() {
        assert_eq!(UserRole::SuperAdmin.level(), 3);
        assert_eq!(UserRole::Admin.level(), 2);
        assert_eq!(UserRole::Viewer.level(), 1);
        assert_eq!(UserRole::SuperAdmin.label(), "SUPER ADMIN");
        assert_eq!(UserRole::Admin.key(), "admin");
        assert_eq!(parse_role_key("super-admin"), UserRole::SuperAdmin);
        assert_eq!(parse_role_key("admin"), UserRole::Admin);
        assert_eq!(parse_role_key("unknown"), UserRole::Viewer);

        let settings = SecuritySettings::default();
        assert_eq!(settings.session_timeout_minutes, 480);
        assert_eq!(settings.max_login_attempts, 5);
        assert!(settings.audit_log_enabled);
        assert!(settings.rbac_strict_mode);
        assert_eq!(
            hash_password("Admin!2026"),
            "471abd74eeaf6e36ec30a699af33b21e8a52337536ea51c64dac8d810d549ef2"
        );
    }

    #[test]
    fn runtime_events_cover_all_core_message_shapes() {
        let audit = AuditEntry {
            id: "audit-1".to_string(),
            timestamp: "2026-05-20T00:00:00Z".to_string(),
            username: "alice".to_string(),
            role: "ADMIN".to_string(),
            action: "CREATE".to_string(),
            resource: "platform/prod".to_string(),
            result: "DENIED".to_string(),
        };
        let audit_event = RuntimeEvent::from_audit_entry(&audit);
        assert_eq!(audit_event.level, "WARN");
        assert!(audit_event.message.contains("alice"));
        assert!(audit_event.message.contains("DENIED"));

        let platform_id = Uuid::new_v4();
        let snapshot =
            PlatformSnapshot::new(PlatformIdentity::new("prod", PlatformType::Kubernetes));
        let scan = RuntimeEvent::from_message(&IndrajalaMessage::ScanCompleted {
            platform_id,
            snapshot: Box::new(snapshot),
        })
        .expect("scan event");
        assert_eq!(scan.level, "INFO");
        assert_eq!(scan.source, "scanner");
        assert!(scan.message.contains("0 nodes"));

        let infra = RuntimeEvent::from_message(&IndrajalaMessage::EventDetected(Box::new(
            InfraEvent::new(
                platform_id,
                "kubelet",
                "Warning",
                EventSeverity::Critical,
                "node pressure",
            ),
        )))
        .expect("infra event");
        assert_eq!(infra.level, "CRITICAL");
        assert_eq!(infra.source, "kubelet");

        let prediction = RuntimeEvent::from_message(&IndrajalaMessage::PredictionGenerated {
            platform_id,
            kind: "cpu".to_string(),
            confidence: 0.87,
            description: "breach soon".to_string(),
        })
        .expect("prediction event");
        assert!(prediction.message.contains("87% confidence"));

        let remediation = RuntimeEvent::from_message(&IndrajalaMessage::RemediationProposed {
            action: "restart".to_string(),
            target: "deploy/api".to_string(),
            dry_run: false,
        })
        .expect("remediation event");
        assert_eq!(remediation.level, "WARN");
        assert!(remediation.message.contains("live"));

        let narada = RuntimeEvent::from_message(&IndrajalaMessage::NaradaResponse {
            query_id: Uuid::new_v4(),
            response: "diagnosis".repeat(20),
            confidence: 0.91,
        })
        .expect("narada event");
        assert_eq!(narada.source, "narada");
        assert!(narada.message.contains("91% confidence"));

        let health = RuntimeEvent::from_message(&IndrajalaMessage::SystemHealthChanged {
            component: "braincore".to_string(),
            healthy: false,
            message: "down".to_string(),
        })
        .expect("health event");
        assert_eq!(health.level, "ERROR");
        assert_eq!(health.source, "braincore");

        let security = RuntimeEvent::from_message(&IndrajalaMessage::SecurityAlert {
            severity: "high".to_string(),
            message: "blocked".to_string(),
        })
        .expect("security event");
        assert_eq!(security.level, "HIGH");
        assert_eq!(security.source, "security");

        let shutdown = RuntimeEvent::from_message(&IndrajalaMessage::Shutdown).expect("shutdown");
        assert_eq!(shutdown.level, "WARN");
        assert_eq!(shutdown.source, "system");
    }

    #[test]
    fn session_expiration_uses_wall_clock_boundary() {
        assert!(crate::state::session_expired(
            &(chrono::Utc::now() - chrono::Duration::seconds(1))
        ));
        assert!(!crate::state::session_expired(
            &(chrono::Utc::now() + chrono::Duration::minutes(5))
        ));
    }
}
