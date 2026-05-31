//! OIDC/Keycloak SSO authentication and JWT validation.
//!
//! [`SsoManager`] validates OIDC ID tokens issued by a Keycloak realm (or any
//! standards-compliant provider).  When `OIDC_ISSUER` and `OIDC_CLIENT_ID` are
//! set the manager fetches the provider's JWKS endpoint, verifies the RS256
//! signature, and returns typed [`SsoUser`] claims.
//!
//! When those env vars are **not** set the manager operates in *stub mode*:
//! any non-empty, non-`"invalid"` token is accepted and returns a fixed
//! operator identity — convenient for local dev without a running Keycloak.

use anyhow::{anyhow, bail, Result};
use chrono::Utc;
use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::Arc;
use tokio::sync::RwLock;
use tracing::{debug, warn};

// ── Public types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SsoUser {
    /// OIDC subject claim — stable unique identifier.
    pub sub: String,
    pub email: String,
    pub name: String,
    /// Keycloak realm roles / group memberships.
    pub groups: Vec<String>,
}

// ── OIDC configuration ────────────────────────────────────────────────────────

struct OidcConfig {
    issuer: String,
    audience: String,
}

impl OidcConfig {
    fn from_env() -> Option<Self> {
        let issuer = std::env::var("OIDC_ISSUER").unwrap_or_default();
        let audience = std::env::var("OIDC_CLIENT_ID").unwrap_or_default();
        if issuer.is_empty() || audience.is_empty() {
            return None;
        }
        Some(Self { issuer, audience })
    }
}

// ── JWKS cache ────────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Deserialize)]
struct JwkKey {
    kid: Option<String>,
    kty: String,
    #[serde(rename = "use")]
    key_use: Option<String>,
    n: Option<String>,
    e: Option<String>,
}

struct JwksCache {
    keys: Vec<JwkKey>,
    fetched_at: i64,
}

// ── SsoManager ────────────────────────────────────────────────────────────────

pub struct SsoManager {
    config: Option<OidcConfig>,
    http: reqwest::Client,
    jwks_cache: Arc<RwLock<Option<JwksCache>>>,
}

impl SsoManager {
    pub fn new() -> Self {
        Self {
            config: OidcConfig::from_env(),
            http: reqwest::Client::new(),
            jwks_cache: Arc::new(RwLock::new(None)),
        }
    }

    /// Validate an OIDC id_token and return the authenticated user.
    ///
    /// In stub mode (no `OIDC_ISSUER` env var) any non-empty token except
    /// `"invalid"` returns a hardcoded operator identity.
    pub async fn authenticate(&self, id_token: &str) -> Option<SsoUser> {
        if id_token.is_empty() || id_token == "invalid" {
            return None;
        }

        let Some(config) = &self.config else {
            // Stub mode — local dev without Keycloak
            return Some(SsoUser {
                sub: "stub-sub".to_string(),
                email: "operator@indrajala.io".to_string(),
                name: "Platform Operator".to_string(),
                groups: vec!["admin".to_string(), "operators".to_string()],
            });
        };

        match self.validate_jwt(id_token, config).await {
            Ok(user) => Some(user),
            Err(e) => {
                warn!(err = %e, "OIDC token validation failed");
                None
            }
        }
    }

    // ── JWKS fetch (5-minute cache) ───────────────────────────────────────────

    async fn fetch_jwks(&self, issuer: &str) -> Result<Vec<JwkKey>> {
        const CACHE_TTL_S: i64 = 300;

        // Check cache first
        {
            let cache = self.jwks_cache.read().await;
            if let Some(ref c) = *cache {
                if Utc::now().timestamp() - c.fetched_at < CACHE_TTL_S {
                    return Ok(c.keys.clone());
                }
            }
        }

        // Discovery document
        let discovery_url = format!(
            "{}/.well-known/openid-configuration",
            issuer.trim_end_matches('/')
        );
        let disc: Value = self
            .http
            .get(&discovery_url)
            .send()
            .await?
            .json()
            .await?;
        let jwks_uri = disc["jwks_uri"]
            .as_str()
            .ok_or_else(|| anyhow!("No jwks_uri in OIDC discovery document"))?;

        // JWKS endpoint
        let body: Value = self.http.get(jwks_uri).send().await?.json().await?;
        let keys: Vec<JwkKey> = serde_json::from_value(
            body["keys"].clone(),
        )
        .unwrap_or_default();

        debug!(count = keys.len(), "Fetched JWKS keys");

        let mut cache = self.jwks_cache.write().await;
        *cache = Some(JwksCache {
            keys: keys.clone(),
            fetched_at: Utc::now().timestamp(),
        });
        Ok(keys)
    }

    // ── JWT validation ────────────────────────────────────────────────────────

    async fn validate_jwt(&self, token: &str, config: &OidcConfig) -> Result<SsoUser> {
        let header = decode_header(token).map_err(|e| anyhow!("JWT header decode failed: {e}"))?;

        let jwks = self.fetch_jwks(&config.issuer).await?;

        // Select the right key — prefer by kid, fall back to first RSA sig key
        let key = if let Some(ref kid) = header.kid {
            jwks.iter()
                .find(|k| k.kid.as_deref() == Some(kid.as_str()))
                .or_else(|| jwks.iter().find(|k| k.kty == "RSA"))
        } else {
            jwks.iter()
                .find(|k| k.key_use.as_deref() == Some("sig") && k.kty == "RSA")
                .or_else(|| jwks.iter().find(|k| k.kty == "RSA"))
        };

        let key = key.ok_or_else(|| anyhow!("No matching RSA key found in JWKS"))?;
        let n = key.n.as_deref().ok_or_else(|| anyhow!("JWK missing 'n' component"))?;
        let e = key.e.as_deref().ok_or_else(|| anyhow!("JWK missing 'e' component"))?;

        let decoding_key = DecodingKey::from_rsa_components(n, e)
            .map_err(|err| anyhow!("Failed to build RSA decoding key: {err}"))?;

        let mut validation = Validation::new(Algorithm::RS256);
        validation.set_audience(&[&config.audience]);
        validation.set_issuer(&[&config.issuer]);
        validation.validate_exp = true;

        let token_data = decode::<Value>(token, &decoding_key, &validation)
            .map_err(|e| anyhow!("JWT validation failed: {e}"))?;

        extract_user(&token_data.claims)
    }
}

// ── Claim extraction ──────────────────────────────────────────────────────────

fn extract_user(claims: &Value) -> Result<SsoUser> {
    let sub = claims["sub"]
        .as_str()
        .ok_or_else(|| anyhow!("Missing 'sub' claim"))?
        .to_string();

    let email = claims["email"]
        .as_str()
        .or_else(|| claims["preferred_username"].as_str())
        .unwrap_or(&sub)
        .to_string();

    let name = claims["name"]
        .as_str()
        .or_else(|| claims["preferred_username"].as_str())
        .unwrap_or(&sub)
        .to_string();

    let mut groups: Vec<String> = claims["groups"]
        .as_array()
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(String::from))
                .collect()
        })
        .unwrap_or_default();

    // Keycloak realm roles live at realm_access.roles
    if let Some(roles) = claims["realm_access"]["roles"].as_array() {
        groups.extend(
            roles
                .iter()
                .filter_map(|v| v.as_str().map(String::from)),
        );
    }

    if sub.is_empty() {
        bail!("Empty 'sub' claim in id_token");
    }

    Ok(SsoUser { sub, email, name, groups })
}

impl Default for SsoManager {
    fn default() -> Self {
        Self::new()
    }
}

// ── Tests ─────────────────────────────────────────────────────────────────────

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn stub_mode_rejects_invalid_token() {
        // No OIDC_ISSUER set → stub mode
        let manager = SsoManager::new();
        assert_eq!(manager.authenticate("invalid").await, None);
        assert_eq!(manager.authenticate("").await, None);
    }

    #[tokio::test]
    async fn stub_mode_accepts_any_non_invalid_token() {
        let manager = SsoManager::new();
        let user = manager.authenticate("any-token-will-do").await;
        assert!(user.is_some());
        let user = user.unwrap();
        assert_eq!(user.email, "operator@indrajala.io");
        assert!(user.groups.contains(&"admin".to_string()));
    }

    #[test]
    fn extract_user_parses_keycloak_claims() {
        let claims = serde_json::json!({
            "sub": "user-uuid-123",
            "email": "alice@example.com",
            "name": "Alice Operator",
            "realm_access": {
                "roles": ["admin", "operators"]
            }
        });
        let user = extract_user(&claims).unwrap();
        assert_eq!(user.sub, "user-uuid-123");
        assert_eq!(user.email, "alice@example.com");
        assert_eq!(user.name, "Alice Operator");
        assert!(user.groups.contains(&"admin".to_string()));
        assert!(user.groups.contains(&"operators".to_string()));
    }

    #[test]
    fn extract_user_falls_back_to_preferred_username() {
        let claims = serde_json::json!({
            "sub": "u1",
            "preferred_username": "alice",
        });
        let user = extract_user(&claims).unwrap();
        assert_eq!(user.email, "alice");
        assert_eq!(user.name, "alice");
    }

    #[test]
    fn extract_user_requires_non_empty_sub() {
        let claims = serde_json::json!({ "sub": "" });
        assert!(extract_user(&claims).is_err());
    }
}
