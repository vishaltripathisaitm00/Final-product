// crates/terminal/src/ssh/store.rs — INDRAJĀLA
//! Persistent SSH connection registry.
//!
//! Public records are stored in SQLite (via `indrajala-storage`'s
//! `backend_records` table) so they survive restarts. Secrets are encrypted
//! with AES-256-GCM keyed off the env var `INDRAJALA_BACKUP_KEY` (same key
//! schedule as the backup store) and stored alongside the record blob.
//!
//! Lookups are O(1) on the in-memory cache (DashMap) backed by SQLite for
//! durability.

use std::sync::Arc;

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use chrono::{DateTime, Utc};
use dashmap::DashMap;
use indrajala_core::IndrajalaError;
use indrajala_storage::IndrajalaStorage;
use rand::RngCore;
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

use super::connection::{SshAuthMethod, SshConnection};

const BACKEND_RECORD_TYPE: &str = "ssh_connections";
const KEY_ENV: &str = "INDRAJALA_BACKUP_KEY";

/// Durable, serializable form of an `SshConnection` (secrets are inside the
/// encrypted blob).
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SshConnectionRecord {
    pub id: Uuid,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    pub auth_type: SshAuthType,
    /// Hex-encoded nonce (12 bytes) || ciphertext (AES-256-GCM).
    pub auth_payload_hex: String,
    pub created_at: DateTime<Utc>,
    pub last_used: Option<DateTime<Utc>>,
}

#[derive(Clone, Copy, Debug, Serialize, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "snake_case")]
pub enum SshAuthType {
    Password,
    Key,
    Agent,
}

#[derive(Serialize, Deserialize)]
struct PlainAuth {
    password: Option<String>,
    pem: Option<String>,
    passphrase: Option<String>,
}

/// In-memory + SQLite-backed registry.
pub struct SshConnectionStore {
    storage: Arc<IndrajalaStorage>,
    cache: DashMap<Uuid, SshConnectionRecord>,
}

impl SshConnectionStore {
    pub fn new(storage: Arc<IndrajalaStorage>) -> Self {
        let cache = DashMap::new();
        // Best-effort restore from durable storage.
        if let Ok(sqlite) = storage.sqlite.lock() {
            if let Ok(records) = sqlite.list_backend_records(BACKEND_RECORD_TYPE) {
                for r in records {
                    if let Ok(rec) = serde_json::from_str::<SshConnectionRecord>(&r.payload_json) {
                        cache.insert(rec.id, rec);
                    }
                }
            }
        }
        Self { storage, cache }
    }

    pub fn list(&self) -> Vec<SshConnectionRecord> {
        self.cache.iter().map(|e| e.value().clone()).collect()
    }

    pub fn get(&self, id: Uuid) -> Option<SshConnectionRecord> {
        self.cache.get(&id).map(|e| e.value().clone())
    }

    pub fn upsert(&self, conn: &SshConnection) -> Result<SshConnectionRecord, IndrajalaError> {
        let plain = match &conn.auth_method {
            SshAuthMethod::Password(p) => PlainAuth {
                password: Some(p.expose_secret().clone()),
                pem: None,
                passphrase: None,
            },
            SshAuthMethod::PrivateKey { pem, passphrase } => PlainAuth {
                password: None,
                pem: Some(pem.expose_secret().clone()),
                passphrase: passphrase.as_ref().map(|s| s.expose_secret().clone()),
            },
            SshAuthMethod::AgentForwarding => PlainAuth {
                password: None,
                pem: None,
                passphrase: None,
            },
        };
        let plaintext =
            serde_json::to_vec(&plain).map_err(|e| IndrajalaError::Serialization(e.to_string()))?;
        let cipher_hex = encrypt(&plaintext)?;

        let auth_type = match &conn.auth_method {
            SshAuthMethod::Password(_) => SshAuthType::Password,
            SshAuthMethod::PrivateKey { .. } => SshAuthType::Key,
            SshAuthMethod::AgentForwarding => SshAuthType::Agent,
        };

        let rec = SshConnectionRecord {
            id: conn.id,
            name: conn.name.clone(),
            host: conn.host.clone(),
            port: conn.port,
            username: conn.username.clone(),
            auth_type,
            auth_payload_hex: cipher_hex,
            created_at: conn.created_at,
            last_used: conn.last_used,
        };

        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .put_backend_record(BACKEND_RECORD_TYPE, &rec.id.to_string(), &rec)
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        self.cache.insert(rec.id, rec.clone());
        Ok(rec)
    }

    pub fn delete(&self, id: Uuid) -> Result<(), IndrajalaError> {
        self.cache.remove(&id);
        if let Ok(sqlite) = self.storage.sqlite.lock() {
            sqlite
                .delete_backend_record(BACKEND_RECORD_TYPE, &id.to_string())
                .map_err(|e| IndrajalaError::Storage(e.to_string()))?;
        }
        Ok(())
    }

    /// Hydrate a stored record into a usable `SshConnection` (decrypts secrets).
    pub fn hydrate(&self, id: Uuid) -> Result<SshConnection, IndrajalaError> {
        let rec = self
            .cache
            .get(&id)
            .map(|e| e.value().clone())
            .ok_or_else(|| IndrajalaError::Storage(format!("ssh connection not found: {id}")))?;
        let plaintext = decrypt(&rec.auth_payload_hex)?;
        let plain: PlainAuth = serde_json::from_slice(&plaintext)
            .map_err(|e| IndrajalaError::Serialization(e.to_string()))?;
        let auth = match rec.auth_type {
            SshAuthType::Password => {
                SshAuthMethod::Password(SecretString::new(plain.password.unwrap_or_default()))
            }
            SshAuthType::Key => SshAuthMethod::PrivateKey {
                pem: SecretString::new(plain.pem.unwrap_or_default()),
                passphrase: plain.passphrase.map(SecretString::new),
            },
            SshAuthType::Agent => SshAuthMethod::AgentForwarding,
        };
        Ok(SshConnection {
            id: rec.id,
            name: rec.name,
            host: rec.host,
            port: rec.port,
            username: rec.username,
            auth_method: auth,
            created_at: rec.created_at,
            last_used: rec.last_used,
        })
    }

    pub fn mark_used(&self, id: Uuid) {
        if let Some(mut entry) = self.cache.get_mut(&id) {
            entry.last_used = Some(Utc::now());
            if let Ok(sqlite) = self.storage.sqlite.lock() {
                let _ =
                    sqlite.put_backend_record(BACKEND_RECORD_TYPE, &id.to_string(), entry.value());
            }
        }
    }
}

fn master_key() -> Result<[u8; 32], IndrajalaError> {
    let hex_key = std::env::var(KEY_ENV).unwrap_or_else(|_| {
        // Deterministic dev fallback — DEPLOYMENTS MUST SET THE ENV VAR.
        "0000000000000000000000000000000000000000000000000000000000000000".to_string()
    });
    let raw = hex::decode(&hex_key)
        .map_err(|_| IndrajalaError::Config(format!("{KEY_ENV}: invalid hex")))?;
    if raw.len() != 32 {
        return Err(IndrajalaError::Config(format!(
            "{KEY_ENV}: expected 32 bytes (64 hex chars), got {}",
            raw.len()
        )));
    }
    let mut out = [0u8; 32];
    out.copy_from_slice(&raw);
    Ok(out)
}

fn encrypt(plaintext: &[u8]) -> Result<String, IndrajalaError> {
    let key = master_key()?;
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| IndrajalaError::Config(format!("cipher init: {e}")))?;
    let mut nonce_bytes = [0u8; 12];
    rand::thread_rng().fill_bytes(&mut nonce_bytes);
    let nonce = Nonce::from_slice(&nonce_bytes);
    let ct = cipher
        .encrypt(nonce, plaintext)
        .map_err(|e| IndrajalaError::Storage(format!("encrypt: {e}")))?;
    let mut payload = Vec::with_capacity(12 + ct.len());
    payload.extend_from_slice(&nonce_bytes);
    payload.extend_from_slice(&ct);
    Ok(hex::encode(payload))
}

fn decrypt(hex_payload: &str) -> Result<Vec<u8>, IndrajalaError> {
    let key = master_key()?;
    let bytes = hex::decode(hex_payload)
        .map_err(|e| IndrajalaError::Storage(format!("decrypt hex decode: {e}")))?;
    if bytes.len() < 13 {
        return Err(IndrajalaError::Storage("ciphertext too short".into()));
    }
    let (nonce_bytes, ct) = bytes.split_at(12);
    let cipher = Aes256Gcm::new_from_slice(&key)
        .map_err(|e| IndrajalaError::Config(format!("cipher init: {e}")))?;
    let nonce = Nonce::from_slice(nonce_bytes);
    cipher
        .decrypt(nonce, ct)
        .map_err(|e| IndrajalaError::Storage(format!("decrypt: {e}")))
}

#[cfg(test)]
mod tests {
    use super::*;
    use secrecy::ExposeSecret;

    fn storage() -> Arc<IndrajalaStorage> {
        Arc::new(IndrajalaStorage::new_temp().unwrap())
    }

    #[test]
    fn store_upserts_hydrates_marks_and_deletes_password_connections() {
        let storage = storage();
        let store = SshConnectionStore::new(storage.clone());
        let conn = SshConnection::new(
            "prod".to_string(),
            "prod.example".to_string(),
            22,
            "ubuntu".to_string(),
            SshAuthMethod::Password(SecretString::new("correct-horse".to_string())),
        );

        let record = store.upsert(&conn).unwrap();
        assert_eq!(record.auth_type, SshAuthType::Password);
        assert_eq!(store.list().len(), 1);
        assert_eq!(store.get(conn.id).unwrap().host, "prod.example");
        assert!(!record.auth_payload_hex.contains("correct-horse"));

        let restored_store = SshConnectionStore::new(storage);
        let hydrated = restored_store.hydrate(conn.id).unwrap();
        assert_eq!(hydrated.name, "prod");
        match hydrated.auth_method {
            SshAuthMethod::Password(secret) => {
                assert_eq!(secret.expose_secret(), "correct-horse");
            }
            other => panic!("unexpected auth method: {other:?}"),
        }

        restored_store.mark_used(conn.id);
        assert!(restored_store.get(conn.id).unwrap().last_used.is_some());
        restored_store.delete(conn.id).unwrap();
        assert!(restored_store.get(conn.id).is_none());
        assert!(restored_store.hydrate(conn.id).is_err());
    }

    #[test]
    fn store_roundtrips_key_and_agent_auth_variants() {
        let store = SshConnectionStore::new(storage());
        let key_conn = SshConnection::new(
            "keyed".to_string(),
            "10.0.0.2".to_string(),
            2222,
            "core".to_string(),
            SshAuthMethod::PrivateKey {
                pem: SecretString::new("-----BEGIN KEY-----".to_string()),
                passphrase: Some(SecretString::new("pass".to_string())),
            },
        );
        let agent_conn = SshConnection::new(
            "agent".to_string(),
            "10.0.0.3".to_string(),
            22,
            "core".to_string(),
            SshAuthMethod::AgentForwarding,
        );

        assert_eq!(store.upsert(&key_conn).unwrap().auth_type, SshAuthType::Key);
        assert_eq!(
            store.upsert(&agent_conn).unwrap().auth_type,
            SshAuthType::Agent
        );
        match store.hydrate(key_conn.id).unwrap().auth_method {
            SshAuthMethod::PrivateKey { pem, passphrase } => {
                assert_eq!(pem.expose_secret(), "-----BEGIN KEY-----");
                assert_eq!(passphrase.unwrap().expose_secret(), "pass");
            }
            other => panic!("unexpected auth method: {other:?}"),
        }
        assert!(matches!(
            store.hydrate(agent_conn.id).unwrap().auth_method,
            SshAuthMethod::AgentForwarding
        ));
    }

    #[test]
    fn encryption_rejects_malformed_payloads() {
        assert!(decrypt("not-hex").is_err());
        assert!(decrypt("00").is_err());

        let plaintext = b"{\"password\":\"secret\"}";
        let encrypted = encrypt(plaintext).unwrap();
        assert_ne!(encrypted, hex::encode(plaintext));
        assert_eq!(decrypt(&encrypted).unwrap(), plaintext);
    }
}
