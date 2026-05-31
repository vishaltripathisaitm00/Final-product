use base64::{engine::general_purpose::STANDARD, Engine};
use pqcrypto_dilithium::dilithium3;
use pqcrypto_kyber::kyber768;
use pqcrypto_traits::kem::{
    Ciphertext as KemCiphertext, PublicKey as KemPublicKey, SecretKey as KemSecretKey,
    SharedSecret as KemSharedSecret,
};
use pqcrypto_traits::sign::{
    DetachedSignature as SignDetachedSignature, PublicKey as SignPublicKey,
    SecretKey as SignSecretKey,
};
use serde::{Deserialize, Serialize};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum PostQuantumCryptoError {
    #[error("invalid base64 payload")]
    InvalidBase64(#[from] base64::DecodeError),
    #[error("invalid kyber public key")]
    InvalidKyberPublicKey,
    #[error("invalid kyber secret key")]
    InvalidKyberSecretKey,
    #[error("invalid kyber ciphertext")]
    InvalidKyberCiphertext,
    #[error("invalid dilithium public key")]
    InvalidDilithiumPublicKey,
    #[error("invalid dilithium secret key")]
    InvalidDilithiumSecretKey,
    #[error("invalid dilithium signature")]
    InvalidDilithiumSignature,
    #[error("dilithium signature verification failed")]
    SignatureRejected,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KyberKeyPair {
    pub algorithm: String,
    pub public_key: String,
    pub secret_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KyberEncapsulation {
    pub algorithm: String,
    pub ciphertext: String,
    pub shared_secret: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DilithiumKeyPair {
    pub algorithm: String,
    pub public_key: String,
    pub secret_key: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DilithiumSignature {
    pub algorithm: String,
    pub signature: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HybridKeyMaterial {
    pub classical_public: String,
    pub post_quantum_public: String,
    pub signing_public: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HybridEnvelope {
    pub key_id: String,
    pub kem: String,
    pub ciphertext: String,
    pub shared_secret_fingerprint: String,
    pub signature: Option<DilithiumSignature>,
}

pub fn generate_kyber768_keypair() -> KyberKeyPair {
    let (public_key, secret_key) = kyber768::keypair();
    KyberKeyPair {
        algorithm: "CRYSTALS-Kyber-768".to_string(),
        public_key: STANDARD.encode(public_key.as_bytes()),
        secret_key: STANDARD.encode(secret_key.as_bytes()),
    }
}

pub fn kyber768_encapsulate(
    public_key_b64: &str,
) -> Result<KyberEncapsulation, PostQuantumCryptoError> {
    let public_key_bytes = STANDARD.decode(public_key_b64)?;
    let public_key = kyber768::PublicKey::from_bytes(&public_key_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidKyberPublicKey)?;
    let (shared_secret, ciphertext) = kyber768::encapsulate(&public_key);
    Ok(KyberEncapsulation {
        algorithm: "CRYSTALS-Kyber-768".to_string(),
        ciphertext: STANDARD.encode(ciphertext.as_bytes()),
        shared_secret: STANDARD.encode(shared_secret.as_bytes()),
    })
}

pub fn kyber768_decapsulate(
    ciphertext_b64: &str,
    secret_key_b64: &str,
) -> Result<String, PostQuantumCryptoError> {
    let ciphertext_bytes = STANDARD.decode(ciphertext_b64)?;
    let secret_key_bytes = STANDARD.decode(secret_key_b64)?;
    let ciphertext = kyber768::Ciphertext::from_bytes(&ciphertext_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidKyberCiphertext)?;
    let secret_key = kyber768::SecretKey::from_bytes(&secret_key_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidKyberSecretKey)?;
    let shared_secret = kyber768::decapsulate(&ciphertext, &secret_key);
    Ok(STANDARD.encode(shared_secret.as_bytes()))
}

pub fn generate_dilithium3_keypair() -> DilithiumKeyPair {
    let (public_key, secret_key) = dilithium3::keypair();
    DilithiumKeyPair {
        algorithm: "CRYSTALS-Dilithium-3".to_string(),
        public_key: STANDARD.encode(public_key.as_bytes()),
        secret_key: STANDARD.encode(secret_key.as_bytes()),
    }
}

pub fn dilithium3_sign(
    message: &[u8],
    secret_key_b64: &str,
) -> Result<DilithiumSignature, PostQuantumCryptoError> {
    let secret_key_bytes = STANDARD.decode(secret_key_b64)?;
    let secret_key = dilithium3::SecretKey::from_bytes(&secret_key_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidDilithiumSecretKey)?;
    let signature = dilithium3::detached_sign(message, &secret_key);
    Ok(DilithiumSignature {
        algorithm: "CRYSTALS-Dilithium-3".to_string(),
        signature: STANDARD.encode(signature.as_bytes()),
    })
}

pub fn dilithium3_verify(
    message: &[u8],
    signature_b64: &str,
    public_key_b64: &str,
) -> Result<(), PostQuantumCryptoError> {
    let signature_bytes = STANDARD.decode(signature_b64)?;
    let public_key_bytes = STANDARD.decode(public_key_b64)?;
    let signature = dilithium3::DetachedSignature::from_bytes(&signature_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidDilithiumSignature)?;
    let public_key = dilithium3::PublicKey::from_bytes(&public_key_bytes)
        .map_err(|_| PostQuantumCryptoError::InvalidDilithiumPublicKey)?;
    dilithium3::verify_detached_signature(&signature, message, &public_key)
        .map_err(|_| PostQuantumCryptoError::SignatureRejected)
}

impl HybridKeyMaterial {
    pub fn generate() -> Self {
        let kem = generate_kyber768_keypair();
        let sign = generate_dilithium3_keypair();
        Self {
            classical_public: blake3::hash(kem.public_key.as_bytes()).to_hex().to_string(),
            post_quantum_public: kem.public_key,
            signing_public: sign.public_key,
        }
    }
}

impl HybridEnvelope {
    pub fn seal(
        key_id: impl Into<String>,
        material: &HybridKeyMaterial,
        signing_secret_b64: Option<&str>,
    ) -> Result<(Self, String), PostQuantumCryptoError> {
        let encapsulation = kyber768_encapsulate(&material.post_quantum_public)?;
        let fingerprint = blake3::hash(encapsulation.shared_secret.as_bytes())
            .to_hex()
            .to_string();
        let signature = match signing_secret_b64 {
            Some(secret) => Some(dilithium3_sign(
                encapsulation.ciphertext.as_bytes(),
                secret,
            )?),
            None => None,
        };
        Ok((
            Self {
                key_id: key_id.into(),
                kem: "CRYSTALS-Kyber-768+CRYSTALS-Dilithium-3".to_string(),
                ciphertext: encapsulation.ciphertext,
                shared_secret_fingerprint: fingerprint,
                signature,
            },
            encapsulation.shared_secret,
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn kyber_round_trip_matches_shared_secret() {
        let pair = generate_kyber768_keypair();
        let encapsulated = kyber768_encapsulate(&pair.public_key).unwrap();
        let decapsulated =
            kyber768_decapsulate(&encapsulated.ciphertext, &pair.secret_key).unwrap();
        assert_eq!(encapsulated.shared_secret, decapsulated);
    }

    #[test]
    fn kyber_keypair_has_expected_algorithm() {
        let pair = generate_kyber768_keypair();
        assert_eq!(pair.algorithm, "CRYSTALS-Kyber-768");
        assert!(!pair.public_key.is_empty());
        assert!(!pair.secret_key.is_empty());
    }

    #[test]
    fn kyber_encapsulation_has_expected_algorithm() {
        let pair = generate_kyber768_keypair();
        let enc = kyber768_encapsulate(&pair.public_key).unwrap();
        assert_eq!(enc.algorithm, "CRYSTALS-Kyber-768");
        assert!(!enc.ciphertext.is_empty());
        assert!(!enc.shared_secret.is_empty());
    }

    #[test]
    fn kyber_encapsulate_invalid_base64_returns_error() {
        let result = kyber768_encapsulate("!!!not-valid-base64!!!");
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidBase64(_))
        ));
    }

    #[test]
    fn kyber_encapsulate_invalid_key_bytes_returns_error() {
        // Valid base64, but wrong length for a Kyber-768 public key
        let bad_key = base64::engine::general_purpose::STANDARD.encode(b"tooshort");
        let result = kyber768_encapsulate(&bad_key);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidKyberPublicKey)
        ));
    }

    #[test]
    fn kyber_decapsulate_invalid_ciphertext_returns_error() {
        let pair = generate_kyber768_keypair();
        let bad_ct = base64::engine::general_purpose::STANDARD.encode(b"short");
        let result = kyber768_decapsulate(&bad_ct, &pair.secret_key);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidKyberCiphertext)
        ));
    }

    #[test]
    fn kyber_decapsulate_invalid_secret_key_returns_error() {
        let pair = generate_kyber768_keypair();
        let enc = kyber768_encapsulate(&pair.public_key).unwrap();
        let bad_sk = base64::engine::general_purpose::STANDARD.encode(b"short");
        let result = kyber768_decapsulate(&enc.ciphertext, &bad_sk);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidKyberSecretKey)
        ));
    }

    #[test]
    fn dilithium_signature_verifies_message() {
        let pair = generate_dilithium3_keypair();
        let message = b"indrajala control-plane attestation";
        let signature = dilithium3_sign(message, &pair.secret_key).unwrap();
        dilithium3_verify(message, &signature.signature, &pair.public_key).unwrap();
    }

    #[test]
    fn dilithium_keypair_has_expected_algorithm() {
        let pair = generate_dilithium3_keypair();
        assert_eq!(pair.algorithm, "CRYSTALS-Dilithium-3");
        assert!(!pair.public_key.is_empty());
        assert!(!pair.secret_key.is_empty());
    }

    #[test]
    fn dilithium_signature_struct_has_expected_algorithm() {
        let pair = generate_dilithium3_keypair();
        let sig = dilithium3_sign(b"test", &pair.secret_key).unwrap();
        assert_eq!(sig.algorithm, "CRYSTALS-Dilithium-3");
    }

    #[test]
    fn dilithium_sign_invalid_secret_key_returns_error() {
        let bad_sk = base64::engine::general_purpose::STANDARD.encode(b"short");
        let result = dilithium3_sign(b"hello", &bad_sk);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidDilithiumSecretKey)
        ));
    }

    #[test]
    fn dilithium_verify_invalid_signature_bytes_returns_error() {
        let pair = generate_dilithium3_keypair();
        // Use wrong-length bytes — Dilithium3 DetachedSignature is 3293 bytes;
        // 5 bytes will fail from_bytes (returns InvalidDilithiumSignature).
        let bad_sig = base64::engine::general_purpose::STANDARD.encode(b"short");
        let result = dilithium3_verify(b"hello", &bad_sig, &pair.public_key);
        assert!(result.is_err());
    }

    #[test]
    fn dilithium_verify_invalid_public_key_bytes_returns_error() {
        let pair = generate_dilithium3_keypair();
        let sig = dilithium3_sign(b"hello", &pair.secret_key).unwrap();
        let bad_pk = base64::engine::general_purpose::STANDARD.encode(b"short");
        let result = dilithium3_verify(b"hello", &sig.signature, &bad_pk);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::InvalidDilithiumPublicKey)
        ));
    }

    #[test]
    fn dilithium_verify_tampered_message_returns_rejected() {
        let pair = generate_dilithium3_keypair();
        let sig = dilithium3_sign(b"original message", &pair.secret_key).unwrap();
        let result = dilithium3_verify(b"tampered message", &sig.signature, &pair.public_key);
        assert!(matches!(
            result,
            Err(PostQuantumCryptoError::SignatureRejected)
        ));
    }

    #[test]
    fn hybrid_key_material_generates_non_empty_fields() {
        let hkm = HybridKeyMaterial::generate();
        assert!(!hkm.classical_public.is_empty());
        assert!(!hkm.post_quantum_public.is_empty());
        assert!(!hkm.signing_public.is_empty());
    }

    #[test]
    fn hybrid_envelope_seal_without_signing() {
        let hkm = HybridKeyMaterial::generate();
        let (env, shared_secret) = HybridEnvelope::seal("key-1", &hkm, None).unwrap();
        assert_eq!(env.key_id, "key-1");
        assert!(env.kem.contains("Kyber"));
        assert!(env.signature.is_none());
        assert!(!shared_secret.is_empty());
        assert!(!env.shared_secret_fingerprint.is_empty());
    }

    #[test]
    fn hybrid_envelope_seal_with_signing() {
        let hkm = HybridKeyMaterial::generate();
        let sign_pair = generate_dilithium3_keypair();
        let (env, _) = HybridEnvelope::seal("key-2", &hkm, Some(&sign_pair.secret_key)).unwrap();
        assert!(env.signature.is_some());
        let sig = env.signature.unwrap();
        assert_eq!(sig.algorithm, "CRYSTALS-Dilithium-3");
    }

    #[test]
    fn error_display_messages() {
        assert!(PostQuantumCryptoError::InvalidKyberPublicKey
            .to_string()
            .contains("kyber"));
        assert!(PostQuantumCryptoError::InvalidDilithiumSecretKey
            .to_string()
            .contains("dilithium"));
        assert!(PostQuantumCryptoError::SignatureRejected
            .to_string()
            .contains("failed"));
    }
}

// ── Quantum-resistant key rotation scheduler ──────────────────────────────────

use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tracing::{info, warn};

/// A versioned snapshot of a Kyber768 + Dilithium3 key bundle.
#[derive(Debug, Clone)]
pub struct RotatedKeyBundle {
    pub version: u64,
    pub kyber: KyberKeyPair,
    pub dilithium: DilithiumKeyPair,
    pub rotated_at: Instant,
}

impl RotatedKeyBundle {
    fn generate(version: u64) -> Self {
        Self {
            version,
            kyber: generate_kyber768_keypair(),
            dilithium: generate_dilithium3_keypair(),
            rotated_at: Instant::now(),
        }
    }

    pub fn age(&self) -> Duration {
        self.rotated_at.elapsed()
    }
}

/// Policy controlling when and how quantum keys are rotated.
#[derive(Debug, Clone)]
pub struct RotationPolicy {
    /// Rotate after this duration even if no explicit trigger.
    pub max_key_age: Duration,
    /// If true, old key versions are kept for a grace period so in-flight
    /// messages encrypted with the old key can still be decrypted.
    pub keep_previous: bool,
    /// How many past bundles to keep alongside the active one.
    pub history_depth: usize,
}

impl Default for RotationPolicy {
    fn default() -> Self {
        Self {
            max_key_age: Duration::from_secs(24 * 3600), // 24 h
            keep_previous: true,
            history_depth: 2,
        }
    }
}

impl RotationPolicy {
    pub fn with_max_age(mut self, d: Duration) -> Self {
        self.max_key_age = d;
        self
    }

    pub fn with_history(mut self, depth: usize) -> Self {
        self.history_depth = depth;
        self
    }
}

/// Callback type invoked after each rotation.
pub type OnRotate = Arc<dyn Fn(&RotatedKeyBundle) + Send + Sync>;

struct SchedulerState {
    active: RotatedKeyBundle,
    history: Vec<RotatedKeyBundle>,
    rotation_count: u64,
}

/// Automatically rotates Kyber768 + Dilithium3 keypairs on a configurable
/// schedule.  Thread-safe — clone freely and share across tasks.
#[derive(Clone)]
pub struct QuantumKeyRotationScheduler {
    policy: RotationPolicy,
    state: Arc<Mutex<SchedulerState>>,
    on_rotate: Option<OnRotate>,
}

impl QuantumKeyRotationScheduler {
    pub fn new(policy: RotationPolicy) -> Self {
        let initial = RotatedKeyBundle::generate(1);
        info!(version = 1, algorithm = "Kyber768+Dilithium3", "Initial quantum key bundle generated");
        Self {
            policy,
            state: Arc::new(Mutex::new(SchedulerState {
                active: initial,
                history: Vec::new(),
                rotation_count: 0,
            })),
            on_rotate: None,
        }
    }

    /// Register a callback invoked synchronously after each rotation.
    pub fn on_rotate(mut self, cb: impl Fn(&RotatedKeyBundle) + Send + Sync + 'static) -> Self {
        self.on_rotate = Some(Arc::new(cb));
        self
    }

    /// Check whether the active key bundle has exceeded `max_key_age`.
    pub fn needs_rotation(&self) -> bool {
        let state = self.state.lock().unwrap();
        state.active.age() >= self.policy.max_key_age
    }

    /// Force an immediate rotation regardless of schedule.
    pub fn rotate_now(&self) -> RotatedKeyBundle {
        let mut state = self.state.lock().unwrap();
        let new_version = state.active.version + 1;
        let new_bundle = RotatedKeyBundle::generate(new_version);

        info!(
            old_version = state.active.version,
            new_version,
            "Quantum keypair rotated"
        );

        let old = std::mem::replace(&mut state.active, new_bundle.clone());

        if self.policy.keep_previous {
            state.history.push(old);
            while state.history.len() > self.policy.history_depth {
                let dropped = state.history.remove(0);
                warn!(version = dropped.version, "Retiring old quantum key version");
            }
        }

        state.rotation_count += 1;
        drop(state);

        if let Some(cb) = &self.on_rotate {
            cb(&new_bundle);
        }

        new_bundle
    }

    /// Rotate only if the active bundle has exceeded `max_key_age`.
    pub fn rotate_if_due(&self) -> Option<RotatedKeyBundle> {
        if self.needs_rotation() {
            Some(self.rotate_now())
        } else {
            None
        }
    }

    /// Return a clone of the currently active key bundle.
    pub fn active_bundle(&self) -> RotatedKeyBundle {
        self.state.lock().unwrap().active.clone()
    }

    /// Return all historical bundles (newest last).
    pub fn history(&self) -> Vec<RotatedKeyBundle> {
        self.state.lock().unwrap().history.clone()
    }

    /// Total number of rotations performed since creation.
    pub fn rotation_count(&self) -> u64 {
        self.state.lock().unwrap().rotation_count
    }

    /// Find a historical bundle by version number (active or history).
    pub fn bundle_for_version(&self, version: u64) -> Option<RotatedKeyBundle> {
        let state = self.state.lock().unwrap();
        if state.active.version == version {
            return Some(state.active.clone());
        }
        state.history.iter().find(|b| b.version == version).cloned()
    }

    /// Run the scheduler in an async loop, rotating every `check_interval`.
    ///
    /// Exits when the provided `stop` channel is dropped or sends a value.
    pub async fn run_loop(
        self: Arc<Self>,
        check_interval: Duration,
        mut stop: tokio::sync::watch::Receiver<bool>,
    ) {
        let mut ticker = tokio::time::interval(check_interval);
        loop {
            tokio::select! {
                _ = ticker.tick() => {
                    if let Some(bundle) = self.rotate_if_due() {
                        info!(version = bundle.version, "Scheduled quantum key rotation completed");
                    }
                }
                _ = stop.changed() => {
                    info!("Quantum key rotation scheduler stopped");
                    break;
                }
            }
        }
    }
}

#[cfg(test)]
mod rotation_tests {
    use super::*;

    fn instant_policy() -> RotationPolicy {
        RotationPolicy::default()
            .with_max_age(Duration::from_nanos(1))
            .with_history(3)
    }

    #[test]
    fn initial_bundle_is_version_1() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default());
        assert_eq!(sched.active_bundle().version, 1);
        assert_eq!(sched.rotation_count(), 0);
    }

    #[test]
    fn rotate_now_increments_version() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default());
        let b = sched.rotate_now();
        assert_eq!(b.version, 2);
        assert_eq!(sched.active_bundle().version, 2);
        assert_eq!(sched.rotation_count(), 1);
    }

    #[test]
    fn history_kept_up_to_depth() {
        let sched = QuantumKeyRotationScheduler::new(instant_policy());
        sched.rotate_now(); // v2
        sched.rotate_now(); // v3
        sched.rotate_now(); // v4
        sched.rotate_now(); // v5 — v2 dropped
        assert!(sched.history().len() <= 3);
        assert!(sched.bundle_for_version(1).is_none()); // oldest retired
        assert!(sched.bundle_for_version(5).is_some()); // active
    }

    #[test]
    fn needs_rotation_when_past_max_age() {
        let sched = QuantumKeyRotationScheduler::new(instant_policy());
        // 1 ns max age — always past
        assert!(sched.needs_rotation());
    }

    #[test]
    fn rotate_if_due_returns_none_when_fresh() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default()); // 24h
        assert!(sched.rotate_if_due().is_none());
    }

    #[test]
    fn rotate_if_due_rotates_when_due() {
        let sched = QuantumKeyRotationScheduler::new(instant_policy());
        let result = sched.rotate_if_due();
        assert!(result.is_some());
        assert_eq!(result.unwrap().version, 2);
    }

    #[test]
    fn on_rotate_callback_fires() {
        use std::sync::atomic::{AtomicU64, Ordering};
        let counter = Arc::new(AtomicU64::new(0));
        let c2 = counter.clone();
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default())
            .on_rotate(move |b| {
                c2.fetch_add(b.version, Ordering::SeqCst);
            });
        sched.rotate_now(); // v2
        sched.rotate_now(); // v3
        assert_eq!(counter.load(Ordering::SeqCst), 2 + 3);
    }

    #[test]
    fn bundle_for_version_finds_active() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default());
        let b = sched.bundle_for_version(1).unwrap();
        assert_eq!(b.version, 1);
    }

    #[test]
    fn bundle_for_version_finds_history() {
        let sched = QuantumKeyRotationScheduler::new(instant_policy());
        sched.rotate_now(); // active=v2, history=[v1]
        let b = sched.bundle_for_version(1).unwrap();
        assert_eq!(b.version, 1);
    }

    #[test]
    fn kyber_public_key_changes_after_rotation() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default());
        let old_pub = sched.active_bundle().kyber.public_key.clone();
        sched.rotate_now();
        let new_pub = sched.active_bundle().kyber.public_key.clone();
        assert_ne!(old_pub, new_pub, "Kyber public key must differ after rotation");
    }

    #[test]
    fn dilithium_public_key_changes_after_rotation() {
        let sched = QuantumKeyRotationScheduler::new(RotationPolicy::default());
        let old_pub = sched.active_bundle().dilithium.public_key.clone();
        sched.rotate_now();
        let new_pub = sched.active_bundle().dilithium.public_key.clone();
        assert_ne!(old_pub, new_pub, "Dilithium public key must differ after rotation");
    }

    #[tokio::test]
    async fn run_loop_stops_on_signal() {
        let sched = Arc::new(QuantumKeyRotationScheduler::new(instant_policy()));
        let (tx, rx) = tokio::sync::watch::channel(false);

        let sched_clone = sched.clone();
        let handle = tokio::spawn(async move {
            sched_clone.run_loop(Duration::from_millis(1), rx).await;
        });

        // Let it tick at least once
        tokio::time::sleep(Duration::from_millis(5)).await;
        let _ = tx.send(true);
        handle.await.unwrap();

        assert!(sched.rotation_count() >= 1);
    }
}
