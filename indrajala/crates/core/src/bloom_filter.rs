use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

pub struct BloomFilter {
    bits: Vec<u64>,
    num_bits: usize,
    num_hashes: usize,
    count: usize,
}

impl BloomFilter {
    pub fn new(expected_items: usize, false_positive_rate: f64) -> Self {
        let num_bits = Self::optimal_num_bits(expected_items, false_positive_rate);
        let num_hashes = Self::optimal_num_hashes(expected_items, num_bits);

        Self {
            bits: vec![0; num_bits.div_ceil(64)],
            num_bits,
            num_hashes,
            count: 0,
        }
    }

    pub fn with_capacity(num_bits: usize, num_hashes: usize) -> Self {
        Self {
            bits: vec![0; num_bits.div_ceil(64)],
            num_bits,
            num_hashes,
            count: 0,
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        let (h1, h2) = self.hash_pair(item);

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            self.set_bit(idx);
        }

        self.count += 1;
    }

    pub fn contains<T: Hash>(&self, item: &T) -> bool {
        let (h1, h2) = self.hash_pair(item);

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            if !self.get_bit(idx) {
                return false;
            }
        }

        true
    }

    pub fn false_positive_rate(&self) -> f64 {
        let m = self.num_bits as f64;
        let k = self.num_hashes as f64;
        let n = self.count as f64;

        (1.0 - (-k * n / m).exp()).powf(k)
    }

    pub fn len(&self) -> usize {
        self.count
    }

    pub fn is_empty(&self) -> bool {
        self.count == 0
    }

    pub fn clear(&mut self) {
        self.bits.fill(0);
        self.count = 0;
    }

    pub fn union(&self, other: &Self) -> Option<Self> {
        if self.num_bits != other.num_bits || self.num_hashes != other.num_hashes {
            return None;
        }

        let mut result = Self::with_capacity(self.num_bits, self.num_hashes);

        for (i, (&a, &b)) in self.bits.iter().zip(other.bits.iter()).enumerate() {
            result.bits[i] = a | b;
        }

        result.count = self.count + other.count;
        Some(result)
    }

    pub fn intersection(&self, other: &Self) -> Option<Self> {
        if self.num_bits != other.num_bits || self.num_hashes != other.num_hashes {
            return None;
        }

        let mut result = Self::with_capacity(self.num_bits, self.num_hashes);

        for (i, (&a, &b)) in self.bits.iter().zip(other.bits.iter()).enumerate() {
            result.bits[i] = a & b;
        }

        Some(result)
    }

    fn hash_pair<T: Hash>(&self, item: &T) -> (u64, u64) {
        let mut hasher1 = DefaultHasher::new();
        item.hash(&mut hasher1);
        let h1 = hasher1.finish();

        let mut hasher2 = DefaultHasher::new();
        h1.hash(&mut hasher2);
        let h2 = hasher2.finish();

        (h1, h2)
    }

    fn set_bit(&mut self, idx: usize) {
        let word = idx / 64;
        let bit = idx % 64;
        self.bits[word] |= 1 << bit;
    }

    fn get_bit(&self, idx: usize) -> bool {
        let word = idx / 64;
        let bit = idx % 64;
        (self.bits[word] >> bit) & 1 != 0
    }

    fn optimal_num_bits(n: usize, p: f64) -> usize {
        let n = n as f64;
        (-n * p.ln() / 2.0_f64.ln().powi(2)).ceil() as usize
    }

    fn optimal_num_hashes(n: usize, m: usize) -> usize {
        let n = n as f64;
        let m = m as f64;
        ((m / n) * 2.0_f64.ln()).round().max(1.0) as usize
    }
}

pub struct CountingBloomFilter {
    counters: Vec<u8>,
    num_bits: usize,
    num_hashes: usize,
    count: usize,
}

impl CountingBloomFilter {
    pub fn new(expected_items: usize, false_positive_rate: f64) -> Self {
        let num_bits = BloomFilter::optimal_num_bits(expected_items, false_positive_rate);
        let num_hashes = BloomFilter::optimal_num_hashes(expected_items, num_bits);

        Self {
            counters: vec![0; num_bits],
            num_bits,
            num_hashes,
            count: 0,
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        let (h1, h2) = self.hash_pair(item);

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            self.counters[idx] = self.counters[idx].saturating_add(1);
        }

        self.count += 1;
    }

    pub fn remove<T: Hash>(&mut self, item: &T) -> bool {
        let (h1, h2) = self.hash_pair(item);

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            if self.counters[idx] == 0 {
                return false;
            }
        }

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            if self.counters[idx] > 0 {
                self.counters[idx] -= 1;
            }
        }

        self.count -= 1;
        true
    }

    pub fn contains<T: Hash>(&self, item: &T) -> bool {
        let (h1, h2) = self.hash_pair(item);

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            if self.counters[idx] == 0 {
                return false;
            }
        }

        true
    }

    pub fn estimate_count<T: Hash>(&self, item: &T) -> u8 {
        let (h1, h2) = self.hash_pair(item);
        let mut min_count = 255u8;

        for i in 0..self.num_hashes {
            let idx = ((h1 as usize).wrapping_add(i.wrapping_mul(h2 as usize))) % self.num_bits;
            min_count = min_count.min(self.counters[idx]);
        }

        min_count
    }

    fn hash_pair<T: Hash>(&self, item: &T) -> (u64, u64) {
        let mut hasher1 = DefaultHasher::new();
        item.hash(&mut hasher1);
        let h1 = hasher1.finish();

        let mut hasher2 = DefaultHasher::new();
        h1.hash(&mut hasher2);
        let h2 = hasher2.finish();

        (h1, h2)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_bloom_filter_basic() {
        let mut bf = BloomFilter::new(1000, 0.01);

        bf.insert(&"hello");
        bf.insert(&"world");

        assert!(bf.contains(&"hello"));
        assert!(bf.contains(&"world"));
        assert!(!bf.contains(&"missing"));
    }

    #[test]
    fn test_counting_bloom_filter() {
        let mut bf = CountingBloomFilter::new(1000, 0.01);

        bf.insert(&"item1");
        bf.insert(&"item1");
        bf.insert(&"item2");

        assert_eq!(bf.estimate_count(&"item1"), 2);
        assert_eq!(bf.estimate_count(&"item2"), 1);

        bf.remove(&"item1");
        assert_eq!(bf.estimate_count(&"item1"), 1);
    }
}
