use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use rusqlite::{params, Connection};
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
        Ok(())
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
