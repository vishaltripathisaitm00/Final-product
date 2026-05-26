// src/indrajala/kube/openshift.rs - Indrajala (c)

//! OpenShift log source.

use async_trait::async_trait;

use crate::indrajala::{
    error::IndrjalaResult,
    kube::source::{KubeApiLogSource, LogSource},
    models::KubePlatform,
};

/// Red Hat OpenShift log source with PrometheusRule enrichment.
pub struct OpenShiftLogSource {
    inner: KubeApiLogSource,
}

impl OpenShiftLogSource {
    /// Create an OpenShift source from `OPENSHIFT_KUBECONFIG_PATH` or inferred kube config.
    pub async fn new() -> IndrjalaResult<Self> {
        Ok(Self {
            inner: KubeApiLogSource::new(KubePlatform::Openshift).await?,
        })
    }
}

#[async_trait]
impl LogSource for OpenShiftLogSource {
    async fn fetch_logs(&self, namespace: &str) -> IndrjalaResult<String> {
        self.inner.fetch_logs(namespace).await
    }

    fn platform_name(&self) -> &'static str {
        self.inner.platform_name()
    }
}
