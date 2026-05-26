use async_trait::async_trait;
use dashmap::DashMap;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PluginRuntime {
    NativeLibrary,
    WebAssembly,
    Subprocess,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum PluginTrustState {
    Unverified,
    SignatureVerified,
    Sandboxed,
    Disabled,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginManifest {
    pub name: String,
    pub version: String,
    pub runtime: PluginRuntime,
    pub supported_platform_types: Vec<String>,
    pub entrypoint: String,
    pub checksum_sha256: String,
    pub signature_ed25519: Option<String>,
    pub config_schema: Value,
    pub trust_state: PluginTrustState,
    pub max_restarts_per_5m: u8,
}

impl PluginManifest {
    pub fn is_loadable(&self) -> bool {
        matches!(
            self.trust_state,
            PluginTrustState::SignatureVerified | PluginTrustState::Sandboxed
        ) && !self.entrypoint.trim().is_empty()
            && !self.checksum_sha256.trim().is_empty()
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PluginHealth {
    pub healthy: bool,
    pub message: String,
    pub restart_count_5m: u8,
}

#[async_trait]
pub trait PlatformPlugin: Send + Sync {
    fn manifest(&self) -> &PluginManifest;
    async fn test_connection(&self, config: &Value) -> anyhow::Result<PluginHealth>;
    async fn get_health(&self, config: &Value) -> anyhow::Result<PluginHealth>;
    async fn get_metrics(&self, config: &Value) -> anyhow::Result<Vec<Value>>;
}

#[derive(Default, Clone)]
pub struct PluginRegistry {
    manifests: Arc<DashMap<String, PluginManifest>>,
}

impl PluginRegistry {
    pub fn register_manifest(&self, manifest: PluginManifest) -> anyhow::Result<()> {
        if manifest.name.trim().is_empty() {
            anyhow::bail!("plugin name cannot be empty");
        }
        if manifest.version.trim().is_empty() {
            anyhow::bail!("plugin version cannot be empty");
        }
        let key = Self::key(&manifest.name, &manifest.version);
        self.manifests.insert(key, manifest);
        Ok(())
    }

    pub fn get(&self, name: &str, version: &str) -> Option<PluginManifest> {
        self.manifests
            .get(&Self::key(name, version))
            .map(|entry| entry.value().clone())
    }

    pub fn list_loadable(&self) -> Vec<PluginManifest> {
        self.manifests
            .iter()
            .filter(|entry| entry.value().is_loadable())
            .map(|entry| entry.value().clone())
            .collect()
    }

    pub fn disable(&self, name: &str, version: &str) -> bool {
        let key = Self::key(name, version);
        if let Some(mut entry) = self.manifests.get_mut(&key) {
            entry.trust_state = PluginTrustState::Disabled;
            true
        } else {
            false
        }
    }

    fn key(name: &str, version: &str) -> String {
        format!("{}@{}", name.trim(), version.trim())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_lists_only_verified_loadable_plugins() {
        let registry = PluginRegistry::default();
        registry
            .register_manifest(PluginManifest {
                name: "rest-adapter".to_string(),
                version: "1.0.0".to_string(),
                runtime: PluginRuntime::Subprocess,
                supported_platform_types: vec!["kubernetes".to_string()],
                entrypoint: "/plugins/rest-adapter".to_string(),
                checksum_sha256: "abc123".to_string(),
                signature_ed25519: Some("sig".to_string()),
                config_schema: serde_json::json!({}),
                trust_state: PluginTrustState::SignatureVerified,
                max_restarts_per_5m: 3,
            })
            .unwrap();

        assert_eq!(registry.list_loadable().len(), 1);
        assert!(registry.disable("rest-adapter", "1.0.0"));
        assert!(registry.list_loadable().is_empty());
    }
}
