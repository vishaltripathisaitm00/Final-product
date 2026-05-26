use std::collections::BTreeMap;
use std::error::Error;

use chrono::{Duration, Utc};
use indrajala_storage::{
    aggregate_numeric, AnalyticsRecord, AuditEntry, DataLakeCatalog, DataLakeObject, DataLakeTier,
    IndrajalaStorage, LmdbStore, QueryFilter, SqliteStore, WarehouseProvider, WarehouseSinkPlan,
};
use serde_json::json;
use uuid::Uuid;

fn temp_path(name: &str) -> std::path::PathBuf {
    std::env::temp_dir().join(format!("indrajala-storage-{name}-{}", Uuid::new_v4()))
}

#[test]
fn analytics_filter_and_aggregate_numeric_fields() {
    let mut a = BTreeMap::new();
    a.insert("cluster".to_string(), json!("prod"));
    a.insert("cpu".to_string(), json!(2.0));
    let mut b = BTreeMap::new();
    b.insert("cluster".to_string(), json!("prod"));
    b.insert("cpu".to_string(), json!(4.0));
    let mut c = BTreeMap::new();
    c.insert("cluster".to_string(), json!("dev"));
    c.insert("cpu".to_string(), json!(100.0));
    let records = vec![
        AnalyticsRecord {
            ts: Utc::now(),
            fields: a,
        },
        AnalyticsRecord {
            ts: Utc::now(),
            fields: b,
        },
        AnalyticsRecord {
            ts: Utc::now(),
            fields: c,
        },
    ];

    let prod = QueryFilter {
        field: "cluster".to_string(),
        equals: json!("prod"),
    };
    let agg = aggregate_numeric(&records, "cpu", Some(&prod)).expect("prod aggregate");
    assert_eq!(agg.count, 2);
    assert_eq!(agg.sum, 6.0);
    assert_eq!(agg.min, 2.0);
    assert_eq!(agg.max, 4.0);
    assert_eq!(agg.avg, 3.0);
    assert!(aggregate_numeric(&records, "missing", None).is_none());
}

#[test]
fn data_lake_catalog_indexes_dataset_tiers_and_lifecycle_candidates() {
    let mut catalog = DataLakeCatalog::default();
    let old = Utc::now() - Duration::days(30);
    let fresh = Utc::now();
    let mut labels = BTreeMap::new();
    labels.insert("region".to_string(), "us-east-1".to_string());
    let warm = DataLakeObject {
        id: Uuid::new_v4(),
        dataset: "events".to_string(),
        path: "s3://bucket/events/old.parquet".to_string(),
        tier: DataLakeTier::Warm,
        bytes: 1024,
        created_at: old,
        labels: labels.clone(),
    };
    let hot = DataLakeObject {
        id: Uuid::new_v4(),
        dataset: "events".to_string(),
        path: "s3://bucket/events/fresh.parquet".to_string(),
        tier: DataLakeTier::Hot,
        bytes: 128,
        created_at: fresh,
        labels,
    };

    catalog.register(warm.clone());
    catalog.register(hot);
    assert_eq!(catalog.objects_for_dataset("events").len(), 2);
    assert_eq!(catalog.tier_bytes(DataLakeTier::Warm), 1024);
    assert_eq!(catalog.tier_bytes(DataLakeTier::Cold), 0);

    let candidates = catalog.lifecycle_candidates(Utc::now() - Duration::days(7), 512);
    assert_eq!(candidates.len(), 1);
    assert_eq!(candidates[0].id, warm.id);
}

#[test]
fn warehouse_destination_uri_is_provider_specific() {
    let mut labels = BTreeMap::new();
    labels.insert("team".to_string(), "platform".to_string());
    let plan = WarehouseSinkPlan {
        provider: WarehouseProvider::BigQuery,
        dataset: "observability".to_string(),
        table: "events".to_string(),
        partition_key: Some("ts".to_string()),
        labels,
    };
    assert_eq!(plan.destination_uri(), "bigquery://observability/events");
}

#[test]
fn lmdb_store_roundtrips_all_namespaces() -> Result<(), Box<dyn Error>> {
    let root = temp_path("lmdb");
    let store = LmdbStore::open(&root, 64)?;
    store.put_pattern("pattern-a", &json!({"shape": "burst"}))?;
    store.put_metric("metric-a", &json!({"cpu": 0.8}))?;
    store.put_snapshot("snapshot-a", &json!({"node": "node-a"}))?;
    store.put_knowledge("doc-a", "content")?;
    store.put_prediction("prediction-a", &json!({"risk": "high"}))?;

    assert_eq!(
        store.get_pattern::<serde_json::Value>("pattern-a")?,
        Some(json!({"shape": "burst"}))
    );
    assert_eq!(
        store.get_metric::<serde_json::Value>("metric-a")?,
        Some(json!({"cpu": 0.8}))
    );
    assert_eq!(
        store.get_snapshot::<serde_json::Value>("snapshot-a")?,
        Some(json!({"node": "node-a"}))
    );
    assert_eq!(store.get_knowledge("doc-a")?, Some("content".to_string()));
    assert_eq!(
        store.get_prediction::<serde_json::Value>("prediction-a")?,
        Some(json!({"risk": "high"}))
    );
    assert!(store.get_metric::<serde_json::Value>("missing")?.is_none());
    drop(store);
    let _ = std::fs::remove_dir_all(root);
    Ok(())
}

#[tokio::test]
async fn sqlite_and_storage_facade_roundtrip_state() -> Result<(), Box<dyn Error>> {
    let root = temp_path("sqlite");
    let sqlite_path = root.join("state.sqlite3");
    let sqlite = SqliteStore::open(&sqlite_path)?;

    let audit = AuditEntry::new("create", "cluster/prod", "alice", "success")
        .with_details("created by test");
    sqlite.record_audit(&audit)?;
    let audits = sqlite.get_audit_entries(10)?;
    assert_eq!(audits.len(), 1);
    assert_eq!(audits[0].action, "create");
    assert_eq!(audits[0].details.as_deref(), Some("created by test"));

    let expires_at = Utc::now() + Duration::minutes(5);
    sqlite.save_session("session-a", "alice", &expires_at)?;
    assert!(sqlite.is_session_valid("session-a")?);
    assert_eq!(sqlite.list_active_sessions()?.len(), 1);
    sqlite.revoke_session("session-a")?;
    assert!(!sqlite.is_session_valid("session-a")?);

    sqlite.upsert_platform_config("p1", "Prod", "kubernetes", &json!({"region": "us"}))?;
    let configs = sqlite.list_platform_configs()?;
    assert_eq!(configs.len(), 1);
    assert_eq!(configs[0].id, "p1");
    sqlite.upsert_platform_metrics("p1", &json!({"nodes": 3}))?;
    assert_eq!(sqlite.get_platform_metrics("p1")?, json!({"nodes": 3}));
    sqlite.delete_platform_metrics("p1")?;
    sqlite.delete_platform_config("p1")?;
    assert!(sqlite.list_platform_configs()?.is_empty());

    sqlite.record_failed_auth(Some("127.0.0.1"), "bad token")?;
    assert_eq!(sqlite.count_failed_auths_recent("127.0.0.1", 10)?, 1);

    sqlite.put_backend_record("reports", "r1", &json!({"ok": true}))?;
    assert_eq!(
        sqlite.get_backend_record::<serde_json::Value>("reports", "r1")?,
        Some(json!({"ok": true}))
    );
    assert_eq!(sqlite.list_backend_records("reports")?.len(), 1);
    sqlite.delete_backend_record("reports", "r1")?;
    assert!(sqlite
        .get_backend_record::<serde_json::Value>("reports", "r1")?
        .is_none());
    drop(sqlite);

    let storage = IndrajalaStorage::open(&root.join("lmdb"), &root.join("facade.sqlite3"), 64)?;
    {
        let guard = storage.sqlite.lock().map_err(|_| "sqlite lock poisoned")?;
        guard.upsert_platform_config("p2", "Stage", "openshift", &json!({"zones": 2}))?;
        guard.upsert_platform_metrics("p2", &json!({"pods": 9}))?;
    }
    assert_eq!(storage.list_connected_platforms().await?.len(), 1);
    assert_eq!(
        storage.get_platform_metrics("p2").await?,
        json!({"pods": 9})
    );

    let _ = std::fs::remove_dir_all(root);
    Ok(())
}
