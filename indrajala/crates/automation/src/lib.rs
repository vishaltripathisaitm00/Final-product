//! Automation Engine and Cron Scheduler.
//!
//! Provides durable background job queue scheduling and rule triggers.
//! Also contains the Temporal workflow client adapter for durable workflow
//! execution verification against a live Temporal cluster.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use tracing::{info, warn};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CronJob {
    pub job_id: String,
    pub name: String,
    pub cron_expr: String,
    pub action: String,
    pub active: bool,
}

pub struct AutomationEngine {
    jobs: HashMap<String, CronJob>,
}

impl AutomationEngine {
    pub fn new() -> Self {
        Self {
            jobs: HashMap::new(),
        }
    }

    /// Schedules a new cron-backed automation job.
    pub fn schedule_job(&mut self, job: CronJob) {
        self.jobs.insert(job.job_id.clone(), job);
    }

    /// Unschedules a cron-backed automation job.
    pub fn unschedule_job(&mut self, job_id: &str) {
        self.jobs.remove(job_id);
    }

    /// Lists all scheduled automation jobs.
    pub fn list_jobs(&self) -> Vec<CronJob> {
        self.jobs.values().cloned().collect()
    }

    /// Fetch one job by id.
    pub fn get_job(&self, job_id: &str) -> Option<&CronJob> {
        self.jobs.get(job_id)
    }

    /// Enable/disable a job without unscheduling it; returns true if found.
    pub fn set_active(&mut self, job_id: &str, active: bool) -> bool {
        match self.jobs.get_mut(job_id) {
            Some(job) => {
                job.active = active;
                true
            }
            None => false,
        }
    }

    /// Only the jobs currently marked active.
    pub fn active_jobs(&self) -> Vec<CronJob> {
        self.jobs.values().filter(|j| j.active).cloned().collect()
    }
}

impl Default for AutomationEngine {
    fn default() -> Self {
        Self::new()
    }
}

// ── Temporal durable workflow adapter ─────────────────────────────────────────

/// Outcome of a workflow start request against Temporal.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum WorkflowStartOutcome {
    /// Workflow was successfully enqueued; the run id is returned.
    Started { run_id: String },
    /// Workflow with that id was already running (deduplication).
    AlreadyRunning,
    /// Temporal cluster unreachable or returned an error.
    Failed { reason: String },
}

/// Minimal Temporal workflow client.
///
/// Reads `TEMPORAL_HOST` (default `localhost:7233`) and `TEMPORAL_NAMESPACE`
/// (default `default`) from the environment.  Uses the Temporal HTTP API
/// (`/api/v1/namespaces/{ns}/workflows`) rather than the gRPC SDK so it works
/// without protobuf codegen at build time.
///
/// When `TEMPORAL_HOST` is unset the client operates in *stub mode*: workflow
/// starts return a deterministic fake run-id so tests and local dev work
/// without a running Temporal cluster.
pub struct TemporalClient {
    host: Option<String>,
    namespace: String,
    http: reqwest::Client,
}

impl TemporalClient {
    pub fn from_env() -> Self {
        let host = std::env::var("TEMPORAL_HOST").ok().filter(|h| !h.is_empty());
        let namespace = std::env::var("TEMPORAL_NAMESPACE")
            .unwrap_or_else(|_| "default".to_string());
        if host.is_none() {
            info!("TEMPORAL_HOST unset — TemporalClient in stub mode");
        }
        Self {
            host,
            namespace,
            http: reqwest::Client::new(),
        }
    }

    pub fn is_live(&self) -> bool {
        self.host.is_some()
    }

    /// Start (or signal-with-start) a workflow.
    ///
    /// `workflow_type` — registered workflow function name.
    /// `workflow_id`   — idempotency key; subsequent identical calls return
    ///                   [`WorkflowStartOutcome::AlreadyRunning`].
    pub async fn start_workflow(
        &self,
        workflow_type: &str,
        workflow_id: &str,
        input_json: serde_json::Value,
    ) -> WorkflowStartOutcome {
        let Some(host) = &self.host else {
            // Stub mode: return deterministic fake run id.
            let run_id = format!("stub-{workflow_id}-{workflow_type}");
            info!(run_id = %run_id, "Temporal stub: workflow started");
            return WorkflowStartOutcome::Started { run_id };
        };

        let url = format!(
            "http://{host}/api/v1/namespaces/{}/workflows",
            self.namespace
        );
        let body = serde_json::json!({
            "workflowId": workflow_id,
            "workflowType": { "name": workflow_type },
            "taskQueue": { "name": workflow_type },
            "input": { "payloads": [{ "data": serde_json::to_string(&input_json).unwrap_or_default() }] },
        });

        match self.http.post(&url).json(&body).send().await {
            Ok(resp) if resp.status().is_success() => {
                let run_id = resp
                    .json::<serde_json::Value>()
                    .await
                    .ok()
                    .and_then(|v| v["runId"].as_str().map(String::from))
                    .unwrap_or_else(|| format!("unknown-{workflow_id}"));
                WorkflowStartOutcome::Started { run_id }
            }
            Ok(resp) if resp.status().as_u16() == 409 => {
                WorkflowStartOutcome::AlreadyRunning
            }
            Ok(resp) => {
                let reason = format!("HTTP {}", resp.status());
                warn!(%reason, "Temporal start_workflow failed");
                WorkflowStartOutcome::Failed { reason }
            }
            Err(e) => {
                let reason = e.to_string();
                warn!(%reason, "Temporal HTTP request error");
                WorkflowStartOutcome::Failed { reason }
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_automation_job_scheduling() {
        let mut engine = AutomationEngine::new();
        let job = CronJob {
            job_id: "health_check".to_string(),
            name: "Periodic Health Checker".to_string(),
            cron_expr: "*/5 * * * *".to_string(),
            action: "ping_kubernetes_apiserver".to_string(),
            active: true,
        };

        engine.schedule_job(job.clone());
        let list = engine.list_jobs();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0], job);

        engine.unschedule_job("health_check");
        assert!(engine.list_jobs().is_empty());
    }

    fn make_job(id: &str, active: bool) -> CronJob {
        CronJob {
            job_id: id.to_string(),
            name: id.to_string(),
            cron_expr: "*/1 * * * *".to_string(),
            action: "ping".to_string(),
            active,
        }
    }

    #[test]
    fn get_job_returns_inserted_job() {
        let mut engine = AutomationEngine::new();
        engine.schedule_job(make_job("j1", true));
        assert!(engine.get_job("j1").is_some());
        assert!(engine.get_job("missing").is_none());
    }

    #[test]
    fn set_active_toggles_job_state() {
        let mut engine = AutomationEngine::new();
        engine.schedule_job(make_job("j2", true));
        assert!(engine.set_active("j2", false));
        assert!(!engine.get_job("j2").unwrap().active);
        assert!(engine.set_active("j2", true));
        assert!(engine.get_job("j2").unwrap().active);
    }

    #[test]
    fn set_active_returns_false_for_unknown_job() {
        let mut engine = AutomationEngine::new();
        assert!(!engine.set_active("ghost", true));
    }

    #[test]
    fn active_jobs_filters_inactive() {
        let mut engine = AutomationEngine::new();
        engine.schedule_job(make_job("on", true));
        engine.schedule_job(make_job("off", false));
        let active = engine.active_jobs();
        assert_eq!(active.len(), 1);
        assert_eq!(active[0].job_id, "on");
    }

    #[test]
    fn unschedule_missing_job_is_noop() {
        let mut engine = AutomationEngine::new();
        engine.unschedule_job("nonexistent"); // must not panic
    }

    // ── Temporal stub tests ────────────────────────────────────────────────

    #[tokio::test]
    async fn temporal_stub_mode_when_no_env() {
        unsafe { std::env::remove_var("TEMPORAL_HOST"); }
        let client = TemporalClient::from_env();
        assert!(!client.is_live());
        let outcome = client
            .start_workflow("HealPodWorkflow", "heal-pod-abc", serde_json::json!({}))
            .await;
        assert!(matches!(outcome, WorkflowStartOutcome::Started { .. }));
    }

    #[tokio::test]
    async fn temporal_stub_run_id_is_deterministic_on_same_input() {
        unsafe { std::env::remove_var("TEMPORAL_HOST"); }
        let client = TemporalClient::from_env();
        let o1 = client
            .start_workflow("Wf", "wid-1", serde_json::json!({}))
            .await;
        let o2 = client
            .start_workflow("Wf", "wid-1", serde_json::json!({}))
            .await;
        // Both succeed in stub mode; run ids are deterministic.
        match (o1, o2) {
            (
                WorkflowStartOutcome::Started { run_id: r1 },
                WorkflowStartOutcome::Started { run_id: r2 },
            ) => assert_eq!(r1, r2),
            _ => panic!("expected Started outcomes"),
        }
    }

    #[test]
    fn workflow_start_outcome_serde_roundtrip() {
        let outcome = WorkflowStartOutcome::Started {
            run_id: "run-abc123".to_string(),
        };
        let json = serde_json::to_string(&outcome).unwrap();
        let back: WorkflowStartOutcome = serde_json::from_str(&json).unwrap();
        assert_eq!(back, outcome);
    }
}
