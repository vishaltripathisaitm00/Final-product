//! Kanban Board Adapter for Plane re-brand sync and state synchronization
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KanbanCard {
    pub id: uuid::Uuid,
    pub title: String,
    pub description: String,
    pub column: String,
    pub priority: String,
}

pub struct KanbanAdapter;

impl KanbanAdapter {
    pub fn map_status_to_column(status: &str) -> String {
        match status {
            "investigating" => "In Progress".to_string(),
            "approved" => "Approved".to_string(),
            "applied" => "Remediation Applied".to_string(),
            "completed" => "Resolved".to_string(),
            _ => "Triage / Backlog".to_string(),
        }
    }

    pub fn format_timeline_entry(event_type: &str, actor: &str, details: &str) -> serde_json::Value {
        serde_json::json!({
            "timestamp": chrono::Utc::now().to_rfc3339(),
            "event_type": event_type,
            "actor": actor,
            "details": details
        })
    }
}
