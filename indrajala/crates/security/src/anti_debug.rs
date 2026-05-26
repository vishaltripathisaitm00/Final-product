use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DebugProbe {
    pub checked_at: DateTime<Utc>,
    pub debugger_hint: bool,
    pub timing_anomaly: bool,
    pub elapsed_micros: u128,
}

pub fn debug_probe(max_expected: Duration) -> DebugProbe {
    let start = Instant::now();
    let mut acc = 0u64;
    for i in 0u64..50_000 {
        acc ^= blake3::hash(&i.to_le_bytes()).as_bytes()[0] as u64;
    }
    std::hint::black_box(acc);
    let elapsed = start.elapsed();
    DebugProbe {
        checked_at: Utc::now(),
        debugger_hint: crate::selfdestruct::is_debugger_present(),
        timing_anomaly: elapsed > max_expected,
        elapsed_micros: elapsed.as_micros(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn debug_probe_reports_timing_and_timestamp_without_panicking() {
        let normal = debug_probe(Duration::from_secs(10));
        assert!(normal.elapsed_micros > 0);
        assert!(!normal.timing_anomaly);
        assert!(normal.checked_at <= Utc::now());

        let strict = debug_probe(Duration::from_nanos(0));
        assert!(strict.timing_anomaly);
    }
}
