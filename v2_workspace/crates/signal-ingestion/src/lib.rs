//! Ingestion parser and schema validation logic for alert manager webhooks
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SignalPayload {
    pub source: String,
    pub event_type: String,
    pub severity: String,
    pub title: String,
    pub summary: String,
    pub raw_payload: serde_json::Value,
}

pub struct SignalIngester;

impl SignalIngester {
    pub fn validate(payload: &SignalPayload) -> Result<(), String> {
        if payload.source.is_empty() {
            return Err("Signal source is required".to_string());
        }
        if payload.title.is_empty() {
            return Err("Signal title is required".to_string());
        }
        Ok(())
    }
}
