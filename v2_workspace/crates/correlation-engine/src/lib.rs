//! Correlation and Deduplication Engine for Indrajāla V2
//! Inspired by Keep's fingerprinting and alert deduplication architecture.

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::hash::{Hash, Hasher};
use std::collections::hash_map::DefaultHasher;
use uuid::Uuid;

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
    pub observed_at: chrono::DateTime<chrono::Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CorrelationRule {
    pub id: Uuid,
    pub name: String,
    pub ignore_fields: Vec<String>,
    pub group_by_fields: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CorrelationResult {
    pub is_full_duplicate: bool,
    pub is_partial_duplicate: bool,
    pub fingerprint: String,
    pub correlation_key: String,
}

pub struct AlertDeduplicator {
    pub tenant_id: Uuid,
    // Simulates database tracking of last alert hash by fingerprint
    pub fingerprint_to_hash: HashMap<String, String>,
}

impl AlertDeduplicator {
    pub fn new(tenant_id: Uuid) -> Self {
        Self {
            tenant_id,
            fingerprint_to_hash: HashMap::new(),
        }
    }

    /// Computes fingerprint based on key fields
    pub fn compute_fingerprint(&self, signal: &Signal) -> String {
        let mut hasher = DefaultHasher::new();
        signal.source.hash(&mut hasher);
        signal.signal_type.hash(&mut hasher);
        if let Some(ref c) = signal.cluster_name { c.hash(&mut hasher); }
        if let Some(ref n) = signal.namespace { n.hash(&mut hasher); }
        if let Some(ref s) = signal.service_name { s.hash(&mut hasher); }
        signal.title.hash(&mut hasher);
        format!("{:x}", hasher.finish())
    }

    /// Computes the exact hash of the signal after stripping ignored fields
    pub fn compute_signal_hash(&self, signal: &Signal, ignore_fields: &[String]) -> String {
        let mut clean_payload = signal.payload.clone();
        if let Some(obj) = clean_payload.as_object_mut() {
            for field in ignore_fields {
                obj.remove(field);
            }
        }
        let payload_str = serde_json::to_string(&clean_payload).unwrap_or_default();
        
        let mut hasher = DefaultHasher::new();
        payload_str.hash(&mut hasher);
        format!("{:x}", hasher.finish())
    }

    /// Applies deduplication rules and updates cache
    pub fn apply_deduplication(
        &mut self,
        signal: &Signal,
        rule: &CorrelationRule,
    ) -> CorrelationResult {
        let fingerprint = self.compute_fingerprint(signal);
        let signal_hash = self.compute_signal_hash(signal, &rule.ignore_fields);
        
        let mut is_full_duplicate = false;
        let mut is_partial_duplicate = false;

        if let Some(last_hash) = self.fingerprint_to_hash.get(&fingerprint) {
            if last_hash == &signal_hash {
                is_full_duplicate = true;
            } else {
                is_partial_duplicate = true;
            }
        }

        // Save/update hash
        self.fingerprint_to_hash.insert(fingerprint.clone(), signal_hash);

        // Compute group key: cluster + namespace + service + source
        let correlation_key = format!(
            "{}:{}:{}:{}",
            signal.cluster_name.as_deref().unwrap_or("unknown"),
            signal.namespace.as_deref().unwrap_or("unknown"),
            signal.service_name.as_deref().unwrap_or("unknown"),
            signal.source
        );

        CorrelationResult {
            is_full_duplicate,
            is_partial_duplicate,
            fingerprint,
            correlation_key,
        }
    }
}
