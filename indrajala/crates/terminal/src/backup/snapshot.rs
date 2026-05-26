// crates/terminal/src/backup/snapshot.rs — INDRAJĀLA
//! Snapshot types + system-state capture via SSH.

use chrono::{DateTime, Utc};
use indrajala_core::IndrajalaError;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use uuid::Uuid;

use super::checksum::sha256_hex;
use crate::ssh::connection::SshSession;
use crate::ssh::executor::{execute_with_options, ExecOptions};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FileSnapshot {
    pub backup_id: Uuid,
    pub node_id: String,
    pub timestamp: DateTime<Utc>,
    pub files: Vec<FileEntry>,
    pub system_state: SystemStateSnapshot,
    pub trigger: BackupTrigger,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct FileEntry {
    pub path: String,
    /// gzip-compressed file content (base-64 in JSON form).
    #[serde(with = "base64_bytes")]
    pub content: Vec<u8>,
    pub permissions: u32,
    pub owner: String,
    pub sha256: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SystemStateSnapshot {
    pub os_version: String,
    pub kernel_version: String,
    pub packages: Vec<PackageEntry>,
    pub services: Vec<ServiceEntry>,
    pub sysctl_params: HashMap<String, String>,
    pub network_config: String,
    pub critical_hashes: HashMap<String, String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct PackageEntry {
    pub name: String,
    pub version: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ServiceEntry {
    pub name: String,
    pub state: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum BackupTrigger {
    PreHardening { profile: String },
    PreCommandExecution { command: String },
    PrePackageChange { package: String },
    Manual { reason: String },
}

/// Lightweight index entry returned by `BackupStore::list_snapshots`.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SnapshotMeta {
    pub backup_id: Uuid,
    pub node_id: String,
    pub timestamp: DateTime<Utc>,
    pub trigger: BackupTrigger,
    pub file_count: u32,
    pub bytes: u64,
    pub checksum: String,
}

/// Capture system state by running a small set of diagnostic commands over SSH.
/// All commands run with a generous timeout (15s each) and tolerate failure —
/// if a command isn't available on the target OS its output is recorded as
/// empty rather than aborting the snapshot.
pub async fn capture_system_state(
    session: &SshSession,
    node_id: &str,
    idempotency: Option<&Arc<indrajala_core::IdempotencyStore>>,
) -> Result<SystemStateSnapshot, IndrajalaError> {
    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(15),
        cache_ttl: std::time::Duration::from_secs(60),
        bypass_cache: false,
        no_cache_write: false,
    };

    let run = |cmd: &'static str| {
        let opts = opts.clone();
        async move {
            execute_with_options(session, cmd, node_id, idempotency, opts)
                .await
                .map(|r| r.stdout)
                .unwrap_or_default()
        }
    };

    let kernel_version = run("uname -r").await.trim().to_string();
    let os_version = run("cat /etc/os-release").await;
    let packages_raw = {
        let rpm = run("rpm -qa --queryformat '%{NAME} %{VERSION}-%{RELEASE}\\n' 2>/dev/null").await;
        if rpm.trim().is_empty() {
            run("dpkg-query -W -f='${binary:Package} ${Version}\\n' 2>/dev/null").await
        } else {
            rpm
        }
    };
    let services_raw = run(
        "systemctl list-units --type=service --state=active --no-legend --no-pager 2>/dev/null",
    )
    .await;
    let sysctl_raw = run("sysctl -a 2>/dev/null").await;
    let network_config = run("ip a; echo '---'; ip r").await;

    let packages = packages_raw
        .lines()
        .filter_map(|l| {
            let mut it = l.split_whitespace();
            let n = it.next()?;
            let v = it.next().unwrap_or("");
            Some(PackageEntry {
                name: n.to_string(),
                version: v.to_string(),
            })
        })
        .collect();

    let services = services_raw
        .lines()
        .filter_map(|l| {
            let mut it = l.split_whitespace();
            let name = it.next()?;
            let _load = it.next();
            let active = it.next().unwrap_or("");
            Some(ServiceEntry {
                name: name.to_string(),
                state: active.to_string(),
            })
        })
        .collect();

    let mut sysctl_params = HashMap::with_capacity(256);
    for line in sysctl_raw.lines() {
        if let Some((k, v)) = line.split_once('=') {
            sysctl_params.insert(k.trim().to_string(), v.trim().to_string());
        }
    }

    let mut critical_hashes = HashMap::new();
    for path in [
        "/etc/passwd",
        "/etc/shadow",
        "/etc/sudoers",
        "/etc/ssh/sshd_config",
    ] {
        let cmd = format!("sha256sum {path} 2>/dev/null | awk '{{print $1}}'");
        let out = execute_with_options(session, &cmd, node_id, idempotency, opts.clone())
            .await
            .map(|r| r.stdout.trim().to_string())
            .unwrap_or_default();
        if !out.is_empty() {
            critical_hashes.insert(path.to_string(), out);
        }
    }

    Ok(SystemStateSnapshot {
        os_version: os_version.trim().to_string(),
        kernel_version,
        packages,
        services,
        sysctl_params,
        network_config,
        critical_hashes,
    })
}

/// Read a single file from the remote host, gzip-compress it, return a `FileEntry`.
pub async fn capture_file(
    session: &SshSession,
    node_id: &str,
    path: &str,
    idempotency: Option<&Arc<indrajala_core::IdempotencyStore>>,
) -> Result<FileEntry, IndrajalaError> {
    use flate2::write::GzEncoder;
    use flate2::Compression;
    use std::io::Write;

    let opts = ExecOptions {
        timeout: std::time::Duration::from_secs(20),
        cache_ttl: std::time::Duration::from_secs(60),
        // file reads must not be served from cache — must be fresh.
        bypass_cache: true,
        no_cache_write: true,
    };

    let content_cmd = format!("cat {path}");
    let meta_cmd = format!("stat -c '%a %U' {path}");
    let content =
        execute_with_options(session, &content_cmd, node_id, idempotency, opts.clone()).await?;
    if content.exit_code != 0 {
        return Err(IndrajalaError::Backup {
            backup_id: String::new(),
            detail: format!(
                "failed reading {path}: exit {} stderr {}",
                content.exit_code, content.stderr
            ),
        });
    }
    let meta = execute_with_options(session, &meta_cmd, node_id, idempotency, opts).await?;
    let (permissions, owner) = parse_stat(&meta.stdout);

    let raw = content.stdout.into_bytes();
    let sha256 = sha256_hex(&raw);

    let mut encoder = GzEncoder::new(Vec::new(), Compression::default());
    encoder
        .write_all(&raw)
        .map_err(|e| IndrajalaError::Backup {
            backup_id: String::new(),
            detail: format!("gzip: {e}"),
        })?;
    let compressed = encoder.finish().map_err(|e| IndrajalaError::Backup {
        backup_id: String::new(),
        detail: format!("gzip finish: {e}"),
    })?;

    Ok(FileEntry {
        path: path.to_string(),
        content: compressed,
        permissions,
        owner,
        sha256,
    })
}

fn parse_stat(stdout: &str) -> (u32, String) {
    let parts: Vec<&str> = stdout.split_whitespace().collect();
    let perms = parts
        .first()
        .and_then(|s| u32::from_str_radix(s, 8).ok())
        .unwrap_or(0o644);
    let owner = parts.get(1).copied().unwrap_or("root").to_string();
    (perms, owner)
}

/// Base-64 (de)serialisation for `Vec<u8>` fields in JSON payloads.
mod base64_bytes {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(bytes: &[u8], ser: S) -> Result<S::Ok, S::Error> {
        ser.serialize_str(&STANDARD.encode(bytes))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(de: D) -> Result<Vec<u8>, D::Error> {
        let s = String::deserialize(de)?;
        STANDARD.decode(s).map_err(serde::de::Error::custom)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── parse_stat ───────────────────────────────────────────────────────

    #[test]
    fn parse_stat_defaults_when_output_is_incomplete() {
        assert_eq!(parse_stat("600 root"), (0o600, "root".to_string()));
        assert_eq!(parse_stat("not-octal alice"), (0o644, "alice".to_string()));
        assert_eq!(parse_stat(""), (0o644, "root".to_string()));
    }

    #[test]
    fn parse_stat_non_default_permissions() {
        assert_eq!(parse_stat("755 deploy"), (0o755, "deploy".to_string()));
        assert_eq!(parse_stat("400 bob"), (0o400, "bob".to_string()));
    }

    #[test]
    fn parse_stat_only_permissions_no_owner_defaults_root() {
        assert_eq!(parse_stat("644"), (0o644, "root".to_string()));
    }

    // ── FileSnapshot serde ───────────────────────────────────────────────

    #[test]
    fn file_entry_serializes_content_as_base64() {
        let entry = FileSnapshot {
            backup_id: Uuid::new_v4(),
            node_id: "node-a".to_string(),
            timestamp: Utc::now(),
            files: Vec::new(),
            system_state: SystemStateSnapshot {
                os_version: "Ubuntu".to_string(),
                kernel_version: "6.8".to_string(),
                packages: vec![PackageEntry {
                    name: "kubelet".to_string(),
                    version: "1.30".to_string(),
                }],
                services: vec![ServiceEntry {
                    name: "kubelet.service".to_string(),
                    state: "running".to_string(),
                }],
                sysctl_params: HashMap::from([(
                    "net.ipv4.ip_forward".to_string(),
                    "1".to_string(),
                )]),
                network_config: "eth0".to_string(),
                critical_hashes: HashMap::new(),
            },
            trigger: BackupTrigger::Manual {
                reason: "test".to_string(),
            },
        };
        let file = FileEntry {
            path: "/etc/test".to_string(),
            content: vec![1, 2, 3],
            permissions: 0o640,
            owner: "root".to_string(),
            sha256: sha256_hex(&[1, 2, 3]),
        };
        let mut snapshot = entry;
        snapshot.files.push(file);

        let json = serde_json::to_string(&snapshot).expect("snapshot json");
        assert!(json.contains("AQID"));
        let decoded: FileSnapshot = serde_json::from_str(&json).expect("decoded snapshot");
        assert_eq!(decoded.files[0].content, vec![1, 2, 3]);
        assert_eq!(decoded.system_state.packages[0].name, "kubelet");
    }

    // ── BackupTrigger variants ───────────────────────────────────────────

    #[test]
    fn backup_trigger_pre_hardening_serde() {
        let t = BackupTrigger::PreHardening {
            profile: "cis-level-2".to_string(),
        };
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("pre_hardening"));
        assert!(json.contains("cis-level-2"));
        let decoded: BackupTrigger = serde_json::from_str(&json).unwrap();
        if let BackupTrigger::PreHardening { profile } = decoded {
            assert_eq!(profile, "cis-level-2");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn backup_trigger_pre_command_execution_serde() {
        let t = BackupTrigger::PreCommandExecution {
            command: "apt-get upgrade".to_string(),
        };
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("pre_command_execution"));
        let decoded: BackupTrigger = serde_json::from_str(&json).unwrap();
        if let BackupTrigger::PreCommandExecution { command } = decoded {
            assert_eq!(command, "apt-get upgrade");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn backup_trigger_pre_package_change_serde() {
        let t = BackupTrigger::PrePackageChange {
            package: "nginx".to_string(),
        };
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("pre_package_change"));
        let decoded: BackupTrigger = serde_json::from_str(&json).unwrap();
        if let BackupTrigger::PrePackageChange { package } = decoded {
            assert_eq!(package, "nginx");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn backup_trigger_manual_serde() {
        let t = BackupTrigger::Manual {
            reason: "quarterly-audit".to_string(),
        };
        let json = serde_json::to_string(&t).unwrap();
        assert!(json.contains("manual"));
        assert!(json.contains("quarterly-audit"));
        let decoded: BackupTrigger = serde_json::from_str(&json).unwrap();
        if let BackupTrigger::Manual { reason } = decoded {
            assert_eq!(reason, "quarterly-audit");
        } else {
            panic!("wrong variant");
        }
    }

    // ── BackupTrigger clone / debug ──────────────────────────────────────

    #[test]
    fn backup_trigger_clone_is_independent() {
        let t1 = BackupTrigger::Manual {
            reason: "init".to_string(),
        };
        let t2 = t1.clone();
        let json1 = serde_json::to_string(&t1).unwrap();
        let json2 = serde_json::to_string(&t2).unwrap();
        assert_eq!(json1, json2);
    }

    // ── SnapshotMeta serde ───────────────────────────────────────────────

    #[test]
    fn snapshot_meta_serializes_all_fields() {
        let id = Uuid::new_v4();
        let meta = SnapshotMeta {
            backup_id: id,
            node_id: "kube-master-01".to_string(),
            timestamp: Utc::now(),
            trigger: BackupTrigger::Manual {
                reason: "pre-upgrade".to_string(),
            },
            file_count: 42,
            bytes: 98765,
            checksum: "abc123".to_string(),
        };
        let json = serde_json::to_string(&meta).unwrap();
        assert!(json.contains("kube-master-01"));
        assert!(json.contains("\"file_count\":42"));
        assert!(json.contains("\"bytes\":98765"));
        assert!(json.contains("abc123"));
        let decoded: SnapshotMeta = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.backup_id, id);
        assert_eq!(decoded.node_id, "kube-master-01");
        assert_eq!(decoded.file_count, 42);
        assert_eq!(decoded.bytes, 98765);
    }

    // ── PackageEntry / ServiceEntry serde ────────────────────────────────

    #[test]
    fn package_entry_serde_round_trip() {
        let p = PackageEntry {
            name: "openssh-server".to_string(),
            version: "1:9.6p1-3".to_string(),
        };
        let json = serde_json::to_string(&p).unwrap();
        let decoded: PackageEntry = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.name, "openssh-server");
        assert_eq!(decoded.version, "1:9.6p1-3");
    }

    #[test]
    fn service_entry_serde_round_trip() {
        let s = ServiceEntry {
            name: "sshd.service".to_string(),
            state: "active".to_string(),
        };
        let json = serde_json::to_string(&s).unwrap();
        let decoded: ServiceEntry = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.name, "sshd.service");
        assert_eq!(decoded.state, "active");
    }

    // ── SystemStateSnapshot serde ────────────────────────────────────────

    #[test]
    fn system_state_snapshot_serde() {
        let mut params = HashMap::new();
        params.insert(
            "net.ipv6.conf.all.disable_ipv6".to_string(),
            "0".to_string(),
        );
        let mut hashes = HashMap::new();
        hashes.insert("/etc/passwd".to_string(), "deadbeef".to_string());

        let ss = SystemStateSnapshot {
            os_version: "Fedora 40".to_string(),
            kernel_version: "6.8.9-300.fc40.x86_64".to_string(),
            packages: vec![PackageEntry {
                name: "curl".to_string(),
                version: "8.6.0".to_string(),
            }],
            services: vec![ServiceEntry {
                name: "chronyd.service".to_string(),
                state: "active".to_string(),
            }],
            sysctl_params: params,
            network_config: "lo: 127.0.0.1/8".to_string(),
            critical_hashes: hashes,
        };
        let json = serde_json::to_string(&ss).unwrap();
        let decoded: SystemStateSnapshot = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.os_version, "Fedora 40");
        assert_eq!(decoded.packages[0].name, "curl");
        assert_eq!(decoded.critical_hashes["/etc/passwd"], "deadbeef");
        assert_eq!(decoded.sysctl_params["net.ipv6.conf.all.disable_ipv6"], "0");
    }

    // ── FileEntry serde + base64_bytes codec ─────────────────────────────

    #[test]
    fn file_entry_empty_content_serializes_as_empty_base64() {
        let entry = FileEntry {
            path: "/etc/empty".to_string(),
            content: Vec::new(),
            permissions: 0o644,
            owner: "root".to_string(),
            sha256: sha256_hex(b""),
        };
        let json = serde_json::to_string(&entry).unwrap();
        // Empty slice encodes to empty string ""
        assert!(json.contains("\"content\":\"\""));
        let decoded: FileEntry = serde_json::from_str(&json).unwrap();
        assert!(decoded.content.is_empty());
    }

    #[test]
    fn file_entry_binary_content_round_trips() {
        let raw: Vec<u8> = (0u8..=255u8).collect();
        let entry = FileEntry {
            path: "/bin/binary".to_string(),
            content: raw.clone(),
            permissions: 0o755,
            owner: "root".to_string(),
            sha256: sha256_hex(&raw),
        };
        let json = serde_json::to_string(&entry).unwrap();
        let decoded: FileEntry = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.content, raw);
        assert_eq!(decoded.permissions, 0o755);
    }
}
