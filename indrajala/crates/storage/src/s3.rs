use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct S3ObjectRef {
    pub bucket: String,
    pub key: String,
    pub region: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ObjectStorePlan {
    pub source: PathBuf,
    pub destination: S3ObjectRef,
    pub content_type: String,
    pub encryption: Option<String>,
}

impl S3ObjectRef {
    pub fn uri(&self) -> String {
        format!("s3://{}/{}", self.bucket, self.key.trim_start_matches('/'))
    }
}

impl ObjectStorePlan {
    pub fn from_path(
        path: impl AsRef<Path>,
        bucket: impl Into<String>,
        prefix: impl AsRef<str>,
    ) -> Self {
        let path = path.as_ref().to_path_buf();
        let file_name = path
            .file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("object")
            .to_string();
        let prefix = prefix.as_ref().trim_matches('/');
        let key = if prefix.is_empty() {
            file_name
        } else {
            format!("{prefix}/{file_name}")
        };
        Self {
            source: path,
            destination: S3ObjectRef {
                bucket: bucket.into(),
                key,
                region: None,
            },
            content_type: "application/octet-stream".to_string(),
            encryption: Some("AES256".to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn object_ref_uri_normalizes_leading_key_slashes() {
        let reference = S3ObjectRef {
            bucket: "indrajala".to_string(),
            key: "/backups/snap.tar.zst".to_string(),
            region: Some("ap-south-1".to_string()),
        };
        assert_eq!(reference.uri(), "s3://indrajala/backups/snap.tar.zst");
    }

    #[test]
    fn object_store_plan_uses_stable_key_prefix_and_defaults() {
        let nested = ObjectStorePlan::from_path(
            "/var/lib/indrajala/snapshot.bin",
            "prod-bucket",
            "/snapshots/daily/",
        );
        assert_eq!(nested.destination.bucket, "prod-bucket");
        assert_eq!(nested.destination.key, "snapshots/daily/snapshot.bin");
        assert_eq!(
            nested.destination.uri(),
            "s3://prod-bucket/snapshots/daily/snapshot.bin"
        );
        assert_eq!(nested.content_type, "application/octet-stream");
        assert_eq!(nested.encryption.as_deref(), Some("AES256"));

        let root = ObjectStorePlan::from_path("/tmp/report.json", "prod-bucket", "");
        assert_eq!(root.destination.key, "report.json");
        assert_eq!(root.destination.uri(), "s3://prod-bucket/report.json");
    }
}
