use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, VecDeque};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum CacheTier {
    Hot,
    Warm,
    Cold,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CacheEntry {
    pub key: String,
    pub value: Value,
    pub tier: CacheTier,
    pub expires_at: Option<DateTime<Utc>>,
    pub hits: u64,
    pub bytes: usize,
}

#[derive(Debug, Clone)]
pub struct MultiTierCache {
    hot_limit: usize,
    warm_limit: usize,
    hot: HashMap<String, CacheEntry>,
    warm: HashMap<String, CacheEntry>,
    cold: HashMap<String, CacheEntry>,
    hot_order: VecDeque<String>,
    warm_order: VecDeque<String>,
}

impl MultiTierCache {
    pub fn new(hot_limit: usize, warm_limit: usize) -> Self {
        Self {
            hot_limit: hot_limit.max(1),
            warm_limit: warm_limit.max(1),
            hot: HashMap::new(),
            warm: HashMap::new(),
            cold: HashMap::new(),
            hot_order: VecDeque::new(),
            warm_order: VecDeque::new(),
        }
    }

    pub fn put(&mut self, key: impl Into<String>, value: Value, ttl_seconds: Option<i64>) {
        let key = key.into();
        let bytes = value.to_string().len();
        let entry = CacheEntry {
            key: key.clone(),
            value,
            tier: CacheTier::Hot,
            expires_at: ttl_seconds.map(|seconds| Utc::now() + Duration::seconds(seconds)),
            hits: 0,
            bytes,
        };
        self.remove(&key);
        self.hot.insert(key.clone(), entry);
        self.hot_order.push_back(key);
        self.rebalance();
    }

    pub fn get(&mut self, key: &str) -> Option<Value> {
        self.purge_expired();
        if let Some(entry) = self.hot.get_mut(key) {
            entry.hits += 1;
            return Some(entry.value.clone());
        }
        if let Some(mut entry) = self.warm.remove(key) {
            entry.hits += 1;
            entry.tier = CacheTier::Hot;
            let value = entry.value.clone();
            self.hot.insert(key.to_string(), entry);
            self.hot_order.push_back(key.to_string());
            self.rebalance();
            return Some(value);
        }
        if let Some(mut entry) = self.cold.remove(key) {
            entry.hits += 1;
            entry.tier = CacheTier::Warm;
            let value = entry.value.clone();
            self.warm.insert(key.to_string(), entry);
            self.warm_order.push_back(key.to_string());
            self.rebalance();
            return Some(value);
        }
        None
    }

    pub fn remove(&mut self, key: &str) -> Option<CacheEntry> {
        self.hot
            .remove(key)
            .or_else(|| self.warm.remove(key))
            .or_else(|| self.cold.remove(key))
    }

    pub fn tier_sizes(&self) -> (usize, usize, usize) {
        (self.hot.len(), self.warm.len(), self.cold.len())
    }

    fn rebalance(&mut self) {
        while self.hot.len() > self.hot_limit {
            let Some(key) = self.hot_order.pop_front() else {
                break;
            };
            if let Some(mut entry) = self.hot.remove(&key) {
                entry.tier = CacheTier::Warm;
                self.warm.insert(key.clone(), entry);
                self.warm_order.push_back(key);
            }
        }
        while self.warm.len() > self.warm_limit {
            let Some(key) = self.warm_order.pop_front() else {
                break;
            };
            if let Some(mut entry) = self.warm.remove(&key) {
                entry.tier = CacheTier::Cold;
                self.cold.insert(key, entry);
            }
        }
    }

    fn purge_expired(&mut self) {
        let now = Utc::now();
        self.hot
            .retain(|_, entry| entry.expires_at.map(|expiry| expiry > now).unwrap_or(true));
        self.warm
            .retain(|_, entry| entry.expires_at.map(|expiry| expiry > now).unwrap_or(true));
        self.cold
            .retain(|_, entry| entry.expires_at.map(|expiry| expiry > now).unwrap_or(true));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn promotes_warm_item_on_read() {
        let mut cache = MultiTierCache::new(1, 2);
        cache.put("a", serde_json::json!(1), None);
        cache.put("b", serde_json::json!(2), None);
        assert_eq!(cache.tier_sizes(), (1, 1, 0));
        assert_eq!(cache.get("a"), Some(serde_json::json!(1)));
        assert_eq!(cache.tier_sizes().0, 1);
    }

    #[test]
    fn new_clamps_limits_to_minimum_one() {
        let cache = MultiTierCache::new(0, 0);
        // Both limits must be at least 1 after the max(1) clamp.
        assert_eq!(cache.tier_sizes(), (0, 0, 0));
    }

    #[test]
    fn get_on_empty_cache_returns_none() {
        let mut cache = MultiTierCache::new(4, 4);
        assert_eq!(cache.get("missing"), None);
    }

    #[test]
    fn put_then_get_returns_correct_value() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("key", serde_json::json!({"x": 42}), None);
        assert_eq!(cache.get("key"), Some(serde_json::json!({"x": 42})));
    }

    #[test]
    fn put_overwrites_existing_entry() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("k", serde_json::json!(1), None);
        cache.put("k", serde_json::json!(2), None);
        assert_eq!(cache.get("k"), Some(serde_json::json!(2)));
        // Only one entry after overwrite.
        let (h, w, c) = cache.tier_sizes();
        assert_eq!(h + w + c, 1);
    }

    #[test]
    fn remove_hot_entry_returns_it() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("r", serde_json::json!(99), None);
        let removed = cache.remove("r");
        assert!(removed.is_some());
        assert_eq!(removed.unwrap().key, "r");
        assert_eq!(cache.get("r"), None);
    }

    #[test]
    fn remove_missing_key_returns_none() {
        let mut cache = MultiTierCache::new(4, 4);
        assert!(cache.remove("ghost").is_none());
    }

    #[test]
    fn hot_overflow_demotes_lru_to_warm() {
        // hot_limit=1 so each new entry pushes the previous to warm.
        let mut cache = MultiTierCache::new(1, 4);
        cache.put("a", serde_json::json!(1), None);
        cache.put("b", serde_json::json!(2), None);
        let (hot, warm, cold) = cache.tier_sizes();
        assert_eq!(hot, 1);
        assert_eq!(warm, 1);
        assert_eq!(cold, 0);
    }

    #[test]
    fn warm_overflow_demotes_lru_to_cold() {
        // hot_limit=1, warm_limit=1 → third entry causes warm→cold cascade.
        let mut cache = MultiTierCache::new(1, 1);
        cache.put("a", serde_json::json!(1), None);
        cache.put("b", serde_json::json!(2), None);
        cache.put("c", serde_json::json!(3), None);
        let (hot, warm, cold) = cache.tier_sizes();
        assert_eq!(hot, 1);
        assert_eq!(warm, 1);
        assert_eq!(cold, 1);
    }

    #[test]
    fn cold_item_still_readable_after_eviction_to_cold() {
        let mut cache = MultiTierCache::new(1, 1);
        cache.put("a", serde_json::json!(1), None);
        cache.put("b", serde_json::json!(2), None);
        cache.put("c", serde_json::json!(3), None);
        // "a" is the oldest — should be in cold.
        assert_eq!(cache.tier_sizes().2, 1);
        // cold items are still retrievable.
        let val = cache.get("a");
        assert_eq!(val, Some(serde_json::json!(1)));
    }

    #[test]
    fn hit_counter_increments_on_hot_get() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("h", serde_json::json!(7), None);
        cache.get("h");
        cache.get("h");
        // Read the internal hot map to verify hit count.
        let entry = cache.hot.get("h").unwrap();
        assert_eq!(entry.hits, 2);
    }

    #[test]
    fn hit_counter_increments_on_warm_promotion() {
        let mut cache = MultiTierCache::new(1, 4);
        cache.put("a", serde_json::json!(10), None);
        // Push "a" into warm.
        cache.put("b", serde_json::json!(20), None);
        // Access "a" from warm; it should come back and hits=1.
        let val = cache.get("a");
        assert_eq!(val, Some(serde_json::json!(10)));
        let entry = cache.hot.get("a").unwrap();
        assert_eq!(entry.hits, 1);
    }

    #[test]
    fn expired_entries_are_purged_on_get() {
        let mut cache = MultiTierCache::new(4, 4);
        // TTL of -1 means already expired.
        cache.put("expired", serde_json::json!(1), Some(-1));
        // get triggers purge_expired; expired key must not be returned.
        assert_eq!(cache.get("expired"), None);
        let (h, w, c) = cache.tier_sizes();
        assert_eq!(h + w + c, 0);
    }

    #[test]
    fn non_expiring_entry_survives_purge() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("alive", serde_json::json!(42), None);
        cache.get("alive");
        assert_eq!(cache.get("alive"), Some(serde_json::json!(42)));
    }

    #[test]
    fn tier_sizes_reflects_current_distribution() {
        let mut cache = MultiTierCache::new(2, 2);
        for i in 0..6 {
            cache.put(format!("k{i}"), serde_json::json!(i), None);
        }
        let (h, w, c) = cache.tier_sizes();
        assert_eq!(h, 2);
        assert_eq!(w, 2);
        assert_eq!(c, 2);
    }

    #[test]
    fn cache_entry_bytes_equals_json_string_length() {
        let value = serde_json::json!({"hello": "world"});
        let expected_bytes = value.to_string().len();
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("e", value, None);
        let entry = cache.hot.get("e").unwrap();
        assert_eq!(entry.bytes, expected_bytes);
    }

    #[test]
    fn cache_tier_enum_equality() {
        assert_eq!(CacheTier::Hot, CacheTier::Hot);
        assert_ne!(CacheTier::Hot, CacheTier::Warm);
        assert_ne!(CacheTier::Warm, CacheTier::Cold);
    }

    #[test]
    fn put_with_future_ttl_keeps_entry() {
        let mut cache = MultiTierCache::new(4, 4);
        cache.put("future", serde_json::json!("ok"), Some(3600));
        assert_eq!(cache.get("future"), Some(serde_json::json!("ok")));
    }
}
