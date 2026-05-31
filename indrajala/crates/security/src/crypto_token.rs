//! Cryptographic multi-role permission tokens.
//!
//! A [`CryptoPermissionToken`] is a compact, self-contained credential that
//! carries role + permission scopes and is signed with Ed25519.  It can be
//! verified offline without contacting a central authority — useful in
//! air-gapped clusters or for service-to-service authorisation.
//!
//! ## Layout
//! ```text
//! <base64url(header)>.<base64url(claims)>.<base64url(ed25519_sig)>
//! ```
//! where `header` = `{"alg":"EdDSA","typ":"CPT"}`.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use ed25519_dalek::{Signature, Signer, SigningKey, Verifier, VerifyingKey};
use rand::rngs::OsRng;
use serde::{Deserialize, Serialize};
use std::time::{SystemTime, UNIX_EPOCH};
use thiserror::Error;

// ── Errors ────────────────────────────────────────────────────────────────────

#[derive(Debug, Error)]
pub enum TokenError {
    #[error("malformed token — expected 3 dot-separated parts")]
    MalformedStructure,
    #[error("base64 decode error: {0}")]
    Base64(#[from] base64::DecodeError),
    #[error("JSON error: {0}")]
    Json(#[from] serde_json::Error),
    #[error("signature verification failed")]
    SignatureInvalid,
    #[error("token expired at unix {expiry}, now {now}")]
    Expired { expiry: u64, now: u64 },
    #[error("ed25519 error: {0}")]
    Ed25519(#[from] ed25519_dalek::SignatureError),
}

// ── Keypair ───────────────────────────────────────────────────────────────────

pub struct TokenKeyPair {
    signing: SigningKey,
    pub verifying: VerifyingKey,
}

impl TokenKeyPair {
    pub fn generate() -> Self {
        let signing = SigningKey::generate(&mut OsRng);
        let verifying = signing.verifying_key();
        Self { signing, verifying }
    }

    pub fn verifying_key_bytes(&self) -> [u8; 32] {
        self.verifying.to_bytes()
    }
}

// ── Claims ────────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TokenClaims {
    /// Subject (user or service ID).
    pub sub: String,
    /// Roles granted (e.g. `["operator", "viewer"]`).
    pub roles: Vec<String>,
    /// Fine-grained permission scopes (e.g. `["healing:apply", "signals:read"]`).
    pub scopes: Vec<String>,
    /// Issuing cluster ID.
    pub iss: String,
    /// Unix timestamp this token expires at.
    pub exp: u64,
    /// Unix timestamp this token was issued at.
    pub iat: u64,
    /// Unique token ID (prevents replay in stateful contexts).
    pub jti: String,
}

impl TokenClaims {
    pub fn is_expired(&self) -> bool {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        self.exp < now
    }

    pub fn has_role(&self, role: &str) -> bool {
        self.roles.iter().any(|r| r == role)
    }

    pub fn has_scope(&self, scope: &str) -> bool {
        self.scopes.iter().any(|s| s == scope)
    }
}

// ── Token ─────────────────────────────────────────────────────────────────────

const HEADER: &str = r#"{"alg":"EdDSA","typ":"CPT"}"#;

pub struct CryptoPermissionToken;

impl CryptoPermissionToken {
    /// Issue a new signed permission token.
    pub fn issue(claims: TokenClaims, kp: &TokenKeyPair) -> String {
        let header_b64 = URL_SAFE_NO_PAD.encode(HEADER.as_bytes());
        let claims_json = serde_json::to_vec(&claims).expect("claims must serialise");
        let claims_b64 = URL_SAFE_NO_PAD.encode(&claims_json);

        let message = format!("{header_b64}.{claims_b64}");
        let sig: Signature = kp.signing.sign(message.as_bytes());
        let sig_b64 = URL_SAFE_NO_PAD.encode(sig.to_bytes());

        format!("{message}.{sig_b64}")
    }

    /// Verify a token string and return its claims.
    ///
    /// Returns `Err` if the structure is invalid, the signature does not
    /// verify, or the token has expired.
    pub fn verify(token: &str, verifying_key: &VerifyingKey) -> Result<TokenClaims, TokenError> {
        let parts: Vec<&str> = token.splitn(3, '.').collect();
        if parts.len() != 3 {
            return Err(TokenError::MalformedStructure);
        }
        let (header_b64, claims_b64, sig_b64) = (parts[0], parts[1], parts[2]);

        let sig_bytes = URL_SAFE_NO_PAD.decode(sig_b64)?;
        let sig = Signature::from_slice(&sig_bytes).map_err(TokenError::Ed25519)?;

        let message = format!("{header_b64}.{claims_b64}");
        verifying_key
            .verify(message.as_bytes(), &sig)
            .map_err(|_| TokenError::SignatureInvalid)?;

        let claims_bytes = URL_SAFE_NO_PAD.decode(claims_b64)?;
        let claims: TokenClaims = serde_json::from_slice(&claims_bytes)?;

        if claims.is_expired() {
            let now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_secs();
            return Err(TokenError::Expired {
                expiry: claims.exp,
                now,
            });
        }

        Ok(claims)
    }
}

// ── Builder ───────────────────────────────────────────────────────────────────

pub struct TokenBuilder {
    sub: String,
    roles: Vec<String>,
    scopes: Vec<String>,
    issuer: String,
    ttl_secs: u64,
}

impl TokenBuilder {
    pub fn new(sub: impl Into<String>, issuer: impl Into<String>) -> Self {
        Self {
            sub: sub.into(),
            issuer: issuer.into(),
            roles: Vec::new(),
            scopes: Vec::new(),
            ttl_secs: 3600,
        }
    }

    pub fn role(mut self, role: impl Into<String>) -> Self {
        self.roles.push(role.into());
        self
    }

    pub fn scope(mut self, scope: impl Into<String>) -> Self {
        self.scopes.push(scope.into());
        self
    }

    pub fn ttl(mut self, secs: u64) -> Self {
        self.ttl_secs = secs;
        self
    }

    pub fn build(self) -> TokenClaims {
        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        TokenClaims {
            sub: self.sub,
            roles: self.roles,
            scopes: self.scopes,
            iss: self.issuer,
            iat: now,
            exp: now + self.ttl_secs,
            jti: uuid::Uuid::new_v4().to_string(),
        }
    }

    pub fn sign(self, kp: &TokenKeyPair) -> String {
        let claims = self.build();
        CryptoPermissionToken::issue(claims, kp)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn kp() -> TokenKeyPair {
        TokenKeyPair::generate()
    }

    fn operator_token(kp: &TokenKeyPair) -> String {
        TokenBuilder::new("user:alice", "cluster-eu-west")
            .role("operator")
            .role("viewer")
            .scope("healing:apply")
            .scope("signals:read")
            .ttl(3600)
            .sign(kp)
    }

    #[test]
    fn issue_and_verify_roundtrip() {
        let kp = kp();
        let token = operator_token(&kp);
        let claims = CryptoPermissionToken::verify(&token, &kp.verifying).unwrap();
        assert_eq!(claims.sub, "user:alice");
        assert!(claims.has_role("operator"));
        assert!(claims.has_scope("healing:apply"));
    }

    #[test]
    fn tampered_payload_is_rejected() {
        let kp = kp();
        let token = operator_token(&kp);
        let mut parts: Vec<&str> = token.splitn(3, '.').collect();
        // Replace claims section with garbage
        let bad = format!("{}.AAAAAAAAAAAAAAAAAAAAAA.{}", parts[0], parts[2]);
        assert!(matches!(
            CryptoPermissionToken::verify(&bad, &kp.verifying),
            Err(TokenError::SignatureInvalid | TokenError::Base64(_) | TokenError::Json(_))
        ));
        let _ = parts.pop(); // suppress unused warning
    }

    #[test]
    fn wrong_key_is_rejected() {
        let kp1 = kp();
        let kp2 = kp();
        let token = operator_token(&kp1);
        assert!(matches!(
            CryptoPermissionToken::verify(&token, &kp2.verifying),
            Err(TokenError::SignatureInvalid)
        ));
    }

    #[test]
    fn expired_token_is_rejected() {
        let kp = kp();
        let claims = TokenBuilder::new("svc:scanner", "cluster-a")
            .scope("scan:read")
            .ttl(0) // expires immediately
            .build();
        // Force exp to the past
        let mut claims = claims;
        claims.exp = 1; // year 1970
        let token = CryptoPermissionToken::issue(claims, &kp);
        assert!(matches!(
            CryptoPermissionToken::verify(&token, &kp.verifying),
            Err(TokenError::Expired { .. })
        ));
    }

    #[test]
    fn malformed_token_rejected() {
        let kp = kp();
        assert!(matches!(
            CryptoPermissionToken::verify("not.a.valid.token.parts", &kp.verifying),
            Err(TokenError::SignatureInvalid | TokenError::Base64(_))
        ));
        assert!(matches!(
            CryptoPermissionToken::verify("onlyone", &kp.verifying),
            Err(TokenError::MalformedStructure)
        ));
    }

    #[test]
    fn has_role_and_scope_checks() {
        let kp = kp();
        let token = operator_token(&kp);
        let claims = CryptoPermissionToken::verify(&token, &kp.verifying).unwrap();
        assert!(claims.has_role("operator"));
        assert!(!claims.has_role("admin"));
        assert!(claims.has_scope("signals:read"));
        assert!(!claims.has_scope("cluster:delete"));
    }

    #[test]
    fn verifying_key_bytes_is_32_bytes() {
        let kp = kp();
        assert_eq!(kp.verifying_key_bytes().len(), 32);
    }

    #[test]
    fn claims_serde_roundtrip() {
        let kp = kp();
        let claims = TokenBuilder::new("svc:healer", "cluster-b")
            .role("operator")
            .scope("healing:apply")
            .build();
        let json = serde_json::to_string(&claims).unwrap();
        let back: TokenClaims = serde_json::from_str(&json).unwrap();
        assert_eq!(back.sub, claims.sub);
        assert_eq!(back.roles, claims.roles);
    }
}
