use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub enum DataLakeTier {
    Hot,
    Warm,
    Cold,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataLakeObject {
    pub id: Uuid,
    pub dataset: String,
    pub path: String,
    pub tier: DataLakeTier,
    pub bytes: u64,
    pub created_at: DateTime<Utc>,
    pub labels: BTreeMap<String, String>,
}

#[derive(Default)]
pub struct DataLakeCatalog {
    by_id: HashMap<Uuid, DataLakeObject>,
    by_dataset: BTreeMap<String, Vec<Uuid>>,
    tier_bytes: BTreeMap<DataLakeTier, u64>,
}

impl DataLakeCatalog {
    pub fn register(&mut self, object: DataLakeObject) {
        self.tier_bytes
            .entry(object.tier)
            .and_modify(|bytes| *bytes += object.bytes)
            .or_insert(object.bytes);
        self.by_dataset
            .entry(object.dataset.clone())
            .or_default()
            .push(object.id);
        self.by_id.insert(object.id, object);
    }

    pub fn objects_for_dataset(&self, dataset: &str) -> Vec<&DataLakeObject> {
        self.by_dataset
            .get(dataset)
            .into_iter()
            .flat_map(|ids| ids.iter())
            .filter_map(|id| self.by_id.get(id))
            .collect()
    }

    pub fn tier_bytes(&self, tier: DataLakeTier) -> u64 {
        *self.tier_bytes.get(&tier).unwrap_or(&0)
    }

    pub fn lifecycle_candidates(
        &self,
        older_than: DateTime<Utc>,
        min_bytes: u64,
    ) -> Vec<&DataLakeObject> {
        let mut out = self
            .by_id
            .values()
            .filter(|object| object.created_at < older_than && object.bytes >= min_bytes)
            .collect::<Vec<_>>();
        out.sort_by_key(|object| (object.tier, object.created_at));
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Utc;

    fn make_object(
        dataset: &str,
        path: &str,
        tier: DataLakeTier,
        bytes: u64,
        created_at: DateTime<Utc>,
    ) -> DataLakeObject {
        DataLakeObject {
            id: Uuid::new_v4(),
            dataset: dataset.to_string(),
            path: path.to_string(),
            tier,
            bytes,
            created_at,
            labels: BTreeMap::new(),
        }
    }

    // ── register / objects_for_dataset ─────────────────────────────────────

    #[test]
    fn register_and_retrieve_by_dataset() {
        let mut catalog = DataLakeCatalog::default();
        let obj = make_object(
            "logs",
            "2024/01/events.parquet",
            DataLakeTier::Hot,
            1024,
            Utc::now(),
        );
        let id = obj.id;
        catalog.register(obj);

        let objects = catalog.objects_for_dataset("logs");
        assert_eq!(objects.len(), 1);
        assert_eq!(objects[0].id, id);
        assert_eq!(objects[0].path, "2024/01/events.parquet");
    }

    #[test]
    fn objects_for_unknown_dataset_returns_empty() {
        let catalog = DataLakeCatalog::default();
        assert!(catalog.objects_for_dataset("unknown").is_empty());
    }

    #[test]
    fn multiple_objects_same_dataset_all_retrieved() {
        let mut catalog = DataLakeCatalog::default();
        for i in 0..3 {
            catalog.register(make_object(
                "metrics",
                &format!("file_{i}.parquet"),
                DataLakeTier::Warm,
                512,
                Utc::now(),
            ));
        }
        assert_eq!(catalog.objects_for_dataset("metrics").len(), 3);
    }

    // ── tier_bytes ──────────────────────────────────────────────────────────

    #[test]
    fn tier_bytes_accumulates_across_registrations() {
        let mut catalog = DataLakeCatalog::default();
        catalog.register(make_object("ds", "a", DataLakeTier::Hot, 100, Utc::now()));
        catalog.register(make_object("ds", "b", DataLakeTier::Hot, 200, Utc::now()));
        catalog.register(make_object("ds", "c", DataLakeTier::Cold, 50, Utc::now()));

        assert_eq!(catalog.tier_bytes(DataLakeTier::Hot), 300);
        assert_eq!(catalog.tier_bytes(DataLakeTier::Cold), 50);
        assert_eq!(catalog.tier_bytes(DataLakeTier::Warm), 0);
    }

    #[test]
    fn tier_bytes_returns_zero_for_empty_tier() {
        let catalog = DataLakeCatalog::default();
        assert_eq!(catalog.tier_bytes(DataLakeTier::Hot), 0);
        assert_eq!(catalog.tier_bytes(DataLakeTier::Warm), 0);
        assert_eq!(catalog.tier_bytes(DataLakeTier::Cold), 0);
    }

    // ── lifecycle_candidates ────────────────────────────────────────────────

    #[test]
    fn lifecycle_candidates_filters_by_age_and_size() {
        let mut catalog = DataLakeCatalog::default();
        let old = Utc::now() - chrono::Duration::days(30);
        let recent = Utc::now();

        // Old and large → should be a candidate.
        catalog.register(make_object("a", "old_big", DataLakeTier::Warm, 1000, old));
        // Old but small → excluded by min_bytes.
        catalog.register(make_object("a", "old_small", DataLakeTier::Warm, 10, old));
        // Recent and large → excluded by age.
        catalog.register(make_object(
            "a",
            "new_big",
            DataLakeTier::Warm,
            1000,
            recent,
        ));

        let older_than = Utc::now() - chrono::Duration::days(1);
        let candidates = catalog.lifecycle_candidates(older_than, 100);
        assert_eq!(candidates.len(), 1);
        assert_eq!(candidates[0].path, "old_big");
    }

    #[test]
    fn lifecycle_candidates_sorted_by_tier_then_time() {
        let mut catalog = DataLakeCatalog::default();
        let base = Utc::now() - chrono::Duration::days(10);
        let cutoff = Utc::now() - chrono::Duration::days(1);

        catalog.register(make_object(
            "ds",
            "warm_new",
            DataLakeTier::Warm,
            500,
            base + chrono::Duration::hours(2),
        ));
        catalog.register(make_object("ds", "hot_old", DataLakeTier::Hot, 500, base));
        catalog.register(make_object(
            "ds",
            "cold_mid",
            DataLakeTier::Cold,
            500,
            base + chrono::Duration::hours(1),
        ));

        let candidates = catalog.lifecycle_candidates(cutoff, 0);
        // Hot < Warm < Cold by ordering.
        assert_eq!(candidates.len(), 3);
        assert_eq!(candidates[0].tier, DataLakeTier::Hot);
        assert_eq!(candidates[2].tier, DataLakeTier::Cold);
    }

    #[test]
    fn lifecycle_candidates_empty_when_nothing_qualifies() {
        let catalog = DataLakeCatalog::default();
        let candidates = catalog.lifecycle_candidates(Utc::now(), 0);
        assert!(candidates.is_empty());
    }

    // ── DataLakeTier ordering ───────────────────────────────────────────────

    #[test]
    fn data_lake_tier_ordering() {
        assert!(DataLakeTier::Hot < DataLakeTier::Warm);
        assert!(DataLakeTier::Warm < DataLakeTier::Cold);
    }

    // ── DataLakeObject serialization ────────────────────────────────────────

    #[test]
    fn data_lake_object_round_trips_via_json() {
        let obj = make_object(
            "events",
            "2024/q1.parquet",
            DataLakeTier::Warm,
            4096,
            Utc::now(),
        );
        let json = serde_json::to_string(&obj).unwrap();
        let back: DataLakeObject = serde_json::from_str(&json).unwrap();
        assert_eq!(back.dataset, "events");
        assert_eq!(back.tier, DataLakeTier::Warm);
        assert_eq!(back.bytes, 4096);
    }
}
