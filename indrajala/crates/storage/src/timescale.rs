use anyhow::{Context, Result};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use sqlx::{postgres::PgPoolOptions, FromRow, PgPool};
use uuid::Uuid;

use crate::sqlite_store::PersistedBackendRecord;

#[derive(Debug, Clone)]
pub struct TimescaleStore {
    pool: PgPool,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct MetricPoint {
    pub id: Uuid,
    pub ts: DateTime<Utc>,
    pub name: String,
    pub value: f64,
    pub tags: Option<Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct MetricBucket {
    pub bucket: DateTime<Utc>,
    pub name: String,
    pub avg: f64,
    pub min: f64,
    pub max: f64,
    pub count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize, FromRow)]
pub struct EventPoint {
    pub id: Uuid,
    pub ts: DateTime<Utc>,
    pub event_type: String,
    pub payload: Value,
}

#[derive(Debug, Clone, FromRow)]
struct PgBackendRecordRow {
    record_type: String,
    id: String,
    payload_json: Value,
    created_at: DateTime<Utc>,
    updated_at: DateTime<Utc>,
}

impl TimescaleStore {
    pub async fn connect(database_url: &str) -> Result<Self> {
        let pool = PgPoolOptions::new()
            .max_connections(5)
            .connect(database_url)
            .await
            .with_context(|| "failed to connect to TimescaleDB/PostgreSQL")?;

        let store = Self { pool };
        store.init_schema().await?;
        Ok(store)
    }

    pub fn pool(&self) -> &PgPool {
        &self.pool
    }

    async fn init_schema(&self) -> Result<()> {
        sqlx::query("CREATE EXTENSION IF NOT EXISTS timescaledb")
            .execute(&self.pool)
            .await
            .ok();

        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS metrics (
                id UUID PRIMARY KEY,
                ts TIMESTAMPTZ NOT NULL,
                name TEXT NOT NULL,
                value DOUBLE PRECISION NOT NULL,
                tags JSONB
            )
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create metrics table")?;

        sqlx::query(
            "SELECT create_hypertable('metrics', 'ts', if_not_exists => TRUE, migrate_data => TRUE)",
        )
        .execute(&self.pool)
        .await
        .ok();

        sqlx::query(
            r#"
            CREATE INDEX IF NOT EXISTS idx_metrics_name_ts
            ON metrics (name, ts DESC)
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create metrics index")?;

        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS events (
                id UUID PRIMARY KEY,
                ts TIMESTAMPTZ NOT NULL,
                event_type TEXT NOT NULL,
                payload JSONB NOT NULL
            )
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create events table")?;

        sqlx::query(
            "SELECT create_hypertable('events', 'ts', if_not_exists => TRUE, migrate_data => TRUE)",
        )
        .execute(&self.pool)
        .await
        .ok();

        sqlx::query(
            r#"
            CREATE INDEX IF NOT EXISTS idx_events_type_ts
            ON events (event_type, ts DESC)
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create events index")?;

        self.init_backend_records_schema().await?;

        Ok(())
    }

    async fn init_backend_records_schema(&self) -> Result<()> {
        sqlx::query(
            r#"
            CREATE TABLE IF NOT EXISTS backend_records (
                record_type TEXT NOT NULL,
                id TEXT NOT NULL,
                payload_json JSONB NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                PRIMARY KEY(record_type, id)
            )
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create backend_records table")?;

        sqlx::query(
            r#"
            CREATE INDEX IF NOT EXISTS idx_backend_records_type_updated
            ON backend_records(record_type, updated_at DESC)
            "#,
        )
        .execute(&self.pool)
        .await
        .with_context(|| "failed to create backend_records index")?;

        Ok(())
    }

    pub async fn put_backend_record<T: Serialize + Sync>(
        &self,
        record_type: &str,
        id: &str,
        payload: &T,
    ) -> Result<()> {
        let payload_json = serde_json::to_value(payload).context("serialize backend record")?;
        sqlx::query(
            r#"
            INSERT INTO backend_records (record_type, id, payload_json, created_at, updated_at)
            VALUES ($1, $2, $3, NOW(), NOW())
            ON CONFLICT(record_type, id) DO UPDATE SET
                payload_json = EXCLUDED.payload_json,
                updated_at = EXCLUDED.updated_at
            "#,
        )
        .bind(record_type)
        .bind(id)
        .bind(payload_json)
        .execute(&self.pool)
        .await
        .with_context(|| "failed to upsert backend record")?;
        Ok(())
    }

    pub async fn list_backend_records(
        &self,
        record_type: &str,
    ) -> Result<Vec<PersistedBackendRecord>> {
        let rows = sqlx::query_as::<_, PgBackendRecordRow>(
            r#"
            SELECT record_type, id, payload_json, created_at, updated_at
            FROM backend_records
            WHERE record_type = $1
            ORDER BY updated_at ASC
            "#,
        )
        .bind(record_type)
        .fetch_all(&self.pool)
        .await
        .with_context(|| "failed to list backend records")?;

        Ok(rows
            .into_iter()
            .map(|row| PersistedBackendRecord {
                record_type: row.record_type,
                id: row.id,
                payload_json: row.payload_json.to_string(),
                created_at: row.created_at,
                updated_at: row.updated_at,
            })
            .collect())
    }

    pub async fn delete_backend_record(&self, record_type: &str, id: &str) -> Result<()> {
        sqlx::query("DELETE FROM backend_records WHERE record_type = $1 AND id = $2")
            .bind(record_type)
            .bind(id)
            .execute(&self.pool)
            .await
            .with_context(|| "failed to delete backend record")?;
        Ok(())
    }

    pub async fn insert_metric(&self, point: &MetricPoint) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO metrics (id, ts, name, value, tags)
            VALUES ($1, $2, $3, $4, $5)
            "#,
        )
        .bind(point.id)
        .bind(point.ts)
        .bind(&point.name)
        .bind(point.value)
        .bind(&point.tags)
        .execute(&self.pool)
        .await
        .with_context(|| "failed to insert metric point")?;

        Ok(())
    }

    pub async fn insert_event(&self, event: &EventPoint) -> Result<()> {
        sqlx::query(
            r#"
            INSERT INTO events (id, ts, event_type, payload)
            VALUES ($1, $2, $3, $4)
            "#,
        )
        .bind(event.id)
        .bind(event.ts)
        .bind(&event.event_type)
        .bind(&event.payload)
        .execute(&self.pool)
        .await
        .with_context(|| "failed to insert event point")?;

        Ok(())
    }

    pub async fn query_metric(
        &self,
        name: &str,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
    ) -> Result<Vec<MetricPoint>> {
        let rows = sqlx::query_as::<_, MetricPoint>(
            r#"
            SELECT id, ts, name, value, tags
            FROM metrics
            WHERE name = $1 AND ts >= $2 AND ts <= $3
            ORDER BY ts ASC
            "#,
        )
        .bind(name)
        .bind(start)
        .bind(end)
        .fetch_all(&self.pool)
        .await
        .with_context(|| "failed to query metrics")?;

        Ok(rows)
    }

    pub async fn query_events(
        &self,
        event_type: Option<&str>,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
    ) -> Result<Vec<EventPoint>> {
        let rows = match event_type {
            Some(kind) => {
                sqlx::query_as::<_, EventPoint>(
                    r#"
                    SELECT id, ts, event_type, payload
                    FROM events
                    WHERE event_type = $1 AND ts >= $2 AND ts <= $3
                    ORDER BY ts ASC
                    "#,
                )
                .bind(kind)
                .bind(start)
                .bind(end)
                .fetch_all(&self.pool)
                .await
            }
            None => {
                sqlx::query_as::<_, EventPoint>(
                    r#"
                    SELECT id, ts, event_type, payload
                    FROM events
                    WHERE ts >= $1 AND ts <= $2
                    ORDER BY ts ASC
                    "#,
                )
                .bind(start)
                .bind(end)
                .fetch_all(&self.pool)
                .await
            }
        }
        .with_context(|| "failed to query events")?;

        Ok(rows)
    }

    pub async fn query_bucketed(
        &self,
        name: &str,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
        bucket_width: &str,
    ) -> Result<Vec<MetricBucket>> {
        let rows = sqlx::query_as::<_, MetricBucket>(
            r#"
            SELECT
                time_bucket($1::interval, ts) AS bucket,
                name,
                AVG(value) AS avg,
                MIN(value) AS min,
                MAX(value) AS max,
                COUNT(*) AS count
            FROM metrics
            WHERE name = $2 AND ts >= $3 AND ts <= $4
            GROUP BY time_bucket($1::interval, ts), name
            ORDER BY bucket ASC
            "#,
        )
        .bind(bucket_width)
        .bind(name)
        .bind(start)
        .bind(end)
        .fetch_all(&self.pool)
        .await
        .with_context(|| "failed to query bucketed metrics")?;

        Ok(rows)
    }

    pub async fn latest_metrics(&self, limit: i64) -> Result<Vec<MetricPoint>> {
        let rows = sqlx::query_as::<_, MetricPoint>(
            r#"
            SELECT id, ts, name, value, tags
            FROM metrics
            ORDER BY ts DESC
            LIMIT $1
            "#,
        )
        .bind(limit)
        .fetch_all(&self.pool)
        .await
        .with_context(|| "failed to query latest metrics")?;

        Ok(rows)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;
    use serde_json::json;
    use uuid::Uuid;

    // ── MetricPoint construction and serialization ──────────────────────────

    #[test]
    fn metric_point_fields_are_preserved() {
        let id = Uuid::new_v4();
        let ts = Utc::now();
        let point = MetricPoint {
            id,
            ts,
            name: "cpu_usage".to_string(),
            value: 72.5,
            tags: Some(json!({"host": "node-01", "region": "ap-south-1"})),
        };
        assert_eq!(point.id, id);
        assert_eq!(point.ts, ts);
        assert_eq!(point.name, "cpu_usage");
        assert!((point.value - 72.5).abs() < f64::EPSILON);
        assert!(point.tags.is_some());
    }

    #[test]
    fn metric_point_without_tags_serializes_cleanly() {
        let point = MetricPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            name: "memory_bytes".to_string(),
            value: 1_073_741_824.0,
            tags: None,
        };
        let json = serde_json::to_string(&point).expect("serialize");
        assert!(json.contains("memory_bytes"));
        let back: MetricPoint = serde_json::from_str(&json).expect("deserialize");
        assert!(back.tags.is_none());
        assert_eq!(back.name, "memory_bytes");
    }

    #[test]
    fn metric_point_with_tags_round_trips() {
        let tags = json!({"env": "prod", "component": "api-gateway"});
        let point = MetricPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            name: "request_latency_ms".to_string(),
            value: 14.7,
            tags: Some(tags.clone()),
        };
        let json = serde_json::to_string(&point).unwrap();
        let back: MetricPoint = serde_json::from_str(&json).unwrap();
        assert_eq!(back.tags, Some(tags));
    }

    // ── MetricBucket construction and serialization ─────────────────────────

    #[test]
    fn metric_bucket_fields_are_preserved() {
        let bucket_ts = Utc::now();
        let bucket = MetricBucket {
            bucket: bucket_ts,
            name: "disk_io".to_string(),
            avg: 55.0,
            min: 10.0,
            max: 120.0,
            count: 30,
        };
        assert_eq!(bucket.name, "disk_io");
        assert!((bucket.avg - 55.0).abs() < f64::EPSILON);
        assert!((bucket.min - 10.0).abs() < f64::EPSILON);
        assert!((bucket.max - 120.0).abs() < f64::EPSILON);
        assert_eq!(bucket.count, 30);
    }

    #[test]
    fn metric_bucket_serializes_and_deserializes() {
        let bucket = MetricBucket {
            bucket: Utc::now(),
            name: "net_rx_bytes".to_string(),
            avg: 4096.0,
            min: 512.0,
            max: 8192.0,
            count: 5,
        };
        let json = serde_json::to_string(&bucket).unwrap();
        let back: MetricBucket = serde_json::from_str(&json).unwrap();
        assert_eq!(back.name, "net_rx_bytes");
        assert_eq!(back.count, 5);
        assert!((back.min - 512.0).abs() < f64::EPSILON);
        assert!((back.max - 8192.0).abs() < f64::EPSILON);
    }

    // ── EventPoint construction and serialization ───────────────────────────

    #[test]
    fn event_point_fields_are_preserved() {
        let id = Uuid::new_v4();
        let ts = Utc::now();
        let payload = json!({"user": "alice", "action": "deploy"});
        let event = EventPoint {
            id,
            ts,
            event_type: "deployment.started".to_string(),
            payload: payload.clone(),
        };
        assert_eq!(event.id, id);
        assert_eq!(event.ts, ts);
        assert_eq!(event.event_type, "deployment.started");
        assert_eq!(event.payload, payload);
    }

    #[test]
    fn event_point_serializes_and_deserializes() {
        let event = EventPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            event_type: "alert.fired".to_string(),
            payload: json!({"severity": "critical", "service": "payments"}),
        };
        let json = serde_json::to_string(&event).unwrap();
        let back: EventPoint = serde_json::from_str(&json).unwrap();
        assert_eq!(back.event_type, "alert.fired");
        assert_eq!(back.payload["severity"], "critical");
    }

    #[test]
    fn event_point_payload_accepts_array_json() {
        let event = EventPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            event_type: "batch.processed".to_string(),
            payload: json!([1, 2, 3]),
        };
        let json = serde_json::to_string(&event).unwrap();
        let back: EventPoint = serde_json::from_str(&json).unwrap();
        assert_eq!(back.payload, json!([1, 2, 3]));
    }

    // ── MetricPoint clone behaviour ─────────────────────────────────────────

    #[test]
    fn metric_point_clone_is_independent() {
        let mut original = MetricPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            name: "original".to_string(),
            value: 1.0,
            tags: None,
        };
        let cloned = original.clone();
        original.name = "mutated".to_string();
        assert_eq!(cloned.name, "original");
    }

    #[test]
    fn event_point_clone_is_independent() {
        let original = EventPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            event_type: "foo".to_string(),
            payload: json!({}),
        };
        let cloned = original.clone();
        assert_eq!(cloned.event_type, original.event_type);
        assert_eq!(cloned.id, original.id);
    }

    // ── Uuid uniqueness across multiple points ──────────────────────────────

    #[test]
    fn each_metric_point_gets_unique_id() {
        let ids: Vec<Uuid> = (0..10).map(|_| Uuid::new_v4()).collect();
        let unique: std::collections::HashSet<_> = ids.iter().collect();
        assert_eq!(unique.len(), 10);
    }

    // ── Tags are valid JSON objects ─────────────────────────────────────────

    #[test]
    fn metric_point_tags_as_nested_json() {
        let tags = json!({
            "labels": {"app": "nginx", "version": "1.25"},
            "annotations": {"managed-by": "indrajala"}
        });
        let point = MetricPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            name: "pod_restarts".to_string(),
            value: 3.0,
            tags: Some(tags.clone()),
        };
        assert_eq!(point.tags.unwrap()["labels"]["app"], "nginx");
    }

    // ── MetricBucket debug format contains name ─────────────────────────────

    #[test]
    fn metric_bucket_debug_contains_name() {
        let bucket = MetricBucket {
            bucket: Utc::now(),
            name: "unique_debug_name".to_string(),
            avg: 0.0,
            min: 0.0,
            max: 0.0,
            count: 0,
        };
        let debug = format!("{:?}", bucket);
        assert!(debug.contains("unique_debug_name"));
    }

    #[test]
    fn event_point_debug_contains_event_type() {
        let event = EventPoint {
            id: Uuid::new_v4(),
            ts: Utc::now(),
            event_type: "my.special.event".to_string(),
            payload: json!(null),
        };
        let debug = format!("{:?}", event);
        assert!(debug.contains("my.special.event"));
    }
}
