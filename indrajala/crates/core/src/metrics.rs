use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicU64, Ordering};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct RuntimeMetricsSnapshot {
    pub events_ingested_total: u64,
    pub api_requests_total: u64,
    pub narada_queries_total: u64,
    pub healings_planned_total: u64,
    pub healings_executed_total: u64,
    pub connected_platforms: u64,
    pub active_sessions: u64,
}

#[derive(Debug, Default)]
pub struct RuntimeMetrics {
    events_ingested_total: AtomicU64,
    api_requests_total: AtomicU64,
    narada_queries_total: AtomicU64,
    healings_planned_total: AtomicU64,
    healings_executed_total: AtomicU64,
    connected_platforms: AtomicU64,
    active_sessions: AtomicU64,
}

impl RuntimeMetrics {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn inc_events_ingested(&self, count: u64) {
        self.events_ingested_total
            .fetch_add(count, Ordering::Relaxed);
    }

    pub fn inc_api_requests(&self, count: u64) {
        self.api_requests_total.fetch_add(count, Ordering::Relaxed);
    }

    pub fn inc_narada_queries(&self, count: u64) {
        self.narada_queries_total
            .fetch_add(count, Ordering::Relaxed);
    }

    pub fn inc_healings_planned(&self, count: u64) {
        self.healings_planned_total
            .fetch_add(count, Ordering::Relaxed);
    }

    pub fn inc_healings_executed(&self, count: u64) {
        self.healings_executed_total
            .fetch_add(count, Ordering::Relaxed);
    }

    pub fn set_connected_platforms(&self, count: u64) {
        self.connected_platforms.store(count, Ordering::Relaxed);
    }

    pub fn set_active_sessions(&self, count: u64) {
        self.active_sessions.store(count, Ordering::Relaxed);
    }

    pub fn snapshot(&self) -> RuntimeMetricsSnapshot {
        RuntimeMetricsSnapshot {
            events_ingested_total: self.events_ingested_total.load(Ordering::Relaxed),
            api_requests_total: self.api_requests_total.load(Ordering::Relaxed),
            narada_queries_total: self.narada_queries_total.load(Ordering::Relaxed),
            healings_planned_total: self.healings_planned_total.load(Ordering::Relaxed),
            healings_executed_total: self.healings_executed_total.load(Ordering::Relaxed),
            connected_platforms: self.connected_platforms.load(Ordering::Relaxed),
            active_sessions: self.active_sessions.load(Ordering::Relaxed),
        }
    }
}
