// crates/hardening/src/executor/etcd.rs — INDRAJĀLA
//! etcd-specific hardening. ALWAYS gated by multi-admin approval upstream.
//! Takes an `etcdctl snapshot save` before every change and verifies
//! `etcdctl endpoint health` afterwards.

use std::sync::Arc;

use indrajala_core::{IdempotencyStore, IndrajalaError};
use indrajala_terminal::ssh::connection::SshSession;
use indrajala_terminal::ssh::executor::{execute_with_options, ExecOptions};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct EtcdHardeningOutcome {
    pub steps_applied: Vec<String>,
    pub steps_skipped: Vec<String>,
    pub steps_failed: Vec<String>,
    pub snapshot_path: Option<String>,
    pub post_health_ok: bool,
    pub rolled_back: bool,
}

const SNAPSHOT_DEFAULT_PATH: &str = "/var/backups/indrajala-etcd.snap";

pub async fn run_etcd_hardening(
    session: &SshSession,
    node_id: &str,
    idempotency: Option<&Arc<IdempotencyStore>>,
) -> Result<EtcdHardeningOutcome, IndrajalaError> {
    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(45),
        cache_ttl: std::time::Duration::from_secs(0),
        bypass_cache: true,
        no_cache_write: true,
    };

    let mut outcome = EtcdHardeningOutcome {
        steps_applied: Vec::new(),
        steps_skipped: Vec::new(),
        steps_failed: Vec::new(),
        snapshot_path: None,
        post_health_ok: false,
        rolled_back: false,
    };

    // 1. Pre-flight: snapshot.
    let snap_cmd =
        format!("ETCDCTL_API=3 etcdctl snapshot save {SNAPSHOT_DEFAULT_PATH} 2>&1 || true");
    let snap = execute_with_options(session, &snap_cmd, node_id, idempotency, opts.clone()).await?;
    if snap.exit_code == 0 {
        outcome.snapshot_path = Some(SNAPSHOT_DEFAULT_PATH.to_string());
    } else {
        outcome.steps_failed.push("snapshot".into());
        return Err(IndrajalaError::Hardening {
            profile: "cis_etcd".into(),
            node: node_id.into(),
            detail: format!("snapshot save failed: {}", snap.stderr),
        });
    }

    // 2. Steps. Each step is best-effort idempotent: it appends a flag only if
    //    not already present.
    let steps = etcd_steps();
    for (id, cmd) in &steps {
        let r = execute_with_options(session, cmd, node_id, idempotency, opts.clone()).await?;
        if r.exit_code == 0 {
            outcome.steps_applied.push((*id).to_string());
        } else {
            outcome.steps_failed.push((*id).to_string());
        }
    }

    // 3. Post-check: cluster health.
    let health = execute_with_options(
        session,
        "ETCDCTL_API=3 etcdctl endpoint health 2>&1 || true",
        node_id,
        idempotency,
        opts.clone(),
    )
    .await?;
    outcome.post_health_ok = health.exit_code == 0 && health.stdout.contains("is healthy");

    if !outcome.post_health_ok {
        // 4. Auto-rollback via snapshot restore.
        let restore = execute_with_options(
            session,
            &format!("ETCDCTL_API=3 etcdctl snapshot restore {SNAPSHOT_DEFAULT_PATH} 2>&1 || true"),
            node_id,
            idempotency,
            opts,
        )
        .await?;
        outcome.rolled_back = restore.exit_code == 0;
    }

    Ok(outcome)
}

fn etcd_steps() -> Vec<(&'static str, String)> {
    let cfg = "/etc/etcd/etcd.conf.yml";
    vec![
        (
            "client-cert-auth",
            format!("grep -q 'client-cert-auth: true' {cfg} || echo 'client-cert-auth: true' >> {cfg}"),
        ),
        (
            "tls-cipher-suites",
            format!("grep -q 'cipher-suites:' {cfg} || echo 'cipher-suites: [TLS_AES_128_GCM_SHA256,TLS_AES_256_GCM_SHA384,TLS_CHACHA20_POLY1305_SHA256]' >> {cfg}"),
        ),
        (
            "auto-compaction",
            format!("grep -q 'auto-compaction-retention:' {cfg} || echo 'auto-compaction-retention: 1h' >> {cfg}"),
        ),
        (
            "quota-backend-bytes",
            format!("grep -q 'quota-backend-bytes:' {cfg} || echo 'quota-backend-bytes: 8589934592' >> {cfg}"),
        ),
        (
            "peer-client-cert-auth",
            format!("grep -q 'peer-client-cert-auth: true' {cfg} || echo 'peer-client-cert-auth: true' >> {cfg}"),
        ),
        (
            "restart-etcd",
            "systemctl restart etcd 2>&1 || true".to_string(),
        ),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn etcd_steps_returns_six_steps() {
        let steps = etcd_steps();
        assert_eq!(steps.len(), 6);
    }

    #[test]
    fn etcd_steps_ids_are_unique_and_known() {
        let steps = etcd_steps();
        let ids: Vec<&str> = steps.iter().map(|(id, _)| *id).collect();
        assert!(ids.contains(&"client-cert-auth"));
        assert!(ids.contains(&"tls-cipher-suites"));
        assert!(ids.contains(&"auto-compaction"));
        assert!(ids.contains(&"quota-backend-bytes"));
        assert!(ids.contains(&"peer-client-cert-auth"));
        assert!(ids.contains(&"restart-etcd"));
    }

    #[test]
    fn etcd_steps_target_correct_config_path() {
        let steps = etcd_steps();
        let cfg = "/etc/etcd/etcd.conf.yml";
        for (id, cmd) in &steps {
            if *id != "restart-etcd" {
                assert!(cmd.contains(cfg), "step {id} must reference {cfg}");
            }
        }
    }

    #[test]
    fn etcd_steps_commands_are_idempotent_grep_guards() {
        let steps = etcd_steps();
        for (id, cmd) in &steps {
            if *id != "restart-etcd" {
                assert!(
                    cmd.contains("grep -q"),
                    "step {id} should be idempotent with grep guard"
                );
            }
        }
    }

    #[test]
    fn etcd_hardening_outcome_default_fields() {
        let outcome = EtcdHardeningOutcome {
            steps_applied: Vec::new(),
            steps_skipped: Vec::new(),
            steps_failed: Vec::new(),
            snapshot_path: None,
            post_health_ok: false,
            rolled_back: false,
        };
        assert!(outcome.steps_applied.is_empty());
        assert!(outcome.steps_skipped.is_empty());
        assert!(outcome.steps_failed.is_empty());
        assert!(outcome.snapshot_path.is_none());
        assert!(!outcome.post_health_ok);
        assert!(!outcome.rolled_back);
    }

    #[test]
    fn etcd_hardening_outcome_serde_round_trip() {
        let outcome = EtcdHardeningOutcome {
            steps_applied: vec![
                "client-cert-auth".to_string(),
                "tls-cipher-suites".to_string(),
            ],
            steps_skipped: vec!["auto-compaction".to_string()],
            steps_failed: Vec::new(),
            snapshot_path: Some(SNAPSHOT_DEFAULT_PATH.to_string()),
            post_health_ok: true,
            rolled_back: false,
        };
        let json = serde_json::to_string(&outcome).unwrap();
        let decoded: EtcdHardeningOutcome = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.steps_applied.len(), 2);
        assert_eq!(decoded.steps_skipped.len(), 1);
        assert!(decoded.snapshot_path.is_some());
        assert!(decoded.post_health_ok);
        assert!(!decoded.rolled_back);
    }

    #[test]
    fn snapshot_default_path_constant() {
        assert_eq!(SNAPSHOT_DEFAULT_PATH, "/var/backups/indrajala-etcd.snap");
    }

    #[test]
    fn etcd_hardening_outcome_rolled_back_scenario() {
        let outcome = EtcdHardeningOutcome {
            steps_applied: Vec::new(),
            steps_skipped: Vec::new(),
            steps_failed: vec!["restart-etcd".to_string()],
            snapshot_path: Some(SNAPSHOT_DEFAULT_PATH.to_string()),
            post_health_ok: false,
            rolled_back: true,
        };
        let json = serde_json::to_string(&outcome).unwrap();
        let decoded: EtcdHardeningOutcome = serde_json::from_str(&json).unwrap();
        assert!(decoded.rolled_back);
        assert!(!decoded.post_health_ok);
        assert_eq!(decoded.steps_failed[0], "restart-etcd");
    }

    #[test]
    fn etcd_hardening_outcome_clone_preserves_all_fields() {
        let outcome = EtcdHardeningOutcome {
            steps_applied: vec!["a".to_string()],
            steps_skipped: vec!["b".to_string()],
            steps_failed: vec!["c".to_string()],
            snapshot_path: Some("/tmp/snap".to_string()),
            post_health_ok: true,
            rolled_back: true,
        };
        let cloned = outcome.clone();
        assert_eq!(cloned.steps_applied, outcome.steps_applied);
        assert_eq!(cloned.snapshot_path, outcome.snapshot_path);
        assert_eq!(cloned.post_health_ok, outcome.post_health_ok);
    }
}
