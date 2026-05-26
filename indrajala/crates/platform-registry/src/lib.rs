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
}
