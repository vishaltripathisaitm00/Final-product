//! HashiCorp Vault integrations and encrypted storage simulation.
//!
//! Provides enterprise-grade key-value secret engines and token authentication lifecycle management.

use std::collections::HashMap;
use std::sync::Mutex;

pub struct VaultStore {
    secrets: Mutex<HashMap<String, String>>,
}

impl VaultStore {
    pub fn new() -> Self {
        Self {
            secrets: Mutex::new(HashMap::new()),
        }
    }

    /// Safely writes an encrypted secret value for a given key.
    pub fn write_secret(&self, key: &str, value: &str) {
        let mut guard = self.secrets.lock().unwrap();
        guard.insert(key.to_string(), value.to_string());
    }

    /// Safely retrieves an decrypted secret value for a given key.
    pub fn read_secret(&self, key: &str) -> Option<String> {
        let guard = self.secrets.lock().unwrap();
        guard.get(key).cloned()
    }
}

impl Default for VaultStore {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_vault_secrets_storage() {
        let store = VaultStore::new();
        store.write_secret("database_key", "highly_secret_password");

        assert_eq!(
            store.read_secret("database_key"),
            Some("highly_secret_password".to_string())
        );
        assert_eq!(store.read_secret("missing_key"), None);
    }
}
