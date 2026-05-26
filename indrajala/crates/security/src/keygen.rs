use aes_gcm::aead::Aead;
use aes_gcm::{Aes256Gcm, Key, KeyInit, Nonce};
use anyhow::{bail, Context, Result};
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use blake3;
use chrono::{DateTime, Duration, Utc};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::path::Path;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MasterKeyMeta {
    pub key_id: String,
    pub created_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
    pub owner_fingerprint: String,
    pub version: u32,
}

impl MasterKeyMeta {
    pub fn is_expired(&self) -> bool {
        Utc::now() >= self.expires_at
    }

    pub fn days_remaining(&self) -> i64 {
        (self.expires_at - Utc::now()).num_days()
    }
}

#[derive(Debug, Serialize, Deserialize)]
struct EncryptedKeyFile {
    meta: MasterKeyMeta,
    encrypted_sk: String,
    nonce: String,
    verifying_key: String,
}

pub struct MasterKey {
    pub meta: MasterKeyMeta,
    signing_key: SigningKey,
    pub verifying_key: VerifyingKey,
}

impl MasterKey {
    pub fn generate(validity_days: u32) -> Result<Self> {
        let signing_key = SigningKey::generate(&mut OsRng);
        let verifying_key = signing_key.verifying_key();

        let vk_bytes = verifying_key.as_bytes();
        let fingerprint = blake3::hash(vk_bytes).to_hex().to_string();

        let now = Utc::now();
        let meta = MasterKeyMeta {
            key_id: uuid::Uuid::new_v4().to_string(),
            created_at: now,
            expires_at: now + Duration::days(validity_days as i64),
            owner_fingerprint: fingerprint,
            version: 1,
        };

        info!(
            key_id = %meta.key_id,
            expires_at = %meta.expires_at,
            "Master key generated"
        );

        Ok(Self {
            meta,
            signing_key,
            verifying_key,
        })
    }

    fn derive_aes_key(passphrase: &[u8]) -> [u8; 32] {
        blake3::derive_key("indrajala::master_key::v1", passphrase)
    }

    pub fn save(&self, path: &Path, passphrase: &[u8]) -> Result<()> {
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }

        let aes_key_bytes = Self::derive_aes_key(passphrase);
        let key = Key::<Aes256Gcm>::from_slice(&aes_key_bytes);
        let cipher = Aes256Gcm::new(key);

        let mut nonce_bytes = [0u8; 12];
        OsRng.fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);

        let sk_bytes = self.signing_key.to_bytes();
        let encrypted = cipher
            .encrypt(nonce, sk_bytes.as_ref())
            .map_err(|e| anyhow::anyhow!("AES encryption failed: {e}"))?;

        let file = EncryptedKeyFile {
            meta: self.meta.clone(),
            encrypted_sk: B64.encode(encrypted),
            nonce: B64.encode(nonce_bytes),
            verifying_key: B64.encode(self.verifying_key.as_bytes()),
        };

        let json = serde_json::to_string_pretty(&file)?;
        std::fs::write(path, json)?;

        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o600))?;
        }

        info!("Master key saved to {}", path.display());
        Ok(())
    }

    pub fn load(path: &Path, passphrase: &[u8]) -> Result<Self> {
        let json = std::fs::read_to_string(path)
            .with_context(|| format!("Failed to read key file: {}", path.display()))?;

        let file: EncryptedKeyFile =
            serde_json::from_str(&json).context("Failed to parse key file JSON")?;

        if file.meta.is_expired() {
            let days = (Utc::now() - file.meta.expires_at).num_days();
            bail!(
                "Master key expired {} days ago at {}",
                days,
                file.meta.expires_at
            );
        }

        let aes_key_bytes = Self::derive_aes_key(passphrase);
        let key = Key::<Aes256Gcm>::from_slice(&aes_key_bytes);
        let cipher = Aes256Gcm::new(key);

        let nonce_bytes = B64.decode(&file.nonce)?;
        let nonce = Nonce::from_slice(&nonce_bytes);
        let encrypted = B64.decode(&file.encrypted_sk)?;

        let sk_bytes = cipher.decrypt(nonce, encrypted.as_ref()).map_err(|_| {
            anyhow::anyhow!("Master key decryption failed – wrong passphrase or tampered file")
        })?;

        let sk_array: [u8; 32] = sk_bytes
            .try_into()
            .map_err(|_| anyhow::anyhow!("Invalid signing key length"))?;
        let signing_key = SigningKey::from_bytes(&sk_array);
        let verifying_key = signing_key.verifying_key();

        let days = file.meta.days_remaining();
        if days <= 30 {
            warn!("Master key expires in {} days!", days);
        }

        info!(key_id = %file.meta.key_id, days_remaining = days, "Master key loaded");
        Ok(Self {
            meta: file.meta,
            signing_key,
            verifying_key,
        })
    }

    pub fn sign(&self, data: &[u8]) -> Vec<u8> {
        self.signing_key.sign(data).to_bytes().to_vec()
    }

    pub fn verify(&self, data: &[u8], signature_bytes: &[u8]) -> Result<()> {
        let sig_array: [u8; 64] = signature_bytes
            .try_into()
            .map_err(|_| anyhow::anyhow!("Invalid signature length"))?;
        let sig = Signature::from_bytes(&sig_array);
        self.verifying_key
            .verify(data, &sig)
            .map_err(|_| anyhow::anyhow!("Signature verification failed"))
    }

    pub fn fingerprint(&self) -> &str {
        &self.meta.owner_fingerprint
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn master_key_signs_verifies_and_roundtrips_encrypted_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("master-key.json");
        let key = MasterKey::generate(30).unwrap();
        let fingerprint = key.fingerprint().to_string();

        let signature = key.sign(b"approval envelope");
        key.verify(b"approval envelope", &signature).unwrap();
        assert!(key.verify(b"tampered envelope", &signature).is_err());
        assert!(key.verify(b"approval envelope", &[1, 2, 3]).is_err());

        key.save(&path, b"correct horse").unwrap();
        assert!(path.exists());
        let loaded = MasterKey::load(&path, b"correct horse").unwrap();
        assert_eq!(loaded.fingerprint(), fingerprint);
        loaded.verify(b"approval envelope", &signature).unwrap();
        assert!(MasterKey::load(&path, b"wrong passphrase").is_err());
    }

    #[test]
    fn expired_key_file_is_rejected() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("expired.json");
        let key = MasterKey::generate(1).unwrap();
        key.save(&path, b"pw").unwrap();

        let mut file: EncryptedKeyFile =
            serde_json::from_str(&std::fs::read_to_string(&path).unwrap()).unwrap();
        file.meta.expires_at = Utc::now() - Duration::days(2);
        std::fs::write(&path, serde_json::to_string_pretty(&file).unwrap()).unwrap();

        let error = match MasterKey::load(&path, b"pw") {
            Ok(_) => panic!("expired key should not load"),
            Err(error) => error.to_string(),
        };
        assert!(error.contains("Master key expired"));
    }
}
