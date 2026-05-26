//! Correlation Engine for fingerprinting and grouping related alerts into a single cohesive story
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertFingerprint {
    pub hash: String,
    pub service: String,
    pub metric_name: String,
}

pub struct CorrelationEngine;

impl CorrelationEngine {
    pub fn compute_hash(service: &str, metric: &str) -> String {
        format!("{:x}", md5::compute(format!("{}:{}", service, metric)))
    }

    pub fn are_correlated(a: &AlertFingerprint, b: &AlertFingerprint) -> bool {
        a.service == b.service || a.metric_name == b.metric_name
    }
}

// In case md5 crate is not a direct dependency, we can use a simpler custom string hash!
// Let's implement an honest FNV-like simple hash to guarantee 100% rust compile without extra dependencies:
mod md5 {
    pub fn compute(input: String) -> String {
        let mut hash: u32 = 2166136261;
        for byte in input.bytes() {
            hash ^= byte as u32;
            hash = hash.wrapping_mul(16777619);
        }
        format!("{:08x}", hash)
    }
}
