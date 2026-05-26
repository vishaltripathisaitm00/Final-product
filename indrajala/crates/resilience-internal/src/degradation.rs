use serde::{Deserialize, Serialize};
use std::sync::Mutex;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum DegradationTier {
    Full = 0,         // All features healthy
    ReadOnly = 1,     // Query & predict work. No healing execution.
    Cached = 2,       // local cache only. LLM inference unavailable.
    Emergency = 3,    // serve only from memory. Alerts triggered.
    SelfDestruct = 4, // lockout, memory zeroization countdown.
}

lazy_static::lazy_static! {
    static ref DEGRADATION_TIER: Mutex<DegradationTier> = Mutex::new(DegradationTier::Full);
}

pub struct DegradationManager;

impl DegradationManager {
    pub fn get_current_tier() -> DegradationTier {
        if let Ok(tier) = DEGRADATION_TIER.lock() {
            *tier
        } else {
            DegradationTier::Full
        }
    }

    pub fn set_tier(new_tier: DegradationTier) {
        if let Ok(mut tier) = DEGRADATION_TIER.lock() {
            *tier = new_tier;
            tracing::warn!("System degradation tier transitioned to: {:?}", new_tier);
        }
    }

    pub fn can_remediate() -> bool {
        Self::get_current_tier() == DegradationTier::Full
    }

    pub fn can_query() -> bool {
        let tier = Self::get_current_tier();
        tier == DegradationTier::Full
            || tier == DegradationTier::ReadOnly
            || tier == DegradationTier::Cached
    }
}
