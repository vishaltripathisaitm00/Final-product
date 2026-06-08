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

// ── IPMI BMC hardware zeroization ─────────────────────────────────────────────

/// Hardware zeroization via IPMI/BMC.
///
/// Invokes `ipmitool` to issue a BMC chassis hard-reset and, optionally,
/// to write known-bad data to the NVRAM/FRU area, rendering the node
/// unbootable until re-provisioned.
///
/// When `dry_run = true` (or when `ipmitool` is absent) the commands are
/// logged but not executed — safe for CI and test environments.
#[derive(Debug, Clone)]
pub struct IpmiZeroizer {
    /// BMC hostname or IP (e.g. `"bmc.rack3.local"`)
    pub bmc_host: String,
    /// IPMI username
    pub username: String,
    /// IPMI password
    pub password: String,
    /// When true: log commands but do not execute them.
    pub dry_run: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ZeroizeOutcome {
    /// Commands were skipped (dry_run or ipmitool not found).
    DryRun,
    /// `ipmitool` succeeded.
    Success,
    /// `ipmitool` was found but returned a non-zero exit code.
    Failed { exit_code: i32, stderr: String },
}

impl IpmiZeroizer {
    /// Build from environment variables:
    /// `IPMI_HOST`, `IPMI_USER`, `IPMI_PASSWORD`.
    pub fn from_env() -> Option<Self> {
        let host = std::env::var("IPMI_HOST").ok()?;
        let user = std::env::var("IPMI_USER").unwrap_or_else(|_| "admin".into());
        let pass = std::env::var("IPMI_PASSWORD").ok()?;
        Some(Self {
            bmc_host: host,
            username: user,
            password: pass,
            dry_run: false,
        })
    }

    fn ipmitool_present() -> bool {
        std::process::Command::new("ipmitool")
            .arg("--version")
            .output()
            .is_ok()
    }

    fn run_ipmi(&self, args: &[&str]) -> ZeroizeOutcome {
        let mut cmd_args = vec![
            "-I", "lanplus",
            "-H", &self.bmc_host,
            "-U", &self.username,
            "-P", &self.password,
        ];
        cmd_args.extend_from_slice(args);

        info!(host = %self.bmc_host, cmd = ?args, "IPMI command");

        if self.dry_run || !Self::ipmitool_present() {
            info!("IPMI dry_run — command not executed");
            return ZeroizeOutcome::DryRun;
        }

        match std::process::Command::new("ipmitool")
            .args(&cmd_args)
            .output()
        {
            Ok(out) => {
                if out.status.success() {
                    ZeroizeOutcome::Success
                } else {
                    let code = out.status.code().unwrap_or(-1);
                    let stderr = String::from_utf8_lossy(&out.stderr).into_owned();
                    error!(code, %stderr, "ipmitool failed");
                    ZeroizeOutcome::Failed { exit_code: code, stderr }
                }
            }
            Err(e) => {
                error!("Failed to spawn ipmitool: {e}");
                ZeroizeOutcome::DryRun
            }
        }
    }

    /// Perform a hard chassis reset via `ipmitool chassis power reset`.
    pub fn chassis_reset(&self) -> ZeroizeOutcome {
        self.run_ipmi(&["chassis", "power", "reset"])
    }

    /// Overwrite the BMC NVRAM / FRU area and then reset, leaving the node
    /// unable to boot until re-flashed by a provisioner.
    pub fn hardware_zeroize(&self) -> Vec<ZeroizeOutcome> {
        warn!(bmc = %self.bmc_host, "Initiating BMC hardware zeroization");

        let mut results = Vec::new();

        // 1. Clear the Platform Event Log
        results.push(self.run_ipmi(&["sel", "clear"]));

        // 2. Write all-zeros to FRU area 0 (non-destructively wipes identity)
        results.push(self.run_ipmi(&["fru", "write", "0", "/dev/zero"]));

        // 3. Hard chassis power-off (no graceful shutdown)
        results.push(self.run_ipmi(&["chassis", "power", "off"]));

        // 4. Set one-time boot to PXE so re-provisioning can start over network
        results.push(self.run_ipmi(&["chassis", "bootdev", "pxe"]));

        results
    }

    /// Wipe sensitive files on the local filesystem *then* issue a BMC reset,
    /// combining software + hardware zeroization.
    pub async fn full_zeroize(
        &self,
        reason: &str,
        sensitive_paths: &[std::path::PathBuf],
    ) -> Vec<ZeroizeOutcome> {
        error!("Full hardware zeroization: {reason}");

        for path in sensitive_paths {
            if path.exists() {
                match secure_wipe_file(path) {
                    Ok(_) => info!("Wiped: {}", path.display()),
                    Err(e) => error!("Failed to wipe {}: {e}", path.display()),
                }
            }
        }

        self.hardware_zeroize()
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

    // ── IpmiZeroizer tests ────────────────────────────────────────────────────

    fn dry_run_zeroizer() -> IpmiZeroizer {
        IpmiZeroizer {
            bmc_host: "bmc.test.local".into(),
            username: "admin".into(),
            password: "secret".into(),
            dry_run: true,
        }
    }

    #[test]
    fn ipmi_chassis_reset_dry_run() {
        let z = dry_run_zeroizer();
        assert_eq!(z.chassis_reset(), ZeroizeOutcome::DryRun);
    }

    #[test]
    fn ipmi_hardware_zeroize_returns_four_results() {
        let z = dry_run_zeroizer();
        let results = z.hardware_zeroize();
        assert_eq!(results.len(), 4);
        assert!(results.iter().all(|r| *r == ZeroizeOutcome::DryRun));
    }

    #[tokio::test]
    async fn ipmi_full_zeroize_wipes_files_and_runs_bmc() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("keyfile.pem");
        std::fs::write(&path, b"PRIVATE KEY").unwrap();

        let z = dry_run_zeroizer();
        let results = z.full_zeroize("test zeroize", &[path.clone()]).await;

        // File wiped
        assert!(!path.exists());
        // All BMC commands were dry-run
        assert!(results.iter().all(|r| *r == ZeroizeOutcome::DryRun));
    }

    #[test]
    fn ipmi_zeroizer_from_env_test() {
        // Since std::env is process-global and tests run in parallel, 
        // we test both cases in a single test to avoid race conditions.
        
        // Case 1: missing vars
        std::env::remove_var("IPMI_HOST");
        std::env::remove_var("IPMI_USER");
        std::env::remove_var("IPMI_PASSWORD");
        assert!(IpmiZeroizer::from_env().is_none());
        
        // Case 2: parsing vars
        std::env::set_var("IPMI_HOST", "bmc.rack1.internal");
        std::env::set_var("IPMI_USER", "root");
        std::env::set_var("IPMI_PASSWORD", "changeme");
        {
            let z = IpmiZeroizer::from_env().unwrap();
            assert_eq!(z.bmc_host, "bmc.rack1.internal");
            assert_eq!(z.username, "root");
        }
        // Clean up
        std::env::remove_var("IPMI_HOST");
        std::env::remove_var("IPMI_USER");
        std::env::remove_var("IPMI_PASSWORD");
    }
}
