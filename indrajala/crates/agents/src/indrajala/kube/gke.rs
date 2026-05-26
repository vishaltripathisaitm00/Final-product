// src/indrajala/kube/gke.rs - Indrajala (c)

//! GKE log source.

use async_trait::async_trait;

use crate::indrajala::{
    error::IndrjalaResult,
    kube::source::{KubeApiLogSource, LogSource},
    models::KubePlatform,
};

/// Google Kubernetes Engine log source.
pub struct GkeLogSource {
    inner: KubeApiLogSource,
}

impl GkeLogSource {
    /// Create a GKE source from `GKE_KUBECONFIG_PATH` or inferred kube config.
    pub async fn new() -> IndrjalaResult<Self> {
        Ok(Self {
            inner: KubeApiLogSource::new(KubePlatform::Gke).await?,
        })
    }
}

#[async_trait]
impl LogSource for GkeLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        self.inner.fetch_logs(namespace).await
    }

    fn platform_name(&self) -> &'static str {
        self.inner.platform_name()
    }
}
