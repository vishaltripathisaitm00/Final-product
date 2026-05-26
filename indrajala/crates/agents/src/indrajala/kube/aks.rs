// src/indrajala/kube/aks.rs - Indrajala (c)

//! AKS log source.

use async_trait::async_trait;

use crate::indrajala::{
    error::IndrjalaResult,
    kube::source::{KubeApiLogSource, LogSource},
    models::KubePlatform,
};

/// Azure Kubernetes Service log source.
pub struct AksLogSource {
    inner: KubeApiLogSource,
}

impl AksLogSource {
    /// Create an AKS source from `AKS_KUBECONFIG_PATH` or inferred kube config.
    pub async fn new() -> IndrjalaResult<Self> {
        Ok(Self {
            inner: KubeApiLogSource::new(KubePlatform::Aks).await?,
        })
    }
}

#[async_trait]
impl LogSource for AksLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        self.inner.fetch_logs(namespace).await
    }

    fn platform_name(&self) -> &'static str {
        self.inner.platform_name()
    }
}
