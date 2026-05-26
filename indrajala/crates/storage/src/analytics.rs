use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AnalyticsRecord {
    pub ts: DateTime<Utc>,
    pub fields: BTreeMap<String, Value>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct QueryFilter {
    pub field: String,
    pub equals: Value,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Aggregation {
    pub count: usize,
    pub sum: f64,
    pub min: f64,
    pub max: f64,
    pub avg: f64,
}

pub fn aggregate_numeric(
    records: &[AnalyticsRecord],
    metric: &str,
    filter: Option<&QueryFilter>,
) -> Option<Aggregation> {
    let values = records
        .iter()
        .filter(|record| {
            filter
                .map(|f| {
                    record
                        .fields
                        .get(&f.field)
                        .is_some_and(|value| value == &f.equals)
                })
                .unwrap_or(true)
        })
        .filter_map(|record| record.fields.get(metric).and_then(|value| value.as_f64()))
        .collect::<Vec<_>>();

    if values.is_empty() {
        return None;
    }

    let count = values.len();
    let sum = values.iter().sum::<f64>();
    let min = values.iter().copied().fold(f64::INFINITY, f64::min);
    let max = values.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    Some(Aggregation {
        count,
        sum,
        min,
        max,
        avg: sum / count as f64,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    fn record_with_fields(fields: &[(&str, serde_json::Value)]) -> AnalyticsRecord {
        let mut map = BTreeMap::new();
        for (k, v) in fields {
            map.insert((*k).to_string(), v.clone());
        }
        AnalyticsRecord {
            ts: Utc::now(),
            fields: map,
        }
    }

    // ── aggregate_numeric with no filter ────────────────────────────────────

    #[test]
    fn aggregate_returns_none_for_empty_records() {
        assert!(aggregate_numeric(&[], "cpu", None).is_none());
    }

    #[test]
    fn aggregate_returns_none_when_metric_not_present() {
        let rec = record_with_fields(&[("memory", serde_json::json!(1024.0))]);
        assert!(aggregate_numeric(&[rec], "cpu", None).is_none());
    }

    #[test]
    fn aggregate_single_record() {
        let rec = record_with_fields(&[("cpu", serde_json::json!(50.0))]);
        let agg = aggregate_numeric(&[rec], "cpu", None).unwrap();
        assert_eq!(agg.count, 1);
        assert!((agg.sum - 50.0).abs() < 1e-9);
        assert!((agg.min - 50.0).abs() < 1e-9);
        assert!((agg.max - 50.0).abs() < 1e-9);
        assert!((agg.avg - 50.0).abs() < 1e-9);
    }

    #[test]
    fn aggregate_multiple_records() {
        let records: Vec<_> = [10.0, 20.0, 30.0]
            .iter()
            .map(|&v| record_with_fields(&[("latency", serde_json::json!(v))]))
            .collect();
        let agg = aggregate_numeric(&records, "latency", None).unwrap();
        assert_eq!(agg.count, 3);
        assert!((agg.sum - 60.0).abs() < 1e-9);
        assert!((agg.min - 10.0).abs() < 1e-9);
        assert!((agg.max - 30.0).abs() < 1e-9);
        assert!((agg.avg - 20.0).abs() < 1e-9);
    }

    // ── aggregate_numeric with filter ───────────────────────────────────────

    #[test]
    fn aggregate_with_filter_matches_only_matching_records() {
        let r1 = record_with_fields(&[
            ("env", serde_json::json!("prod")),
            ("cpu", serde_json::json!(80.0)),
        ]);
        let r2 = record_with_fields(&[
            ("env", serde_json::json!("staging")),
            ("cpu", serde_json::json!(40.0)),
        ]);
        let filter = QueryFilter {
            field: "env".to_string(),
            equals: serde_json::json!("prod"),
        };
        let agg = aggregate_numeric(&[r1, r2], "cpu", Some(&filter)).unwrap();
        assert_eq!(agg.count, 1);
        assert!((agg.avg - 80.0).abs() < 1e-9);
    }

    #[test]
    fn aggregate_with_filter_no_match_returns_none() {
        let rec = record_with_fields(&[
            ("env", serde_json::json!("dev")),
            ("cpu", serde_json::json!(10.0)),
        ]);
        let filter = QueryFilter {
            field: "env".to_string(),
            equals: serde_json::json!("prod"),
        };
        assert!(aggregate_numeric(&[rec], "cpu", Some(&filter)).is_none());
    }

    #[test]
    fn aggregate_skips_non_numeric_metric_values() {
        let r1 = record_with_fields(&[("score", serde_json::json!("high"))]);
        let r2 = record_with_fields(&[("score", serde_json::json!(9.0))]);
        // Only r2 has a parseable f64.
        let agg = aggregate_numeric(&[r1, r2], "score", None).unwrap();
        assert_eq!(agg.count, 1);
        assert!((agg.avg - 9.0).abs() < 1e-9);
    }

    // ── Aggregation equality ────────────────────────────────────────────────

    #[test]
    fn aggregation_equality() {
        let a = Aggregation {
            count: 3,
            sum: 60.0,
            min: 10.0,
            max: 30.0,
            avg: 20.0,
        };
        let b = Aggregation {
            count: 3,
            sum: 60.0,
            min: 10.0,
            max: 30.0,
            avg: 20.0,
        };
        assert_eq!(a, b);
    }

    // ── QueryFilter and AnalyticsRecord serialization ───────────────────────

    #[test]
    fn query_filter_serializes_round_trips() {
        let f = QueryFilter {
            field: "region".to_string(),
            equals: serde_json::json!("us-east-1"),
        };
        let json = serde_json::to_string(&f).unwrap();
        let back: QueryFilter = serde_json::from_str(&json).unwrap();
        assert_eq!(back.field, "region");
        assert_eq!(back.equals, serde_json::json!("us-east-1"));
    }

    #[test]
    fn analytics_record_serializes_round_trips() {
        let rec = record_with_fields(&[
            ("metric", serde_json::json!(42.0)),
            ("label", serde_json::json!("test")),
        ]);
        let json = serde_json::to_string(&rec).unwrap();
        let back: AnalyticsRecord = serde_json::from_str(&json).unwrap();
        assert_eq!(
            back.fields.get("label").unwrap(),
            &serde_json::json!("test")
        );
    }
}
