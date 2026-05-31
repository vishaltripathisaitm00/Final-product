//! WASM Platform Registry and adapter sandbox engine.
//!
//! Provides dynamic registry capabilities for loading and executing sandboxed WASM plugins.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WasmManifest {
    pub name: String,
    pub version: String,
    pub capabilities: Vec<String>,
}

pub struct PlatformRegistry {
    plugins: HashMap<String, (WasmManifest, Vec<u8>)>,
}

impl PlatformRegistry {
    pub fn new() -> Self {
        Self {
            plugins: HashMap::new(),
        }
    }

    /// Registers a new WASM-backed platform adapter.
    pub fn register_plugin(&mut self, manifest: WasmManifest, bytecode: Vec<u8>) {
        self.plugins
            .insert(manifest.name.clone(), (manifest, bytecode));
    }

    /// Retrieves manifest and bytecode of a registered plugin.
    pub fn get_plugin(&self, name: &str) -> Option<&(WasmManifest, Vec<u8>)> {
        self.plugins.get(name)
    }

    /// Manifests of every registered plugin.
    pub fn list_plugins(&self) -> Vec<WasmManifest> {
        self.plugins
            .values()
            .map(|(manifest, _)| manifest.clone())
            .collect()
    }

    /// Unregister a plugin; returns true if it was present.
    pub fn remove_plugin(&mut self, name: &str) -> bool {
        self.plugins.remove(name).is_some()
    }

    /// Names of plugins advertising `capability`.
    pub fn plugins_with_capability(&self, capability: &str) -> Vec<String> {
        self.plugins
            .values()
            .filter(|(manifest, _)| manifest.capabilities.iter().any(|c| c == capability))
            .map(|(manifest, _)| manifest.name.clone())
            .collect()
    }
}

impl Default for PlatformRegistry {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_wasm_adapter_registration() {
        let mut registry = PlatformRegistry::new();
        let manifest = WasmManifest {
            name: "eks-custom-adapter".to_string(),
            version: "1.0.0".to_string(),
            capabilities: vec!["provision_ingress".to_string()],
        };

        registry.register_plugin(manifest.clone(), vec![0x00, 0x61, 0x73, 0x6d]);

        let plugin = registry.get_plugin("eks-custom-adapter");
        assert!(plugin.is_some());
        assert_eq!(plugin.unwrap().0, manifest);
    }

    fn sample_manifest(name: &str, caps: &[&str]) -> WasmManifest {
        WasmManifest {
            name: name.to_string(),
            version: "1.0.0".to_string(),
            capabilities: caps.iter().map(|s| s.to_string()).collect(),
        }
    }

    #[test]
    fn remove_plugin_returns_true_when_present() {
        let mut reg = PlatformRegistry::new();
        reg.register_plugin(sample_manifest("foo", &[]), vec![]);
        assert!(reg.remove_plugin("foo"));
        assert!(reg.get_plugin("foo").is_none());
    }

    #[test]
    fn remove_plugin_returns_false_when_absent() {
        let mut reg = PlatformRegistry::new();
        assert!(!reg.remove_plugin("ghost"));
    }

    #[test]
    fn list_plugins_empty_on_fresh_registry() {
        assert!(PlatformRegistry::new().list_plugins().is_empty());
    }

    #[test]
    fn plugins_with_capability_filters_correctly() {
        let mut reg = PlatformRegistry::new();
        reg.register_plugin(sample_manifest("a", &["provision_ingress", "scale"]), vec![]);
        reg.register_plugin(sample_manifest("b", &["scale"]), vec![]);
        reg.register_plugin(sample_manifest("c", &["autoscale"]), vec![]);
        let ingress = reg.plugins_with_capability("provision_ingress");
        assert_eq!(ingress, vec!["a"]);
        let mut scale = reg.plugins_with_capability("scale");
        scale.sort();
        assert_eq!(scale, vec!["a", "b"]);
    }

    #[test]
    fn duplicate_registration_overwrites_previous() {
        let mut reg = PlatformRegistry::new();
        reg.register_plugin(sample_manifest("dup", &["old"]), vec![0x01]);
        reg.register_plugin(sample_manifest("dup", &["new"]), vec![0x02]);
        assert_eq!(reg.list_plugins().len(), 1);
        let plugin = reg.get_plugin("dup").unwrap();
        assert_eq!(plugin.0.capabilities, vec!["new"]);
    }

    #[test]
    fn manifest_is_serde_roundtrippable() {
        let m = sample_manifest("k8s-adapter", &["exec", "logs"]);
        let json = serde_json::to_string(&m).unwrap();
        let back: WasmManifest = serde_json::from_str(&json).unwrap();
        assert_eq!(m, back);
    }
}
