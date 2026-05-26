use anyhow::{bail, Result};
use chrono::{DateTime, Duration, Utc};
use hex;
use jsonwebtoken::{decode, encode, Algorithm, DecodingKey, EncodingKey, Header, Validation};
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{error, info, warn};
use uuid::Uuid;

use crate::keygen::MasterKey;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthChallenge {
    pub challenge_id: Uuid,
    pub nonce: String,
    pub issued_at: DateTime<Utc>,
    pub expires_at: DateTime<Utc>,
}

impl AuthChallenge {
    pub fn new() -> Self {
        let mut nonce_bytes = [0u8; 32];
        OsRng.fill_bytes(&mut nonce_bytes);
        let now = Utc::now();
        Self {
            challenge_id: Uuid::new_v4(),
            nonce: hex::encode(nonce_bytes),
            issued_at: now,
            expires_at: now + Duration::seconds(30),
        }
    }

    pub fn is_expired(&self) -> bool {
        Utc::now() >= self.expires_at
    }
}

impl Default for AuthChallenge {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SessionClaims {
    pub sub: String,
    pub jti: String,
    pub iat: i64,
    pub exp: i64,
    pub iss: String,
}

#[derive(Debug)]
struct AttemptRecord {
    count: u32,
    last_attempt: DateTime<Utc>,
    locked: bool,
}

pub struct AuthManager {
    master_key: Arc<MasterKey>,
    pending_challenges: RwLock<HashMap<String, AuthChallenge>>,
    attempt_records: RwLock<HashMap<String, AttemptRecord>>,
    max_attempts: u32,
    session_ttl: Duration,
    jwt_secret: Vec<u8>,
}

impl AuthManager {
    pub fn new(master_key: Arc<MasterKey>, max_attempts: u32, session_ttl_seconds: u64) -> Self {
        let jwt_secret = blake3::hash(master_key.fingerprint().as_bytes())
            .as_bytes()
            .to_vec();

        Self {
            master_key,
            pending_challenges: RwLock::new(HashMap::new()),
            attempt_records: RwLock::new(HashMap::new()),
            max_attempts,
            session_ttl: Duration::seconds(session_ttl_seconds as i64),
            jwt_secret,
        }
    }

    pub async fn issue_challenge(&self) -> AuthChallenge {
        let challenge = AuthChallenge::new();
        let mut pending = self.pending_challenges.write().await;
        pending.insert(challenge.challenge_id.to_string(), challenge.clone());
        pending.retain(|_, c| !c.is_expired());
        info!(challenge_id = %challenge.challenge_id, "Auth challenge issued");
        challenge
    }

    pub async fn verify_challenge(
        &self,
        challenge_id: &str,
        signature_hex: &str,
        client_ip: Option<&str>,
    ) -> Result<String> {
        let ip = client_ip.unwrap_or("unknown");

        {
            let records = self.attempt_records.read().await;
            if let Some(rec) = records.get(ip) {
                if rec.locked {
                    error!(ip = ip, "Authentication permanently locked");
                    bail!("Account permanently locked after {} failed attempts. Contact administrator.", self.max_attempts);
                }
            }
        }

        let challenge = {
            let pending = self.pending_challenges.read().await;
            pending.get(challenge_id).cloned()
        };

        let challenge = match challenge {
            None => {
                self.record_failure(ip).await;
                bail!("Challenge not found or expired");
            }
            Some(c) if c.is_expired() => {
                self.record_failure(ip).await;
                bail!("Challenge expired");
            }
            Some(c) => c,
        };

        let sig_bytes =
            hex::decode(signature_hex).map_err(|_| anyhow::anyhow!("Invalid signature hex"))?;

        match self
            .master_key
            .verify(challenge.nonce.as_bytes(), &sig_bytes)
        {
            Ok(_) => {
                self.pending_challenges.write().await.remove(challenge_id);
                self.attempt_records.write().await.remove(ip);
                let token = self.issue_jwt(self.master_key.fingerprint())?;
                info!(ip = ip, "Authentication successful");
                Ok(token)
            }
            Err(_) => {
                self.record_failure(ip).await;
                bail!("Invalid signature");
            }
        }
    }

    async fn record_failure(&self, ip: &str) {
        let mut records = self.attempt_records.write().await;
        let rec = records.entry(ip.to_string()).or_insert(AttemptRecord {
            count: 0,
            last_attempt: Utc::now(),
            locked: false,
        });
        rec.count += 1;
        rec.last_attempt = Utc::now();
        if rec.count >= self.max_attempts {
            rec.locked = true;
            error!(
                ip = ip,
                attempts = rec.count,
                "Authentication PERMANENTLY LOCKED after max failed attempts"
            );
        } else {
            warn!(
                ip = ip,
                attempts = rec.count,
                remaining = self.max_attempts - rec.count,
                "Auth failure"
            );
        }
    }

    fn issue_jwt(&self, subject: &str) -> Result<String> {
        let now = Utc::now();
        let claims = SessionClaims {
            sub: subject.to_string(),
            jti: Uuid::new_v4().to_string(),
            iat: now.timestamp(),
            exp: (now + self.session_ttl).timestamp(),
            iss: "indrajala".to_string(),
        };
        let key = EncodingKey::from_secret(&self.jwt_secret);
        encode(&Header::new(Algorithm::HS256), &claims, &key)
            .map_err(|e| anyhow::anyhow!("JWT encoding failed: {e}"))
    }

    pub fn validate_jwt(&self, token: &str) -> Result<SessionClaims> {
        let key = DecodingKey::from_secret(&self.jwt_secret);
        let mut validation = Validation::new(Algorithm::HS256);
        validation.set_issuer(&["indrajala"]);
        decode::<SessionClaims>(token, &key, &validation)
            .map(|td| td.claims)
            .map_err(|e| anyhow::anyhow!("JWT validation failed: {e}"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manager(max_attempts: u32) -> AuthManager {
        AuthManager::new(Arc::new(MasterKey::generate(1).unwrap()), max_attempts, 60)
    }

    #[tokio::test]
    async fn challenge_signature_issues_and_validates_jwt() {
        let manager = manager(3);
        let challenge = manager.issue_challenge().await;
        assert_eq!(challenge.nonce.len(), 64);
        assert!(!challenge.is_expired());

        let signature = manager.master_key.sign(challenge.nonce.as_bytes());
        let token = manager
            .verify_challenge(
                &challenge.challenge_id.to_string(),
                &hex::encode(signature),
                Some("127.0.0.1"),
            )
            .await
            .unwrap();
        let claims = manager.validate_jwt(&token).unwrap();
        assert_eq!(claims.sub, manager.master_key.fingerprint());
        assert_eq!(claims.iss, "indrajala");

        let replay = manager
            .verify_challenge(&challenge.challenge_id.to_string(), "00", Some("127.0.0.1"))
            .await;
        assert!(replay.is_err());
    }

    #[tokio::test]
    async fn failed_attempts_lock_client_ip_and_invalid_jwt_is_rejected() {
        let manager = manager(2);
        let challenge = manager.issue_challenge().await;
        let challenge_id = challenge.challenge_id.to_string();

        let first = manager
            .verify_challenge(&challenge_id, "not-hex", Some("10.0.0.5"))
            .await;
        assert!(first
            .unwrap_err()
            .to_string()
            .contains("Invalid signature hex"));

        let second = manager
            .verify_challenge(&challenge_id, "00", Some("10.0.0.5"))
            .await;
        assert!(second
            .unwrap_err()
            .to_string()
            .contains("Invalid signature"));

        let locked = manager
            .verify_challenge(&challenge_id, "00", Some("10.0.0.5"))
            .await;
        assert!(locked
            .unwrap_err()
            .to_string()
            .contains("Invalid signature"));
        let locked_after_threshold = manager
            .verify_challenge(&challenge_id, "00", Some("10.0.0.5"))
            .await;
        assert!(locked_after_threshold
            .unwrap_err()
            .to_string()
            .contains("permanently locked"));
        assert!(manager.validate_jwt("not-a-token").is_err());
    }

    #[tokio::test]
    async fn expired_challenge_records_failure() {
        let manager = manager(3);
        let mut challenge = manager.issue_challenge().await;
        challenge.expires_at = Utc::now() - Duration::seconds(1);
        manager
            .pending_challenges
            .write()
            .await
            .insert(challenge.challenge_id.to_string(), challenge.clone());

        let error = manager
            .verify_challenge(&challenge.challenge_id.to_string(), "00", Some("10.0.0.6"))
            .await
            .unwrap_err()
            .to_string();
        assert!(error.contains("Challenge expired"));
    }
}
