// src/indrajala/kube/k8s.rs - Indrajala (c)

//! Vanilla Kubernetes log source.

use async_trait::async_trait;

use crate::indrajala::{
    error::IndrjalaResult,
    kube::source::{KubeApiLogSource, LogSource},
    models::KubePlatform,
};

/// Upstream Kubernetes log source.
pub struct KubernetesLogSource {
    inner: KubeApiLogSource,
}

impl KubernetesLogSource {
    /// Create a Kubernetes source from `K8S_KUBECONFIG_PATH` or inferred kube config.
    pub async fn new() -> IndrjalaResult<Self> {
        Ok(Self {
            inner: KubeApiLogSource::new(KubePlatform::Kubernetes).await?,
        })
    }
}

#[async_trait]
impl LogSource for KubernetesLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        self.inner.fetch_logs(namespace).await
    }

    fn platform_name(&self) -> &'static str {
        self.inner.platform_name()
    }
}
