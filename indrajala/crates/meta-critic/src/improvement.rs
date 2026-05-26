use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TriggerPattern {
    pub intent: String,
    pub keyword: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImprovementRule {
    pub id: Uuid,
    pub trigger_condition: TriggerPattern,
    pub recommended_action: String,
    pub priority: u8, // 1 (critical) to 5 (minor)
    pub created_at: DateTime<Utc>,
    pub success_count: u32,
    pub failure_count: u32,
    pub active: bool,
}

impl ImprovementRule {
    pub fn new(intent: String, keyword: Option<String>, action: String, priority: u8) -> Self {
        Self {
            id: Uuid::new_v4(),
            trigger_condition: TriggerPattern { intent, keyword },
            recommended_action: action,
            priority,
            created_at: Utc::now(),
            success_count: 0,
            failure_count: 0,
            active: true,
        }
    }

    pub fn matches(&self, intent: &str, context: &str) -> bool {
        if self.trigger_condition.intent != intent {
            return false;
        }
        if let Some(ref kw) = self.trigger_condition.keyword {
            context.contains(kw)
        } else {
            true
        }
    }
}
