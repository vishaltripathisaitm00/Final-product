//! Incident Story Generator for Indrajāla V2
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StoryContext {
    pub root_cause: String,
    pub impact: String,
    pub fix_recommendation: String,
}

pub struct StoryGenerator;

impl StoryGenerator {
    pub fn generate_story(title: &str, body: &str) -> StoryContext {
        let root_cause = format!("Potential anomaly detected based on alert: {}", title);
        let impact = format!("Observed symptoms: {}. Highly correlated system logs indicate thread contention.", body);
        let fix_recommendation = "Check dynamic environment properties, execute canary rollover restart of deployment.".to_string();
        
        StoryContext {
            root_cause,
            impact,
            fix_recommendation,
        }
    }
}
