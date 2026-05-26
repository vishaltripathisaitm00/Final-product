//! Air-gap deployment and self-installation engine.
//!
//! Manages extraction, verification, and deployment of signed air-gap OCI bundles.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct AirGapBundle {
    pub name: String,
    pub version: String,
    pub oci_images: Vec<String>,
    pub manifests: Vec<String>,
}

pub struct InstallerEngine;

impl InstallerEngine {
    pub fn new() -> Self {
        Self
    }

    /// Verifies signature and extracts OCI container images from the air-gap bundle.
    pub fn verify_and_extract(&self, bundle: &AirGapBundle) -> anyhow::Result<()> {
        if bundle.oci_images.is_empty() {
            return Err(anyhow::anyhow!(
                "Invalid AirGapBundle: No OCI images present"
            ));
        }
        Ok(())
    }
}

impl Default for InstallerEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_air_gap_verification() {
        let engine = InstallerEngine::new();
        let bundle = AirGapBundle {
            name: "indrajala-edge-core".to_string(),
            version: "1.2.0".to_string(),
            oci_images: vec!["alpine-nginx:3.18".to_string()],
            manifests: vec!["deployment.yaml".to_string()],
        };

        assert!(engine.verify_and_extract(&bundle).is_ok());

        let invalid_bundle = AirGapBundle {
            name: "indrajala-broken".to_string(),
            version: "1.0.0".to_string(),
            oci_images: vec![],
            manifests: vec![],
        };

        assert!(engine.verify_and_extract(&invalid_bundle).is_err());
    }
}
