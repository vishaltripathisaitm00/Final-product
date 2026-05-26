// crates/adapters/src/openshift_oauth.rs — INDRAJĀLA
//! OpenShift OAuth challenge flow — exchanges username/password for a real
//! bearer token that the standard Kubernetes client can use.
//!
//! Why this exists
//! ───────────────
//! OpenShift (CRC, OKD, OCP) doesn't accept HTTP Basic against the API
//! server — it expects a bearer token. Operators logging in with
//! `kubeadmin` / `developer` (or any HTPasswd / LDAP IdP) need their
//! credentials converted into a token first.
//!
//! Flow (RFC 6749 "Resource Owner Password Credentials" + OpenShift's
//! `challenging-client`):
//!
//! ```text
//!     1. GET  <api>/.well-known/oauth-authorization-server
//!             → JSON metadata that names the authorize_endpoint.
//!     2. GET  <authorize_endpoint>?response_type=token
//!                                 &client_id=openshift-challenging-client
//!             Headers:
//!                 Authorization: Basic base64(username:password)
//!                 X-CSRF-Token:  1
//!             → HTTP 302 with `Location: <cb>#access_token=...&token_type=Bearer`
//!     3. Parse `access_token` out of the Location header's URL fragment.
//! ```
//!
//! Everything is `accept_invalid_certs = true` because CRC ships with a
//! self-signed certificate — appropriate for the development/air-gapped
//! profile INDRAJĀLA targets.

use anyhow::{anyhow, Context, Result};
use reqwest::{header, redirect, Client};
use serde::Deserialize;
use std::time::Duration;
use tracing::{debug, info};

const CLIENT_ID: &str = "openshift-challenging-client";
const HTTP_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Debug, Deserialize)]
struct OAuthMetadata {
    authorization_endpoint: String,
    #[allow(dead_code)]
    token_endpoint: Option<String>,
    #[allow(dead_code)]
    issuer: Option<String>,
}

/// Exchange `(api_url, username, password)` for a bearer token.
///
/// On success returns the access token only — the caller plugs it into a
/// `kube::Config { auth_info.token = ... }` and proceeds as usual.
pub async fn exchange_password_for_token(
    api_url: &str,
    username: &str,
    password: &str,
) -> Result<String> {
    if username.is_empty() || password.is_empty() {
        return Err(anyhow!("username and password required for OAuth exchange"));
    }
    let api_url = api_url.trim_end_matches('/');
    let metadata = fetch_oauth_metadata(api_url).await?;
    let token = challenge_authorize(&metadata.authorization_endpoint, username, password).await?;
    info!(target = "openshift_oauth", api_url, "OAuth token obtained");
    Ok(token)
}

/// Helper for callers that only have a single "credential" string: parses
/// `basic://user:pass` or `user:pass`. Returns `None` for tokens / kubeconfigs.
pub fn parse_basic_credential(raw: &str) -> Option<(String, String)> {
    let stripped = raw.strip_prefix("basic://").unwrap_or(raw);
    if stripped.starts_with("ey") && stripped.len() > 64 {
        // JWT-shaped — not a basic credential.
        return None;
    }
    let (u, p) = stripped.split_once(':')?;
    if u.is_empty() || p.is_empty() {
        return None;
    }
    Some((u.to_string(), p.to_string()))
}

async fn fetch_oauth_metadata(api_url: &str) -> Result<OAuthMetadata> {
    let url = format!("{api_url}/.well-known/oauth-authorization-server");
    let client = build_client(false)?;
    let resp = client
        .get(&url)
        .header(header::ACCEPT, "application/json")
        .send()
        .await
        .with_context(|| format!("contacting OpenShift OAuth metadata at {url}"))?;
    if !resp.status().is_success() {
        return Err(anyhow!(
            "OAuth metadata fetch returned HTTP {}: {url}",
            resp.status()
        ));
    }
    resp.json::<OAuthMetadata>()
        .await
        .with_context(|| format!("parsing OAuth metadata from {url}"))
}

async fn challenge_authorize(
    authorize_endpoint: &str,
    username: &str,
    password: &str,
) -> Result<String> {
    let client = build_client(true)?; // redirect=manual so we see the token in Location
    let sep = if authorize_endpoint.contains('?') {
        '&'
    } else {
        '?'
    };
    let url = format!("{authorize_endpoint}{sep}response_type=token&client_id={CLIENT_ID}");
    let resp = client
        .get(&url)
        .basic_auth(username, Some(password))
        .header("X-CSRF-Token", "1")
        .send()
        .await
        .with_context(|| format!("calling authorize endpoint {url}"))?;

    let status = resp.status();
    if status == reqwest::StatusCode::UNAUTHORIZED {
        return Err(anyhow!("OpenShift rejected credentials (HTTP 401)"));
    }
    if status == reqwest::StatusCode::FORBIDDEN {
        return Err(anyhow!(
            "OpenShift returned 403 — the challenging-client may be disabled, or the IdP requires browser auth"
        ));
    }

    // Expect 302. Anything else is unexpected.
    if !(status.is_redirection()) {
        return Err(anyhow!(
            "expected HTTP 302 from authorize endpoint, got {} — IdP may not support password grant",
            status,
        ));
    }

    let location = resp
        .headers()
        .get(header::LOCATION)
        .ok_or_else(|| anyhow!("authorize endpoint returned redirect with no Location header"))?
        .to_str()
        .map_err(|e| anyhow!("Location header is not valid UTF-8: {e}"))?;

    extract_access_token(location)
}

fn extract_access_token(location: &str) -> Result<String> {
    // OpenShift puts the token in the URL fragment (`#access_token=...&...`).
    // We do the parsing manually because url::Url drops fragments by default.
    debug!(target = "openshift_oauth", %location, "parsing redirect location");
    let fragment = location.split_once('#').map(|(_, frag)| frag);
    if let Some(frag) = fragment {
        if let Some(t) = pluck_param(frag, "access_token") {
            return Ok(t);
        }
        if let Some(err) = pluck_param(frag, "error") {
            let desc = pluck_param(frag, "error_description").unwrap_or_default();
            return Err(anyhow!(
                "OAuth error: {err}{}",
                if desc.is_empty() {
                    String::new()
                } else {
                    format!(" ({desc})")
                }
            ));
        }
    }
    // Some OpenShift versions put the token in the query string instead.
    if let Some(q) = location.split_once('?').map(|(_, q)| q) {
        // Strip any trailing fragment so query parsing is clean.
        let q = q.split_once('#').map(|(a, _)| a).unwrap_or(q);
        if let Some(t) = pluck_param(q, "access_token") {
            return Ok(t);
        }
    }
    Err(anyhow!(
        "redirect did not contain access_token; Location was: {location}"
    ))
}

fn pluck_param(qs: &str, key: &str) -> Option<String> {
    qs.split('&').find_map(|kv| {
        let (k, v) = kv.split_once('=')?;
        if k == key {
            Some(urldecode(v))
        } else {
            None
        }
    })
}

fn urldecode(s: &str) -> String {
    // Minimal decoder: `+` → space, `%xx` → byte. Good enough for OAuth tokens
    // which are already URL-safe; we mainly need this for error_description.
    let bytes = s.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        match bytes[i] {
            b'+' => {
                out.push(b' ');
                i += 1;
            }
            b'%' if i + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[i + 1..i + 3]).unwrap_or("");
                if let Ok(b) = u8::from_str_radix(hex, 16) {
                    out.push(b);
                    i += 3;
                } else {
                    out.push(bytes[i]);
                    i += 1;
                }
            }
            b => {
                out.push(b);
                i += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn build_client(manual_redirect: bool) -> Result<Client> {
    let policy = if manual_redirect {
        redirect::Policy::none()
    } else {
        redirect::Policy::limited(5)
    };
    Client::builder()
        .danger_accept_invalid_certs(true) // CRC + many on-prem OKD clusters use self-signed certs
        .redirect(policy)
        .timeout(HTTP_TIMEOUT)
        .user_agent("indrajala-aether/1.0")
        .build()
        .map_err(|e| anyhow!("building HTTP client: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extract_token_from_fragment() {
        let loc = "https://callback/oauth#access_token=sha256~abcDEF&token_type=Bearer";
        assert_eq!(extract_access_token(loc).unwrap(), "sha256~abcDEF");
    }

    #[test]
    fn surfaces_oauth_error() {
        let loc = "https://callback/oauth#error=access_denied&error_description=bad%20password";
        let err = extract_access_token(loc).unwrap_err().to_string();
        assert!(err.contains("access_denied"));
        assert!(err.contains("bad password"));
    }

    #[test]
    fn parses_basic_credential_string() {
        assert_eq!(
            parse_basic_credential("basic://kubeadmin:5jw9V-fT3hT-VqVQF-RvP9k").unwrap(),
            ("kubeadmin".into(), "5jw9V-fT3hT-VqVQF-RvP9k".into()),
        );
        assert!(parse_basic_credential(
            "ey.something.token.veryverylonglongtokenwithcryptocomponents"
        )
        .is_none());
    }

    #[test]
    fn parse_basic_credential_without_prefix() {
        let result = parse_basic_credential("admin:my-password");
        assert_eq!(result, Some(("admin".into(), "my-password".into())));
    }

    #[test]
    fn parse_basic_credential_returns_none_for_jwt_shape() {
        // A JWT-shaped string starting with "ey" and longer than 64 chars
        let jwt = "eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.TJVA95";
        assert!(parse_basic_credential(jwt).is_none());
    }

    #[test]
    fn parse_basic_credential_returns_none_for_no_colon() {
        assert!(parse_basic_credential("justausername").is_none());
        assert!(parse_basic_credential("basic://nocolon").is_none());
    }

    #[test]
    fn parse_basic_credential_returns_none_for_empty_user_or_pass() {
        assert!(parse_basic_credential(":password").is_none());
        assert!(parse_basic_credential("user:").is_none());
    }

    #[test]
    fn extract_token_from_query_string() {
        let loc = "https://callback/oauth?access_token=sha256~qwerty&token_type=Bearer";
        assert_eq!(extract_access_token(loc).unwrap(), "sha256~qwerty");
    }

    #[test]
    fn extract_token_no_token_returns_error() {
        let loc = "https://callback/oauth?other_param=value";
        assert!(extract_access_token(loc).is_err());
    }

    #[test]
    fn extract_token_fragment_with_error_description() {
        let loc = "https://cb#error=invalid_scope&error_description=scope%20not%20allowed";
        let err = extract_access_token(loc).unwrap_err().to_string();
        assert!(err.contains("invalid_scope"));
        assert!(err.contains("scope not allowed"));
    }

    #[test]
    fn urldecode_handles_plus_as_space() {
        assert_eq!(urldecode("hello+world"), "hello world");
    }

    #[test]
    fn urldecode_handles_percent_encoding() {
        assert_eq!(urldecode("hello%20world"), "hello world");
        assert_eq!(urldecode("%41%42%43"), "ABC");
    }

    #[test]
    fn urldecode_invalid_percent_sequence_passes_through() {
        assert_eq!(urldecode("%zz"), "%zz");
    }

    #[test]
    fn urldecode_plain_string_unchanged() {
        assert_eq!(urldecode("sha256~abcDEF"), "sha256~abcDEF");
    }

    #[test]
    fn pluck_param_finds_correct_key() {
        assert_eq!(pluck_param("a=1&b=2&c=3", "b"), Some("2".into()));
        assert_eq!(pluck_param("a=1&b=2&c=3", "d"), None);
    }

    #[test]
    fn pluck_param_returns_none_on_empty_string() {
        assert_eq!(pluck_param("", "key"), None);
    }
}
