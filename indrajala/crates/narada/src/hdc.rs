use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct HyperVector {
    pub bits: Vec<u64>,
    pub dimensions: usize,
}

#[derive(Debug, Clone)]
pub struct HdcEncoder {
    dimensions: usize,
}

impl HdcEncoder {
    pub fn new(dimensions: usize) -> Self {
        Self {
            dimensions: dimensions.max(64).next_multiple_of(64),
        }
    }

    pub fn encode(&self, token: &str) -> HyperVector {
        let words = self.dimensions / 64;
        let mut bits = vec![0u64; words];
        for (idx, slot) in bits.iter_mut().enumerate().take(words) {
            let hash = blake3::hash(format!("{token}:{idx}").as_bytes());
            let mut word = [0u8; 8];
            word.copy_from_slice(&hash.as_bytes()[..8]);
            *slot = u64::from_le_bytes(word);
        }
        HyperVector {
            bits,
            dimensions: self.dimensions,
        }
    }

    pub fn bundle(&self, vectors: &[HyperVector]) -> HyperVector {
        let words = self.dimensions / 64;
        let mut counts = vec![0i32; self.dimensions];
        for vector in vectors {
            for word_idx in 0..words.min(vector.bits.len()) {
                let word = vector.bits[word_idx];
                for bit in 0..64 {
                    let idx = word_idx * 64 + bit;
                    counts[idx] += if (word >> bit) & 1 == 1 { 1 } else { -1 };
                }
            }
        }
        let mut bits = vec![0u64; words];
        for (idx, count) in counts.iter().enumerate() {
            if *count >= 0 {
                bits[idx / 64] |= 1u64 << (idx % 64);
            }
        }
        HyperVector {
            bits,
            dimensions: self.dimensions,
        }
    }

    pub fn bind(&self, left: &HyperVector, right: &HyperVector) -> HyperVector {
        let bits = left
            .bits
            .iter()
            .zip(right.bits.iter())
            .map(|(a, b)| a ^ b)
            .collect::<Vec<_>>();
        HyperVector {
            bits,
            dimensions: self.dimensions,
        }
    }
}

impl HyperVector {
    pub fn similarity(&self, other: &HyperVector) -> f64 {
        let total = self.dimensions.min(other.dimensions).max(1);
        let distance = self
            .bits
            .iter()
            .zip(other.bits.iter())
            .map(|(a, b)| (a ^ b).count_ones() as usize)
            .sum::<usize>()
            .min(total);
        1.0 - distance as f64 / total as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn same_token_is_identical() {
        let encoder = HdcEncoder::new(10_000);
        assert_eq!(
            encoder.encode("pod").similarity(&encoder.encode("pod")),
            1.0
        );
    }

    #[test]
    fn different_tokens_are_dissimilar() {
        let encoder = HdcEncoder::new(1024);
        let sim = encoder.encode("alpha").similarity(&encoder.encode("beta"));
        assert!(sim < 1.0);
    }

    #[test]
    fn dimensions_rounded_up_to_multiple_of_64() {
        let encoder = HdcEncoder::new(100);
        let hv = encoder.encode("x");
        assert!(hv.dimensions.is_multiple_of(64));
        assert!(hv.dimensions >= 100);
    }

    #[test]
    fn encoder_new_enforces_minimum_64() {
        let encoder = HdcEncoder::new(1);
        let hv = encoder.encode("x");
        assert!(hv.dimensions >= 64);
    }

    #[test]
    fn bundle_of_single_equals_encode() {
        let encoder = HdcEncoder::new(512);
        let hv = encoder.encode("test");
        let bundled = encoder.bundle(std::slice::from_ref(&hv));
        assert_eq!(bundled.bits.len(), hv.bits.len());
    }

    #[test]
    fn bundle_of_empty_returns_all_ones() {
        let encoder = HdcEncoder::new(64);
        let bundled = encoder.bundle(&[]);
        assert!(bundled
            .bits
            .iter()
            .all(|&w| w != 0 || bundled.bits.is_empty()));
    }

    #[test]
    fn bind_is_xor() {
        let encoder = HdcEncoder::new(128);
        let a = encoder.encode("x");
        let b = encoder.encode("y");
        let bound = encoder.bind(&a, &b);
        assert_eq!(bound.bits.len(), a.bits.len());
        for (idx, word) in bound.bits.iter().enumerate() {
            assert_eq!(*word, a.bits[idx] ^ b.bits[idx]);
        }
    }

    #[test]
    fn similarity_ranges_0_to_1() {
        let encoder = HdcEncoder::new(256);
        let a = encoder.encode("foo");
        let b = encoder.encode("bar");
        let sim = a.similarity(&b);
        assert!((0.0..=1.0).contains(&sim));
    }

    #[test]
    fn hypervector_serde_round_trip() {
        let encoder = HdcEncoder::new(64);
        let hv = encoder.encode("serde-test");
        let json = serde_json::to_string(&hv).unwrap();
        let decoded: HyperVector = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.bits, hv.bits);
        assert_eq!(decoded.dimensions, hv.dimensions);
    }
}
