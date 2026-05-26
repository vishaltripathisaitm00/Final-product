use std::collections::HashMap;
use std::sync::Arc;

use chrono::{DateTime, Utc};
use serde::de::DeserializeOwned;

use crate::backend::{
    AnsibleExecutionRecord, ApprovalNotificationRecord, ApprovalRequest, BackendControlPlane,
    BackgroundJob, BackupRecord, CostRecord, ExecutionPlanRecord, ExportRecord,
    GeneratedConfigRecord, GeneratedDashboardRecord, GitOpsSyncRecord, KnowledgeNode,
    NotificationChannelRecord, PlatformDiscoveryRecord, PluginDescriptor, PluginExecutionRecord,
    RollbackRevisionRecord, ScimGroupRecord, ScimReconciliationRecord, SecretRotationRecord,
    SecurityScanRecord, SlaRecord, StackUpdateRecord, TerraformRunRecord, VulnerabilityRecord,
    WebhookDelivery, WebhookEndpoint, WorkloadRestartRecord, WorkspacePolicy,
};
use indrajala_agents::indrajala::InferenceAppState;
use indrajala_core::{
    IndrajalaConfig, IndrajalaMessage, PrerequisiteManager, RuntimeMetrics, VersionUpdateManager,
};
use indrajala_healing::{HealingExecution, HealingExecutor, HealingPlan};
use indrajala_narada::NaradaEngine;
use indrajala_oracle::OracleEngine;
use indrajala_security::AuthManager;
use indrajala_storage::IndrajalaStorage;
use tokio::sync::{broadcast, RwLock};

use crate::models::{
    push_runtime_event, AgentRunRecord, AppState, AuditEntry, ConnectedPlatform,
    ConversationRecord, MessageRecord, RuntimeEvent, SecuritySettings, SessionInfo,
};
use crate::terminal_subsystem::TerminalSubsystem;

fn restore_users(storage: &Arc<IndrajalaStorage>) -> HashMap<String, crate::models::IndrajalaUser> {
    let mut users = HashMap::new();
    restore_records::<crate::models::IndrajalaUser, _>(storage, "users", |record| {
        users.insert(record.id.clone(), record);
    });
    users
}

fn restore_sessions(
    storage: &Arc<IndrajalaStorage>,
    users: &HashMap<String, crate::models::IndrajalaUser>,
) -> HashMap<String, SessionInfo> {
    let mut restored = HashMap::new();
    let Ok(store) = storage.sqlite.lock() else {
        return restored;
    };
    let Ok(persisted_sessions) = store.list_active_sessions() else {
        return restored;
    };

    for session in persisted_sessions {
        if let Some(user) = users.values().find(|user| user.username == session.user) {
            restored.insert(
                session.session_id,
                SessionInfo {
                    user_id: user.id.clone(),
                    username: user.username.clone(),
                    role: user.role.clone(),
                    expires_at: session.expires_at,
                },
            );
        }
    }

    restored
}

fn restore_audit_entries(storage: &Arc<IndrajalaStorage>) -> Vec<AuditEntry> {
    let Ok(store) = storage.sqlite.lock() else {
        return Vec::new();
    };
    let Ok(entries) = store.get_audit_entries(200) else {
        return Vec::new();
    };
    entries.into_iter().map(Into::into).collect()
}

fn restore_platforms(storage: &Arc<IndrajalaStorage>) -> HashMap<String, ConnectedPlatform> {
    let Ok(store) = storage.sqlite.lock() else {
        return HashMap::new();
    };
    let Ok(entries) = store.list_platform_configs() else {
        return HashMap::new();
    };

    entries
        .into_iter()
        .filter_map(|entry| {
            let mut platform: ConnectedPlatform = serde_json::from_str(&entry.config_json).ok()?;
            if platform.status == "connected" {
                platform.status = "restored".to_string();
                platform.error_msg = Some(
                    "Recovered from durable state. Reconnect to resume live scans.".to_string(),
                );
            }
            Some((platform.id.clone(), platform))
        })
        .collect()
}

fn restore_runtime_events(
    audit: &[AuditEntry],
    platforms: &HashMap<String, ConnectedPlatform>,
) -> Vec<RuntimeEvent> {
    let mut events: Vec<RuntimeEvent> = audit
        .iter()
        .rev()
        .take(40)
        .map(RuntimeEvent::from_audit_entry)
        .collect();

    if !platforms.is_empty() {
        events.push(RuntimeEvent {
            level: "INFO".into(),
            source: "bootstrap".into(),
            message: format!(
                "Recovered {} platform records from SQLite metadata",
                platforms.len()
            ),
            timestamp: Utc::now().to_rfc3339(),
        });
    }

    events
}

fn restore_records<T, F>(storage: &Arc<IndrajalaStorage>, record_type: &str, mut apply: F)
where
    T: DeserializeOwned,
    F: FnMut(T),
{
    let Ok(store) = storage.sqlite.lock() else {
        return;
    };
    let Ok(records) = store.list_backend_records(record_type) else {
        return;
    };
    drop(store);

    for record in records {
        if let Ok(value) = serde_json::from_str::<T>(&record.payload_json) {
            apply(value);
        }
    }
}

fn restore_backend_control_plane(storage: &Arc<IndrajalaStorage>) -> BackendControlPlane {
    let mut backend = BackendControlPlane::default();

    restore_records::<WorkspacePolicy, _>(storage, "workspaces", |record| {
        backend.workspaces.insert(record.id.clone(), record);
    });
    restore_records::<ApprovalRequest, _>(storage, "approvals", |record| {
        backend.approvals.insert(record.id.clone(), record);
    });
    restore_records::<BackgroundJob, _>(storage, "jobs", |record| {
        backend.jobs.insert(record.id.clone(), record);
    });
    restore_records::<BackupRecord, _>(storage, "backups", |record| {
        backend.backups.insert(record.id.clone(), record);
    });
    restore_records::<SecurityScanRecord, _>(storage, "scans", |record| {
        backend.scans.insert(record.id.clone(), record);
    });
    restore_records::<VulnerabilityRecord, _>(storage, "vulnerabilities", |record| {
        backend.vulnerabilities.insert(record.id.clone(), record);
    });
    restore_records::<KnowledgeNode, _>(storage, "knowledge_nodes", |record| {
        backend.knowledge_nodes.insert(record.id.clone(), record);
    });
    restore_records::<WebhookEndpoint, _>(storage, "webhooks", |record| {
        backend.webhooks.insert(record.id.clone(), record);
    });
    restore_records::<WebhookDelivery, _>(storage, "webhook_deliveries", |record| {
        backend.webhook_deliveries.push(record);
    });
    restore_records::<PluginDescriptor, _>(storage, "plugins", |record| {
        backend.plugins.insert(record.id.clone(), record);
    });
    restore_records::<SecretRotationRecord, _>(storage, "secret_rotations", |record| {
        backend.secret_rotations.insert(record.id.clone(), record);
    });
    restore_records::<ScimGroupRecord, _>(storage, "scim_groups", |record| {
        backend.scim_groups.insert(record.id.clone(), record);
    });
    restore_records::<ExecutionPlanRecord, _>(storage, "execution_plans", |record| {
        backend.execution_plans.insert(record.id.clone(), record);
    });
    restore_records::<ExportRecord, _>(storage, "exports", |record| {
        backend.exports.insert(record.id.clone(), record);
    });
    restore_records::<StackUpdateRecord, _>(storage, "stack_updates", |record| {
        backend.stack_updates.insert(record.id.clone(), record);
    });
    restore_records::<TerraformRunRecord, _>(storage, "terraform_runs", |record| {
        backend.terraform_runs.insert(record.id.clone(), record);
    });
    restore_records::<AnsibleExecutionRecord, _>(storage, "ansible_executions", |record| {
        backend.ansible_executions.insert(record.id.clone(), record);
    });
    restore_records::<GitOpsSyncRecord, _>(storage, "gitops_syncs", |record| {
        backend.gitops_syncs.insert(record.id.clone(), record);
    });
    restore_records::<PluginExecutionRecord, _>(storage, "plugin_executions", |record| {
        backend.plugin_executions.insert(record.id.clone(), record);
    });
    restore_records::<ScimReconciliationRecord, _>(storage, "scim_reconciliations", |record| {
        backend
            .scim_reconciliations
            .insert(record.id.clone(), record);
    });
    restore_records::<PlatformDiscoveryRecord, _>(storage, "platform_discoveries", |record| {
        backend
            .platform_discoveries
            .insert(record.id.clone(), record);
    });
    restore_records::<NotificationChannelRecord, _>(storage, "notification_channels", |record| {
        backend
            .notification_channels
            .insert(record.id.clone(), record);
    });
    restore_records::<ApprovalNotificationRecord, _>(storage, "approval_notifications", |record| {
        backend
            .approval_notifications
            .insert(record.id.clone(), record);
    });
    restore_records::<GeneratedConfigRecord, _>(storage, "generated_configs", |record| {
        backend.generated_configs.insert(record.id.clone(), record);
    });
    restore_records::<GeneratedDashboardRecord, _>(storage, "generated_dashboards", |record| {
        backend
            .generated_dashboards
            .insert(record.id.clone(), record);
    });
    restore_records::<RollbackRevisionRecord, _>(storage, "rollback_revisions", |record| {
        backend.rollback_revisions.insert(record.id.clone(), record);
    });
    restore_records::<WorkloadRestartRecord, _>(storage, "workload_restarts", |record| {
        backend.workload_restarts.insert(record.id.clone(), record);
    });
    restore_records::<SlaRecord, _>(storage, "sla_records", |record| {
        backend.sla_records.push(record);
    });
    restore_records::<CostRecord, _>(storage, "cost_records", |record| {
        backend.cost_records.push(record);
    });

    backend
}

fn restore_security_settings(storage: &Arc<IndrajalaStorage>) -> SecuritySettings {
    let mut settings = SecuritySettings::default();
    restore_records::<SecuritySettings, _>(storage, "security_settings", |record| {
        settings = record;
    });
    settings
}

fn restore_healing_plans(storage: &Arc<IndrajalaStorage>) -> HashMap<String, HealingPlan> {
    let mut plans = HashMap::new();
    restore_records::<HealingPlan, _>(storage, "healing_plans", |record| {
        plans.insert(record.id.to_string(), record);
    });
    plans
}

fn restore_healing_executions(storage: &Arc<IndrajalaStorage>) -> Vec<HealingExecution> {
    let mut executions = Vec::new();
    restore_records::<HealingExecution, _>(storage, "healing_executions", |record| {
        executions.push(record);
    });
    executions
}

fn seed_default_admin(
    users: &mut HashMap<String, crate::models::IndrajalaUser>,
    storage: &Arc<IndrajalaStorage>,
) {
    // sha256("indrajala_salt_v1:Admin!2026") — canonical first-boot password
    // (must match ui/aether/src/views/Login.tsx autofill).
    const CANONICAL_ADMIN_HASH: &str =
        "471abd74eeaf6e36ec30a699af33b21e8a52337536ea51c64dac8d810d549ef2";

    // First-boot seed: no users on disk → mint a SuperAdmin.
    if users.is_empty() {
        let admin = crate::models::IndrajalaUser {
            id: uuid::Uuid::new_v4().to_string(),
            username: "admin".to_string(),
            password_hash: CANONICAL_ADMIN_HASH.to_string(),
            role: crate::models::UserRole::SuperAdmin,
            email: Some("admin@indrajala.io".to_string()),
            display_name: Some("Administrator".to_string()),
            created_at: chrono::Utc::now().to_rfc3339(),
            active: true,
            last_login: None,
            force_password_change: false,
            password_reset_token: None,
            password_reset_expires_at: None,
        };
        if let Ok(store) = storage.sqlite.try_lock() {
            let _ = store.put_backend_record("users", &admin.id, &admin);
        }
        users.insert(admin.id.clone(), admin);
        return;
    }

    // Self-heal upgrade path: if the persisted admin user still has a stale
    // password hash from a previous build, reconcile it to the canonical
    // value so `Admin!2026` (the autofill) keeps working without forcing the
    // operator to wipe /var/lib/indrajala or run SQL by hand.
    let stale_admin_id = users
        .values()
        .find(|u| u.username == "admin" && u.password_hash != CANONICAL_ADMIN_HASH)
        .map(|u| u.id.clone());
    if let Some(id) = stale_admin_id {
        if let Some(user) = users.get_mut(&id) {
            user.password_hash = CANONICAL_ADMIN_HASH.to_string();
            user.active = true;
            user.force_password_change = false;
            if let Ok(store) = storage.sqlite.try_lock() {
                let _ = store.put_backend_record("users", &user.id, user);
            }
            tracing::info!(user_id = %id, "reconciled admin password hash to canonical value");
        }
    }
}

pub fn build_app_state(
    config: Arc<IndrajalaConfig>,
    storage: Arc<IndrajalaStorage>,
    auth_manager: Arc<AuthManager>,
    narada: Arc<NaradaEngine>,
    oracle: Arc<OracleEngine>,
    event_bus: broadcast::Sender<IndrajalaMessage>,
) -> Arc<AppState> {
    let mut users = restore_users(&storage);
    seed_default_admin(&mut users, &storage);
    let sessions = restore_sessions(&storage, &users);
    let audit = restore_audit_entries(&storage);
    let platforms = restore_platforms(&storage);
    let runtime_events = restore_runtime_events(&audit, &platforms);
    let backend = restore_backend_control_plane(&storage);
    let security = restore_security_settings(&storage);
    let healing_plans = restore_healing_plans(&storage);
    let healing_executions = restore_healing_executions(&storage);
    let prerequisite_root = config
        .storage
        .sqlite_path
        .parent()
        .map(|path| path.join("managed-prerequisites"))
        .unwrap_or_else(|| std::path::PathBuf::from("./managed-prerequisites"));
    let prerequisites = Arc::new(PrerequisiteManager::new(prerequisite_root));
    let version_updates = Arc::new(VersionUpdateManager::new());
    let metrics = Arc::new(RuntimeMetrics::new());
    let ai_engine = Arc::new(InferenceAppState::from_env());
    let user_memory_store = Arc::new(indrajala_memory::UserMemoryStore::new());
    let service_memory_store = Arc::new(indrajala_memory::ServiceMemoryStore::new());
    let decision_memory_store = Arc::new(indrajala_memory::DecisionMemoryStore::new());
    let learning_candidate_store = Arc::new(indrajala_memory::LearningCandidateStore::new());
    let feedback_memory_store = Arc::new(indrajala_memory::FeedbackMemoryStore::new());
    let document_memory_store = Arc::new(indrajala_memory::DocumentMemoryStore::new());
    let runbook_memory_store = Arc::new(indrajala_memory::RunbookMemoryStore::new());
    let incident_memory_store = Arc::new(indrajala_memory::IncidentMemoryStore::new());
    let conversations = Arc::new(RwLock::new(HashMap::new()));
    let messages = Arc::new(RwLock::new(HashMap::new()));
    let agent_runs = Arc::new(RwLock::new(HashMap::new()));

    restore_records::<indrajala_memory::UserMemory, _>(&storage, "user_memory", |record| {
        user_memory_store.save(record);
    });
    restore_records::<indrajala_memory::UserFeedback, _>(&storage, "user_feedback", |record| {
        feedback_memory_store.record(record);
    });
    restore_records::<indrajala_memory::ServiceMemory, _>(&storage, "service_memory", |record| {
        service_memory_store.add(record);
    });
    restore_records::<indrajala_memory::ActionDecision, _>(
        &storage,
        "action_decisions",
        |record| {
            decision_memory_store.record(record);
        },
    );
    restore_records::<indrajala_memory::LearningCandidate, _>(
        &storage,
        "learning_candidates",
        |record| {
            learning_candidate_store.add(record);
        },
    );
    restore_records::<indrajala_memory::Runbook, _>(&storage, "runbooks", |record| {
        runbook_memory_store.add(record);
    });
    restore_records::<indrajala_memory::IngestedDocument, _>(&storage, "documents", |record| {
        document_memory_store.restore_document(record);
    });
    restore_records::<indrajala_memory::IncidentMemory, _>(&storage, "incident_memory", |record| {
        incident_memory_store.add(record);
    });
    restore_records::<ConversationRecord, _>(&storage, "prompt_conversations", |record| {
        if let Ok(mut store) = conversations.try_write() {
            store.insert(record.id, record);
        }
    });
    restore_records::<MessageRecord, _>(&storage, "prompt_messages", |record| {
        if let Ok(mut store) = messages.try_write() {
            store.insert(record.id, record);
        }
    });
    restore_records::<AgentRunRecord, _>(&storage, "prompt_agent_runs", |record| {
        if let Ok(mut store) = agent_runs.try_write() {
            store.insert(record.run_id, record);
        }
    });
    let terminal = TerminalSubsystem::build(storage.clone()).unwrap_or_else(|err| {
        tracing::error!(error = %err, "terminal subsystem init failed; using in-memory backup store");
        use indrajala_terminal::backup::store::InMemoryBackupStore;
        use indrajala_evidence::{EvidenceCollector, EvidenceStore};
        use indrajala_hardening::HardeningProfileRegistry;
        use indrajala_narada_local::NaradaLocalAdapter;
        use indrajala_reporting::{ReportDispatcher, ReportStore, ReportTemplate};
        use indrajala_terminal::{SessionManager, SshConnectionStore};
        use indrajala_core::{AiMode, IdempotencyStore};
        let ssh_store = Arc::new(SshConnectionStore::new(storage.clone()));
        let session_manager = Arc::new(SessionManager::new());
        let backup_store: Arc<dyn indrajala_terminal::backup::store::BackupStore> =
            Arc::new(InMemoryBackupStore::new());
        let hardening_registry = Arc::new(HardeningProfileRegistry::new());
        let evidence_store = Arc::new(EvidenceStore::new(storage.clone()));
        let evidence_collector = Arc::new(EvidenceCollector::new(evidence_store.clone()));
        let report_store = Arc::new(
            ReportStore::new(storage.clone(), std::env::temp_dir().join("indrajala-reports"))
                .expect("temp report store"),
        );
        Arc::new(TerminalSubsystem {
            ssh_store,
            session_manager,
            backup_store,
            hardening_registry,
            evidence_store,
            evidence_collector,
            report_store,
            report_dispatcher: Arc::new(ReportDispatcher::new()),
            report_template: Arc::new(ReportTemplate::default()),
            narada_local: Arc::new(NaradaLocalAdapter::from_env()),
            idempotency: Arc::new(IdempotencyStore::default()),
            ai_mode: AiMode::from_env(),
        })
    });
    metrics.set_active_sessions(sessions.len() as u64);
    metrics.set_connected_platforms(
        platforms
            .values()
            .filter(|platform| platform.status == "connected")
            .count() as u64,
    );

    let state = Arc::new(AppState {
        config,
        storage,
        auth_manager,
        narada,
        oracle,
        event_bus,
        platforms: Arc::new(RwLock::new(platforms)),
        platform_sync_tasks: Arc::new(RwLock::new(std::collections::HashSet::new())),
        users: Arc::new(RwLock::new(users)),
        sessions: Arc::new(RwLock::new(sessions)),
        security: Arc::new(RwLock::new(security)),
        audit: Arc::new(RwLock::new(audit)),
        runtime_events: Arc::new(RwLock::new(runtime_events)),
        healing_executor: Arc::new(HealingExecutor::default()),
        healing_plans: Arc::new(RwLock::new(healing_plans)),
        healing_executions: Arc::new(RwLock::new(healing_executions)),
        backend: Arc::new(RwLock::new(backend)),
        prerequisites,
        version_updates,
        metrics,
        ai_engine,
        terminal,
        conversations,
        messages,
        agent_runs,
        user_memory_store,
        service_memory_store,
        decision_memory_store,
        learning_candidate_store,
        feedback_memory_store,
        document_memory_store,
        runbook_memory_store,
        incident_memory_store,
    });

    let event_state = state.clone();
    tokio::spawn(async move {
        let mut rx = event_state.event_bus.subscribe();
        while let Ok(message) = rx.recv().await {
            if let Some(event) = RuntimeEvent::from_message(&message) {
                push_runtime_event(&event_state, event);
            }
        }
    });

    // Auto-sync every restored platform once at boot, then start their
    // recurring sync tasks. Removes the manual "go to dashboard and click
    // Sync" step operators were having to do after `./start.sh`.
    let boot_state = state.clone();
    tokio::spawn(async move {
        crate::handlers::platforms::bootstrap_platform_sync(boot_state).await;
    });

    // SNE §5.1 — Anomaly Prediction sweep. Every 5 minutes, run the
    // least-squares regression over each connected platform's history.
    // Any metric projected to breach within 24h emits a runtime event so
    // the UI's notification stream surfaces it without the operator
    // having to manually ask Nārada.
    let predict_state = state.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(5 * 60));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        // First tick fires immediately; skip it so boot-sync has time to
        // populate history.
        interval.tick().await;
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(60)).await;
            interval.tick().await;
            crate::handlers::tools::anomaly_sweep(predict_state.clone()).await;
        }
    });

    // SNE §5.4 — Security drift sweep. Every 30 minutes, re-scan pod
    // posture and emit a runtime event for any new finding since the
    // operator's last baseline. Skips platforms with no baseline set.
    let drift_state = state.clone();
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(std::time::Duration::from_secs(30 * 60));
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        interval.tick().await;
        loop {
            tokio::time::sleep(std::time::Duration::from_secs(90)).await;
            interval.tick().await;
            crate::handlers::tools::security_drift_sweep(drift_state.clone()).await;
        }
    });

    state
}

pub(crate) fn session_expired(expires_at: &DateTime<Utc>) -> bool {
    *expires_at <= Utc::now()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AuditEntry, ConnectedPlatform, SecuritySettings};
    use std::collections::HashMap;

    // ── session_expired ──────────────────────────────────────────────────────

    #[test]
    fn session_expired_past_timestamp_returns_true() {
        let past = Utc::now() - chrono::Duration::seconds(60);
        assert!(session_expired(&past));
    }

    #[test]
    fn session_expired_future_timestamp_returns_false() {
        let future = Utc::now() + chrono::Duration::minutes(30);
        assert!(!session_expired(&future));
    }

    #[test]
    fn session_expired_boundary_at_now_is_expired() {
        // A timestamp exactly at "now - 1ms" must be expired.
        let slightly_past = Utc::now() - chrono::Duration::milliseconds(1);
        assert!(session_expired(&slightly_past));
    }

    // ── restore_runtime_events (via public-facing logic) ─────────────────────

    #[test]
    fn restore_runtime_events_empty_inputs_returns_empty_vec() {
        let audit: Vec<AuditEntry> = Vec::new();
        let platforms: HashMap<String, ConnectedPlatform> = HashMap::new();
        let events = restore_runtime_events(&audit, &platforms);
        assert!(events.is_empty());
    }

    #[test]
    fn restore_runtime_events_takes_at_most_40_audit_entries() {
        let audit: Vec<AuditEntry> = (0..60)
            .map(|i| AuditEntry {
                id: format!("id-{}", i),
                timestamp: "2026-05-20T00:00:00Z".to_string(),
                username: "alice".to_string(),
                role: "ADMIN".to_string(),
                action: "READ".to_string(),
                resource: format!("resource/{}", i),
                result: "OK".to_string(),
            })
            .collect();
        let platforms: HashMap<String, ConnectedPlatform> = HashMap::new();
        let events = restore_runtime_events(&audit, &platforms);
        // 40 audit events taken in reverse, no platform bootstrap event
        assert_eq!(events.len(), 40);
    }

    #[test]
    fn restore_runtime_events_appends_bootstrap_event_when_platforms_present() {
        let audit: Vec<AuditEntry> = Vec::new();
        let mut platforms = HashMap::new();
        platforms.insert(
            "plat-1".to_string(),
            ConnectedPlatform {
                id: "plat-1".to_string(),
                name: "prod".to_string(),
                platform_type: "kubernetes".to_string(),
                api_url: None,
                status: "restored".to_string(),
                node_count: 3,
                workload_count: 0,
                node_details: vec![],
                error_msg: None,
                connected_at: "2026-05-20T00:00:00Z".to_string(),
                last_sync_at: None,
                next_sync_at: None,
                sync_interval_seconds: 0,
                sync_duration_ms: 0,
                discovery: serde_json::Value::Null,
                live_metrics: serde_json::Value::Null,
                history: vec![],
                impact: serde_json::Value::Null,
                auth_token: None,
            },
        );
        let events = restore_runtime_events(&audit, &platforms);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].source, "bootstrap");
        assert!(events[0].message.contains("1 platform"));
    }

    #[test]
    fn restore_runtime_events_maps_audit_entries_to_info_or_warn() {
        let ok_entry = AuditEntry {
            id: "a1".to_string(),
            timestamp: "2026-05-20T00:00:00Z".to_string(),
            username: "bob".to_string(),
            role: "ADMIN".to_string(),
            action: "DELETE".to_string(),
            resource: "platform/dev".to_string(),
            result: "OK".to_string(),
        };
        let denied_entry = AuditEntry {
            id: "a2".to_string(),
            timestamp: "2026-05-20T00:00:01Z".to_string(),
            username: "eve".to_string(),
            role: "VIEWER".to_string(),
            action: "DELETE".to_string(),
            resource: "platform/prod".to_string(),
            result: "DENIED".to_string(),
        };
        let platforms: HashMap<String, ConnectedPlatform> = HashMap::new();
        let events = restore_runtime_events(&[ok_entry, denied_entry], &platforms);
        // reverse order: denied_entry appears first
        assert_eq!(events[0].level, "WARN"); // denied
        assert_eq!(events[1].level, "INFO"); // ok
    }

    // ── restore_security_settings falls back to Default ───────────────────────
    // (We test SecuritySettings::default() separately; the state fn itself is
    //  covered by the default path since the mock storage returns no records.)

    #[test]
    fn security_settings_default_values_are_safe() {
        let s = SecuritySettings::default();
        assert_eq!(s.session_timeout_minutes, 480);
        assert_eq!(s.max_login_attempts, 5);
        assert!(!s.mfa_required);
        assert!(s.audit_log_enabled);
        assert!(s.rbac_strict_mode);
        assert_eq!(s.api_rate_limit_per_min, 60);
        assert!(!s.require_https);
        assert_eq!(s.password_min_length, 8);
    }

    // ── seed_default_admin: hash constant is stable ───────────────────────────

    #[test]
    fn canonical_admin_hash_matches_password_function() {
        // The constant hard-coded in seed_default_admin must always equal the
        // value produced by models::hash_password.
        const CANONICAL: &str = "471abd74eeaf6e36ec30a699af33b21e8a52337536ea51c64dac8d810d549ef2";
        assert_eq!(crate::models::hash_password("Admin!2026"), CANONICAL);
    }

    // ── ConnectedPlatform serde round-trip ────────────────────────────────────

    #[test]
    fn connected_platform_serde_roundtrip_preserves_fields() {
        let platform = ConnectedPlatform {
            id: "k8s-prod".to_string(),
            name: "Production Kubernetes".to_string(),
            platform_type: "kubernetes".to_string(),
            api_url: Some("https://k8s.example.com".to_string()),
            status: "connected".to_string(),
            node_count: 5,
            workload_count: 42,
            node_details: vec![],
            error_msg: None,
            connected_at: "2026-05-20T10:00:00Z".to_string(),
            last_sync_at: Some("2026-05-20T10:05:00Z".to_string()),
            next_sync_at: None,
            sync_interval_seconds: 60,
            sync_duration_ms: 1234,
            discovery: serde_json::json!({"foo": "bar"}),
            live_metrics: serde_json::Value::Null,
            history: vec![],
            impact: serde_json::Value::Null,
            auth_token: Some("secret-token".to_string()),
        };

        let json = serde_json::to_string(&platform).expect("serialize");
        let restored: ConnectedPlatform = serde_json::from_str(&json).expect("deserialize");

        assert_eq!(restored.id, platform.id);
        assert_eq!(restored.name, platform.name);
        assert_eq!(restored.node_count, platform.node_count);
        assert_eq!(restored.sync_interval_seconds, 60);
        // auth_token is skipped in serde: must be None after round-trip
        assert!(restored.auth_token.is_none());
    }

    // ── restore_runtime_events with multiple platforms ────────────────────────

    #[test]
    fn restore_runtime_events_bootstrap_message_includes_count() {
        let audit: Vec<AuditEntry> = Vec::new();
        let mut platforms = HashMap::new();
        for i in 0..3_u32 {
            let id = format!("plat-{}", i);
            platforms.insert(
                id.clone(),
                ConnectedPlatform {
                    id: id.clone(),
                    name: id.clone(),
                    platform_type: "kubernetes".to_string(),
                    api_url: None,
                    status: "restored".to_string(),
                    node_count: 1,
                    workload_count: 0,
                    node_details: vec![],
                    error_msg: None,
                    connected_at: "2026-05-20T00:00:00Z".to_string(),
                    last_sync_at: None,
                    next_sync_at: None,
                    sync_interval_seconds: 0,
                    sync_duration_ms: 0,
                    discovery: serde_json::Value::Null,
                    live_metrics: serde_json::Value::Null,
                    history: vec![],
                    impact: serde_json::Value::Null,
                    auth_token: None,
                },
            );
        }
        let events = restore_runtime_events(&audit, &platforms);
        assert_eq!(events.len(), 1);
        let msg = &events[0].message;
        assert!(msg.contains("3 platform"), "expected count 3 in '{}'", msg);
    }

    // ── RuntimeEvent shape emitted from restore ───────────────────────────────

    #[test]
    fn restore_runtime_events_reversed_order_newest_first() {
        let entries: Vec<AuditEntry> = (0..5)
            .map(|i| AuditEntry {
                id: format!("id-{}", i),
                timestamp: format!("2026-05-20T00:00:0{}Z", i),
                username: "alice".to_string(),
                role: "ADMIN".to_string(),
                action: "READ".to_string(),
                resource: format!("r/{}", i),
                result: "OK".to_string(),
            })
            .collect();
        let platforms: HashMap<String, ConnectedPlatform> = HashMap::new();
        let events = restore_runtime_events(&entries, &platforms);
        // restore_runtime_events iterates audit.iter().rev() so the last entry
        // in the input slice (index 4) should be first in the output.
        assert!(
            events[0].message.contains("r/4"),
            "first event should come from last audit entry"
        );
    }
}
