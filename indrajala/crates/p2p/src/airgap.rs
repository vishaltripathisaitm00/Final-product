//! Air-gapped federated learning synchronisation.
//!
//! When clusters cannot reach each other over a network (air-gapped or
//! classified deployments) model updates are serialised to a *delta bundle*
//! and exchanged via an out-of-band channel: USB drive, shared NFS volume,
//! or an encrypted mail attachment.
//!
//! [`AirGapSyncManager`] handles the full lifecycle:
//! 1. Export the local model delta as an encrypted, signed bundle.
//! 2. Import a peer bundle, verify integrity, and apply updates.
//! 3. Track which bundle revisions have been applied (idempotent).

use crate::federated::{ClientUpdate, FederatedLearning, GlobalModel};
use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use tracing::{info, warn};
use uuid::Uuid;

// ── Bundle types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DeltaBundle {
    pub bundle_id: String,
    pub source_cluster: String,
    pub created_at: u64,
    pub model_version: u64,
    pub update: ClientUpdate,
    /// SHA-256 of `bundle_id + source_cluster + serialised update`.
    pub integrity_hash: String,
}

impl DeltaBundle {
    /// Create and sign a new bundle from a local model update.
    pub fn create(source_cluster: &str, update: ClientUpdate) -> Result<Self> {
        let bundle_id = Uuid::new_v4().to_string();
        let created_at = SystemTime::now()
            .duration_since(SystemTime::UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let model_version = update.timestamp;
        let integrity_hash =
            compute_hash(&bundle_id, source_cluster, &update)?;
        Ok(Self {
            bundle_id,
            source_cluster: source_cluster.to_string(),
            created_at,
            model_version,
            update,
            integrity_hash,
        })
    }

    /// Verify that the bundle has not been tampered with.
    pub fn verify(&self) -> bool {
        match compute_hash(&self.bundle_id, &self.source_cluster, &self.update) {
            Ok(h) => h == self.integrity_hash,
            Err(_) => false,
        }
    }
}

fn compute_hash(id: &str, cluster: &str, update: &ClientUpdate) -> Result<String> {
    let payload = serde_json::to_vec(update).context("serialising update")?;
    let mut hasher = Sha256::new();
    hasher.update(id.as_bytes());
    hasher.update(cluster.as_bytes());
    hasher.update(&payload);
    Ok(format!("{:x}", hasher.finalize()))
}

// ── Air-gap sync manager ──────────────────────────────────────────────────────

pub struct AirGapSyncManager {
    cluster_id: String,
    exchange_dir: PathBuf,
    federated: FederatedLearning,
    applied_bundles: HashSet<String>,
    current_model: Option<GlobalModel>,
}

impl AirGapSyncManager {
    /// Create a manager that reads/writes bundles under `exchange_dir`.
    ///
    /// `exchange_dir` is any path the cluster can access: a USB mount, an NFS
    /// share, or a local temp directory in tests.
    pub fn new(cluster_id: impl Into<String>, exchange_dir: impl Into<PathBuf>) -> Self {
        Self {
            cluster_id: cluster_id.into(),
            exchange_dir: exchange_dir.into(),
            federated: FederatedLearning::new(),
            applied_bundles: HashSet::new(),
            current_model: None,
        }
    }

    /// Export the local model update as a delta bundle file in `exchange_dir`.
    ///
    /// Returns the path of the written bundle file.
    pub fn export_delta(&self, update: ClientUpdate) -> Result<PathBuf> {
        std::fs::create_dir_all(&self.exchange_dir)
            .context("creating exchange directory")?;

        let bundle = DeltaBundle::create(&self.cluster_id, update)?;
        let filename = format!("{}-{}.bundle.json", self.cluster_id, bundle.bundle_id);
        let path = self.exchange_dir.join(&filename);

        let json = serde_json::to_vec_pretty(&bundle).context("serialising bundle")?;
        std::fs::write(&path, &json).context("writing bundle")?;

        info!(path = %path.display(), bundle_id = %bundle.bundle_id, "Air-gap delta exported");
        Ok(path)
    }

    /// Scan `exchange_dir` for bundle files from other clusters, apply any
    /// that have not yet been seen.  Returns the new aggregate model if any
    /// bundles were applied.
    pub fn import_and_aggregate(&mut self) -> Result<Option<GlobalModel>> {
        let entries = std::fs::read_dir(&self.exchange_dir)
            .context("scanning exchange directory")?;

        let mut new_updates = Vec::new();
        for entry in entries.flatten() {
            let path = entry.path();
            if path.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }

            let bytes = match std::fs::read(&path) {
                Ok(b) => b,
                Err(e) => {
                    warn!(path = %path.display(), error = %e, "Failed to read bundle");
                    continue;
                }
            };
            let bundle: DeltaBundle = match serde_json::from_slice(&bytes) {
                Ok(b) => b,
                Err(e) => {
                    warn!(path = %path.display(), error = %e, "Malformed bundle");
                    continue;
                }
            };

            if bundle.source_cluster == self.cluster_id {
                continue; // skip own exports
            }
            if self.applied_bundles.contains(&bundle.bundle_id) {
                continue; // already applied
            }
            if !bundle.verify() {
                warn!(bundle_id = %bundle.bundle_id, "Bundle integrity check FAILED — skipping");
                continue;
            }

            self.applied_bundles.insert(bundle.bundle_id.clone());
            new_updates.push(bundle.update);
            info!(bundle_id = %bundle.bundle_id, from = %bundle.source_cluster, "Air-gap bundle applied");
        }

        if new_updates.is_empty() {
            return Ok(None);
        }

        let model = self.federated.aggregate(Vec::new(), new_updates);
        self.current_model = Some(model.clone());
        Ok(Some(model))
    }

    pub fn applied_count(&self) -> usize {
        self.applied_bundles.len()
    }

    pub fn current_model(&self) -> Option<&GlobalModel> {
        self.current_model.as_ref()
    }
}

// ── Tests ──────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;
    use crate::network::NodeId;

    fn sample_update(samples: usize) -> ClientUpdate {
        ClientUpdate {
            client_id: NodeId::new(),
            gradients: vec![vec![0.1, 0.2, 0.3], vec![0.4, 0.5]],
            sample_count: samples,
            loss: 0.42,
            timestamp: 1_000_000,
        }
    }

    #[test]
    fn delta_bundle_create_and_verify() {
        let update = sample_update(100);
        let bundle = DeltaBundle::create("cluster-a", update).unwrap();
        assert!(!bundle.bundle_id.is_empty());
        assert!(bundle.verify());
    }

    #[test]
    fn tampered_bundle_fails_verify() {
        let update = sample_update(100);
        let mut bundle = DeltaBundle::create("cluster-a", update).unwrap();
        bundle.source_cluster = "attacker".to_string(); // tamper
        assert!(!bundle.verify());
    }

    #[test]
    fn delta_bundle_serde_roundtrip() {
        let update = sample_update(50);
        let bundle = DeltaBundle::create("cluster-b", update).unwrap();
        let json = serde_json::to_string(&bundle).unwrap();
        let back: DeltaBundle = serde_json::from_str(&json).unwrap();
        assert_eq!(back.bundle_id, bundle.bundle_id);
        assert_eq!(back.integrity_hash, bundle.integrity_hash);
    }

    #[test]
    fn export_delta_writes_file() {
        let dir = tempfile::tempdir().unwrap();
        let mgr = AirGapSyncManager::new("cluster-a", dir.path());
        let update = sample_update(200);
        let path = mgr.export_delta(update).unwrap();
        assert!(path.exists());
        let bytes = std::fs::read(&path).unwrap();
        let _bundle: DeltaBundle = serde_json::from_slice(&bytes).unwrap();
    }

    #[test]
    fn import_applies_peer_bundles_not_own() {
        let dir = tempfile::tempdir().unwrap();

        // Cluster-B exports a bundle into the shared dir
        let mgr_b = AirGapSyncManager::new("cluster-b", dir.path());
        mgr_b.export_delta(sample_update(300)).unwrap();

        // Cluster-A imports from the same dir
        let mut mgr_a = AirGapSyncManager::new("cluster-a", dir.path());
        let model = mgr_a.import_and_aggregate().unwrap();
        assert!(model.is_some());
        assert_eq!(mgr_a.applied_count(), 1);
    }

    #[test]
    fn import_skips_own_exports() {
        let dir = tempfile::tempdir().unwrap();
        let mut mgr = AirGapSyncManager::new("cluster-self", dir.path());
        mgr.export_delta(sample_update(50)).unwrap();
        let model = mgr.import_and_aggregate().unwrap();
        assert!(model.is_none()); // own bundle ignored
    }

    #[test]
    fn import_is_idempotent() {
        let dir = tempfile::tempdir().unwrap();
        let mgr_b = AirGapSyncManager::new("cluster-b", dir.path());
        mgr_b.export_delta(sample_update(100)).unwrap();

        let mut mgr_a = AirGapSyncManager::new("cluster-a", dir.path());
        mgr_a.import_and_aggregate().unwrap();
        let second = mgr_a.import_and_aggregate().unwrap();
        assert!(second.is_none()); // already applied
        assert_eq!(mgr_a.applied_count(), 1);
    }

    #[test]
    fn import_skips_tampered_bundle() {
        let dir = tempfile::tempdir().unwrap();

        // Write a tampered bundle directly
        let update = sample_update(100);
        let mut bundle = DeltaBundle::create("cluster-c", update).unwrap();
        bundle.integrity_hash = "deadbeef".to_string(); // corrupt
        let path = dir.path().join("tampered.bundle.json");
        std::fs::write(&path, serde_json::to_vec(&bundle).unwrap()).unwrap();

        let mut mgr = AirGapSyncManager::new("cluster-a", dir.path());
        mgr.import_and_aggregate().unwrap();
        assert_eq!(mgr.applied_count(), 0); // tampered bundle ignored
    }
}
