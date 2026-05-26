use anyhow::{Context, Result};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndrajalaConfig {
    pub server: ServerConfig,
    pub security: SecurityConfig,
    pub storage: StorageConfig,
    pub logging: LoggingConfig,
    pub platforms: PlatformsConfig,
    pub narada: NaradaConfig,
    pub performance: PerformanceConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ServerConfig {
    pub host: String,
    pub port: u16,
    pub tls_enabled: bool,
    pub tls_cert_path: Option<PathBuf>,
    pub tls_key_path: Option<PathBuf>,
    pub max_connections: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecurityConfig {
    pub master_key_path: PathBuf,
    pub master_key_expiry_days: u32,
    pub max_auth_attempts: u32,
    pub session_ttl_seconds: u64,
    pub self_destruct_enabled: bool,
    pub anti_tamper_enabled: bool,
    pub integrity_check_interval_seconds: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StorageConfig {
    pub lmdb_path: PathBuf,
    pub sqlite_path: PathBuf,
    pub lmdb_max_size_mb: usize,
    pub audit_retention_days: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LoggingConfig {
    pub level: String,
    pub json_format: bool,
    pub log_dir: PathBuf,
    pub audit_log_enabled: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformsConfig {
    pub scan_interval_seconds: u64,
    pub discovery_timeout_seconds: u64,
    pub max_concurrent_scans: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NaradaConfig {
    pub kb_sync_interval_hours: u64,
    pub max_context_tokens: usize,
    pub confidence_threshold: f64,
    pub redhat_offline_token: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerformanceConfig {
    pub low_spec_mode: bool,
    pub worker_threads: Option<usize>,
    pub max_memory_mb: usize,
    pub simd_enabled: bool,
}

impl Default for IndrajalaConfig {
    fn default() -> Self {
        Self {
            server: ServerConfig {
                host: "0.0.0.0".to_string(),
                port: 8080,
                tls_enabled: false,
                tls_cert_path: None,
                tls_key_path: None,
                max_connections: 1000,
            },
            security: SecurityConfig {
                master_key_path: PathBuf::from("/etc/indrajala/master.key"),
                master_key_expiry_days: 365,
                max_auth_attempts: 3,
                session_ttl_seconds: 3600,
                self_destruct_enabled: false,
                anti_tamper_enabled: false,
                integrity_check_interval_seconds: 300,
            },
            storage: StorageConfig {
                lmdb_path: PathBuf::from("/var/lib/indrajala/lmdb"),
                sqlite_path: PathBuf::from("/var/lib/indrajala/indrajala.db"),
                lmdb_max_size_mb: 4096,
                audit_retention_days: 365,
            },
            logging: LoggingConfig {
                level: "info".to_string(),
                json_format: true,
                log_dir: PathBuf::from("/var/log/indrajala"),
                audit_log_enabled: true,
            },
            platforms: PlatformsConfig {
                scan_interval_seconds: 60,
                discovery_timeout_seconds: 30,
                max_concurrent_scans: 10,
            },
            narada: NaradaConfig {
                kb_sync_interval_hours: 24,
                max_context_tokens: 4096,
                confidence_threshold: 0.85,
                redhat_offline_token: None,
            },
            performance: PerformanceConfig {
                low_spec_mode: false,
                worker_threads: None,
                max_memory_mb: 4096,
                simd_enabled: true,
            },
        }
    }
}

impl IndrajalaConfig {
    pub fn load(config_path: Option<&PathBuf>) -> Result<Self> {
        let mut config = Self::default();

        if let Some(path) = config_path {
            if path.exists() {
                let content = std::fs::read_to_string(path)
                    .with_context(|| format!("Failed to read config file: {}", path.display()))?;
                config = serde_yaml::from_str(&content)
                    .with_context(|| "Failed to parse config YAML")?;
                info!("Loaded configuration from {}", path.display());
            }
        }

        config.apply_env_overrides();

        Ok(config)
    }

    pub fn load_fast(config_path: &PathBuf) -> Result<Self> {
        let content = std::fs::read_to_string(config_path)
            .with_context(|| format!("Failed to read config file: {}", config_path.display()))?;

        if config_path.extension().is_some_and(|e| e == "json") {
            let mut buffer = content.into_bytes();
            buffer.extend_from_slice(&[0u8; 64]);

            let _value = simd_json::to_owned_value(&mut buffer)
                .with_context(|| "Failed to validate JSON config with simd-json")?;

            return serde_json::from_str(&String::from_utf8_lossy(&buffer[..buffer.len() - 64]))
                .with_context(|| "Failed to parse JSON config");
        }

        let yaml: serde_yaml::Value =
            serde_yaml::from_str(&content).with_context(|| "Failed to parse config YAML")?;

        if std::env::var("INDRAJĀLA_SIMD_VALIDATE").is_ok() {
            let json_str = serde_json::to_string(&yaml)?;
            let mut buffer = json_str.into_bytes();
            buffer.extend_from_slice(&[0u8; 64]);
            let _ = simd_json::to_owned_value(&mut buffer)?;
        }

        serde_yaml::from_value(yaml).with_context(|| "Failed to deserialize config")
    }

    fn apply_env_overrides(&mut self) {
        if let Ok(port) = std::env::var("INDRAJĀLA_PORT") {
            if let Ok(p) = port.parse() {
                self.server.port = p;
            }
        }
        if let Ok(host) = std::env::var("INDRAJĀLA_HOST") {
            self.server.host = host;
        }
        if let Ok(level) = std::env::var("INDRAJĀLA_LOG_LEVEL") {
            self.logging.level = level;
        }
        if let Ok(token) = std::env::var("INDRAJĀLA_REDHAT_OFFLINE_TOKEN") {
            self.narada.redhat_offline_token = Some(token);
        }
        if std::env::var("INDRAJĀLA_LOW_SPEC").is_ok() {
            self.performance.low_spec_mode = true;
        }
        if let Ok(threads) = std::env::var("INDRAJĀLA_WORKER_THREADS") {
            self.performance.worker_threads = threads.parse().ok();
        }
    }

    pub fn save(&self, path: &PathBuf) -> Result<()> {
        let content = serde_yaml::to_string(self)?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent)?;
        }
        std::fs::write(path, content)?;
        Ok(())
    }
}
