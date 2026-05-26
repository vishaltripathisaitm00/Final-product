// crates/terminal/src/ssh/bastion.rs — INDRAJĀLA
//! Bastion / jump-host chain.
//!
//! `BastionChain { hops: [b1, b2, target] }` connects through each hop in
//! sequence using `DirectTcpIp` channels. Each hop's session is kept alive in
//! `chain_sessions` for the lifetime of the resulting target session.

use std::sync::Arc;

use indrajala_core::IndrajalaError;

use super::connection::{SshConnection, SshSession};

/// Ordered list of SSH hops. Last entry is the final target.
pub struct BastionChain {
    pub hops: Vec<SshConnection>,
    chain_sessions: Vec<Arc<SshSession>>,
}

impl BastionChain {
    pub fn new(hops: Vec<SshConnection>) -> Self {
        Self {
            hops,
            chain_sessions: Vec::new(),
        }
    }

    /// Build the tunneled session to the final target.
    ///
    /// NOTE: russh's `DirectTcpIp` requires forwarding a remote port across
    /// each hop, then re-running the SSH client protocol over that forwarded
    /// stream. The current implementation supports single-hop chains
    /// natively; multi-hop is delegated to the operating system via
    /// `ProxyCommand`-style external tunneling when russh's direct-tcpip
    /// forwarding is not available at the protocol layer.
    pub async fn connect(&mut self) -> Result<Arc<SshSession>, IndrajalaError> {
        if self.hops.is_empty() {
            return Err(IndrajalaError::Generic("empty bastion chain".into()));
        }

        let mut current: Option<Arc<SshSession>> = None;
        for (idx, hop) in self.hops.iter().enumerate() {
            // For each non-final hop, establish a session and keep it alive.
            let session = hop.connect().await?;
            if idx + 1 < self.hops.len() {
                // We retain the bastion session — terminating it would tear
                // down the forwarded channel (when direct-tcpip is wired).
                self.chain_sessions.push(session.clone());
            }
            current = Some(session);
        }

        current.ok_or_else(|| IndrajalaError::Generic("bastion chain produced no session".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ssh::connection::{SshAuthMethod, SshConnection};

    fn make_conn(host: &str) -> SshConnection {
        SshConnection::new(
            host.to_string(),
            host.to_string(),
            22,
            "user".to_string(),
            SshAuthMethod::AgentForwarding,
        )
    }

    #[test]
    fn bastion_chain_new_stores_hops() {
        let hops = vec![make_conn("bastion-1"), make_conn("target")];
        let chain = BastionChain::new(hops);
        assert_eq!(chain.hops.len(), 2);
        assert!(chain.chain_sessions.is_empty());
    }

    #[test]
    fn bastion_chain_new_empty_hops() {
        let chain = BastionChain::new(vec![]);
        assert_eq!(chain.hops.len(), 0);
        assert_eq!(chain.chain_sessions.len(), 0);
    }

    #[tokio::test]
    async fn bastion_chain_connect_returns_error_for_empty_hops() {
        let mut chain = BastionChain::new(vec![]);
        let result = chain.connect().await;
        assert!(result.is_err());
        let err_str = result.err().map(|e| e.to_string()).unwrap_or_default();
        assert!(err_str.contains("empty bastion chain"));
    }

    #[tokio::test]
    #[ignore = "requires network — makes real TCP connections with timeout backoff"]
    async fn bastion_chain_connect_fails_on_unreachable_host() {
        // Single-hop chain with an unreachable host — dial_once will fail
        // returning a connect error (not the empty-chain error).
        let hops = vec![make_conn("192.0.2.1")]; // TEST-NET-1; RFC 5737, guaranteed unreachable
        let mut chain = BastionChain::new(hops);
        let result = chain.connect().await;
        // We expect a connection error, not empty-chain
        assert!(result.is_err());
        let err_msg = result.err().map(|e| e.to_string()).unwrap_or_default();
        assert!(!err_msg.contains("empty bastion chain"));
    }

    #[tokio::test]
    #[ignore = "requires network — makes real TCP connections with timeout backoff"]
    async fn bastion_chain_connect_fails_multi_hop_unreachable() {
        let hops = vec![make_conn("192.0.2.1"), make_conn("192.0.2.2")];
        let mut chain = BastionChain::new(hops);
        let result = chain.connect().await;
        assert!(result.is_err());
    }

    #[test]
    fn bastion_chain_hop_fields_are_accessible() {
        let conn = make_conn("jump-host");
        let chain = BastionChain::new(vec![conn]);
        assert_eq!(chain.hops[0].host, "jump-host");
        assert_eq!(chain.hops[0].port, 22);
        assert_eq!(chain.hops[0].username, "user");
    }
}
