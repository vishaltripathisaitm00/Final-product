use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CronJobTask {
    pub task_id: String,
    pub name: String,
    pub schedule: String,
    pub last_run: Option<DateTime<Utc>>,
}

pub struct CronJobsManager {
    pub jobs: Vec<CronJobTask>,
}

impl CronJobsManager {
    pub fn new() -> Self {
        let mut mgr = Self { jobs: Vec::new() };
        mgr.register_cron_jobs();
        mgr
    }

    fn register_cron_jobs(&mut self) {
        let tasks = vec![
            ("dream_cycle", "Nightly memory consolidation", "0 2 * * *"),
            ("link_backfill", "Weekly link backfiller", "0 3 * * 0"),
            ("entity_enrichment", "Daily entity enrichment", "0 6 * * *"),
            ("citation_check", "Daily citation checker", "0 8 * * *"),
            (
                "concept_extraction",
                "Nightly GAAMA concept extraction",
                "0 3 * * *",
            ),
            (
                "intent_surfacing",
                "CogniFold intent emergence check",
                "*/30 * * * *",
            ),
            ("feedback_consolidation", "SAGE loop optimizer", "0 4 * * *"),
            (
                "utility_pruning",
                "Weekly episodic buffer pruning",
                "0 2 * * 0",
            ),
            (
                "graph_version_snapshot",
                "Daily graph version snapshot",
                "0 1 * * *",
            ),
        ];

        for (id, name, schedule) in tasks {
            self.jobs.push(CronJobTask {
                task_id: id.to_string(),
                name: name.to_string(),
                schedule: schedule.to_string(),
                last_run: None,
            });
        }
    }

    pub fn list_jobs(&self) -> &[CronJobTask] {
        &self.jobs
    }
}

impl Default for CronJobsManager {
    fn default() -> Self {
        Self::new()
    }
}
