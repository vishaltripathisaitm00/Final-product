//! MinIO S3-compatible artifact store client.
//!
//! Reads connection parameters from environment variables:
//! * `MINIO_ENDPOINT`  — e.g. `http://minio.infra.svc:9000`
//! * `MINIO_ACCESS_KEY`
//! * `MINIO_SECRET_KEY`
//! * `MINIO_BUCKET`    — bucket where sandbox artifacts are stored
//!
//! When the endpoint is unset the client operates in *dry-run mode*: upload
//! calls return a synthetic URL and log a warning, so tests and local dev work
//! without a running MinIO instance.

use anyhow::{bail, Result};
use serde::{Deserialize, Serialize};
use std::path::Path;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ArtifactRef {
    pub bucket: String,
    pub key: String,
    pub url: String,
    /// Whether this was uploaded to a real MinIO instance.
    pub live: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum MinioMode {
    Live {
        endpoint: String,
        bucket: String,
    },
    DryRun,
}

pub struct MinioClient {
    mode: MinioMode,
    access_key: String,
    secret_key: String,
    http: reqwest::Client,
}

impl MinioClient {
    pub fn from_env() -> Self {
        let endpoint = std::env::var("MINIO_ENDPOINT").unwrap_or_default();
        let access_key = std::env::var("MINIO_ACCESS_KEY").unwrap_or_default();
        let secret_key = std::env::var("MINIO_SECRET_KEY").unwrap_or_default();
        let bucket = std::env::var("MINIO_BUCKET").unwrap_or_else(|_| "artifacts".to_string());

        if endpoint.is_empty() {
            warn!("MINIO_ENDPOINT unset — MinioClient in dry-run mode");
            return Self {
                mode: MinioMode::DryRun,
                access_key: String::new(),
                secret_key: String::new(),
                http: reqwest::Client::new(),
            };
        }
        info!(endpoint = %endpoint, bucket = %bucket, "MinioClient initialised (live)");
        Self {
            mode: MinioMode::Live {
                endpoint: endpoint.trim_end_matches('/').to_string(),
                bucket,
            },
            access_key,
            secret_key,
            http: reqwest::Client::new(),
        }
    }

    pub fn mode(&self) -> &MinioMode {
        &self.mode
    }

    /// Upload a local file to the configured bucket under `key`.
    ///
    /// MinIO accepts standard S3 PUT-object requests.  We use HTTP Basic auth
    /// here for simplicity; in production the MinIO SDK or AWS SigV4 signing
    /// should be used.
    pub async fn upload_file(&self, file_path: &Path, key: &str) -> Result<ArtifactRef> {
        let (endpoint, bucket) = match &self.mode {
            MinioMode::DryRun => {
                warn!(key = %key, "MinIO dry-run: skipping upload");
                return Ok(ArtifactRef {
                    bucket: "dry-run".to_string(),
                    key: key.to_string(),
                    url: format!("minio://dry-run/{key}"),
                    live: false,
                });
            }
            MinioMode::Live { endpoint, bucket } => (endpoint.as_str(), bucket.as_str()),
        };

        let bytes = tokio::fs::read(file_path).await?;
        let url = format!("{endpoint}/{bucket}/{key}");

        let resp = self
            .http
            .put(&url)
            .basic_auth(&self.access_key, Some(&self.secret_key))
            .header("Content-Type", "application/octet-stream")
            .body(bytes)
            .send()
            .await?;

        if !resp.status().is_success() {
            bail!("MinIO upload failed: HTTP {}", resp.status());
        }
        info!(url = %url, "MinIO artifact uploaded");
        Ok(ArtifactRef {
            bucket: bucket.to_string(),
            key: key.to_string(),
            url,
            live: true,
        })
    }

    /// Verify that a previously uploaded artifact exists (HEAD request).
    pub async fn verify_artifact(&self, key: &str) -> bool {
        let (endpoint, bucket) = match &self.mode {
            MinioMode::DryRun => return false,
            MinioMode::Live { endpoint, bucket } => (endpoint.as_str(), bucket.as_str()),
        };
        let url = format!("{endpoint}/{bucket}/{key}");
        match self
            .http
            .head(&url)
            .basic_auth(&self.access_key, Some(&self.secret_key))
            .send()
            .await
        {
            Ok(r) => r.status().is_success(),
            Err(e) => {
                warn!(error = %e, "MinIO HEAD request failed");
                false
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dry_run_client() -> MinioClient {
        unsafe { std::env::remove_var("MINIO_ENDPOINT"); }
        MinioClient::from_env()
    }

    #[test]
    fn defaults_to_dry_run_without_env() {
        let c = dry_run_client();
        assert_eq!(c.mode(), &MinioMode::DryRun);
    }

    #[tokio::test]
    async fn dry_run_upload_returns_synthetic_ref() {
        let c = dry_run_client();
        let tmp = tempfile::NamedTempFile::new().unwrap();
        let r = c.upload_file(tmp.path(), "sandbox/job-1/output.tar.gz").await.unwrap();
        assert!(!r.live);
        assert_eq!(r.key, "sandbox/job-1/output.tar.gz");
        assert!(r.url.starts_with("minio://dry-run/"));
    }

    #[tokio::test]
    async fn dry_run_verify_returns_false() {
        let c = dry_run_client();
        assert!(!c.verify_artifact("any/key").await);
    }

    #[test]
    fn artifact_ref_serde_roundtrip() {
        let r = ArtifactRef {
            bucket: "artifacts".to_string(),
            key: "job/out.tgz".to_string(),
            url: "http://minio:9000/artifacts/job/out.tgz".to_string(),
            live: true,
        };
        let json = serde_json::to_string(&r).unwrap();
        let back: ArtifactRef = serde_json::from_str(&json).unwrap();
        assert_eq!(back, r);
    }
}
