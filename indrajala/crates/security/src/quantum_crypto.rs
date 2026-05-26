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
