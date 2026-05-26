use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EventRecord {
    pub id: Uuid,
    pub timestamp: DateTime<Utc>,
    pub event_type: String,
    pub entity_id: String,
    pub entity_type: String,
    pub data: serde_json::Value,
    pub previous_state: Option<serde_json::Value>,
    pub sequence: u64,
}

pub struct TimeTravelStore {
    events: BTreeMap<DateTime<Utc>, Vec<EventRecord>>,
    entity_events: HashMap<String, Vec<Uuid>>,
    snapshots: HashMap<String, (DateTime<Utc>, serde_json::Value)>,
    sequence_counter: u64,
}

impl TimeTravelStore {
    pub fn new() -> Self {
        Self {
            events: BTreeMap::new(),
            entity_events: HashMap::new(),
            snapshots: HashMap::new(),
            sequence_counter: 0,
        }
    }

    pub fn record_event(
        &mut self,
        event_type: impl Into<String>,
        entity_id: impl Into<String>,
        entity_type: impl Into<String>,
        data: serde_json::Value,
        previous_state: Option<serde_json::Value>,
    ) -> EventRecord {
        self.sequence_counter += 1;

        let record = EventRecord {
            id: Uuid::new_v4(),
            timestamp: Utc::now(),
            event_type: event_type.into(),
            entity_id: entity_id.into(),
            entity_type: entity_type.into(),
            data,
            previous_state,
            sequence: self.sequence_counter,
        };

        let entity_key = record.entity_id.clone();
        self.events
            .entry(record.timestamp)
            .or_default()
            .push(record.clone());

        self.entity_events
            .entry(entity_key)
            .or_default()
            .push(record.id);

        record
    }

    pub fn get_state_at(
        &self,
        entity_id: &str,
        timestamp: DateTime<Utc>,
    ) -> Option<serde_json::Value> {
        let event_ids = self.entity_events.get(entity_id)?;

        let mut state: Option<serde_json::Value> = None;

        for (_, events) in self.events.range(..=timestamp) {
            for event in events {
                if event_ids.contains(&event.id) {
                    state = Some(event.data.clone());
                }
            }
        }

        state
    }

    pub fn replay_events(&self, start: DateTime<Utc>, end: DateTime<Utc>) -> Vec<EventRecord> {
        self.events
            .range(start..=end)
            .flat_map(|(_, events)| events.clone())
            .collect()
    }

    pub fn get_entity_history(&self, entity_id: &str) -> Vec<EventRecord> {
        let event_ids = match self.entity_events.get(entity_id) {
            Some(ids) => ids,
            None => return vec![],
        };

        let mut history = Vec::new();

        for events in self.events.values() {
            for event in events {
                if event_ids.contains(&event.id) {
                    history.push(event.clone());
                }
            }
        }

        history.sort_by_key(|e| e.sequence);
        history
    }

    pub fn create_snapshot(&mut self, entity_id: impl Into<String>, state: serde_json::Value) {
        self.snapshots.insert(entity_id.into(), (Utc::now(), state));
    }

    pub fn get_snapshot(&self, entity_id: &str) -> Option<(DateTime<Utc>, &serde_json::Value)> {
        self.snapshots.get(entity_id).map(|(t, s)| (*t, s))
    }

    pub fn temporal_query<F>(&self, predicate: F) -> Vec<EventRecord>
    where
        F: Fn(&EventRecord) -> bool,
    {
        self.events
            .values()
            .flat_map(|events| events.iter().filter(|e| predicate(e)).cloned())
            .collect()
    }

    pub fn diff_states(
        &self,
        entity_id: &str,
        time1: DateTime<Utc>,
        time2: DateTime<Utc>,
    ) -> Option<serde_json::Value> {
        let state1 = self.get_state_at(entity_id, time1)?;
        let state2 = self.get_state_at(entity_id, time2)?;

        Some(self.compute_diff(&state1, &state2))
    }

    fn compute_diff(&self, old: &serde_json::Value, new: &serde_json::Value) -> serde_json::Value {
        match (old, new) {
            (serde_json::Value::Object(old_map), serde_json::Value::Object(new_map)) => {
                let mut diff = serde_json::Map::new();

                for (key, new_val) in new_map {
                    if let Some(old_val) = old_map.get(key) {
                        let sub_diff = self.compute_diff(old_val, new_val);
                        if !sub_diff.is_null() {
                            diff.insert(key.clone(), sub_diff);
                        }
                    } else {
                        diff.insert(key.clone(), serde_json::json!({"added": new_val}));
                    }
                }

                for (key, old_val) in old_map {
                    if !new_map.contains_key(key) {
                        diff.insert(key.clone(), serde_json::json!({"removed": old_val}));
                    }
                }

                serde_json::Value::Object(diff)
            }
            (old_val, new_val) if old_val != new_val => {
                serde_json::json!({"old": old_val, "new": new_val})
            }
            _ => serde_json::Value::Null,
        }
    }

    pub fn compact(&mut self, before: DateTime<Utc>) {
        let to_compact: Vec<DateTime<Utc>> = self.events.range(..before).map(|(t, _)| *t).collect();

        for timestamp in to_compact {
            if let Some(events) = self.events.remove(&timestamp) {
                for event in events {
                    if let Some(ids) = self.entity_events.get_mut(&event.entity_id) {
                        ids.retain(|&id| id != event.id);
                    }
                }
            }
        }
    }

    pub fn len(&self) -> usize {
        self.events.values().map(|v| v.len()).sum()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl Default for TimeTravelStore {
    fn default() -> Self {
        Self::new()
    }
}

pub struct EventSourcedAggregate {
    store: TimeTravelStore,
    aggregate_id: String,
    version: u64,
}

impl EventSourcedAggregate {
    pub fn new(aggregate_id: impl Into<String>) -> Self {
        Self {
            store: TimeTravelStore::new(),
            aggregate_id: aggregate_id.into(),
            version: 0,
        }
    }

    pub fn apply_event(&mut self, event_type: impl Into<String>, data: serde_json::Value) {
        let previous = self.current_state();

        self.store.record_event(
            event_type,
            self.aggregate_id.clone(),
            "aggregate",
            data,
            previous,
        );

        self.version += 1;
    }

    pub fn current_state(&self) -> Option<serde_json::Value> {
        self.store.get_state_at(&self.aggregate_id, Utc::now())
    }

    pub fn replay(&self) -> Vec<EventRecord> {
        self.store.get_entity_history(&self.aggregate_id)
    }

    pub fn at_version(&self, version: u64) -> Option<serde_json::Value> {
        let history = self.replay();

        history
            .into_iter()
            .find(|e| e.sequence == version)
            .map(|e| e.data)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Duration;

    #[test]
    fn test_event_store() {
        let mut store = TimeTravelStore::new();

        store.record_event(
            "created",
            "entity-1",
            "user",
            serde_json::json!({"name": "Alice", "age": 30}),
            None,
        );

        store.record_event(
            "updated",
            "entity-1",
            "user",
            serde_json::json!({"name": "Alice", "age": 31}),
            Some(serde_json::json!({"name": "Alice", "age": 30})),
        );

        let state = store.get_state_at("entity-1", Utc::now());
        assert!(state.is_some());
    }

    #[test]
    fn test_replay_events() {
        let mut store = TimeTravelStore::new();

        let now = Utc::now();

        store.record_event("event1", "e1", "test", serde_json::json!({"v": 1}), None);
        store.record_event("event2", "e1", "test", serde_json::json!({"v": 2}), None);
        store.record_event("event3", "e2", "test", serde_json::json!({"v": 3}), None);

        let events = store.replay_events(now - Duration::seconds(1), now + Duration::seconds(1));
        assert_eq!(events.len(), 3);
    }

    #[test]
    fn test_aggregate() {
        let mut agg = EventSourcedAggregate::new("order-1");

        agg.apply_event("OrderCreated", serde_json::json!({"total": 100}));
        agg.apply_event("OrderPaid", serde_json::json!({"amount": 100}));
        agg.apply_event("OrderShipped", serde_json::json!({"tracking": "ABC123"}));

        let history = agg.replay();
        assert_eq!(history.len(), 3);
        assert_eq!(agg.version, 3);
    }
}
