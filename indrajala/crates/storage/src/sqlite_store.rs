use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection, OptionalExtension};
use serde::{Deserialize, Serialize};
use std::path::Path;
use tracing::info;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEntry {
    pub id: String,
    pub timestamp: DateTime<Utc>,
    pub action: String,
    pub resource: String,
    pub user: String,
    pub outcome: String,
    pub details: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedSession {
    pub session_id: String,
    pub user: String,
    pub issued_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedPlatformConfig {
    pub id: String,
    pub name: String,
    pub platform: String,
    pub config_json: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PersistedBackendRecord {
    pub record_type: String,
    pub id: String,
    pub payload_json: String,
    pub created_at: DateTime<Utc>,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct V2Board {
    pub id: String,
    pub tenant_id: String,
    pub name: String,
    pub board_type: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct V2BoardColumn {
    pub id: String,
    pub board_id: String,
    pub name: String,
    pub sort_order: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct V2Card {
    pub id: String,
    pub tenant_id: String,
    pub board_id: Option<String>,
    pub column_id: Option<String>,
    pub external_card_id: Option<String>,
    pub card_type: String,
    pub title: String,
    pub description: Option<String>,
    pub severity: String,
    pub priority: String,
    pub status: String,
    pub autonomy_level: String,
    pub risk_score: i64,
    pub affected_cluster: Option<String>,
    pub affected_namespace: Option<String>,
    pub affected_service: Option<String>,
    pub root_cause_hypothesis: Option<String>,
    pub suggested_fix: Option<String>,
    pub rollback_plan: Option<String>,
    pub acceptance_criteria: serde_json::Value,
    pub evidence: serde_json::Value,
    pub metadata: serde_json::Value,
    pub created_by: String,
    pub assigned_owner: Option<String>,
    pub created_at: String,
    pub updated_at: String,
    pub resolved_at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct V2CardEvent {
    pub id: String,
    pub card_id: String,
    pub event_type: String,
    pub actor_type: String,
    pub actor_id: Option<String>,
    pub message: Option<String>,
    pub payload: serde_json::Value,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct V2Signal {
    pub id: String,
    pub tenant_id: String,
    pub source: String,
    pub source_event_id: Option<String>,
    pub signal_type: String,
    pub severity: String,
    pub platform_connection_id: Option<String>,
    pub cluster_name: Option<String>,
    pub namespace: Option<String>,
    pub service_name: Option<String>,
    pub resource_kind: Option<String>,
    pub resource_name: Option<String>,
    pub title: Option<String>,
    pub body: Option<String>,
    pub labels: serde_json::Value,
    pub payload: serde_json::Value,
    pub observed_at: String,
    pub created_at: String,
}

pub struct SqliteStore {
    conn: Connection,
}

impl SqliteStore {
    pub fn open(path: &Path) -> Result<Self> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        let conn = Connection::open(path)
            .with_context(|| format!("Failed to open SQLite at {}", path.display()))?;

        conn.execute_batch("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;")?;

        let store = Self { conn };
        store.run_migrations()?;
        info!("SQLite opened at {}", path.display());
        Ok(store)
    }

    fn run_migrations(&self) -> Result<()> {
        self.conn
            .execute_batch(
                r#"
            CREATE TABLE IF NOT EXISTS schema_version (
                version INTEGER PRIMARY KEY,
                applied_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS audit_log (
                id          TEXT PRIMARY KEY,
                timestamp   TEXT NOT NULL,
                action      TEXT NOT NULL,
                resource    TEXT NOT NULL,
                user        TEXT NOT NULL,
                outcome     TEXT NOT NULL,
                details     TEXT,
                UNIQUE(id)
            );

            CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);
            CREATE INDEX IF NOT EXISTS idx_audit_action    ON audit_log(action);

            CREATE TABLE IF NOT EXISTS platform_config (
                id          TEXT PRIMARY KEY,
                name        TEXT NOT NULL,
                platform    TEXT NOT NULL,
                config_json TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS auth_sessions (
                session_id  TEXT PRIMARY KEY,
                user        TEXT NOT NULL,
                issued_at   TEXT NOT NULL,
                expires_at  TEXT NOT NULL,
                revoked     INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS failed_auth_attempts (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                ip_address  TEXT,
                attempted_at TEXT NOT NULL,
                reason      TEXT
            );

            CREATE TABLE IF NOT EXISTS backend_records (
                record_type TEXT NOT NULL,
                id          TEXT NOT NULL,
                payload_json TEXT NOT NULL,
                created_at  TEXT NOT NULL,
                updated_at  TEXT NOT NULL,
                PRIMARY KEY(record_type, id)
            );

            CREATE INDEX IF NOT EXISTS idx_backend_records_type_updated
                ON backend_records(record_type, updated_at);

            CREATE TABLE IF NOT EXISTS platform_metrics (
                platform_id  TEXT PRIMARY KEY,
                metrics_json TEXT NOT NULL,
                updated_at   TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_user_memory (
                user_id      TEXT PRIMARY KEY,
                tenant_id    TEXT NOT NULL,
                role         TEXT,
                reply_mode   TEXT NOT NULL,
                verbosity    TEXT NOT NULL,
                language_level TEXT NOT NULL,
                include_commands INTEGER NOT NULL,
                include_risk INTEGER NOT NULL,
                include_rollback INTEGER NOT NULL,
                prefer_step_by_step INTEGER NOT NULL,
                updated_at   TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_service_memory (
                id           TEXT PRIMARY KEY,
                tenant_id    TEXT NOT NULL,
                service_name TEXT NOT NULL,
                namespace    TEXT,
                cluster_name TEXT,
                known_issue  TEXT NOT NULL,
                fix_summary  TEXT NOT NULL,
                source       TEXT NOT NULL,
                confidence   REAL NOT NULL,
                created_at   TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_incident_memory (
                id            TEXT PRIMARY KEY,
                tenant_id     TEXT NOT NULL,
                incident_id   TEXT NOT NULL,
                summary       TEXT NOT NULL,
                root_cause    TEXT NOT NULL,
                fix_applied   TEXT NOT NULL,
                rollback_used TEXT,
                prevention    TEXT NOT NULL,
                timeline      TEXT NOT NULL,
                created_at    TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_runbooks (
                id                TEXT PRIMARY KEY,
                title             TEXT NOT NULL,
                description       TEXT NOT NULL,
                trigger_symptoms  TEXT NOT NULL,
                resolution_steps  TEXT NOT NULL,
                rollback_steps    TEXT NOT NULL,
                created_at        TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_action_decisions (
                id                   TEXT PRIMARY KEY,
                command              TEXT NOT NULL,
                environment          TEXT NOT NULL,
                was_successful       INTEGER NOT NULL,
                execution_latency_ms INTEGER NOT NULL,
                timestamp            TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_user_feedback (
                id                         TEXT PRIMARY KEY,
                request_id                 TEXT NOT NULL,
                score                      INTEGER NOT NULL,
                comments                   TEXT,
                preferred_style_adjustment TEXT,
                timestamp                  TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS prompt_learning_candidates (
                id               TEXT PRIMARY KEY,
                tenant_id        TEXT NOT NULL,
                candidate_type   TEXT NOT NULL,
                title            TEXT NOT NULL,
                summary          TEXT NOT NULL,
                service_name     TEXT,
                incident_id      TEXT,
                proposed_changes TEXT NOT NULL,
                evidence         TEXT NOT NULL,
                created_at       TEXT NOT NULL,
                status           TEXT NOT NULL,
                approved_at      TEXT,
                approved_by      TEXT
            );

            CREATE TABLE IF NOT EXISTS prompt_documents (
                id         TEXT PRIMARY KEY,
                tenant_id  TEXT NOT NULL,
                filename   TEXT NOT NULL,
                content    TEXT NOT NULL,
                created_at TEXT NOT NULL,
                stale_flag INTEGER NOT NULL
            );

            INSERT OR IGNORE INTO schema_version(version) VALUES(2);
            "#,
            )
            .context("Failed to run SQLite migrations")?;
        self.run_v2_engineering_pack_migrations()?;
        Ok(())
    }

    /// Runtime SQLite projection of `v2_engineering_pack/database-schema.sql`.
    ///
    /// The engineering pack is PostgreSQL-first. For the embedded product store
    /// we keep the same table names and relationships, map UUID/TIMESTAMPTZ to
    /// TEXT, and store JSONB plus array fields as JSON text.
    fn run_v2_engineering_pack_migrations(&self) -> Result<()> {
        self.conn
            .execute_batch(
                r#"
            CREATE TABLE IF NOT EXISTS tenants (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                slug TEXT UNIQUE NOT NULL,
                environment_mode TEXT NOT NULL DEFAULT 'hybrid_secure',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                external_subject TEXT,
                email TEXT NOT NULL,
                display_name TEXT,
                role TEXT NOT NULL DEFAULT 'viewer',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS platform_connections (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                name TEXT NOT NULL,
                platform_type TEXT NOT NULL,
                endpoint TEXT,
                version TEXT,
                auth_ref TEXT,
                status TEXT NOT NULL DEFAULT 'unknown',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS signals (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                source TEXT NOT NULL,
                source_event_id TEXT,
                signal_type TEXT NOT NULL,
                severity TEXT NOT NULL DEFAULT 'unknown',
                platform_connection_id TEXT REFERENCES platform_connections(id),
                cluster_name TEXT,
                namespace TEXT,
                service_name TEXT,
                resource_kind TEXT,
                resource_name TEXT,
                title TEXT,
                body TEXT,
                labels TEXT NOT NULL DEFAULT '{}',
                payload TEXT NOT NULL DEFAULT '{}',
                observed_at TEXT NOT NULL DEFAULT (datetime('now')),
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS signal_correlations (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                correlation_key TEXT NOT NULL,
                title TEXT NOT NULL,
                severity TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'open',
                confidence REAL NOT NULL DEFAULT 0,
                signal_ids TEXT NOT NULL DEFAULT '[]',
                evidence TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS kanban_boards (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                external_board_id TEXT,
                name TEXT NOT NULL,
                board_type TEXT NOT NULL DEFAULT 'operations',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS kanban_columns (
                id TEXT PRIMARY KEY,
                board_id TEXT REFERENCES kanban_boards(id),
                external_column_id TEXT,
                name TEXT NOT NULL,
                sort_order INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS kanban_cards (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                board_id TEXT REFERENCES kanban_boards(id),
                column_id TEXT REFERENCES kanban_columns(id),
                external_card_id TEXT,
                card_type TEXT NOT NULL,
                title TEXT NOT NULL,
                description TEXT,
                severity TEXT NOT NULL DEFAULT 'medium',
                priority TEXT NOT NULL DEFAULT 'p2',
                status TEXT NOT NULL DEFAULT 'created',
                autonomy_level TEXT NOT NULL DEFAULT 'L2',
                risk_score INTEGER NOT NULL DEFAULT 0,
                affected_cluster TEXT,
                affected_namespace TEXT,
                affected_service TEXT,
                root_cause_hypothesis TEXT,
                suggested_fix TEXT,
                rollback_plan TEXT,
                acceptance_criteria TEXT NOT NULL DEFAULT '[]',
                evidence TEXT NOT NULL DEFAULT '{}',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_by TEXT NOT NULL DEFAULT 'indrajala',
                assigned_owner TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now')),
                resolved_at TEXT
            );

            CREATE TABLE IF NOT EXISTS card_events (
                id TEXT PRIMARY KEY,
                card_id TEXT REFERENCES kanban_cards(id),
                event_type TEXT NOT NULL,
                actor_type TEXT NOT NULL,
                actor_id TEXT,
                message TEXT,
                payload TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS card_links (
                id TEXT PRIMARY KEY,
                source_card_id TEXT REFERENCES kanban_cards(id),
                target_card_id TEXT REFERENCES kanban_cards(id),
                relation TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS workflows (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                temporal_workflow_id TEXT UNIQUE,
                workflow_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                input TEXT NOT NULL DEFAULT '{}',
                result TEXT NOT NULL DEFAULT '{}',
                started_at TEXT,
                completed_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS workflow_steps (
                id TEXT PRIMARY KEY,
                workflow_id TEXT REFERENCES workflows(id),
                step_name TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                input TEXT NOT NULL DEFAULT '{}',
                output TEXT NOT NULL DEFAULT '{}',
                started_at TEXT,
                completed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS agent_runs (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                workflow_id TEXT REFERENCES workflows(id),
                agent_role TEXT NOT NULL,
                agent_name TEXT,
                status TEXT NOT NULL DEFAULT 'queued',
                model_id TEXT,
                parent_agent_run_id TEXT,
                objective TEXT,
                input TEXT NOT NULL DEFAULT '{}',
                output TEXT NOT NULL DEFAULT '{}',
                confidence REAL,
                heartbeat_at TEXT,
                started_at TEXT,
                completed_at TEXT,
                retry_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS agent_messages (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                from_agent_run_id TEXT REFERENCES agent_runs(id),
                to_agent_run_id TEXT REFERENCES agent_runs(id),
                message_type TEXT NOT NULL,
                content TEXT,
                payload TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS sandbox_sessions (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                workflow_id TEXT REFERENCES workflows(id),
                session_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'created',
                workspace_uri TEXT,
                network_mode TEXT NOT NULL DEFAULT 'restricted',
                isolation_runtime TEXT NOT NULL DEFAULT 'kubernetes_job',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                destroyed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS sandbox_jobs (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                session_id TEXT REFERENCES sandbox_sessions(id),
                card_id TEXT REFERENCES kanban_cards(id),
                agent_run_id TEXT REFERENCES agent_runs(id),
                sandbox_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'queued',
                risk_level TEXT NOT NULL DEFAULT 'low',
                command TEXT,
                code TEXT,
                image TEXT,
                queue_name TEXT,
                worker_id TEXT,
                pod_name TEXT,
                namespace TEXT,
                timeout_seconds INTEGER NOT NULL DEFAULT 300,
                input_payload TEXT NOT NULL DEFAULT '{}',
                stdout_uri TEXT,
                stderr_uri TEXT,
                artifact_uri TEXT,
                exit_code INTEGER,
                started_at TEXT,
                completed_at TEXT,
                retry_count INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS tool_calls (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                agent_run_id TEXT REFERENCES agent_runs(id),
                tool_name TEXT NOT NULL,
                action TEXT NOT NULL,
                environment TEXT NOT NULL DEFAULT 'unknown',
                input TEXT NOT NULL DEFAULT '{}',
                output TEXT NOT NULL DEFAULT '{}',
                risk_score INTEGER NOT NULL DEFAULT 0,
                policy_decision TEXT,
                approval_id TEXT,
                status TEXT NOT NULL DEFAULT 'requested',
                started_at TEXT,
                completed_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS approvals (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                tool_call_id TEXT REFERENCES tool_calls(id),
                status TEXT NOT NULL DEFAULT 'pending',
                requested_by TEXT NOT NULL DEFAULT 'indrajala',
                approver_user_id TEXT REFERENCES users(id),
                action_summary TEXT NOT NULL,
                reason TEXT,
                expected_impact TEXT,
                rollback_plan TEXT,
                risk_score INTEGER NOT NULL DEFAULT 0,
                evidence TEXT NOT NULL DEFAULT '{}',
                expires_at TEXT,
                decided_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS remediations (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                approval_id TEXT REFERENCES approvals(id),
                remediation_type TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'planned',
                plan TEXT NOT NULL DEFAULT '{}',
                pre_state TEXT NOT NULL DEFAULT '{}',
                apply_result TEXT NOT NULL DEFAULT '{}',
                verification_result TEXT NOT NULL DEFAULT '{}',
                started_at TEXT,
                completed_at TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS rollback_packages (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                card_id TEXT REFERENCES kanban_cards(id),
                remediation_id TEXT REFERENCES remediations(id),
                status TEXT NOT NULL DEFAULT 'prepared',
                rollback_type TEXT NOT NULL,
                pre_state TEXT NOT NULL DEFAULT '{}',
                rollback_commands TEXT NOT NULL DEFAULT '[]',
                rollback_result TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                executed_at TEXT
            );

            CREATE TABLE IF NOT EXISTS model_endpoints (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                name TEXT NOT NULL,
                provider_type TEXT NOT NULL,
                endpoint_url TEXT NOT NULL,
                auth_ref TEXT,
                privacy_level TEXT NOT NULL DEFAULT 'local_private',
                status TEXT NOT NULL DEFAULT 'unknown',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS models (
                id TEXT PRIMARY KEY,
                endpoint_id TEXT REFERENCES model_endpoints(id),
                model_name TEXT NOT NULL,
                display_name TEXT,
                context_window INTEGER,
                supports_tools INTEGER NOT NULL DEFAULT 0,
                supports_json INTEGER NOT NULL DEFAULT 0,
                supports_vision INTEGER NOT NULL DEFAULT 0,
                supports_embeddings INTEGER NOT NULL DEFAULT 0,
                supports_code INTEGER NOT NULL DEFAULT 0,
                best_for TEXT NOT NULL DEFAULT '[]',
                cost_level TEXT NOT NULL DEFAULT 'free_local',
                status TEXT NOT NULL DEFAULT 'available',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS model_benchmarks (
                id TEXT PRIMARY KEY,
                model_id TEXT REFERENCES models(id),
                benchmark_type TEXT NOT NULL,
                score REAL,
                latency_ms INTEGER,
                tokens_per_second REAL,
                details TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS model_routes (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                task_type TEXT NOT NULL,
                primary_model_id TEXT REFERENCES models(id),
                fallback_model_id TEXT REFERENCES models(id),
                privacy_policy TEXT NOT NULL DEFAULT 'local_first',
                max_cost_level TEXT NOT NULL DEFAULT 'free_local',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS knowledge_sources (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                source_type TEXT NOT NULL,
                name TEXT NOT NULL,
                uri TEXT,
                auth_ref TEXT,
                trust_level TEXT NOT NULL DEFAULT 'medium',
                platform TEXT,
                product_version TEXT,
                status TEXT NOT NULL DEFAULT 'created',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                source_id TEXT REFERENCES knowledge_sources(id),
                title TEXT,
                content_hash TEXT,
                raw_uri TEXT,
                parsed_text TEXT,
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS document_chunks (
                id TEXT PRIMARY KEY,
                document_id TEXT REFERENCES documents(id),
                chunk_index INTEGER NOT NULL,
                chunk_text TEXT NOT NULL,
                embedding_ref TEXT,
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS knowledge_packs (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                name TEXT NOT NULL,
                platform TEXT,
                version TEXT,
                status TEXT NOT NULL DEFAULT 'draft',
                metadata TEXT NOT NULL DEFAULT '{}',
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                published_at TEXT
            );

            CREATE TABLE IF NOT EXISTS success_patterns (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                pattern_name TEXT NOT NULL,
                problem_signature TEXT NOT NULL DEFAULT '{}',
                action_signature TEXT NOT NULL DEFAULT '{}',
                verification TEXT NOT NULL DEFAULT '{}',
                confidence REAL NOT NULL DEFAULT 0,
                autonomy_recommendation TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS failure_patterns (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                pattern_name TEXT NOT NULL,
                problem_signature TEXT NOT NULL DEFAULT '{}',
                failed_action TEXT NOT NULL DEFAULT '{}',
                failure_reason TEXT,
                blocked_future_actions TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS observed_commands (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                user_id TEXT REFERENCES users(id),
                platform_connection_id TEXT REFERENCES platform_connections(id),
                command_text TEXT NOT NULL,
                redacted_command_text TEXT NOT NULL,
                stdout_uri TEXT,
                stderr_uri TEXT,
                risk_score INTEGER NOT NULL DEFAULT 0,
                before_state TEXT NOT NULL DEFAULT '{}',
                after_state TEXT NOT NULL DEFAULT '{}',
                outcome TEXT NOT NULL DEFAULT 'unknown',
                observed_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS audit_logs (
                id TEXT PRIMARY KEY,
                tenant_id TEXT REFERENCES tenants(id),
                actor_type TEXT NOT NULL,
                actor_id TEXT,
                event_type TEXT NOT NULL,
                resource_type TEXT,
                resource_id TEXT,
                decision TEXT,
                payload TEXT NOT NULL DEFAULT '{}',
                hash TEXT,
                previous_hash TEXT,
                created_at TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_signals_tenant_observed
                ON signals(tenant_id, observed_at DESC);
            CREATE INDEX IF NOT EXISTS idx_cards_tenant_status
                ON kanban_cards(tenant_id, status, severity);
            CREATE INDEX IF NOT EXISTS idx_agent_runs_card
                ON agent_runs(card_id, status);
            CREATE INDEX IF NOT EXISTS idx_sandbox_jobs_status
                ON sandbox_jobs(status, sandbox_type);
            CREATE INDEX IF NOT EXISTS idx_tool_calls_card
                ON tool_calls(card_id, status);
            CREATE INDEX IF NOT EXISTS idx_audit_tenant_created
                ON audit_logs(tenant_id, created_at DESC);

            INSERT OR IGNORE INTO schema_version(version) VALUES(15);
            "#,
            )
            .context("Failed to run V2 engineering-pack SQLite migrations")?;
        Ok(())
    }

    pub fn ensure_v2_incident_board(
        &self,
        tenant_id: &str,
        tenant_name: &str,
        tenant_slug: &str,
    ) -> Result<(String, String)> {
        let board_id = format!("{tenant_id}:incident-board");
        let inbox_column_id = format!("{tenant_id}:signal-inbox");
        self.conn.execute(
            "INSERT OR IGNORE INTO tenants (id, name, slug) VALUES (?1, ?2, ?3)",
            params![tenant_id, tenant_name, tenant_slug],
        )?;
        self.conn.execute(
            "INSERT OR IGNORE INTO kanban_boards (id, tenant_id, name, board_type)
             VALUES (?1, ?2, 'Incident Board', 'incident')",
            params![board_id, tenant_id],
        )?;

        let columns = [
            ("signal-inbox", "Signal Inbox"),
            ("triaged", "Triaged"),
            ("investigating", "Investigating"),
            ("rca-found", "RCA Found"),
            ("fix-planning", "Fix Planning"),
            ("sandbox-testing", "Sandbox Testing"),
            ("approval-needed", "Approval Needed"),
            ("approved", "Approved"),
            ("applying-fix", "Applying Fix"),
            ("recovery-watch", "Recovery Watch"),
            ("resolved", "Resolved"),
            ("postmortem", "Postmortem"),
            ("learning", "Learning"),
        ];
        for (index, (key, label)) in columns.iter().enumerate() {
            self.conn.execute(
                "INSERT OR IGNORE INTO kanban_columns (id, board_id, name, sort_order)
                 VALUES (?1, ?2, ?3, ?4)",
                params![format!("{tenant_id}:{key}"), board_id, label, index as i64],
            )?;
        }

        Ok((board_id, inbox_column_id))
    }

    pub fn create_v2_board(&self, board: &V2Board, columns: &[V2BoardColumn]) -> Result<()> {
        self.conn.execute(
            "INSERT INTO kanban_boards (id, tenant_id, name, board_type, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![
                board.id,
                board.tenant_id,
                board.name,
                board.board_type,
                board.created_at
            ],
        )?;
        for column in columns {
            self.conn.execute(
                "INSERT INTO kanban_columns (id, board_id, name, sort_order)
                 VALUES (?1, ?2, ?3, ?4)",
                params![column.id, column.board_id, column.name, column.sort_order],
            )?;
        }
        Ok(())
    }

    pub fn list_v2_boards(&self) -> Result<Vec<V2Board>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, tenant_id, name, board_type, created_at
             FROM kanban_boards ORDER BY created_at DESC",
        )?;
        let boards = stmt
            .query_map([], |row| {
                Ok(V2Board {
                    id: row.get(0)?,
                    tenant_id: row.get(1)?,
                    name: row.get(2)?,
                    board_type: row.get(3)?,
                    created_at: row.get(4)?,
                })
            })?
            .filter_map(|row| row.ok())
            .collect();
        Ok(boards)
    }

    pub fn list_v2_board_columns(&self, board_id: &str) -> Result<Vec<V2BoardColumn>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, board_id, name, sort_order
             FROM kanban_columns WHERE board_id = ?1 ORDER BY sort_order ASC",
        )?;
        let columns = stmt
            .query_map(params![board_id], |row| {
                Ok(V2BoardColumn {
                    id: row.get(0)?,
                    board_id: row.get(1)?,
                    name: row.get(2)?,
                    sort_order: row.get(3)?,
                })
            })?
            .filter_map(|row| row.ok())
            .collect();
        Ok(columns)
    }

    pub fn insert_v2_signal(&self, signal: &V2Signal) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO signals (
                id, tenant_id, source, source_event_id, signal_type, severity,
                platform_connection_id, cluster_name, namespace, service_name,
                resource_kind, resource_name, title, body, labels, payload,
                observed_at, created_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18)",
            params![
                signal.id,
                signal.tenant_id,
                signal.source,
                signal.source_event_id,
                signal.signal_type,
                signal.severity,
                signal.platform_connection_id,
                signal.cluster_name,
                signal.namespace,
                signal.service_name,
                signal.resource_kind,
                signal.resource_name,
                signal.title,
                signal.body,
                serde_json::to_string(&signal.labels)?,
                serde_json::to_string(&signal.payload)?,
                signal.observed_at,
                signal.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn upsert_v2_signal_correlation(
        &self,
        id: &str,
        tenant_id: &str,
        correlation_key: &str,
        title: &str,
        severity: &str,
        signal_ids: &[String],
        evidence: &serde_json::Value,
    ) -> Result<String> {
        let now = Utc::now().to_rfc3339();
        let existing = self
            .conn
            .query_row(
                "SELECT id, signal_ids, evidence FROM signal_correlations
                 WHERE tenant_id = ?1 AND correlation_key = ?2 AND status = 'open'
                 LIMIT 1",
                params![tenant_id, correlation_key],
                |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, String>(2)?,
                    ))
                },
            )
            .optional()?;

        if let Some((existing_id, existing_signal_ids, existing_evidence)) = existing {
            let mut merged_signal_ids: Vec<String> =
                serde_json::from_str(&existing_signal_ids).unwrap_or_default();
            for signal_id in signal_ids {
                if !merged_signal_ids.iter().any(|known| known == signal_id) {
                    merged_signal_ids.push(signal_id.clone());
                }
            }
            let mut merged_evidence =
                serde_json::from_str::<serde_json::Value>(&existing_evidence)
                    .unwrap_or_else(|_| serde_json::json!({}));
            if let Some(object) = merged_evidence.as_object_mut() {
                object.insert("last_evidence".to_string(), evidence.clone());
                object.insert(
                    "signal_count".to_string(),
                    serde_json::json!(merged_signal_ids.len()),
                );
            } else {
                merged_evidence = serde_json::json!({
                    "previous": merged_evidence,
                    "last_evidence": evidence,
                    "signal_count": merged_signal_ids.len()
                });
            }
            self.conn.execute(
                "UPDATE signal_correlations
                 SET title = ?1, severity = ?2, signal_ids = ?3, evidence = ?4, updated_at = ?5
                 WHERE id = ?6",
                params![
                    title,
                    severity,
                    serde_json::to_string(&merged_signal_ids)?,
                    serde_json::to_string(&merged_evidence)?,
                    now,
                    existing_id
                ],
            )?;
            return Ok(existing_id);
        }

        let signal_ids_json = serde_json::to_string(signal_ids)?;
        let evidence_json = serde_json::to_string(evidence)?;
        self.conn.execute(
            "INSERT INTO signal_correlations (
                id, tenant_id, correlation_key, title, severity, status, confidence,
                signal_ids, evidence, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, 'open', 0.75, ?6, ?7, ?8, ?8)",
            params![
                id,
                tenant_id,
                correlation_key,
                title,
                severity,
                signal_ids_json,
                evidence_json,
                now,
            ],
        )?;
        Ok(id.to_string())
    }

    pub fn insert_v2_card(&self, card: &V2Card) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO kanban_cards (
                id, tenant_id, board_id, column_id, external_card_id, card_type, title,
                description, severity, priority, status, autonomy_level, risk_score,
                affected_cluster, affected_namespace, affected_service, root_cause_hypothesis,
                suggested_fix, rollback_plan, acceptance_criteria, evidence, metadata,
                created_by, assigned_owner, created_at, updated_at, resolved_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14,
                       ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22, ?23, ?24, ?25, ?26, ?27)",
            params![
                card.id,
                card.tenant_id,
                card.board_id,
                card.column_id,
                card.external_card_id,
                card.card_type,
                card.title,
                card.description,
                card.severity,
                card.priority,
                card.status,
                card.autonomy_level,
                card.risk_score,
                card.affected_cluster,
                card.affected_namespace,
                card.affected_service,
                card.root_cause_hypothesis,
                card.suggested_fix,
                card.rollback_plan,
                serde_json::to_string(&card.acceptance_criteria)?,
                serde_json::to_string(&card.evidence)?,
                serde_json::to_string(&card.metadata)?,
                card.created_by,
                card.assigned_owner,
                card.created_at,
                card.updated_at,
                card.resolved_at,
            ],
        )?;
        Ok(())
    }

    pub fn get_v2_card(&self, card_id: &str) -> Result<Option<V2Card>> {
        self.conn
            .query_row(
                Self::v2_card_select_sql("WHERE id = ?1").as_str(),
                params![card_id],
                Self::row_to_v2_card,
            )
            .optional()
            .context("query V2 card")
    }

    pub fn list_v2_cards(
        &self,
        status: Option<&str>,
        severity: Option<&str>,
    ) -> Result<Vec<V2Card>> {
        let cards = match (status, severity) {
            (Some(status), Some(severity)) => {
                let mut stmt = self.conn.prepare(
                    Self::v2_card_select_sql(
                        "WHERE status = ?1 AND severity = ?2 ORDER BY updated_at DESC",
                    )
                    .as_str(),
                )?;
                let rows = stmt.query_map(params![status, severity], Self::row_to_v2_card)?;
                rows.filter_map(|row| row.ok()).collect()
            }
            (Some(status), None) => {
                let mut stmt = self.conn.prepare(
                    Self::v2_card_select_sql("WHERE status = ?1 ORDER BY updated_at DESC").as_str(),
                )?;
                let rows = stmt.query_map(params![status], Self::row_to_v2_card)?;
                rows.filter_map(|row| row.ok()).collect()
            }
            (None, Some(severity)) => {
                let mut stmt = self.conn.prepare(
                    Self::v2_card_select_sql("WHERE severity = ?1 ORDER BY updated_at DESC")
                        .as_str(),
                )?;
                let rows = stmt.query_map(params![severity], Self::row_to_v2_card)?;
                rows.filter_map(|row| row.ok()).collect()
            }
            (None, None) => {
                let mut stmt = self
                    .conn
                    .prepare(Self::v2_card_select_sql("ORDER BY updated_at DESC").as_str())?;
                let rows = stmt.query_map([], Self::row_to_v2_card)?;
                rows.filter_map(|row| row.ok()).collect()
            }
        };
        Ok(cards)
    }

    pub fn patch_v2_card(
        &self,
        card_id: &str,
        status: Option<&str>,
        column_id: Option<&str>,
        evidence: Option<&serde_json::Value>,
        suggested_fix: Option<&str>,
        rollback_plan: Option<&str>,
    ) -> Result<Option<V2Card>> {
        let Some(mut card) = self.get_v2_card(card_id)? else {
            return Ok(None);
        };
        if let Some(status) = status {
            card.status = status.to_string();
        }
        if let Some(column_id) = column_id {
            card.column_id = Some(column_id.to_string());
        }
        if let Some(evidence) = evidence {
            card.evidence = evidence.clone();
        }
        if let Some(suggested_fix) = suggested_fix {
            card.suggested_fix = Some(suggested_fix.to_string());
        }
        if let Some(rollback_plan) = rollback_plan {
            card.rollback_plan = Some(rollback_plan.to_string());
        }
        card.updated_at = Utc::now().to_rfc3339();

        self.conn.execute(
            "UPDATE kanban_cards
             SET status = ?1, column_id = ?2, evidence = ?3, suggested_fix = ?4,
                 rollback_plan = ?5, updated_at = ?6
             WHERE id = ?7",
            params![
                card.status,
                card.column_id,
                serde_json::to_string(&card.evidence)?,
                card.suggested_fix,
                card.rollback_plan,
                card.updated_at,
                card_id,
            ],
        )?;
        Ok(Some(card))
    }

    pub fn insert_v2_card_event(&self, event: &V2CardEvent) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO card_events (id, card_id, event_type, actor_type, actor_id, message, payload, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
            params![
                event.id,
                event.card_id,
                event.event_type,
                event.actor_type,
                event.actor_id,
                event.message,
                serde_json::to_string(&event.payload)?,
                event.created_at,
            ],
        )?;
        Ok(())
    }

    pub fn list_v2_card_events(&self, card_id: &str) -> Result<Vec<V2CardEvent>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, card_id, event_type, actor_type, actor_id, message, payload, created_at
             FROM card_events WHERE card_id = ?1 ORDER BY created_at ASC",
        )?;
        let events = stmt
            .query_map(params![card_id], |row| {
                let payload_raw: String = row.get(6)?;
                Ok(V2CardEvent {
                    id: row.get(0)?,
                    card_id: row.get(1)?,
                    event_type: row.get(2)?,
                    actor_type: row.get(3)?,
                    actor_id: row.get(4)?,
                    message: row.get(5)?,
                    payload: serde_json::from_str(&payload_raw).unwrap_or_else(|_| {
                        serde_json::json!({
                            "decode_warning": "invalid payload json"
                        })
                    }),
                    created_at: row.get(7)?,
                })
            })?
            .filter_map(|row| row.ok())
            .collect();
        Ok(events)
    }

    fn v2_card_select_sql(where_clause: &str) -> String {
        format!(
            "SELECT id, tenant_id, board_id, column_id, external_card_id, card_type, title,
                    description, severity, priority, status, autonomy_level, risk_score,
                    affected_cluster, affected_namespace, affected_service, root_cause_hypothesis,
                    suggested_fix, rollback_plan, acceptance_criteria, evidence, metadata,
                    created_by, assigned_owner, created_at, updated_at, resolved_at
             FROM kanban_cards {where_clause}"
        )
    }

    fn row_to_v2_card(row: &rusqlite::Row<'_>) -> rusqlite::Result<V2Card> {
        let acceptance_raw: String = row.get(19)?;
        let evidence_raw: String = row.get(20)?;
        let metadata_raw: String = row.get(21)?;
        Ok(V2Card {
            id: row.get(0)?,
            tenant_id: row.get(1)?,
            board_id: row.get(2)?,
            column_id: row.get(3)?,
            external_card_id: row.get(4)?,
            card_type: row.get(5)?,
            title: row.get(6)?,
            description: row.get(7)?,
            severity: row.get(8)?,
            priority: row.get(9)?,
            status: row.get(10)?,
            autonomy_level: row.get(11)?,
            risk_score: row.get(12)?,
            affected_cluster: row.get(13)?,
            affected_namespace: row.get(14)?,
            affected_service: row.get(15)?,
            root_cause_hypothesis: row.get(16)?,
            suggested_fix: row.get(17)?,
            rollback_plan: row.get(18)?,
            acceptance_criteria: serde_json::from_str(&acceptance_raw)
                .unwrap_or_else(|_| serde_json::json!([])),
            evidence: serde_json::from_str(&evidence_raw).unwrap_or_else(|_| serde_json::json!({})),
            metadata: serde_json::from_str(&metadata_raw).unwrap_or_else(|_| serde_json::json!({})),
            created_by: row.get(22)?,
            assigned_owner: row.get(23)?,
            created_at: row.get(24)?,
            updated_at: row.get(25)?,
            resolved_at: row.get(26)?,
        })
    }

    pub fn record_audit(&self, entry: &AuditEntry) -> Result<()> {
        self.conn.execute(
            "INSERT OR IGNORE INTO audit_log (id, timestamp, action, resource, user, outcome, details)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
            params![
                entry.id,
                entry.timestamp.to_rfc3339(),
                entry.action,
                entry.resource,
                entry.user,
                entry.outcome,
                entry.details,
            ],
        )?;
        Ok(())
    }

    pub fn get_audit_entries(&self, limit: usize) -> Result<Vec<AuditEntry>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, timestamp, action, resource, user, outcome, details
             FROM audit_log ORDER BY timestamp DESC LIMIT ?1",
        )?;
        let entries = stmt
            .query_map(params![limit as i64], |row| {
                Ok(AuditEntry {
                    id: row.get(0)?,
                    timestamp: {
                        let ts: String = row.get(1)?;
                        ts.parse::<DateTime<Utc>>().unwrap_or_else(|_| Utc::now())
                    },
                    action: row.get(2)?,
                    resource: row.get(3)?,
                    user: row.get(4)?,
                    outcome: row.get(5)?,
                    details: row.get(6)?,
                })
            })?
            .filter_map(|r| r.ok())
            .collect();
        Ok(entries)
    }

    pub fn save_session(
        &self,
        session_id: &str,
        user: &str,
        expires_at: &DateTime<Utc>,
    ) -> Result<()> {
        self.conn.execute(
            "INSERT INTO auth_sessions (session_id, user, issued_at, expires_at)
             VALUES (?1, ?2, ?3, ?4)",
            params![
                session_id,
                user,
                Utc::now().to_rfc3339(),
                expires_at.to_rfc3339(),
            ],
        )?;
        Ok(())
    }

    pub fn is_session_valid(&self, session_id: &str) -> Result<bool> {
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM auth_sessions
             WHERE session_id = ?1 AND revoked = 0 AND expires_at > ?2",
            params![session_id, Utc::now().to_rfc3339()],
            |row| row.get(0),
        )?;
        Ok(count > 0)
    }

    pub fn revoke_session(&self, session_id: &str) -> Result<()> {
        self.conn.execute(
            "UPDATE auth_sessions SET revoked = 1 WHERE session_id = ?1",
            params![session_id],
        )?;
        Ok(())
    }

    pub fn list_active_sessions(&self) -> Result<Vec<PersistedSession>> {
        let mut stmt = self.conn.prepare(
            "SELECT session_id, user, issued_at, expires_at
             FROM auth_sessions
             WHERE revoked = 0 AND expires_at > ?1
             ORDER BY issued_at DESC",
        )?;
        let sessions = stmt
            .query_map(params![Utc::now().to_rfc3339()], |row| {
                let issued_at_raw: String = row.get(2)?;
                let expires_at_raw: String = row.get(3)?;
                Ok(PersistedSession {
                    session_id: row.get(0)?,
                    user: row.get(1)?,
                    issued_at: issued_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                    expires_at: expires_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                })
            })?
            .filter_map(|result| result.ok())
            .collect();
        Ok(sessions)
    }

    pub fn upsert_platform_config<T: Serialize>(
        &self,
        id: &str,
        name: &str,
        platform: &str,
        config: &T,
    ) -> Result<()> {
        let config_json = serde_json::to_string(config).context("Serialize platform config")?;
        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO platform_config (id, name, platform, config_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               platform = excluded.platform,
               config_json = excluded.config_json,
               updated_at = excluded.updated_at",
            params![id, name, platform, config_json, now, now],
        )?;
        Ok(())
    }

    pub fn list_platform_configs(&self) -> Result<Vec<PersistedPlatformConfig>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, platform, config_json, created_at, updated_at
             FROM platform_config
             ORDER BY updated_at ASC",
        )?;
        let configs = stmt
            .query_map([], |row| {
                let created_at_raw: String = row.get(4)?;
                let updated_at_raw: String = row.get(5)?;
                Ok(PersistedPlatformConfig {
                    id: row.get(0)?,
                    name: row.get(1)?,
                    platform: row.get(2)?,
                    config_json: row.get(3)?,
                    created_at: created_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                    updated_at: updated_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                })
            })?
            .filter_map(|result| result.ok())
            .collect();
        Ok(configs)
    }

    pub fn delete_platform_config(&self, id: &str) -> Result<()> {
        self.conn
            .execute("DELETE FROM platform_config WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn upsert_platform_metrics<T: Serialize>(
        &self,
        platform_id: &str,
        metrics: &T,
    ) -> Result<()> {
        let metrics_json = serde_json::to_string(metrics).context("Serialize platform metrics")?;
        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO platform_metrics (platform_id, metrics_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(platform_id) DO UPDATE SET
               metrics_json = excluded.metrics_json,
               updated_at = excluded.updated_at",
            params![platform_id, metrics_json, now],
        )?;
        Ok(())
    }

    pub fn get_platform_metrics(&self, platform_id: &str) -> Result<serde_json::Value> {
        let metrics_json: String = self.conn.query_row(
            "SELECT metrics_json FROM platform_metrics WHERE platform_id = ?1",
            params![platform_id],
            |row| row.get(0),
        )?;
        serde_json::from_str(&metrics_json).context("Deserialize platform metrics")
    }

    pub fn delete_platform_metrics(&self, platform_id: &str) -> Result<()> {
        self.conn.execute(
            "DELETE FROM platform_metrics WHERE platform_id = ?1",
            params![platform_id],
        )?;
        Ok(())
    }

    pub fn record_failed_auth(&self, ip: Option<&str>, reason: &str) -> Result<()> {
        self.conn.execute(
            "INSERT INTO failed_auth_attempts (ip_address, attempted_at, reason)
             VALUES (?1, ?2, ?3)",
            params![ip, Utc::now().to_rfc3339(), reason],
        )?;
        Ok(())
    }

    pub fn count_failed_auths_recent(&self, ip: &str, within_minutes: i64) -> Result<i64> {
        let since = (Utc::now() - chrono::Duration::minutes(within_minutes)).to_rfc3339();
        let count: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM failed_auth_attempts WHERE ip_address = ?1 AND attempted_at > ?2",
            params![ip, since],
            |row| row.get(0),
        )?;
        Ok(count)
    }

    pub fn put_backend_record<T: Serialize>(
        &self,
        record_type: &str,
        id: &str,
        payload: &T,
    ) -> Result<()> {
        let payload_json = serde_json::to_string(payload).context("Serialize backend record")?;
        let now = Utc::now().to_rfc3339();
        self.conn.execute(
            "INSERT INTO backend_records (record_type, id, payload_json, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(record_type, id) DO UPDATE SET
               payload_json = excluded.payload_json,
               updated_at = excluded.updated_at",
            params![record_type, id, payload_json, now, now],
        )?;
        Ok(())
    }

    /// Fetch and deserialize a single backend record. Returns None when
    /// the row does not exist.
    pub fn get_backend_record<T: for<'de> serde::Deserialize<'de>>(
        &self,
        record_type: &str,
        id: &str,
    ) -> Result<Option<T>> {
        let mut stmt = self.conn.prepare(
            "SELECT payload_json FROM backend_records WHERE record_type = ?1 AND id = ?2 LIMIT 1",
        )?;
        let mut rows = stmt.query(params![record_type, id])?;
        if let Some(row) = rows.next()? {
            let payload_json: String = row.get(0)?;
            let v: T = serde_json::from_str(&payload_json).context("decode backend record")?;
            return Ok(Some(v));
        }
        Ok(None)
    }

    pub fn list_backend_records(&self, record_type: &str) -> Result<Vec<PersistedBackendRecord>> {
        let mut stmt = self.conn.prepare(
            "SELECT record_type, id, payload_json, created_at, updated_at
             FROM backend_records WHERE record_type = ?1
             ORDER BY updated_at ASC",
        )?;
        let records = stmt
            .query_map(params![record_type], |row| {
                let created_at_raw: String = row.get(3)?;
                let updated_at_raw: String = row.get(4)?;
                Ok(PersistedBackendRecord {
                    record_type: row.get(0)?,
                    id: row.get(1)?,
                    payload_json: row.get(2)?,
                    created_at: created_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                    updated_at: updated_at_raw
                        .parse::<DateTime<Utc>>()
                        .unwrap_or_else(|_| Utc::now()),
                })
            })?
            .filter_map(|result| result.ok())
            .collect();
        Ok(records)
    }

    pub fn delete_backend_record(&self, record_type: &str, id: &str) -> Result<()> {
        self.conn.execute(
            "DELETE FROM backend_records WHERE record_type = ?1 AND id = ?2",
            params![record_type, id],
        )?;
        Ok(())
    }
}

impl AuditEntry {
    pub fn new(
        action: impl Into<String>,
        resource: impl Into<String>,
        user: impl Into<String>,
        outcome: impl Into<String>,
    ) -> Self {
        Self {
            id: Uuid::new_v4().to_string(),
            timestamp: Utc::now(),
            action: action.into(),
            resource: resource.into(),
            user: user.into(),
            outcome: outcome.into(),
            details: None,
        }
    }
    pub fn with_details(mut self, details: impl Into<String>) -> Self {
        self.details = Some(details.into());
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn in_memory_store() -> SqliteStore {
        SqliteStore::open(Path::new(":memory:")).expect("open in-memory SQLite")
    }

    // ── AuditEntry builder ──────────────────────────────────────────────────

    #[test]
    fn audit_entry_new_has_no_details() {
        let entry = AuditEntry::new("create", "pod/nginx", "alice", "success");
        assert_eq!(entry.action, "create");
        assert_eq!(entry.resource, "pod/nginx");
        assert_eq!(entry.user, "alice");
        assert_eq!(entry.outcome, "success");
        assert!(entry.details.is_none());
        assert!(!entry.id.is_empty());
    }

    #[test]
    fn audit_entry_with_details_attaches_details() {
        let entry = AuditEntry::new("delete", "ns/default", "bob", "denied")
            .with_details("insufficient RBAC permissions");
        assert_eq!(
            entry.details.as_deref(),
            Some("insufficient RBAC permissions")
        );
    }

    #[test]
    fn audit_entry_ids_are_unique() {
        let a = AuditEntry::new("a", "b", "c", "d");
        let b = AuditEntry::new("a", "b", "c", "d");
        assert_ne!(a.id, b.id);
    }

    // ── SqliteStore::open ───────────────────────────────────────────────────

    #[test]
    fn open_in_memory_succeeds() {
        let _store = in_memory_store();
    }

    #[test]
    fn v2_engineering_pack_core_tables_are_migrated() {
        let store = in_memory_store();
        let required_tables = [
            "tenants",
            "users",
            "platform_connections",
            "signals",
            "signal_correlations",
            "kanban_boards",
            "kanban_columns",
            "kanban_cards",
            "card_events",
            "card_links",
            "workflows",
            "workflow_steps",
            "agent_runs",
            "agent_messages",
            "sandbox_sessions",
            "sandbox_jobs",
            "tool_calls",
            "approvals",
            "remediations",
            "rollback_packages",
            "model_endpoints",
            "models",
            "model_benchmarks",
            "model_routes",
            "knowledge_sources",
            "documents",
            "document_chunks",
            "knowledge_packs",
            "success_patterns",
            "failure_patterns",
            "observed_commands",
            "audit_logs",
        ];

        for table in required_tables {
            let found: i64 = store
                .conn
                .query_row(
                    "SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?1",
                    [table],
                    |row| row.get(0),
                )
                .unwrap();
            assert_eq!(found, 1, "missing V2 table {table}");
        }

        store
            .conn
            .execute(
                "INSERT INTO tenants (id, name, slug) VALUES ('tenant-1', 'Acme Ops', 'acme-ops')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO users (id, tenant_id, email) VALUES ('user-1', 'tenant-1', 'ops@example.com')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO platform_connections (id, tenant_id, name, platform_type) VALUES ('platform-1', 'tenant-1', 'prod', 'kubernetes')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO signals (id, tenant_id, source, signal_type, platform_connection_id) VALUES ('signal-1', 'tenant-1', 'alertmanager', 'alert', 'platform-1')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO kanban_boards (id, tenant_id, name) VALUES ('board-1', 'tenant-1', 'Operations')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO kanban_columns (id, board_id, name) VALUES ('column-1', 'board-1', 'Investigating')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO kanban_cards (id, tenant_id, board_id, column_id, card_type, title) VALUES ('card-1', 'tenant-1', 'board-1', 'column-1', 'incident', 'API latency')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO workflows (id, tenant_id, card_id, workflow_type) VALUES ('workflow-1', 'tenant-1', 'card-1', 'incident_remediation')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO agent_runs (id, tenant_id, card_id, workflow_id, agent_role) VALUES ('agent-run-1', 'tenant-1', 'card-1', 'workflow-1', 'rca')",
                [],
            )
            .unwrap();
        store
            .conn
            .execute(
                "INSERT INTO tool_calls (id, tenant_id, card_id, agent_run_id, tool_name, action) VALUES ('tool-call-1', 'tenant-1', 'card-1', 'agent-run-1', 'kubectl', 'get pods')",
                [],
            )
            .unwrap();
    }

    #[test]
    fn sandbox_jobs_schema_removes_duplicate_tenant_id_from_source_sql() {
        let store = in_memory_store();
        let mut stmt = store
            .conn
            .prepare("PRAGMA table_info(sandbox_jobs)")
            .unwrap();
        let columns: Vec<String> = stmt
            .query_map([], |row| row.get(1))
            .unwrap()
            .map(Result::unwrap)
            .collect();

        assert_eq!(
            columns
                .iter()
                .filter(|name| name.as_str() == "tenant_id")
                .count(),
            1
        );
    }

    #[test]
    fn v2_signal_card_and_timeline_round_trip() {
        let store = in_memory_store();
        let (board_id, column_id) = store
            .ensure_v2_incident_board("tenant-v2", "Tenant V2", "tenant-v2")
            .unwrap();
        assert_eq!(column_id, "tenant-v2:signal-inbox");
        assert_eq!(
            store.list_v2_board_columns(&board_id).unwrap()[0].name,
            "Signal Inbox"
        );

        let now = Utc::now().to_rfc3339();
        let signal = V2Signal {
            id: "signal-v2".to_string(),
            tenant_id: "tenant-v2".to_string(),
            source: "alertmanager".to_string(),
            source_event_id: Some("alert-1".to_string()),
            signal_type: "alert".to_string(),
            severity: "critical".to_string(),
            platform_connection_id: None,
            cluster_name: Some("prod".to_string()),
            namespace: Some("payments".to_string()),
            service_name: Some("payment-api".to_string()),
            resource_kind: Some("Deployment".to_string()),
            resource_name: Some("payment-api".to_string()),
            title: Some("payment-api CrashLoopBackOff".to_string()),
            body: None,
            labels: serde_json::json!({"alertname": "CrashLoopBackOff"}),
            payload: serde_json::json!({"startsAt": now}),
            observed_at: now.clone(),
            created_at: now.clone(),
        };
        store.insert_v2_signal(&signal).unwrap();

        let card = V2Card {
            id: "card-v2".to_string(),
            tenant_id: "tenant-v2".to_string(),
            board_id: Some(board_id.clone()),
            column_id: Some(column_id),
            external_card_id: None,
            card_type: "incident".to_string(),
            title: "CRITICAL: payment-api CrashLoopBackOff".to_string(),
            description: Some("Created from signal signal-v2".to_string()),
            severity: "critical".to_string(),
            priority: "p1".to_string(),
            status: "created".to_string(),
            autonomy_level: "L2".to_string(),
            risk_score: 80,
            affected_cluster: Some("prod".to_string()),
            affected_namespace: Some("payments".to_string()),
            affected_service: Some("payment-api".to_string()),
            root_cause_hypothesis: None,
            suggested_fix: None,
            rollback_plan: Some("Rollback before production mutation.".to_string()),
            acceptance_criteria: serde_json::json!([]),
            evidence: serde_json::json!({"signal_ids": ["signal-v2"]}),
            metadata: serde_json::json!({"correlation_key": "critical:prod:payments:payment-api"}),
            created_by: "indrajala".to_string(),
            assigned_owner: None,
            created_at: now.clone(),
            updated_at: now.clone(),
            resolved_at: None,
        };
        store.insert_v2_card(&card).unwrap();
        store
            .insert_v2_card_event(&V2CardEvent {
                id: "event-v2".to_string(),
                card_id: card.id.clone(),
                event_type: "card.created".to_string(),
                actor_type: "system".to_string(),
                actor_id: Some("signal-ingestion".to_string()),
                message: Some("Created from correlated signal".to_string()),
                payload: serde_json::json!({"signal_id": "signal-v2"}),
                created_at: now,
            })
            .unwrap();

        assert_eq!(
            store
                .list_v2_cards(Some("created"), Some("critical"))
                .unwrap()
                .len(),
            1
        );
        assert_eq!(
            store.get_v2_card("card-v2").unwrap().unwrap().risk_score,
            80
        );
        assert_eq!(store.list_v2_card_events("card-v2").unwrap().len(), 1);
    }

    // ── record_audit / get_audit_entries ───────────────────────────────────

    #[test]
    fn record_and_retrieve_audit_entry() {
        let store = in_memory_store();
        let entry = AuditEntry::new("patch", "deployment/api", "carol", "success");
        store.record_audit(&entry).unwrap();

        let entries = store.get_audit_entries(10).unwrap();
        assert_eq!(entries.len(), 1);
        assert_eq!(entries[0].action, "patch");
        assert_eq!(entries[0].user, "carol");
    }

    #[test]
    fn audit_entry_idempotent_insert_ignored() {
        let store = in_memory_store();
        let entry = AuditEntry::new("get", "pod/x", "dave", "success");
        store.record_audit(&entry).unwrap();
        // Insert same ID again – should be silently ignored (INSERT OR IGNORE).
        store.record_audit(&entry).unwrap();
        assert_eq!(store.get_audit_entries(10).unwrap().len(), 1);
    }

    #[test]
    fn get_audit_entries_limit_is_respected() {
        let store = in_memory_store();
        for i in 0..5 {
            let e = AuditEntry::new(format!("a{i}"), "r", "u", "ok");
            store.record_audit(&e).unwrap();
        }
        assert_eq!(store.get_audit_entries(3).unwrap().len(), 3);
    }

    #[test]
    fn get_audit_entries_with_details() {
        let store = in_memory_store();
        let entry = AuditEntry::new("exec", "pod/shell", "eve", "success")
            .with_details("kubectl exec session");
        store.record_audit(&entry).unwrap();
        let entries = store.get_audit_entries(1).unwrap();
        assert_eq!(entries[0].details.as_deref(), Some("kubectl exec session"));
    }

    // ── save_session / is_session_valid / revoke_session ───────────────────

    #[test]
    fn valid_session_is_active() {
        let store = in_memory_store();
        let expires = Utc::now() + chrono::Duration::hours(1);
        store.save_session("sess-001", "frank", &expires).unwrap();
        assert!(store.is_session_valid("sess-001").unwrap());
    }

    #[test]
    fn expired_session_is_invalid() {
        let store = in_memory_store();
        let expires = Utc::now() - chrono::Duration::hours(1);
        store.save_session("sess-002", "grace", &expires).unwrap();
        assert!(!store.is_session_valid("sess-002").unwrap());
    }

    #[test]
    fn revoked_session_is_invalid() {
        let store = in_memory_store();
        let expires = Utc::now() + chrono::Duration::hours(1);
        store.save_session("sess-003", "henry", &expires).unwrap();
        store.revoke_session("sess-003").unwrap();
        assert!(!store.is_session_valid("sess-003").unwrap());
    }

    #[test]
    fn unknown_session_is_invalid() {
        let store = in_memory_store();
        assert!(!store.is_session_valid("nonexistent").unwrap());
    }

    // ── list_active_sessions ────────────────────────────────────────────────

    #[test]
    fn list_active_sessions_returns_only_unexpired_and_non_revoked() {
        let store = in_memory_store();
        let future = Utc::now() + chrono::Duration::hours(2);
        let past = Utc::now() - chrono::Duration::hours(2);
        store.save_session("active", "irene", &future).unwrap();
        store.save_session("expired", "jack", &past).unwrap();
        store.save_session("revoked", "kim", &future).unwrap();
        store.revoke_session("revoked").unwrap();

        let sessions = store.list_active_sessions().unwrap();
        assert_eq!(sessions.len(), 1);
        assert_eq!(sessions[0].session_id, "active");
        assert_eq!(sessions[0].user, "irene");
    }

    // ── upsert_platform_config / list_platform_configs ─────────────────────

    #[test]
    fn upsert_and_list_platform_config() {
        let store = in_memory_store();
        store
            .upsert_platform_config(
                "cfg-1",
                "prod-cluster",
                "kubernetes",
                &serde_json::json!({"server": "https://k8s.example.com"}),
            )
            .unwrap();

        let configs = store.list_platform_configs().unwrap();
        assert_eq!(configs.len(), 1);
        assert_eq!(configs[0].id, "cfg-1");
        assert_eq!(configs[0].name, "prod-cluster");
        assert_eq!(configs[0].platform, "kubernetes");
        assert!(configs[0].config_json.contains("k8s.example.com"));
    }

    #[test]
    fn upsert_platform_config_updates_existing() {
        let store = in_memory_store();
        store
            .upsert_platform_config(
                "cfg-2",
                "staging",
                "openshift",
                &serde_json::json!({"v": 1}),
            )
            .unwrap();
        store
            .upsert_platform_config(
                "cfg-2",
                "staging-v2",
                "openshift",
                &serde_json::json!({"v": 2}),
            )
            .unwrap();

        let configs = store.list_platform_configs().unwrap();
        assert_eq!(configs.len(), 1);
        assert_eq!(configs[0].name, "staging-v2");
        assert!(configs[0].config_json.contains("\"v\":2"));
    }

    #[test]
    fn delete_platform_config_removes_entry() {
        let store = in_memory_store();
        store
            .upsert_platform_config("cfg-del", "temp", "eks", &serde_json::json!({}))
            .unwrap();
        store.delete_platform_config("cfg-del").unwrap();
        assert!(store.list_platform_configs().unwrap().is_empty());
    }

    // ── upsert_platform_metrics / get_platform_metrics ─────────────────────

    #[test]
    fn upsert_and_get_platform_metrics() {
        let store = in_memory_store();
        let metrics = serde_json::json!({"cpu": 45.2, "memory": 68.1});
        store.upsert_platform_metrics("plat-1", &metrics).unwrap();

        let retrieved = store.get_platform_metrics("plat-1").unwrap();
        assert!((retrieved["cpu"].as_f64().unwrap() - 45.2).abs() < 1e-6);
    }

    #[test]
    fn get_platform_metrics_for_missing_platform_errors() {
        let store = in_memory_store();
        assert!(store.get_platform_metrics("nonexistent").is_err());
    }

    #[test]
    fn delete_platform_metrics_removes_entry() {
        let store = in_memory_store();
        store
            .upsert_platform_metrics("plat-del", &serde_json::json!({"x": 1}))
            .unwrap();
        store.delete_platform_metrics("plat-del").unwrap();
        assert!(store.get_platform_metrics("plat-del").is_err());
    }

    // ── record_failed_auth / count_failed_auths_recent ─────────────────────

    #[test]
    fn record_and_count_failed_auths() {
        let store = in_memory_store();
        store
            .record_failed_auth(Some("10.0.0.1"), "bad password")
            .unwrap();
        store
            .record_failed_auth(Some("10.0.0.1"), "bad password")
            .unwrap();
        let count = store.count_failed_auths_recent("10.0.0.1", 60).unwrap();
        assert_eq!(count, 2);
    }

    #[test]
    fn failed_auth_with_no_ip() {
        let store = in_memory_store();
        // Should not panic with None IP.
        store.record_failed_auth(None, "token expired").unwrap();
    }

    #[test]
    fn count_failed_auths_for_different_ip_returns_zero() {
        let store = in_memory_store();
        store
            .record_failed_auth(Some("192.168.1.1"), "wrong pass")
            .unwrap();
        let count = store.count_failed_auths_recent("10.0.0.1", 60).unwrap();
        assert_eq!(count, 0);
    }

    // ── put_backend_record / get_backend_record / list / delete ────────────

    #[test]
    fn put_and_get_backend_record() {
        let store = in_memory_store();
        let payload = serde_json::json!({"model": "gpt-4o", "tokens": 500});
        store
            .put_backend_record("ai_config", "cfg-001", &payload)
            .unwrap();

        let retrieved: Option<serde_json::Value> =
            store.get_backend_record("ai_config", "cfg-001").unwrap();
        assert!(retrieved.is_some());
        assert_eq!(retrieved.unwrap()["model"], "gpt-4o");
    }

    #[test]
    fn get_backend_record_missing_returns_none() {
        let store = in_memory_store();
        let result: Option<serde_json::Value> =
            store.get_backend_record("type", "missing_id").unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn put_backend_record_upserts_on_conflict() {
        let store = in_memory_store();
        store
            .put_backend_record("settings", "s-1", &serde_json::json!({"v": 1}))
            .unwrap();
        store
            .put_backend_record("settings", "s-1", &serde_json::json!({"v": 2}))
            .unwrap();

        let retrieved: Option<serde_json::Value> =
            store.get_backend_record("settings", "s-1").unwrap();
        assert_eq!(retrieved.unwrap()["v"], 2);
    }

    #[test]
    fn list_backend_records_returns_all_for_type() {
        let store = in_memory_store();
        store
            .put_backend_record("kind_a", "r1", &serde_json::json!(1))
            .unwrap();
        store
            .put_backend_record("kind_a", "r2", &serde_json::json!(2))
            .unwrap();
        store
            .put_backend_record("kind_b", "r3", &serde_json::json!(3))
            .unwrap();

        let records = store.list_backend_records("kind_a").unwrap();
        assert_eq!(records.len(), 2);
        assert!(records.iter().all(|r| r.record_type == "kind_a"));
    }

    #[test]
    fn delete_backend_record_removes_entry() {
        let store = in_memory_store();
        store
            .put_backend_record("ns", "del-1", &serde_json::json!("data"))
            .unwrap();
        store.delete_backend_record("ns", "del-1").unwrap();
        let result: Option<serde_json::Value> = store.get_backend_record("ns", "del-1").unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn list_backend_records_empty_for_unknown_type() {
        let store = in_memory_store();
        let records = store.list_backend_records("nonexistent_type").unwrap();
        assert!(records.is_empty());
    }

    // ── PersistedBackendRecord fields ───────────────────────────────────────

    #[test]
    fn persisted_backend_record_round_trips_via_json() {
        let rec = PersistedBackendRecord {
            record_type: "job".to_string(),
            id: "job-42".to_string(),
            payload_json: r#"{"status":"running"}"#.to_string(),
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };
        let json = serde_json::to_string(&rec).unwrap();
        let back: PersistedBackendRecord = serde_json::from_str(&json).unwrap();
        assert_eq!(back.record_type, "job");
        assert_eq!(back.id, "job-42");
    }

    // ── PersistedPlatformConfig serialization ───────────────────────────────

    #[test]
    fn persisted_platform_config_serializes() {
        let cfg = PersistedPlatformConfig {
            id: "p-1".to_string(),
            name: "prod".to_string(),
            platform: "gke".to_string(),
            config_json: r#"{"project":"my-project"}"#.to_string(),
            created_at: Utc::now(),
            updated_at: Utc::now(),
        };
        let json = serde_json::to_string(&cfg).unwrap();
        let back: PersistedPlatformConfig = serde_json::from_str(&json).unwrap();
        assert_eq!(back.platform, "gke");
    }
}
