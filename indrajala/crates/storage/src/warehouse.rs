use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum WarehouseProvider {
    Snowflake,
    BigQuery,
    Redshift,
    Postgres,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WarehouseSinkPlan {
    pub provider: WarehouseProvider,
    pub dataset: String,
    pub table: String,
    pub partition_key: Option<String>,
    pub labels: BTreeMap<String, String>,
}

impl WarehouseSinkPlan {
    pub fn destination_uri(&self) -> String {
        let provider = match self.provider {
            WarehouseProvider::Snowflake => "snowflake",
            WarehouseProvider::BigQuery => "bigquery",
            WarehouseProvider::Redshift => "redshift",
            WarehouseProvider::Postgres => "postgres",
        };
        format!("{provider}://{}/{}", self.dataset, self.table)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_plan(provider: WarehouseProvider, dataset: &str, table: &str) -> WarehouseSinkPlan {
        WarehouseSinkPlan {
            provider,
            dataset: dataset.to_string(),
            table: table.to_string(),
            partition_key: None,
            labels: BTreeMap::new(),
        }
    }

    #[test]
    fn destination_uri_snowflake() {
        let plan = make_plan(WarehouseProvider::Snowflake, "prod_db", "metrics");
        assert_eq!(plan.destination_uri(), "snowflake://prod_db/metrics");
    }

    #[test]
    fn destination_uri_bigquery() {
        let plan = make_plan(WarehouseProvider::BigQuery, "analytics", "events");
        assert_eq!(plan.destination_uri(), "bigquery://analytics/events");
    }

    #[test]
    fn destination_uri_redshift() {
        let plan = make_plan(WarehouseProvider::Redshift, "warehouse", "logs");
        assert_eq!(plan.destination_uri(), "redshift://warehouse/logs");
    }

    #[test]
    fn destination_uri_postgres() {
        let plan = make_plan(WarehouseProvider::Postgres, "mydb", "audit");
        assert_eq!(plan.destination_uri(), "postgres://mydb/audit");
    }

    #[test]
    fn warehouse_provider_equality() {
        assert_eq!(WarehouseProvider::Snowflake, WarehouseProvider::Snowflake);
        assert_ne!(WarehouseProvider::BigQuery, WarehouseProvider::Redshift);
    }

    #[test]
    fn warehouse_sink_plan_with_partition_key_and_labels() {
        let mut labels = BTreeMap::new();
        labels.insert("env".to_string(), "prod".to_string());
        labels.insert("team".to_string(), "platform".to_string());
        let plan = WarehouseSinkPlan {
            provider: WarehouseProvider::BigQuery,
            dataset: "ds".to_string(),
            table: "tbl".to_string(),
            partition_key: Some("created_at".to_string()),
            labels,
        };
        assert_eq!(plan.destination_uri(), "bigquery://ds/tbl");
        assert_eq!(plan.partition_key.as_deref(), Some("created_at"));
        assert_eq!(plan.labels.get("env").map(String::as_str), Some("prod"));
    }

    #[test]
    fn warehouse_sink_plan_serializes_round_trips() {
        let plan = make_plan(WarehouseProvider::Postgres, "testdb", "test_table");
        let json = serde_json::to_string(&plan).unwrap();
        let restored: WarehouseSinkPlan = serde_json::from_str(&json).unwrap();
        assert_eq!(restored.provider, WarehouseProvider::Postgres);
        assert_eq!(restored.dataset, "testdb");
        assert_eq!(restored.table, "test_table");
    }
}
