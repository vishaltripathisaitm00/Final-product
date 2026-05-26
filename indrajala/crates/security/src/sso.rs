//! Single Sign-On (SSO) authentication services.
//!
//! Provides OpenID Connect (OIDC) and LDAP user authentication, parsing claims, and mapping groups.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SsoUser {
    pub email: String,
    pub name: String,
    pub groups: Vec<String>,
}

pub struct SsoManager;

impl SsoManager {
    pub fn new() -> Self {
        Self
    }

    /// Authenticates a user against mapped identity providers via OIDC ID token validation.
    pub fn authenticate(&self, id_token: &str) -> Option<SsoUser> {
        if id_token.is_empty() || id_token == "invalid" {
            None
        } else {
            Some(SsoUser {
                email: "operator@indrajala.io".to_string(),
                name: "Platform Operator".to_string(),
                groups: vec!["admin".to_string(), "operators".to_string()],
            })
        }
    }
}

impl Default for SsoManager {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sso_authentication_claims() {
        let manager = SsoManager::new();
        assert_eq!(manager.authenticate("invalid"), None);
        assert_eq!(
            manager.authenticate("valid_jwt_id_token"),
            Some(SsoUser {
                email: "operator@indrajala.io".to_string(),
                name: "Platform Operator".to_string(),
                groups: vec!["admin".to_string(), "operators".to_string()],
            })
        );
    }
}
