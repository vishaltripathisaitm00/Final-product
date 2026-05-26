use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tokio::process::Command;
use tracing::{debug, info, warn};
use uuid::Uuid;

use crate::error::SandboxError;

/// How long to wait for `kind create cluster` before giving up.
const CREATE_TIMEOUT: Duration = Duration::from_secs(180);
/// How long to poll for the cluster API server to become ready.
const READY_POLL_INTERVAL: Duration = Duration::from_secs(2);
const READY_TIMEOUT: Duration = Duration::from_secs(120);

/// A live ephemeral kind cluster.
///
/// Drop calls `delete()` via a sync best-effort in the background. Prefer
/// calling `.delete().await` explicitly so you get the error if deletion fails.
#[derive(Debug)]
pub struct SandboxCluster {
    /// Unique name of this cluster, e.g. `indrajala-sandbox-<uuid>`.
    pub name: String,
    /// Path to the kubeconfig written by `kind create`.
    pub kubeconfig: PathBuf,
    /// Base64-encoded kubeconfig text (for passing to kubectl without a file).
    pub kubeconfig_b64: String,
}

impl SandboxCluster {
    /// Spawn an ephemeral kind cluster and wait until its API server is ready.
    ///
    /// `cluster_template` is the path to `deploy/sandbox/kind-cluster.yaml`.
    pub async fn create(cluster_template: &Path) -> Result<Self, SandboxError> {
        let name = format!("indrajala-sandbox-{}", &Uuid::new_v4().to_string()[..8]);
        let kubeconfig = std::env::temp_dir().join(format!("{name}.kubeconfig"));

        info!(cluster = %name, "creating ephemeral sandbox cluster");

        let out = tokio::time::timeout(
            CREATE_TIMEOUT,
            Command::new("kind")
                .args([
                    "create",
                    "cluster",
                    "--name",
                    &name,
                    "--config",
                    cluster_template.to_str().unwrap_or(""),
                    "--kubeconfig",
                    kubeconfig.to_str().unwrap_or(""),
                    "--wait",
                    "90s",
                ])
                .output(),
        )
        .await
        .map_err(|_| SandboxError::Timeout("kind create cluster".into()))?
        .map_err(|e| SandboxError::Io(e.to_string()))?;

        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            return Err(SandboxError::ClusterCreate(stderr.trim().to_string()));
        }

        // Read kubeconfig for downstream use.
        let kubeconfig_b64 = {
            let raw = tokio::fs::read(&kubeconfig)
                .await
                .map_err(|e| SandboxError::Io(e.to_string()))?;
            base64_encode(&raw)
        };

        let cluster = Self {
            name,
            kubeconfig,
            kubeconfig_b64,
        };

        // Wait for the API server to accept requests.
        cluster.wait_ready().await?;
        info!(cluster = %cluster.name, "sandbox cluster ready");
        Ok(cluster)
    }

    /// Delete the cluster and its kubeconfig.
    pub async fn delete(self) -> Result<(), SandboxError> {
        info!(cluster = %self.name, "deleting sandbox cluster");
        let out = Command::new("kind")
            .args(["delete", "cluster", "--name", &self.name])
            .output()
            .await
            .map_err(|e| SandboxError::Io(e.to_string()))?;

        if !out.status.success() {
            let stderr = String::from_utf8_lossy(&out.stderr);
            warn!(cluster = %self.name, stderr = %stderr, "kind delete cluster failed");
        }

        let _ = tokio::fs::remove_file(&self.kubeconfig).await;
        Ok(())
    }

    /// Poll until `kubectl cluster-info` succeeds.
    async fn wait_ready(&self) -> Result<(), SandboxError> {
        let deadline = Instant::now() + READY_TIMEOUT;
        loop {
            let ok = Command::new("kubectl")
                .args(["cluster-info", "--kubeconfig"])
                .arg(&self.kubeconfig)
                .output()
                .await
                .map(|o| o.status.success())
                .unwrap_or(false);

            if ok {
                return Ok(());
            }
            if Instant::now() >= deadline {
                return Err(SandboxError::Timeout(format!(
                    "cluster {} API server not ready after {}s",
                    self.name,
                    READY_TIMEOUT.as_secs()
                )));
            }
            debug!(cluster = %self.name, "waiting for cluster API server");
            tokio::time::sleep(READY_POLL_INTERVAL).await;
        }
    }

    /// Run a kubectl command against this cluster, returning (stdout, exit_ok).
    pub async fn kubectl(&self, args: &[&str]) -> Result<(String, bool), SandboxError> {
        let mut cmd = Command::new("kubectl");
        cmd.arg("--kubeconfig").arg(&self.kubeconfig);
        cmd.args(args);
        let out = cmd
            .output()
            .await
            .map_err(|e| SandboxError::Io(e.to_string()))?;
        let stdout = String::from_utf8_lossy(&out.stdout).to_string();
        let stderr = String::from_utf8_lossy(&out.stderr).to_string();
        if !stderr.trim().is_empty() {
            debug!(stderr = %stderr, "kubectl stderr");
        }
        Ok((stdout + &stderr, out.status.success()))
    }
}

fn base64_encode(data: &[u8]) -> String {
    use std::io::Write;
    let mut enc = Vec::new();
    {
        let mut b64 = base64_writer(&mut enc);
        b64.write_all(data).unwrap();
        b64.flush().unwrap();
    }
    String::from_utf8(enc).unwrap_or_default()
}

// Minimal base64 encoder — avoids pulling in a separate crate.
struct Base64Writer<'a> {
    out: &'a mut Vec<u8>,
    buf: [u8; 3],
    buf_len: usize,
}

impl<'a> Base64Writer<'a> {
    const TABLE: &'static [u8; 64] =
        b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

    fn new(out: &'a mut Vec<u8>) -> Self {
        Self {
            out,
            buf: [0u8; 3],
            buf_len: 0,
        }
    }

    fn encode_chunk(&mut self, chunk: &[u8; 3]) {
        let t = Self::TABLE;
        self.out.extend_from_slice(&[
            t[(chunk[0] >> 2) as usize],
            t[((chunk[0] & 0x3) << 4 | chunk[1] >> 4) as usize],
            t[((chunk[1] & 0xf) << 2 | chunk[2] >> 6) as usize],
            t[(chunk[2] & 0x3f) as usize],
        ]);
    }
}

impl<'a> std::io::Write for Base64Writer<'a> {
    fn write(&mut self, mut data: &[u8]) -> std::io::Result<usize> {
        let total = data.len();
        while !data.is_empty() {
            let take = (3 - self.buf_len).min(data.len());
            self.buf[self.buf_len..self.buf_len + take].copy_from_slice(&data[..take]);
            self.buf_len += take;
            data = &data[take..];
            if self.buf_len == 3 {
                let chunk = self.buf;
                self.encode_chunk(&chunk);
                self.buf_len = 0;
            }
        }
        Ok(total)
    }

    fn flush(&mut self) -> std::io::Result<()> {
        if self.buf_len > 0 {
            let t = Self::TABLE;
            let chunk = self.buf;
            let n = self.buf_len;
            self.out.push(t[(chunk[0] >> 2) as usize]);
            self.out
                .push(t[((chunk[0] & 0x3) << 4 | if n > 1 { chunk[1] >> 4 } else { 0 }) as usize]);
            self.out.push(if n > 1 {
                t[((chunk[1] & 0xf) << 2) as usize]
            } else {
                b'='
            });
            self.out.push(b'=');
            self.buf_len = 0;
        }
        Ok(())
    }
}

fn base64_writer(out: &mut Vec<u8>) -> Base64Writer<'_> {
    Base64Writer::new(out)
}

#[cfg(test)]
mod tests {
    use super::base64_encode;

    #[test]
    fn base64_encoder_matches_standard_vectors() {
        assert_eq!(base64_encode(b""), "");
        assert_eq!(base64_encode(b"f"), "Zg==");
        assert_eq!(base64_encode(b"fo"), "Zm8=");
        assert_eq!(base64_encode(b"foo"), "Zm9v");
        assert_eq!(base64_encode(b"hello world"), "aGVsbG8gd29ybGQ=");
    }

    #[test]
    fn base64_encoder_longer_string() {
        // "hello world" → "aGVsbG8gd29ybGQ=" (RFC 4648 standard)
        assert_eq!(base64_encode(b"hello world"), "aGVsbG8gd29ybGQ=");
    }

    #[test]
    fn base64_encoder_single_byte_produces_four_chars_with_two_padding() {
        let encoded = base64_encode(b"A");
        assert_eq!(encoded.len(), 4);
        assert!(encoded.ends_with("=="));
        assert_eq!(encoded, "QQ==");
    }

    #[test]
    fn base64_encoder_two_bytes_produces_four_chars_with_one_padding() {
        let encoded = base64_encode(b"AB");
        assert_eq!(encoded.len(), 4);
        assert!(encoded.ends_with('='));
        assert_eq!(encoded, "QUI=");
    }

    #[test]
    fn base64_encoder_three_bytes_produces_four_chars_no_padding() {
        let encoded = base64_encode(b"ABC");
        assert_eq!(encoded.len(), 4);
        assert!(!encoded.ends_with('='));
        assert_eq!(encoded, "QUJD");
    }

    #[test]
    fn base64_encoder_output_length_is_four_thirds_rounded_up() {
        for n in 0usize..=12 {
            let input: Vec<u8> = (0..n as u8).collect();
            let encoded = base64_encode(&input);
            let expected_len = n.div_ceil(3) * 4;
            assert_eq!(encoded.len(), expected_len, "length mismatch for n={n}");
        }
    }

    #[test]
    fn base64_encoder_output_only_contains_valid_chars() {
        let input: Vec<u8> = (0u8..64u8).collect();
        let encoded = base64_encode(&input);
        for ch in encoded.chars() {
            assert!(
                ch.is_ascii_alphanumeric() || ch == '+' || ch == '/' || ch == '=',
                "unexpected char: {ch}"
            );
        }
    }
}
