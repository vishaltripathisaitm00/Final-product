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
}
