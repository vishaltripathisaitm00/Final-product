//! `indrajala-docker-executor` — Docker-based sandbox execution (Neural.md Phase 8).
//!
//! Wraps the vendored `bollard` async Docker client to run agent tool calls
//! inside hardened, throwaway containers: a memory cap, no network, a
//! read-only root filesystem, every Linux capability dropped, and
//! `no-new-privileges`. The container is created, run with a timeout, its
//! logs collected, and then force-removed.
//!
//! This is registered as an alternative tool-execution backend alongside the
//! microsandbox / Firecracker backends in `crates/sandbox`.

use std::time::Duration;

use bollard::models::{ContainerCreateBody, HostConfig};
use bollard::query_parameters::{
    CreateContainerOptions, LogsOptionsBuilder, RemoveContainerOptionsBuilder,
    StartContainerOptions, WaitContainerOptions,
};
use bollard::Docker;
use futures::StreamExt;

/// Errors surfaced by the Docker sandbox.
#[derive(Debug, thiserror::Error)]
pub enum SandboxError {
    /// The Docker daemon could not be reached.
    #[error("docker daemon unreachable: {0}")]
    Daemon(String),
    /// The sandboxed command exceeded its timeout.
    #[error("execution timed out after {0}s")]
    Timeout(u64),
    /// Creating, starting, or inspecting the container failed.
    #[error("container execution failed: {0}")]
    Exec(String),
}

/// Result alias for sandbox operations.
pub type Result<T> = std::result::Result<T, SandboxError>;

/// The container image agent tool calls run inside. Pre-build it locally.
pub const DEFAULT_SANDBOX_IMAGE: &str = "indrajala-sandbox:latest";

/// Hardening parameters for a sandbox container.
#[derive(Debug, Clone)]
pub struct SandboxConfig {
    /// Image to run.
    pub image: String,
    /// Hard memory limit, in bytes.
    pub memory_limit_bytes: i64,
    /// Disable all networking inside the container.
    pub network_disabled: bool,
    /// Mount the root filesystem read-only.
    pub read_only_rootfs: bool,
}

impl Default for SandboxConfig {
    fn default() -> Self {
        Self {
            image: DEFAULT_SANDBOX_IMAGE.to_string(),
            memory_limit_bytes: 256 * 1024 * 1024,
            network_disabled: true,
            read_only_rootfs: true,
        }
    }
}

impl SandboxConfig {
    /// The hardened `bollard` [`HostConfig`] for this configuration.
    pub fn host_config(&self) -> HostConfig {
        HostConfig {
            memory: Some(self.memory_limit_bytes),
            network_mode: if self.network_disabled {
                Some("none".to_string())
            } else {
                None
            },
            readonly_rootfs: Some(self.read_only_rootfs),
            cap_drop: Some(vec!["ALL".to_string()]),
            security_opt: Some(vec!["no-new-privileges".to_string()]),
            privileged: Some(false),
            ..Default::default()
        }
    }
}

/// The result of a sandboxed command.
#[derive(Debug, Clone)]
pub struct SandboxOutput {
    /// Process exit code (`0` on success).
    pub exit_code: i64,
    /// Combined stdout + stderr.
    pub logs: String,
    /// True if the command was killed for exceeding its timeout.
    pub timed_out: bool,
}

/// A hardened, single-use Docker container runner.
pub struct DockerSandbox {
    docker: Docker,
    config: SandboxConfig,
}

impl DockerSandbox {
    /// Connect to the local Docker daemon with default hardening.
    pub fn connect() -> Result<Self> {
        Self::with_config(SandboxConfig::default())
    }

    /// Connect to the local Docker daemon with a specific configuration.
    pub fn with_config(config: SandboxConfig) -> Result<Self> {
        let docker = Docker::connect_with_local_defaults()
            .map_err(|e| SandboxError::Daemon(e.to_string()))?;
        Ok(Self { docker, config })
    }

    /// The configuration this sandbox runs with.
    pub fn config(&self) -> &SandboxConfig {
        &self.config
    }

    /// Run `command` in a fresh hardened container, killing it after
    /// `timeout_secs`. The container is always force-removed afterwards.
    pub async fn execute(&self, command: &[&str], timeout_secs: u64) -> Result<SandboxOutput> {
        let body = ContainerCreateBody {
            image: Some(self.config.image.clone()),
            cmd: Some(command.iter().map(|c| c.to_string()).collect()),
            host_config: Some(self.config.host_config()),
            network_disabled: Some(self.config.network_disabled),
            ..Default::default()
        };

        let id = self
            .docker
            .create_container(None::<CreateContainerOptions>, body)
            .await
            .map_err(|e| SandboxError::Exec(e.to_string()))?
            .id;

        let outcome = self.run_to_completion(&id, timeout_secs).await;

        // Always force-remove the container, success or failure.
        if let Err(e) = self
            .docker
            .remove_container(
                &id,
                Some(RemoveContainerOptionsBuilder::default().force(true).build()),
            )
            .await
        {
            tracing::warn!(container = %id, error = %e, "sandbox container cleanup failed");
        }

        outcome
    }

    /// Start the container, wait for it (bounded by `timeout_secs`), and
    /// collect its logs.
    async fn run_to_completion(&self, id: &str, timeout_secs: u64) -> Result<SandboxOutput> {
        self.docker
            .start_container(id, None::<StartContainerOptions>)
            .await
            .map_err(|e| SandboxError::Exec(e.to_string()))?;

        let mut wait = self.docker.wait_container(id, None::<WaitContainerOptions>);
        let mut exit_code = 0;
        let mut timed_out = false;
        match tokio::time::timeout(Duration::from_secs(timeout_secs), wait.next()).await {
            Err(_) => timed_out = true,
            Ok(None) => {}
            Ok(Some(Ok(response))) => exit_code = response.status_code,
            // A non-zero exit surfaces as this error variant — still a result.
            Ok(Some(Err(bollard::errors::Error::DockerContainerWaitError { code, .. }))) => {
                exit_code = code
            }
            Ok(Some(Err(e))) => return Err(SandboxError::Exec(e.to_string())),
        }

        let mut logs = String::new();
        let mut log_stream = self.docker.logs(
            id,
            Some(
                LogsOptionsBuilder::default()
                    .stdout(true)
                    .stderr(true)
                    .build(),
            ),
        );
        while let Some(chunk) = log_stream.next().await {
            if let Ok(line) = chunk {
                logs.push_str(&line.to_string());
            }
        }

        Ok(SandboxOutput {
            exit_code,
            logs,
            timed_out,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_config_is_hardened() {
        let config = SandboxConfig::default();
        assert!(config.network_disabled);
        assert!(config.read_only_rootfs);
        assert_eq!(config.memory_limit_bytes, 256 * 1024 * 1024);
    }

    #[test]
    fn host_config_enforces_every_constraint() {
        let host = SandboxConfig::default().host_config();
        assert_eq!(host.network_mode.as_deref(), Some("none"));
        assert_eq!(host.readonly_rootfs, Some(true));
        assert_eq!(host.privileged, Some(false));
        assert_eq!(host.memory, Some(256 * 1024 * 1024));
        assert_eq!(host.cap_drop, Some(vec!["ALL".to_string()]));
        assert_eq!(
            host.security_opt,
            Some(vec!["no-new-privileges".to_string()])
        );
    }

    #[test]
    fn networking_can_be_left_enabled() {
        let config = SandboxConfig {
            network_disabled: false,
            ..SandboxConfig::default()
        };
        assert_eq!(config.host_config().network_mode, None);
    }
}
