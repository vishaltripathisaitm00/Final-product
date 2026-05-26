// crates/terminal/src/ssh/connection.rs — INDRAJĀLA
//! SSH connection metadata, auth methods, and dial logic.
//!
//! Builds on `russh` 0.44 client. Connect uses exponential backoff with
//! bounded jitter (3 attempts, 200ms / 400ms / 800ms base + 0..500ms jitter).
//! `SshSession` wraps `russh::client::Handle<ClientHandler>` behind a `Mutex`
//! so concurrent channels can be opened from multiple tasks.

use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::{DateTime, Utc};
use indrajala_core::IndrajalaError;
use rand::Rng;
use russh::client::{self, Handle};
use russh::keys::decode_secret_key;
use russh::keys::key::PublicKey;
use secrecy::{ExposeSecret, SecretString};
use serde::{Deserialize, Serialize};
use tokio::sync::Mutex;
use tokio::time::timeout;
use uuid::Uuid;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(15);
const MAX_RETRIES: u32 = 3;
const BASE_BACKOFF_MS: u64 = 200;

/// Connection metadata. Secrets are NOT exposed in serde output — the `auth_method`
/// field is `#[serde(skip)]` so this struct can be sent to clients safely.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SshConnection {
    pub id: Uuid,
    pub name: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(skip)]
    pub auth_method: SshAuthMethod,
    pub created_at: DateTime<Utc>,
    pub last_used: Option<DateTime<Utc>>,
}

impl SshConnection {
    pub fn new(
        name: String,
        host: String,
        port: u16,
        username: String,
        auth: SshAuthMethod,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            name,
            host,
            port,
            username,
            auth_method: auth,
            created_at: Utc::now(),
            last_used: None,
        }
    }

    /// Dial the target, authenticate, return an Arc'd session.
    /// Retries up to `MAX_RETRIES` times with exponential backoff + jitter.
    pub async fn connect(&self) -> Result<Arc<SshSession>, IndrjalaSshError> {
        let mut last_err: Option<IndrjalaSshError> = None;
        for attempt in 0..MAX_RETRIES {
            match self.dial_once().await {
                Ok(s) => return Ok(s),
                Err(e) => {
                    tracing::warn!(
                        host = %self.host,
                        port = self.port,
                        attempt = attempt + 1,
                        error = %e,
                        "ssh dial failed; backing off"
                    );
                    last_err = Some(e);
                    if attempt + 1 < MAX_RETRIES {
                        let base = BASE_BACKOFF_MS << attempt;
                        let jitter: u64 = rand::thread_rng().gen_range(0..500);
                        tokio::time::sleep(Duration::from_millis(base + jitter)).await;
                    }
                }
            }
        }
        Err(last_err.unwrap_or_else(|| IndrjalaSshError::msg("unknown dial failure")))
    }

    /// Test connection without registering a long-lived session.
    pub async fn test(&self) -> ConnectionTestResult {
        let start = Instant::now();
        match self.dial_once().await {
            Ok(_session) => ConnectionTestResult {
                success: true,
                latency_ms: start.elapsed().as_millis() as u64,
                server_banner: None,
                error: None,
            },
            Err(e) => ConnectionTestResult {
                success: false,
                latency_ms: start.elapsed().as_millis() as u64,
                server_banner: None,
                error: Some(e.to_string()),
            },
        }
    }

    async fn dial_once(&self) -> Result<Arc<SshSession>, IndrjalaSshError> {
        let config = Arc::new(client::Config {
            inactivity_timeout: Some(Duration::from_secs(3600)),
            ..Default::default()
        });
        let target = format!("{}:{}", self.host, self.port);
        let handler = ClientHandler {};

        let mut handle = timeout(
            CONNECT_TIMEOUT,
            client::connect(config, target.as_str(), handler),
        )
        .await
        .map_err(|_| IndrjalaSshError::msg("tcp/ssh handshake timeout"))?
        .map_err(|e| IndrjalaSshError::msg(format!("dial error: {e}")))?;

        let authed = match &self.auth_method {
            SshAuthMethod::Password(pw) => handle
                .authenticate_password(self.username.clone(), pw.expose_secret().clone())
                .await
                .map_err(|e| IndrjalaSshError::msg(format!("password auth: {e}")))?,
            SshAuthMethod::PrivateKey { pem, passphrase } => {
                let pass: Option<&str> = passphrase.as_ref().map(|s| s.expose_secret().as_str());
                let key = decode_secret_key(pem.expose_secret(), pass)
                    .map_err(|e| IndrjalaSshError::msg(format!("decode key: {e}")))?;
                handle
                    .authenticate_publickey(self.username.clone(), Arc::new(key))
                    .await
                    .map_err(|e| IndrjalaSshError::msg(format!("publickey auth: {e}")))?
            }
            SshAuthMethod::AgentForwarding => {
                return Err(IndrjalaSshError::msg(
                    "ssh-agent forwarding requires an agent socket; not yet wired",
                ));
            }
        };

        if !authed {
            return Err(IndrjalaSshError::msg(format!(
                "authentication rejected for user '{}'",
                self.username
            )));
        }

        Ok(Arc::new(SshSession::new(handle)))
    }
}

/// Auth method — secrets wrapped in `SecretString`.
#[derive(Clone, Default)]
pub enum SshAuthMethod {
    Password(SecretString),
    PrivateKey {
        pem: SecretString,
        passphrase: Option<SecretString>,
    },
    #[default]
    AgentForwarding,
}

impl std::fmt::Debug for SshAuthMethod {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Password(_) => f.write_str("SshAuthMethod::Password(<redacted>)"),
            Self::PrivateKey { .. } => f.write_str("SshAuthMethod::PrivateKey(<redacted>)"),
            Self::AgentForwarding => f.write_str("SshAuthMethod::AgentForwarding"),
        }
    }
}

/// Result of a probe connect.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ConnectionTestResult {
    pub success: bool,
    pub latency_ms: u64,
    pub server_banner: Option<String>,
    pub error: Option<String>,
}

/// Active SSH session — wraps a `russh` handle behind a Mutex so multiple
/// callers (executor + WebSocket bridge + recorder) can open distinct
/// channels safely.
pub struct SshSession {
    inner: Mutex<Handle<ClientHandler>>,
    opened_at: DateTime<Utc>,
    session_id: Uuid,
}

impl SshSession {
    pub fn new(handle: Handle<ClientHandler>) -> Self {
        Self {
            inner: Mutex::new(handle),
            opened_at: Utc::now(),
            session_id: Uuid::new_v4(),
        }
    }

    pub fn id(&self) -> Uuid {
        self.session_id
    }

    pub fn opened_at(&self) -> DateTime<Utc> {
        self.opened_at
    }

    pub fn handle(&self) -> SshSessionHandle<'_> {
        SshSessionHandle { inner: &self.inner }
    }
}

/// Borrowed handle returned by [`SshSession::handle`]; lock is acquired lazily
/// on `lock()`.
pub struct SshSessionHandle<'a> {
    inner: &'a Mutex<Handle<ClientHandler>>,
}

impl<'a> SshSessionHandle<'a> {
    pub async fn lock(&'a self) -> tokio::sync::MutexGuard<'a, Handle<ClientHandler>> {
        self.inner.lock().await
    }
}

/// Minimal russh client handler — accepts the server key. In production a
/// stricter policy (TOFU registry, known-hosts file, CA cert) should be
/// configured via `SshConnectionStore::known_hosts`.
pub struct ClientHandler;

#[async_trait::async_trait]
impl client::Handler for ClientHandler {
    type Error = russh::Error;

    async fn check_server_key(
        &mut self,
        _server_public_key: &PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

/// Internal SSH error helper — converts to [`IndrajalaError::Ssh`].
#[derive(Debug)]
pub struct IndrjalaSshError {
    detail: String,
}

impl IndrjalaSshError {
    pub fn msg<S: Into<String>>(s: S) -> Self {
        Self { detail: s.into() }
    }
}

impl std::fmt::Display for IndrjalaSshError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.detail)
    }
}

impl std::error::Error for IndrjalaSshError {}

impl From<IndrjalaSshError> for IndrajalaError {
    fn from(e: IndrjalaSshError) -> Self {
        IndrajalaError::Ssh {
            node: String::new(),
            detail: e.detail,
        }
    }
}

/// Helper for handlers that know the node id.
pub fn ssh_err(node: impl Into<String>, detail: impl Into<String>) -> IndrajalaError {
    IndrajalaError::Ssh {
        node: node.into(),
        detail: detail.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use secrecy::ExposeSecret;

    #[test]
    fn connection_metadata_serializes_without_secret_auth_material() {
        let conn = SshConnection::new(
            "prod".to_string(),
            "10.0.0.10".to_string(),
            2222,
            "ubuntu".to_string(),
            SshAuthMethod::Password(SecretString::new("super-secret".to_string())),
        );
        assert_eq!(conn.name, "prod");
        assert_eq!(conn.host, "10.0.0.10");
        assert_eq!(conn.port, 2222);
        assert_eq!(conn.username, "ubuntu");
        assert!(matches!(conn.auth_method, SshAuthMethod::Password(_)));

        let debug = format!("{:?}", conn.auth_method);
        assert!(debug.contains("<redacted>"));
        assert!(!debug.contains("super-secret"));

        let json = serde_json::to_string(&conn).unwrap();
        assert!(json.contains("10.0.0.10"));
        assert!(!json.contains("super-secret"));
        assert!(!json.contains("auth_method"));

        let restored: SshConnection = serde_json::from_str(&json).unwrap();
        assert!(matches!(
            restored.auth_method,
            SshAuthMethod::AgentForwarding
        ));
    }

    #[test]
    fn auth_method_defaults_and_ssh_errors_are_stable() {
        assert!(matches!(
            SshAuthMethod::default(),
            SshAuthMethod::AgentForwarding
        ));
        let key = SshAuthMethod::PrivateKey {
            pem: SecretString::new("pem".to_string()),
            passphrase: Some(SecretString::new("phrase".to_string())),
        };
        assert!(format!("{key:?}").contains("<redacted>"));
        if let SshAuthMethod::PrivateKey { passphrase, .. } = key {
            assert_eq!(passphrase.unwrap().expose_secret(), "phrase");
        }

        let ssh_error = IndrjalaSshError::msg("dial refused");
        assert_eq!(ssh_error.to_string(), "dial refused");
        let core_error: IndrajalaError = ssh_err("node-a", "auth failed");
        assert!(core_error.to_string().contains("node-a"));
        assert!(core_error.to_string().contains("auth failed"));
    }

    // ── SshConnection builder ────────────────────────────────────────────

    #[test]
    fn ssh_connection_new_populates_all_fields() {
        let conn = SshConnection::new(
            "staging".to_string(),
            "10.10.0.5".to_string(),
            22,
            "deploy".to_string(),
            SshAuthMethod::AgentForwarding,
        );
        assert_eq!(conn.name, "staging");
        assert_eq!(conn.host, "10.10.0.5");
        assert_eq!(conn.port, 22);
        assert_eq!(conn.username, "deploy");
        assert!(conn.last_used.is_none());
    }

    #[test]
    fn ssh_connection_id_is_unique_per_instance() {
        let c1 = SshConnection::new(
            "a".to_string(),
            "h".to_string(),
            22,
            "u".to_string(),
            SshAuthMethod::AgentForwarding,
        );
        let c2 = SshConnection::new(
            "a".to_string(),
            "h".to_string(),
            22,
            "u".to_string(),
            SshAuthMethod::AgentForwarding,
        );
        assert_ne!(c1.id, c2.id);
    }

    #[test]
    fn ssh_connection_serialises_without_auth_field_present() {
        let conn = SshConnection::new(
            "ci".to_string(),
            "ci.host".to_string(),
            2222,
            "runner".to_string(),
            SshAuthMethod::PrivateKey {
                pem: SecretString::new("MYPEM".to_string()),
                passphrase: None,
            },
        );
        let json = serde_json::to_string(&conn).unwrap();
        assert!(!json.contains("MYPEM"));
        assert!(!json.contains("private_key"));
        assert!(json.contains("ci.host"));
    }

    // ── ConnectionTestResult ─────────────────────────────────────────────

    #[test]
    fn connection_test_result_success_serialization() {
        let r = ConnectionTestResult {
            success: true,
            latency_ms: 12,
            server_banner: Some("SSH-2.0-OpenSSH_8.9".to_string()),
            error: None,
        };
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("SSH-2.0-OpenSSH_8.9"));
        assert!(json.contains("\"success\":true"));
        let decoded: ConnectionTestResult = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.latency_ms, 12);
        assert!(decoded.success);
        assert!(decoded.error.is_none());
    }

    #[test]
    fn connection_test_result_failure_serialization() {
        let r = ConnectionTestResult {
            success: false,
            latency_ms: 15001,
            server_banner: None,
            error: Some("timeout".to_string()),
        };
        let json = serde_json::to_string(&r).unwrap();
        let decoded: ConnectionTestResult = serde_json::from_str(&json).unwrap();
        assert!(!decoded.success);
        assert_eq!(decoded.error.as_deref(), Some("timeout"));
    }

    #[test]
    fn connection_test_result_clone_works() {
        let r = ConnectionTestResult {
            success: true,
            latency_ms: 5,
            server_banner: None,
            error: None,
        };
        let r2 = r.clone();
        assert_eq!(r2.latency_ms, 5);
    }

    // ── IndrjalaSshError ─────────────────────────────────────────────────

    #[test]
    fn indrjala_ssh_error_displays_detail() {
        let e = IndrjalaSshError::msg("host key mismatch");
        assert_eq!(e.to_string(), "host key mismatch");
    }

    #[test]
    fn indrjala_ssh_error_debug_contains_detail() {
        let e = IndrjalaSshError::msg("conn refused");
        assert!(format!("{e:?}").contains("conn refused"));
    }

    #[test]
    fn indrjala_ssh_error_converts_to_indrajala_error() {
        let e = IndrjalaSshError::msg("bad auth");
        let core: IndrajalaError = e.into();
        assert!(core.to_string().contains("bad auth"));
    }

    #[test]
    fn ssh_err_helper_builds_ssh_variant() {
        let e = ssh_err("node-prod", "authentication failed");
        match e {
            IndrajalaError::Ssh { node, detail } => {
                assert_eq!(node, "node-prod");
                assert_eq!(detail, "authentication failed");
            }
            _ => panic!("expected Ssh variant"),
        }
    }

    // ── SshAuthMethod Debug (no secrets leaked) ──────────────────────────

    #[test]
    fn ssh_auth_method_password_debug_does_not_leak_value() {
        let pw = SshAuthMethod::Password(SecretString::new("my-super-pw".to_string()));
        let dbg = format!("{pw:?}");
        assert!(dbg.contains("<redacted>"));
        assert!(!dbg.contains("my-super-pw"));
    }

    #[test]
    fn ssh_auth_method_private_key_without_passphrase() {
        let k = SshAuthMethod::PrivateKey {
            pem: SecretString::new("-----BEGIN RSA PRIVATE KEY-----".to_string()),
            passphrase: None,
        };
        let dbg = format!("{k:?}");
        assert!(dbg.contains("<redacted>"));
        assert!(!dbg.contains("BEGIN RSA"));
        if let SshAuthMethod::PrivateKey { passphrase, .. } = k {
            assert!(passphrase.is_none());
        }
    }

    #[test]
    fn ssh_auth_method_agent_forwarding_debug() {
        let a = SshAuthMethod::AgentForwarding;
        assert!(format!("{a:?}").contains("AgentForwarding"));
    }

    // ── SshConnection: non-network paths ─────────────────────────────────

    #[tokio::test]
    async fn ssh_connection_test_fails_gracefully_on_unreachable_host() {
        // test() should return a ConnectionTestResult with success=false
        // rather than panicking on connect failure.
        // Use a loopback address with a port that should refuse connections.
        let conn = SshConnection::new(
            "test".to_string(),
            "127.0.0.1".to_string(),
            19922, // unlikely to be bound
            "test".to_string(),
            SshAuthMethod::AgentForwarding,
        );
        let result = conn.test().await;
        // Either succeeds (if something is bound) or fails — no panic either way.
        if !result.success {
            assert!(result.error.is_some());
        }
    }
}
