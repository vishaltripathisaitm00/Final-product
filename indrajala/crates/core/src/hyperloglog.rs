use std::collections::hash_map::DefaultHasher;
use std::hash::{Hash, Hasher};

pub struct HyperLogLog {
    registers: Vec<u8>,
    alpha: f64,
    num_registers: usize,
    p: usize,
}

impl HyperLogLog {
    pub fn new(precision: u8) -> Self {
        let p = precision.clamp(4, 16) as usize;
        let m = 1 << p;

        let alpha = match p {
            4 => 0.673,
            5 => 0.697,
            6 => 0.709,
            _ => 0.7213 / (1.0 + 1.079 / m as f64),
        };

        Self {
            registers: vec![0; m],
            alpha,
            num_registers: m,
            p,
        }
    }

    pub fn with_std_error(std_error: f64) -> Self {
        let p = (1.04 / std_error).log2().ceil().clamp(4.0, 16.0) as u8;
        Self::new(p)
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        let hash = hash_item(item);
        let j = (hash >> (64 - self.p)) as usize & (self.num_registers - 1);
        let w = hash << self.p;
        let rho = w.leading_zeros() + 1;

        self.registers[j] = self.registers[j].max(rho.min(64) as u8);
    }

    pub fn count(&self) -> u64 {
        let mut sum = 0.0;
        let mut zero_registers = 0;

        for &reg in &self.registers {
            sum += 2.0_f64.powi(-(reg as i32));
            if reg == 0 {
                zero_registers += 1;
            }
        }

        let raw_estimate = self.alpha * (self.num_registers as f64).powi(2) / sum;

        if raw_estimate <= 2.5 * self.num_registers as f64 && zero_registers != 0 {
            let small_range_estimate = (self.num_registers as f64
                * (self.num_registers as f64 / zero_registers as f64).ln())
            .round();
            small_range_estimate as u64
        } else if raw_estimate > (1.0 / 30.0) * (1u64 << 32) as f64 {
            let large_range_estimate =
                -((1u64 << 32) as f64) * (1.0 - raw_estimate / (1u64 << 32) as f64).ln();
            large_range_estimate as u64
        } else {
            raw_estimate as u64
        }
    }

    pub fn merge(&mut self, other: &Self) {
        if self.num_registers != other.num_registers {
            return;
        }

        for (i, &reg) in other.registers.iter().enumerate() {
            self.registers[i] = self.registers[i].max(reg);
        }
    }

    pub fn clear(&mut self) {
        self.registers.fill(0);
    }
}

pub struct HyperLogLogPlusPlus {
    hll: HyperLogLog,
    sparse_set: Option<Vec<u64>>,
    sparse_threshold: usize,
    p: usize,
}

impl HyperLogLogPlusPlus {
    pub fn new(precision: u8) -> Self {
        let p = precision.clamp(4, 16) as usize;
        let sparse_threshold = (p * 100).max(1000);

        Self {
            hll: HyperLogLog::new(precision),
            sparse_set: Some(Vec::with_capacity(sparse_threshold)),
            sparse_threshold,
            p,
        }
    }

    pub fn insert<T: Hash>(&mut self, item: &T) {
        let hash = hash_item(item);
        if let Some(ref mut sparse) = self.sparse_set {
            sparse.push(hash);

            if sparse.len() >= self.sparse_threshold {
                self.convert_to_dense();
            }
        } else {
            self.hll.insert(item);
        }
    }

    pub fn count(&self) -> u64 {
        if let Some(ref sparse) = self.sparse_set {
            let mut temp_hll = HyperLogLog::new(self.p as u8);

            for &hash in sparse {
                temp_hll.insert(&hash);
            }

            temp_hll.count()
        } else {
            self.hll.count()
        }
    }

    fn convert_to_dense(&mut self) {
        if let Some(sparse) = self.sparse_set.take() {
            for hash in sparse {
                self.hll.insert(&hash);
            }
        }
    }
}

fn hash_item<T: Hash>(item: &T) -> u64 {
    let mut hasher = DefaultHasher::new();
    item.hash(&mut hasher);
    hasher.finish()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_hyperloglog_count() {
        let mut hll = HyperLogLog::new(14);

        for i in 0..1000 {
            hll.insert(&i);
        }

        let count = hll.count();
        let error = (count as f64 - 1000.0).abs() / 1000.0;
        assert!(error < 0.05, "Error {} > 5%", error);
    }

    #[test]
    fn test_hyperloglog_merge() {
        let mut hll1 = HyperLogLog::new(14);
        let mut hll2 = HyperLogLog::new(14);

        for i in 0..500 {
            hll1.insert(&i);
        }

        for i in 250..750 {
            hll2.insert(&i);
        }

        hll1.merge(&hll2);

        let count = hll1.count();
        assert!(
            (700..=800).contains(&count),
            "Count {count} not in expected range"
        );
    }
}
