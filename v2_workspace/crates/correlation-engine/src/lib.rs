//! Correlation Engine for fingerprinting and grouping related alerts into a single cohesive story
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use chrono::{DateTime, Utc};
use serde_json::Value;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AlertFingerprint {
    pub hash: String,
    pub service: String,
    pub metric_name: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Signal {
    pub id: Uuid,
    pub tenant_id: Uuid,
    pub source: String,
    pub signal_type: String,
    pub severity: String,
    pub cluster_name: Option<String>,
    pub namespace: Option<String>,
    pub service_name: Option<String>,
    pub resource_kind: Option<String>,
    pub resource_name: Option<String>,
    pub title: String,
    pub body: String,
    pub labels: HashMap<String, String>,
    pub payload: Value,
    pub observed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CorrelationRule {
    pub id: Uuid,
    pub name: String,
    pub ignore_fields: Vec<String>,
    pub group_by_fields: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeduplicationResult {
    pub is_full_duplicate: bool,
}

pub struct AlertDeduplicator {
    pub tenant_id: Uuid,
    pub recent_hashes: Vec<String>,
}

impl AlertDeduplicator {
    pub fn new(tenant_id: Uuid) -> Self {
        Self {
            tenant_id,
            recent_hashes: Vec::new(),
        }
    }

    pub fn apply_deduplication(&mut self, signal: &Signal, _rule: &CorrelationRule) -> DeduplicationResult {
        let hash = md5::compute(format!("{}:{}:{}", signal.source, signal.title, signal.body));
        if self.recent_hashes.contains(&hash) {
            DeduplicationResult { is_full_duplicate: true }
        } else {
            self.recent_hashes.push(hash);
            DeduplicationResult { is_full_duplicate: false }
        }
    }
}

pub struct CorrelationEngine;

impl CorrelationEngine {
    pub fn compute_hash(service: &str, metric: &str) -> String {
        md5::compute(format!("{}:{}", service, metric))
    }

    pub fn are_correlated(a: &AlertFingerprint, b: &AlertFingerprint) -> bool {
        a.service == b.service || a.metric_name == b.metric_name
    }
}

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
