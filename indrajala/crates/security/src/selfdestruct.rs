use anyhow::Result;
use blake3;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::time;
use tracing::{error, info, warn};

pub fn compute_binary_hash() -> Result<String> {
    let exe_path = std::env::current_exe()?;
    let bytes = std::fs::read(&exe_path)?;
    Ok(blake3::hash(&bytes).to_hex().to_string())
}

#[cfg(target_os = "linux")]
pub fn is_debugger_present() -> bool {
    if let Ok(status) = std::fs::read_to_string("/proc/self/status") {
        for line in status.lines() {
            if line.starts_with("TracerPid:") {
                let pid: i64 = line
                    .split(':')
                    .next_back()
                    .and_then(|s| s.trim().parse().ok())
                    .unwrap_or(0);
                return pid != 0;
            }
        }
    }
    false
}

#[cfg(not(target_os = "linux"))]
pub fn is_debugger_present() -> bool {
    false
}

pub fn check_integrity(expected_hash: &str) -> bool {
    if expected_hash.is_empty() {
        return true;
    }
    match compute_binary_hash() {
        Ok(actual) => {
            if actual != expected_hash {
                error!(expected = expected_hash, actual = %actual,
                       "INTEGRITY VIOLATION: Binary tampered!");
                return false;
            }
            true
        }
        Err(e) => {
            warn!("Binary hash check skipped (transient): {e}");
            true
        }
    }
}

fn secure_wipe_file(path: &Path) -> Result<()> {
    use std::io::Write;
    if let Ok(mut f) = std::fs::OpenOptions::new().write(true).open(path) {
        let size = f.metadata().map(|m| m.len()).unwrap_or(4096) as usize;
        for pass in &[0x00u8, 0xFFu8, 0xABu8] {
            let buf = vec![*pass; size];
            let _ = f.write_all(&buf);
            let _ = f.flush();
        }
    }
    std::fs::remove_file(path)?;
    Ok(())
}

pub async fn self_destruct(reason: &str, sensitive_paths: &[PathBuf]) {
    error!("⚠ SELF-DESTRUCT INITIATED: {reason}");

    for path in sensitive_paths {
        if path.exists() {
            match secure_wipe_file(path) {
                Ok(_) => info!("Wiped: {}", path.display()),
                Err(e) => error!("Failed to wipe {}: {e}", path.display()),
            }
        }
    }

    error!("Self-destruct complete. System exiting.");
    std::process::exit(1);
}

pub async fn run_integrity_monitor(
    expected_hash: String,
    check_interval_seconds: u64,
    sensitive_paths: Vec<PathBuf>,
) {
    let mut ticker = time::interval(Duration::from_secs(check_interval_seconds));
    let mut debugger_strikes = 0u32;

    loop {
        ticker.tick().await;

        if !check_integrity(&expected_hash) {
            self_destruct("Binary integrity check failed", &sensitive_paths).await;
            return;
        }

        if is_debugger_present() {
            debugger_strikes += 1;
            warn!("Debugger detected! Strike {}/3", debugger_strikes);
            if debugger_strikes >= 3 {
                self_destruct("Debugger detected 3 times", &sensitive_paths).await;
                return;
            }
        } else {
            debugger_strikes = 0;
        }

        info!("Integrity check passed");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn binary_hash_and_integrity_empty_hash_are_safe() {
        let hash = compute_binary_hash().unwrap();
        assert_eq!(hash.len(), 64);
        assert!(check_integrity(""));
        assert!(!check_integrity("definitely-not-the-current-binary-hash"));
        assert!(!is_debugger_present());
    }

    #[test]
    fn check_integrity_passes_with_correct_hash() {
        let hash = compute_binary_hash().unwrap();
        assert!(check_integrity(&hash));
    }

    #[test]
    fn check_integrity_returns_true_for_empty_expected() {
        assert!(check_integrity(""));
    }

    #[test]
    fn check_integrity_returns_false_for_wrong_hash() {
        assert!(!check_integrity(
            "0000000000000000000000000000000000000000000000000000000000000000"
        ));
    }

    #[test]
    fn binary_hash_is_hex_64_chars() {
        let hash = compute_binary_hash().unwrap();
        assert_eq!(hash.len(), 64);
        assert!(hash.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn is_debugger_present_returns_bool() {
        // Just verify it doesn't panic — actual value depends on runtime
        let _ = is_debugger_present();
    }

    #[test]
    fn secure_wipe_removes_existing_file_and_reports_missing_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("secret.txt");
        std::fs::write(&path, b"cluster-token").unwrap();
        secure_wipe_file(&path).unwrap();
        assert!(!path.exists());

        let missing = dir.path().join("missing.txt");
        assert!(secure_wipe_file(&missing).is_err());
    }

    #[test]
    fn secure_wipe_handles_large_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("large.bin");
        let data = vec![0xABu8; 8192];
        std::fs::write(&path, &data).unwrap();
        secure_wipe_file(&path).unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn secure_wipe_handles_empty_file() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("empty.txt");
        std::fs::write(&path, b"").unwrap();
        secure_wipe_file(&path).unwrap();
        assert!(!path.exists());
    }
}
