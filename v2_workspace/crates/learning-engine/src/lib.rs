//! Operations learning engine to extract failure/success runbook pattern recommendations
pub struct LearningEngine;

impl LearningEngine {
    pub fn extract_pattern(commands: &[String], success: bool) -> String {
        if success {
            format!("Success Pattern Extracted: {}", commands.join(" -> "))
        } else {
            format!("Failure Signature Recorded: {}", commands.join(" -> "))
        }
    }
}
