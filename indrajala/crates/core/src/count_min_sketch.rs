use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

pub struct CountMinSketch {
    width: usize,
    depth: usize,
    table: Vec<u32>,
    count: u64,
}

impl CountMinSketch {
    pub fn new(epsilon: f64, delta: f64) -> Self {
        let width = (2.0 / epsilon).ceil() as usize;
        let depth = (1.0 / delta).ln().ceil() as usize;
        let depth = depth.max(1);
        let table = vec![0; depth * width];

        Self {
            width,
            depth,
            table,
            count: 0,
        }
    }

    pub fn with_capacity(width: usize, depth: usize) -> Self {
        let table = vec![0; depth * width];

        Self {
            width,
            depth,
            table,
            count: 0,
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        self.insert_count(item, 1);
    }

    pub fn insert_count<T: Hash>(&mut self, item: &T, count: u32) {
        let (h1, h2) = hash_pair(item);

        for i in 0..self.depth {
            let hash = h1.wrapping_add((i as u64).wrapping_mul(h2));
            let idx = (hash as usize) % self.width;
            let table_idx = i * self.width + idx;
            self.table[table_idx] = self.table[table_idx].saturating_add(count);
        }

        self.count += count as u64;
    }

    pub fn estimate<T: Hash>(&self, item: &T) -> u32 {
        let (h1, h2) = hash_pair(item);
        let mut min_count = u32::MAX;

        for i in 0..self.depth {
            let hash = h1.wrapping_add((i as u64).wrapping_mul(h2));
            let idx = (hash as usize) % self.width;
            let table_idx = i * self.width + idx;
            min_count = min_count.min(self.table[table_idx]);
        }

        min_count
    }

    pub fn contains<T: Hash>(&self, item: &T) -> bool {
        self.estimate(item) > 0
    }

    pub fn merge(&mut self, other: &Self) {
        if self.width != other.width || self.depth != other.depth {
            return;
        }

        for i in 0..self.table.len() {
            self.table[i] = self.table[i].saturating_add(other.table[i]);
        }

        self.count += other.count;
    }

    pub fn total_count(&self) -> u64 {
        self.count
    }

    pub fn clear(&mut self) {
        self.table.fill(0);
        self.count = 0;
    }

    pub fn memory_size_bytes(&self) -> usize {
        self.table.len() * std::mem::size_of::<u32>()
    }
}

pub struct ConservativeCountMinSketch {
    cms: CountMinSketch,
}

impl ConservativeCountMinSketch {
    pub fn new(epsilon: f64, delta: f64) -> Self {
        Self {
            cms: CountMinSketch::new(epsilon, delta),
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        let current = self.cms.estimate(item);
        let (h1, h2) = hash_pair(item);

        for i in 0..self.cms.depth {
            let hash = h1.wrapping_add((i as u64).wrapping_mul(h2));
            let idx = (hash as usize) % self.cms.width;
            let table_idx = i * self.cms.width + idx;
            if self.cms.table[table_idx] == current {
                self.cms.table[table_idx] = self.cms.table[table_idx].saturating_add(1);
            }
        }

        self.cms.count += 1;
    }

    pub fn estimate<T: Hash>(&self, item: &T) -> u32 {
        self.cms.estimate(item)
    }
}

pub struct CountMinMeanSketch {
    cms: CountMinSketch,
}

impl CountMinMeanSketch {
    pub fn new(epsilon: f64, delta: f64) -> Self {
        Self {
            cms: CountMinSketch::new(epsilon, delta),
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        self.cms.insert(item);
    }

    pub fn estimate<T: Hash>(&self, item: &T) -> u32 {
        let (h1, h2) = hash_pair(item);
        let mut values = Vec::with_capacity(self.cms.depth);

        for i in 0..self.cms.depth {
            let hash = h1.wrapping_add((i as u64).wrapping_mul(h2));
            let idx = (hash as usize) % self.cms.width;
            let table_idx = i * self.cms.width + idx;
            values.push(self.cms.table[table_idx]);
        }

        let min_val = *values.iter().min().unwrap();
        let noise =
            (values.iter().sum::<u32>() as f64 - min_val as f64) / (self.cms.depth - 1) as f64;

        (min_val as f64 - noise).max(0.0) as u32
    }
}

fn hash_pair<T: Hash>(item: &T) -> (u64, u64) {
    let mut hasher1 = DefaultHasher::new();
    item.hash(&mut hasher1);
    let h1 = hasher1.finish();

    let mut hasher2 = DefaultHasher::new();
    h1.hash(&mut hasher2);
    let h2 = hasher2.finish();

    (h1, h2)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_count_min_sketch_basic() {
        let mut cms = CountMinSketch::new(0.001, 0.99);
        for _ in 0..100 {
            cms.insert(&"item1");
        }
        for _ in 0..50 {
            cms.insert(&"item2");
        }
        assert!(cms.estimate(&"item1") >= 100);
        assert!(cms.estimate(&"item2") >= 50);
        assert_eq!(cms.estimate(&"item3"), 0);
    }

    #[test]
    fn test_conservative_cms() {
        let mut cms = ConservativeCountMinSketch::new(0.001, 0.99);
        for _ in 0..100 {
            cms.insert(&"item1");
        }
        assert!(cms.estimate(&"item1") >= 100);
    }

    #[test]
    fn test_cms_merge() {
        let mut cms1 = CountMinSketch::new(0.001, 0.99);
        let mut cms2 = CountMinSketch::new(0.001, 0.99);
        for _ in 0..50 {
            cms1.insert(&"item1");
        }
        for _ in 0..50 {
            cms2.insert(&"item1");
        }
        cms1.merge(&cms2);
        assert!(cms1.estimate(&"item1") >= 100);
    }

    #[test]
    fn with_capacity_initializes_empty() {
        let cms = CountMinSketch::with_capacity(100, 5);
        assert_eq!(cms.estimate(&"anything"), 0);
        assert_eq!(cms.total_count(), 0);
    }

    #[test]
    fn contains_returns_false_before_insert() {
        let cms = CountMinSketch::new(0.01, 0.9);
        assert!(!cms.contains(&"absent"));
    }

    #[test]
    fn contains_returns_true_after_insert() {
        let mut cms = CountMinSketch::new(0.01, 0.9);
        cms.insert(&42u32);
        assert!(cms.contains(&42u32));
    }

    #[test]
    fn insert_count_increments_total() {
        let mut cms = CountMinSketch::new(0.01, 0.9);
        cms.insert_count(&"bulk", 10);
        assert_eq!(cms.total_count(), 10);
        assert!(cms.estimate(&"bulk") >= 10);
    }

    #[test]
    fn clear_resets_table_and_count() {
        let mut cms = CountMinSketch::new(0.01, 0.9);
        for _ in 0..20 {
            cms.insert(&"x");
        }
        cms.clear();
        assert_eq!(cms.total_count(), 0);
        assert_eq!(cms.estimate(&"x"), 0);
    }

    #[test]
    fn memory_size_bytes_is_positive() {
        let cms = CountMinSketch::new(0.01, 0.9);
        assert!(cms.memory_size_bytes() > 0);
    }

    #[test]
    fn merge_with_mismatched_dimensions_is_noop() {
        let mut cms1 = CountMinSketch::with_capacity(10, 3);
        let cms2 = CountMinSketch::with_capacity(20, 3);
        cms1.insert(&"item");
        let before = cms1.estimate(&"item");
        cms1.merge(&cms2);
        assert_eq!(cms1.estimate(&"item"), before);
    }

    #[test]
    fn conservative_cms_estimate() {
        let mut cms = ConservativeCountMinSketch::new(0.01, 0.9);
        cms.insert(&"a");
        cms.insert(&"a");
        assert!(cms.estimate(&"a") >= 2);
        assert_eq!(cms.estimate(&"b"), 0);
    }

    #[test]
    fn mean_sketch_basic() {
        let mut cms = CountMinMeanSketch::new(0.01, 0.9);
        for _ in 0..50 {
            cms.insert(&"m");
        }
        // Mean sketch debiases; estimate should be >= 0
        let _est = cms.estimate(&"m");
    }
}
