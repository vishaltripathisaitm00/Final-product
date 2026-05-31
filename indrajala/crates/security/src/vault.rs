//! HashiCorp Vault external secret integration (KV v2) + local in-memory fallback.
//!
//! [`VaultClient`] reads `VAULT_ADDR` and `VAULT_TOKEN` from the environment.
//! When those env vars are not set the client operates in *offline mode*: reads
//! and writes are served from an in-memory map so tests and local dev work
//! without a running Vault instance.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Mutex;
use tracing::{debug, warn};

// ── Public types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VaultSecret {
    pub key: String,
    pub value: String,
    /// Vault metadata version (None in offline mode).
    pub version: Option<u32>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum VaultMode {
    /// Connected to a live Vault server.
    Live { addr: String },
    /// No Vault configured — using in-process memory.
    Offline,
}

// ── Vault HTTP client ─────────────────────────────────────────────────────────

pub struct VaultClient {
    mode: VaultMode,
    token: Option<String>,
    mount: String,
    http: reqwest::Client,
    offline_store: Mutex<HashMap<String, String>>,
}

impl VaultClient {
    /// Build a client from environment variables.
    ///
    /// * `VAULT_ADDR`  — e.g. `https://vault.example.com:8200`
    /// * `VAULT_TOKEN` — token with KV v2 read/write policy
    ///
    /// If either var is absent the client falls back to offline mode.
    pub fn from_env() -> Self {
        Self::from_env_with_mount("secret")
    }

    pub fn from_env_with_mount(mount: &str) -> Self {
        let addr = std::env::var("VAULT_ADDR").unwrap_or_default();
        let token = std::env::var("VAULT_TOKEN").unwrap_or_default();
        if addr.is_empty() || token.is_empty() {
            warn!("VAULT_ADDR/VAULT_TOKEN unset — Vault client in offline mode");
            return Self {
                mode: VaultMode::Offline,
                token: None,
                mount: mount.to_string(),
                http: reqwest::Client::new(),
                offline_store: Mutex::new(HashMap::new()),
            };
        }
        debug!(addr = %addr, "Vault client initialised (live mode)");
        Self {
            mode: VaultMode::Live { addr },
            token: Some(token),
            mount: mount.to_string(),
            http: reqwest::Client::new(),
            offline_store: Mutex::new(HashMap::new()),
        }
    }

    pub fn mode(&self) -> &VaultMode {
        &self.mode
    }

    /// Read a secret from KV v2 at `<mount>/data/<path>/<key>`.
    pub async fn get_secret(&self, path: &str, key: &str) -> Option<VaultSecret> {
        match &self.mode {
            VaultMode::Offline => {
                let guard = self.offline_store.lock().unwrap();
                guard.get(key).map(|v| VaultSecret {
                    key: key.to_string(),
                    value: v.clone(),
                    version: None,
                })
            }
            VaultMode::Live { addr } => {
                let url = format!("{addr}/v1/{}/{}/data/{path}", self.mount, "");
                let token = self.token.as_deref().unwrap_or("");
                let resp = self
                    .http
                    .get(&url)
                    .header("X-Vault-Token", token)
                    .send()
                    .await;
                match resp {
                    Ok(r) if r.status().is_success() => {
                        r.json::<serde_json::Value>()
                            .await
                            .ok()
                            .and_then(|body| {
                                let version = body["data"]["metadata"]["version"]
                                    .as_u64()
                                    .map(|v| v as u32);
                                body["data"]["data"][key]
                                    .as_str()
                                    .map(|v| VaultSecret {
                                        key: key.to_string(),
                                        value: v.to_string(),
                                        version,
                                    })
                            })
                    }
                    Ok(r) => {
                        warn!(status = %r.status(), "Vault GET returned non-success");
                        None
                    }
                    Err(e) => {
                        warn!(error = %e, "Vault GET request failed");
                        None
                    }
                }
            }
        }
    }

    /// Write a secret to KV v2 at `<mount>/data/<path>`.
    pub async fn put_secret(&self, path: &str, key: &str, value: &str) -> bool {
        match &self.mode {
            VaultMode::Offline => {
                let mut guard = self.offline_store.lock().unwrap();
                guard.insert(key.to_string(), value.to_string());
                true
            }
            VaultMode::Live { addr } => {
                let url = format!("{addr}/v1/{}/{}/data/{path}", self.mount, "");
                let token = self.token.as_deref().unwrap_or("");
                let body = serde_json::json!({ "data": { key: value } });
                let resp = self
                    .http
                    .post(&url)
                    .header("X-Vault-Token", token)
                    .json(&body)
                    .send()
                    .await;
                match resp {
                    Ok(r) if r.status().is_success() => true,
                    Ok(r) => {
                        warn!(status = %r.status(), "Vault PUT returned non-success");
                        false
                    }
                    Err(e) => {
                        warn!(error = %e, "Vault PUT request failed");
                        false
                    }
                }
            }
        }
    }
}

// ── Legacy in-memory VaultStore (kept for backward compat) ────────────────────

pub struct VaultStore {
    secrets: Mutex<HashMap<String, String>>,
}

impl VaultStore {
    pub fn new() -> Self {
        Self {
            secrets: Mutex::new(HashMap::new()),
        }
    }

    pub fn write_secret(&self, key: &str, value: &str) {
        let mut guard = self.secrets.lock().unwrap();
        guard.insert(key.to_string(), value.to_string());
    }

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

    #[test]
    fn vault_client_defaults_to_offline_without_env() {
        // Safe: env vars won't be set in test env
        unsafe {
            std::env::remove_var("VAULT_ADDR");
            std::env::remove_var("VAULT_TOKEN");
        }
        let client = VaultClient::from_env();
        assert_eq!(client.mode(), &VaultMode::Offline);
    }

    #[tokio::test]
    async fn vault_client_offline_put_then_get() {
        unsafe {
            std::env::remove_var("VAULT_ADDR");
            std::env::remove_var("VAULT_TOKEN");
        }
        let client = VaultClient::from_env();
        assert!(client.put_secret("app/db", "password", "s3cr3t").await);
        let secret = client.get_secret("app/db", "password").await.unwrap();
        assert_eq!(secret.value, "s3cr3t");
        assert_eq!(secret.version, None);
    }

    #[tokio::test]
    async fn vault_client_offline_get_missing_returns_none() {
        unsafe {
            std::env::remove_var("VAULT_ADDR");
            std::env::remove_var("VAULT_TOKEN");
        }
        let client = VaultClient::from_env();
        assert!(client.get_secret("app/db", "nonexistent").await.is_none());
    }

    #[test]
    fn vault_secret_serde_roundtrip() {
        let s = VaultSecret {
            key: "api_key".to_string(),
            value: "tok_live_xyz".to_string(),
            version: Some(3),
        };
        let json = serde_json::to_string(&s).unwrap();
        let back: VaultSecret = serde_json::from_str(&json).unwrap();
        assert_eq!(back, s);
    }

    #[test]
    fn vault_client_live_mode_requires_both_vars() {
        unsafe {
            std::env::set_var("VAULT_ADDR", "http://127.0.0.1:8200");
            std::env::set_var("VAULT_TOKEN", "root");
        }
        let client = VaultClient::from_env();
        assert!(matches!(client.mode(), VaultMode::Live { .. }));
        unsafe {
            std::env::remove_var("VAULT_ADDR");
            std::env::remove_var("VAULT_TOKEN");
        }
    }
}
