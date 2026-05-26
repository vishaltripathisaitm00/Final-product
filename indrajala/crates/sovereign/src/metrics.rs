use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

#[derive(Debug, Clone, Default)]
pub struct SelfImprovementMetrics {
    pub tasks_executed: Arc<AtomicUsize>,
    pub skills_derived: Arc<AtomicUsize>,
    pub models_routed: Arc<AtomicUsize>,
    pub weight_updates_triggered: Arc<AtomicUsize>,
    pub self_modifications_passed: Arc<AtomicUsize>,
    pub internet_searches: Arc<AtomicUsize>,
    pub dynamic_intents_surfaced: Arc<AtomicUsize>,
}

impl SelfImprovementMetrics {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record_task(&self) {
        self.tasks_executed.fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_skill(&self) {
        self.skills_derived.fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_routing(&self) {
        self.models_routed.fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_weight_update(&self) {
        self.weight_updates_triggered
            .fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_self_modification(&self) {
        self.self_modifications_passed
            .fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_internet_search(&self) {
        self.internet_searches.fetch_add(1, Ordering::Relaxed);
    }

    pub fn record_intent(&self) {
        self.dynamic_intents_surfaced
            .fetch_add(1, Ordering::Relaxed);
    }
}
