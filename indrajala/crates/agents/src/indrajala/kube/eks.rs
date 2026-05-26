// src/indrajala/kube/eks.rs - Indrajala (c)

//! EKS log source.

use async_trait::async_trait;

use crate::indrajala::{
    error::IndrjalaResult,
    kube::source::{KubeApiLogSource, LogSource},
    models::KubePlatform,
};

/// Amazon Elastic Kubernetes Service log source.
pub struct EksLogSource {
    inner: KubeApiLogSource,
}

impl EksLogSource {
    /// Create an EKS source from `EKS_KUBECONFIG_PATH` or inferred kube config.
    pub async fn new() -> IndrjalaResult<Self> {
        Ok(Self {
            inner: KubeApiLogSource::new(KubePlatform::Eks).await?,
        })
    }
}

#[async_trait]
impl LogSource for EksLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        self.inner.fetch_logs(namespace).await
    }

    fn platform_name(&self) -> &'static str {
        self.inner.platform_name()
    }
}
