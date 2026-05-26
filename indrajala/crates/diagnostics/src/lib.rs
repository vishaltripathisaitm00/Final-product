//! Diagnostics and sosreport collection engine.
//!
//! Collects diagnostic bundles — node load, disk pressure, log signal counts.
//! Readings come from the live host (`/proc`) rather than hard-coded values,
//! so a report reflects the machine it was taken on.

use std::time::{SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DiagnosticReport {
    pub report_id: String,
    pub timestamp: u64,
    /// 1-minute load average (from `/proc/loadavg` on Linux).
    pub system_load: f32,
    /// Root-filesystem usage fraction 0.0–1.0; 0.0 when not measured here.
    pub disk_usage: f32,
    pub log_warnings: usize,
    pub log_errors: usize,
}

#[derive(Default)]
pub struct DiagnosticsCollector;

impl DiagnosticsCollector {
    pub fn new() -> Self {
        Self
    }

    /// Gather a live diagnostic report from the host.
    pub fn collect_report(&self) -> DiagnosticReport {
        let timestamp = now_secs();
        DiagnosticReport {
            report_id: format!("diag-{timestamp}"),
            timestamp,
            system_load: read_load_average(),
            // Disk + log-signal counts are supplied by the platform layer
            // (`state-observer`) which has the cluster context; left at 0 here.
            disk_usage: 0.0,
            log_warnings: 0,
            log_errors: 0,
        }
    }

    /// Build a report from caller-supplied platform readings (disk, log counts).
    pub fn collect_with(
        &self,
        disk_usage: f32,
        log_warnings: usize,
        log_errors: usize,
    ) -> DiagnosticReport {
        DiagnosticReport {
            disk_usage,
            log_warnings,
            log_errors,
            ..self.collect_report()
        }
    }
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Read the 1-minute load average from `/proc/loadavg`; 0.0 if unavailable.
fn read_load_average() -> f32 {
    std::fs::read_to_string("/proc/loadavg")
        .ok()
        .and_then(|content| content.split_whitespace().next().map(str::to_string))
        .and_then(|first| first.parse().ok())
        .unwrap_or(0.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_diagnostics_collection() {
        let collector = DiagnosticsCollector::new();
        let report = collector.collect_report();
        assert!(report.report_id.starts_with("diag-"));
        assert!(report.timestamp > 0);
        assert!(report.system_load >= 0.0);
    }

    #[test]
    fn collect_with_applies_platform_readings() {
        let report = DiagnosticsCollector::new().collect_with(0.71, 4, 1);
        assert_eq!(report.disk_usage, 0.71);
        assert_eq!(report.log_warnings, 4);
        assert_eq!(report.log_errors, 1);
    }
}
