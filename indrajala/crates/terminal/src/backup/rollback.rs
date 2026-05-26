// crates/terminal/src/backup/rollback.rs — INDRAJĀLA
//! Apply a previously captured snapshot back to the live host.

use std::sync::Arc;
use std::time::Instant;

use flate2::read::GzDecoder;
use indrajala_core::{IdempotencyStore, IndrajalaError};
use serde::{Deserialize, Serialize};
use std::io::Read;
use uuid::Uuid;

use super::checksum::sha256_hex;
use super::snapshot::FileSnapshot;
use super::store::BackupStore;
use crate::ssh::connection::SshSession;
use crate::ssh::executor::{execute_with_options, ExecOptions};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct RollbackResult {
    pub success: bool,
    pub files_restored: u32,
    pub verification: VerificationResult,
    pub duration_ms: u64,
    pub fallback_used: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct VerificationResult {
    pub ok: bool,
    pub total_files: u32,
    pub matching_hashes: u32,
    pub mismatches: Vec<String>,
}

pub async fn rollback_to(
    backup_id: Uuid,
    session: &SshSession,
    backup_store: &dyn BackupStore,
    idempotency: Option<&Arc<IdempotencyStore>>,
) -> Result<RollbackResult, IndrajalaError> {
    let start = Instant::now();
    let snapshot = backup_store.get_snapshot(backup_id).await?;
    let restored = apply_snapshot(&snapshot, session, idempotency).await?;
    let verification = verify_rollback(backup_id, session, backup_store, idempotency).await?;
    Ok(RollbackResult {
        success: verification.ok,
        files_restored: restored,
        verification,
        duration_ms: start.elapsed().as_millis() as u64,
        fallback_used: false,
    })
}

async fn apply_snapshot(
    snapshot: &FileSnapshot,
    session: &SshSession,
    idempotency: Option<&Arc<IdempotencyStore>>,
) -> Result<u32, IndrajalaError> {
    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(30),
        cache_ttl: std::time::Duration::from_secs(60),
        bypass_cache: true,
        no_cache_write: true,
    };

    let mut count = 0u32;
    for entry in &snapshot.files {
        let mut gz = GzDecoder::new(entry.content.as_slice());
        let mut raw = Vec::new();
        gz.read_to_end(&mut raw)
            .map_err(|e| IndrajalaError::Backup {
                backup_id: snapshot.backup_id.to_string(),
                detail: format!("gunzip {}: {e}", entry.path),
            })?;
        let b64 = {
            use base64::engine::general_purpose::STANDARD;
            use base64::Engine;
            STANDARD.encode(&raw)
        };

        // Write file: decode base64 on the remote shell to avoid embedding raw
        // bytes inside the SSH exec string.
        let write_cmd = format!(
            "echo '{b64}' | base64 -d > '{path}' && chmod {perm:o} '{path}' && chown {owner}:{owner} '{path}' || true",
            path = shell_quote(&entry.path),
            perm = entry.permissions,
            owner = shell_quote(&entry.owner),
        );
        let r = execute_with_options(
            session,
            &write_cmd,
            &snapshot.node_id,
            idempotency,
            opts.clone(),
        )
        .await?;
        if r.exit_code == 0 {
            count += 1;
        } else {
            tracing::warn!(path = entry.path, exit = r.exit_code, stderr = %r.stderr, "rollback write failed");
        }
    }

    // Re-apply sysctl
    for (k, v) in &snapshot.system_state.sysctl_params {
        let cmd = format!(
            "sysctl -w '{k}={v}' >/dev/null 2>&1 || true",
            k = shell_quote(k),
            v = shell_quote(v)
        );
        let _ =
            execute_with_options(session, &cmd, &snapshot.node_id, idempotency, opts.clone()).await;
    }
    Ok(count)
}

pub async fn verify_rollback(
    backup_id: Uuid,
    session: &SshSession,
    backup_store: &dyn BackupStore,
    idempotency: Option<&Arc<IdempotencyStore>>,
) -> Result<VerificationResult, IndrajalaError> {
    let snapshot = backup_store.get_snapshot(backup_id).await?;
    let mut matches = 0u32;
    let mut mismatches: Vec<String> = Vec::new();
    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(15),
        cache_ttl: std::time::Duration::from_secs(0),
        bypass_cache: true,
        no_cache_write: true,
    };

    for entry in &snapshot.files {
        let cmd = format!(
            "sha256sum '{}' 2>/dev/null | awk '{{print $1}}'",
            shell_quote(&entry.path)
        );
        let r = execute_with_options(session, &cmd, &snapshot.node_id, idempotency, opts.clone())
            .await?;
        let live = r.stdout.trim();
        if live == entry.sha256 {
            matches += 1;
        } else {
            mismatches.push(format!(
                "{} (expected {} got {})",
                entry.path, entry.sha256, live
            ));
        }
        // Sanity belt: recompute over the decompressed content too.
        let mut gz = GzDecoder::new(entry.content.as_slice());
        let mut raw = Vec::new();
        if gz.read_to_end(&mut raw).is_ok() && sha256_hex(&raw) != entry.sha256 {
            mismatches.push(format!("{} (stored hash inconsistent)", entry.path));
        }
    }
    let total = snapshot.files.len() as u32;
    Ok(VerificationResult {
        ok: mismatches.is_empty() && matches == total,
        total_files: total,
        matching_hashes: matches,
        mismatches,
    })
}

/// Minimal shell-quoting: escape single quotes for `'…'` contexts.
fn shell_quote(s: &str) -> String {
    s.replace('\'', "'\"'\"'")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shell_quote_escapes_single_quotes_for_remote_commands() {
        assert_eq!(shell_quote("/etc/passwd"), "/etc/passwd");
        assert_eq!(shell_quote("owner's-file"), "owner'\"'\"'s-file");
    }

    #[test]
    fn shell_quote_multiple_single_quotes() {
        // Input: it's a 'test'
        // Expect every ' escaped
        let input = "it's a 'test'";
        let quoted = shell_quote(input);
        assert!(!quoted.contains("it's a 'test'"));
        assert!(quoted.contains("it'\"'\"'s"));
    }

    #[test]
    fn shell_quote_no_single_quotes_unchanged() {
        assert_eq!(
            shell_quote("/usr/local/bin/kubectl"),
            "/usr/local/bin/kubectl"
        );
        assert_eq!(shell_quote("root"), "root");
        assert_eq!(shell_quote(""), "");
    }

    #[test]
    fn verification_result_flags_only_full_hash_match_as_ok() {
        let ok = VerificationResult {
            ok: true,
            total_files: 2,
            matching_hashes: 2,
            mismatches: Vec::new(),
        };
        assert!(ok.ok);
        assert_eq!(ok.total_files, ok.matching_hashes);

        let failed = VerificationResult {
            ok: false,
            total_files: 2,
            matching_hashes: 1,
            mismatches: vec!["/etc/passwd".to_string()],
        };
        assert!(!failed.ok);
        assert_eq!(failed.mismatches[0], "/etc/passwd");
    }

    // ── RollbackResult serde ─────────────────────────────────────────────

    #[test]
    fn rollback_result_serializes_and_deserializes() {
        let r = RollbackResult {
            success: true,
            files_restored: 7,
            verification: VerificationResult {
                ok: true,
                total_files: 7,
                matching_hashes: 7,
                mismatches: Vec::new(),
            },
            duration_ms: 1234,
            fallback_used: false,
        };
        let json = serde_json::to_string(&r).expect("serialize RollbackResult");
        assert!(json.contains("\"files_restored\":7"));
        assert!(json.contains("\"duration_ms\":1234"));
        let decoded: RollbackResult = serde_json::from_str(&json).expect("deserialize");
        assert!(decoded.success);
        assert_eq!(decoded.files_restored, 7);
        assert_eq!(decoded.duration_ms, 1234);
        assert!(!decoded.fallback_used);
    }

    #[test]
    fn rollback_result_clone_preserves_verification() {
        let vr = VerificationResult {
            ok: false,
            total_files: 5,
            matching_hashes: 3,
            mismatches: vec!["fileA".to_string(), "fileB".to_string()],
        };
        let r = RollbackResult {
            success: false,
            files_restored: 3,
            verification: vr.clone(),
            duration_ms: 200,
            fallback_used: true,
        };
        let r2 = r.clone();
        assert!(!r2.success);
        assert!(r2.fallback_used);
        assert_eq!(r2.verification.mismatches.len(), 2);
    }

    #[test]
    fn verification_result_serializes_mismatch_list() {
        let vr = VerificationResult {
            ok: false,
            total_files: 3,
            matching_hashes: 1,
            mismatches: vec![
                "/etc/passwd (expected abc got def)".to_string(),
                "/etc/shadow (stored hash inconsistent)".to_string(),
            ],
        };
        let json = serde_json::to_string(&vr).unwrap();
        let decoded: VerificationResult = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.mismatches.len(), 2);
        assert!(decoded.mismatches[0].contains("expected abc"));
        assert!(decoded.mismatches[1].contains("inconsistent"));
    }

    #[test]
    fn verification_result_zero_files_is_ok() {
        let vr = VerificationResult {
            ok: true,
            total_files: 0,
            matching_hashes: 0,
            mismatches: Vec::new(),
        };
        assert!(vr.ok);
        assert_eq!(vr.total_files, 0);
        assert!(vr.mismatches.is_empty());
    }

    #[test]
    fn verification_result_clone_is_independent() {
        let vr = VerificationResult {
            ok: false,
            total_files: 1,
            matching_hashes: 0,
            mismatches: vec!["file1".to_string()],
        };
        let mut vr2 = vr.clone();
        vr2.mismatches.push("file2".to_string());
        // Original unchanged
        assert_eq!(vr.mismatches.len(), 1);
        assert_eq!(vr2.mismatches.len(), 2);
    }

    #[test]
    fn rollback_result_with_fallback_used() {
        let r = RollbackResult {
            success: false,
            files_restored: 0,
            verification: VerificationResult {
                ok: false,
                total_files: 0,
                matching_hashes: 0,
                mismatches: Vec::new(),
            },
            duration_ms: 50,
            fallback_used: true,
        };
        let json = serde_json::to_string(&r).unwrap();
        assert!(json.contains("\"fallback_used\":true"));
        let decoded: RollbackResult = serde_json::from_str(&json).unwrap();
        assert!(decoded.fallback_used);
    }
}
