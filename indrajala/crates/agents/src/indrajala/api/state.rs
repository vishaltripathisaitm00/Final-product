// src/indrajala/api/state.rs - Indrajala (c)

//! Shared API state for async inference jobs and GUI configuration.

use std::sync::Arc;

use chrono::Utc;
use dashmap::DashMap;
use tokio::sync::{RwLock, Semaphore};
use uuid::Uuid;

use crate::indrajala::{
    config::AppConfig,
    error::{IndrjalaError, IndrjalaResult},
    fallback::FallbackEngine,
    models::{
        EnginePhaseStatus, EngineStatusMap, GuiConfig, JobState, JobStatus, KubePlatform,
        ModelOverrides, Phase, PipelineOutput, PlatformModelOverride, PlatformUpdateResponse,
        ProviderKeyRequest, ProviderKeyStatus, ProviderTestRequest, ProviderTestResponse,
        RunAcceptedResponse, RunRequest,
    },
    pipeline::InferencePipeline,
};

/// GUI API state for connected and disconnected inference runs.
#[derive(Clone)]
pub struct AppState {
    /// Provider fallback engine.
    pub fallback: Arc<FallbackEngine>,
    /// Active Kubernetes platform.
    pub kube_platform: Arc<RwLock<KubePlatform>>,
    /// Current model overrides.
    pub model_ovr: Arc<RwLock<ModelOverrides>>,
    /// Async run jobs.
    pub jobs: Arc<DashMap<String, JobStatus>>,
    /// Last successful provider per phase.
    pub last_engines: Arc<RwLock<EngineStatusMap>>,
    job_permits: Arc<Semaphore>,
    offline_rules_fallback: bool,
}

impl AppState {
    /// Build API state from environment.
    pub fn from_env() -> Self {
        Self::from_config(AppConfig::from_env())
    }

    /// Build API state from explicit configuration.
    pub fn from_config(config: AppConfig) -> Self {
        let fallback = Arc::new(FallbackEngine::from_config(config.clone()));
        Self {
            fallback,
            kube_platform: Arc::new(RwLock::new(config.active_kube_platform)),
            model_ovr: Arc::new(RwLock::new(config.model_overrides)),
            jobs: Arc::new(DashMap::new()),
            last_engines: Arc::new(RwLock::new(EngineStatusMap::default())),
            job_permits: Arc::new(Semaphore::new(config.max_concurrent_jobs)),
            offline_rules_fallback: config.offline_rules_fallback,
        }
    }

    /// Return current GUI-safe configuration.
    pub async fn gui_config(&self) -> GuiConfig {
        GuiConfig {
            platforms: self.fallback.platform_selection().await,
            active_kube_platform: self.kube_platform.read().await.as_str().to_string(),
            model_overrides: self.model_ovr.read().await.clone(),
        }
    }

    /// Return hosted provider key/model status without raw secrets.
    pub async fn provider_statuses(&self) -> Vec<ProviderKeyStatus> {
        self.fallback.provider_statuses().await
    }

    /// Save a runtime provider key.
    pub async fn set_provider_key(
        &self,
        provider: &str,
        request: ProviderKeyRequest,
    ) -> IndrjalaResult<ProviderKeyStatus> {
        self.fallback
            .set_provider_key(provider, request.api_key, request.enabled)
            .await
    }

    /// Test a runtime provider key against the model assigned to a phase.
    pub async fn test_provider(
        &self,
        provider: &str,
        request: ProviderTestRequest,
    ) -> IndrjalaResult<ProviderTestResponse> {
        self.fallback
            .test_provider(
                provider,
                request.phase.unwrap_or(Phase::See),
                request.prompt,
            )
            .await
    }

    /// Update phase model overrides for subsequent requests.
    pub async fn update_model_overrides(&self, overrides: ModelOverrides) -> GuiConfig {
        self.fallback.update_overrides(overrides.clone()).await;
        {
            let mut guard = self.model_ovr.write().await;
            *guard = overrides;
        }
        self.gui_config().await
    }

    /// Set a per-platform model override.
    pub async fn set_platform_model_override(
        &self,
        request: PlatformModelOverride,
    ) -> IndrjalaResult<GuiConfig> {
        self.fallback.set_platform_model_override(&request).await?;
        // Sync the local model_ovr snapshot
        let updated = self.fallback.model_overrides().await;
        {
            let mut guard = self.model_ovr.write().await;
            *guard = updated;
        }
        Ok(self.gui_config().await)
    }

    /// Set the active Kubernetes platform.
    pub async fn set_platform(&self, active: &str) -> IndrjalaResult<PlatformUpdateResponse> {
        let platform = active.parse::<KubePlatform>()?;
        {
            let mut guard = self.kube_platform.write().await;
            *guard = platform;
        }
        Ok(PlatformUpdateResponse {
            active: platform.as_str().to_string(),
            kubeconfig_set: kubeconfig_set(platform),
        })
    }

    /// Submit a bounded async pipeline run.
    pub async fn submit_run(
        self: &Arc<Self>,
        request: RunRequest,
    ) -> IndrjalaResult<RunAcceptedResponse> {
        validate_namespace(&request.namespace)?;
        let permit = self.job_permits.clone().try_acquire_owned().map_err(|_| {
            IndrjalaError::ConfigError("too many inference jobs are running".to_string())
        })?;
        let job_id = Uuid::new_v4().to_string();
        self.jobs
            .insert(job_id.clone(), JobStatus::running(job_id.clone()));

        let state = self.clone();
        let background_job_id = job_id.clone();
        tokio::spawn(async move {
            let _permit = permit;
            state.run_job(background_job_id, request).await;
        });

        Ok(RunAcceptedResponse {
            job_id,
            status: JobState::Running,
        })
    }

    /// Return current job status.
    pub fn job_status(&self, job_id: &str) -> Option<JobStatus> {
        self.jobs.get(job_id).map(|entry| entry.value().clone())
    }

    /// Return last successful provider per phase.
    pub async fn engines_status(&self) -> EngineStatusMap {
        self.last_engines.read().await.clone()
    }

    async fn run_job(self: Arc<Self>, job_id: String, request: RunRequest) {
        self.update_job(&job_id, Some(Phase::See), None, None, None)
            .await;
        let platform = *self.kube_platform.read().await;
        let pipeline = InferencePipeline::new(self.fallback.clone(), self.offline_rules_fallback);

        let result = if let Some(logs) = request.logs.as_deref() {
            pipeline
                .run_full_pipeline_with_logs(platform, &request.namespace, logs)
                .await
        } else {
            pipeline
                .run_full_pipeline(platform, &request.namespace)
                .await
        };

        match result {
            Ok(output) => {
                self.record_engines(&output).await;
                self.update_job(
                    &job_id,
                    None,
                    Some(output.platform_used.heal.clone()),
                    Some(output),
                    None,
                )
                .await;
            }
            Err(error) => {
                self.fail_job(&job_id, error.to_string()).await;
            }
        }
    }

    async fn record_engines(&self, output: &PipelineOutput) {
        let now = Utc::now();
        let mut engines = self.last_engines.write().await;
        engines.see = EnginePhaseStatus {
            engine: Some(output.platform_used.see.clone()),
            latency_ms: Some(output.duration_ms.see),
            updated_at: Some(now),
        };
        engines.predict = EnginePhaseStatus {
            engine: Some(output.platform_used.predict.clone()),
            latency_ms: Some(output.duration_ms.predict),
            updated_at: Some(now),
        };
        engines.heal = EnginePhaseStatus {
            engine: Some(output.platform_used.heal.clone()),
            latency_ms: Some(output.duration_ms.heal),
            updated_at: Some(now),
        };
    }

    async fn update_job(
        &self,
        job_id: &str,
        phase: Option<Phase>,
        active_engine: Option<String>,
        result: Option<PipelineOutput>,
        error: Option<String>,
    ) {
        if let Some(mut entry) = self.jobs.get_mut(job_id) {
            entry.current_phase = phase.map(|phase| phase.as_str().to_string());
            if active_engine.is_some() {
                entry.active_engine = active_engine;
            }
            if let Some(result) = result {
                entry.status = JobState::Complete;
                entry.result = Some(result);
                entry.error = None;
                entry.current_phase = None;
            }
            if let Some(error) = error {
                entry.status = JobState::Failed;
                entry.error = Some(error);
                entry.current_phase = None;
            }
            entry.updated_at = Utc::now();
        }
    }

    async fn fail_job(&self, job_id: &str, error: String) {
        self.update_job(job_id, None, None, None, Some(error)).await;
    }
}

fn kubeconfig_set(platform: KubePlatform) -> bool {
    std::env::var(platform.kubeconfig_env())
        .map(|value| !value.trim().is_empty())
        .unwrap_or(false)
        || std::env::var("KUBECONFIG")
            .map(|value| !value.trim().is_empty())
            .unwrap_or(false)
        || std::path::Path::new("/var/run/secrets/kubernetes.io/serviceaccount/token").exists()
}

fn validate_namespace(namespace: &str) -> IndrjalaResult<()> {
    let valid = !namespace.is_empty()
        && namespace.len() <= 63
        && namespace
            .chars()
            .all(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit() || ch == '-')
        && namespace
            .chars()
            .next()
            .map(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit())
            .unwrap_or(false)
        && namespace
            .chars()
            .last()
            .map(|ch| ch.is_ascii_lowercase() || ch.is_ascii_digit())
            .unwrap_or(false);

    if valid {
        Ok(())
    } else {
        Err(IndrjalaError::ConfigError(format!(
            "invalid Kubernetes namespace '{namespace}'"
        )))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::indrajala::config::{AppConfig, PlatformConfig};
    use std::time::Duration;

    fn disabled_platform(name: &'static str) -> PlatformConfig {
        PlatformConfig {
            name,
            endpoint: "http://127.0.0.1/disabled",
            api_key: String::new(),
            enabled: false,
        }
    }

    #[tokio::test]
    async fn supplied_logs_complete_through_offline_rules_without_provider_keys() {
        let state = Arc::new(AppState::from_config(AppConfig {
            platforms: [
                disabled_platform("Groq"),
                disabled_platform("Cerebras"),
                disabled_platform("SambaNova"),
            ],
            active_kube_platform: KubePlatform::Kubernetes,
            model_overrides: ModelOverrides::default(),
            max_concurrent_jobs: 2,
            offline_rules_fallback: true,
        }));

        let accepted = state
            .submit_run(RunRequest {
                namespace: "default".to_string(),
                logs: Some(
                    "[platform=Kubernetes namespace=default pod=api] ERROR CrashLoopBackOff"
                        .to_string(),
                ),
            })
            .await
            .expect("offline rules job is accepted");

        let mut completed = None;
        for _ in 0..50 {
            if let Some(status) = state.job_status(&accepted.job_id) {
                if status.status == JobState::Complete {
                    completed = status.result;
                    break;
                }
                if status.status == JobState::Failed {
                    panic!("offline rules job failed: {:?}", status.error);
                }
            }
            tokio::time::sleep(Duration::from_millis(10)).await;
        }

        let output = completed.expect("offline rules job completes");
        assert_eq!(output.platform_used.see, "LocalRules");
        assert_eq!(output.platform_used.predict, "LocalRules");
        assert_eq!(output.platform_used.heal, "LocalRules");
        assert!(output.anomaly_summary.contains("CrashLoopBackOff"));
        assert!(output.executable_fix.contains("kubectl"));
    }
}
