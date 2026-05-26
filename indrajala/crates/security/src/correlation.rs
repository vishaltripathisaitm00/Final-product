use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SecuritySignal {
    pub ts: DateTime<Utc>,
    pub entity: String,
    pub kind: String,
    pub severity: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct SecurityCorrelation {
    pub entity: String,
    pub kinds: Vec<String>,
    pub max_severity: u8,
    pub count: usize,
}

pub fn correlate_security_events(
    signals: &[SecuritySignal],
    window: Duration,
    min_count: usize,
) -> Vec<SecurityCorrelation> {
    let mut sorted = signals.to_vec();
    sorted.sort_by_key(|signal| signal.ts);
    let mut grouped: BTreeMap<String, Vec<SecuritySignal>> = BTreeMap::new();
    for signal in sorted {
        grouped
            .entry(signal.entity.clone())
            .or_default()
            .push(signal);
    }
    let mut out = Vec::new();
    for (entity, items) in grouped {
        let mut left = 0usize;
        for right in 0..items.len() {
            while items[right].ts - items[left].ts > window {
                left += 1;
            }
            let count = right - left + 1;
            if count >= min_count {
                let slice = &items[left..=right];
                let mut kinds = slice
                    .iter()
                    .map(|signal| signal.kind.clone())
                    .collect::<Vec<_>>();
                kinds.sort();
                kinds.dedup();
                out.push(SecurityCorrelation {
                    entity: entity.clone(),
                    kinds,
                    max_severity: slice
                        .iter()
                        .map(|signal| signal.severity)
                        .max()
                        .unwrap_or(0),
                    count,
                });
                break;
            }
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn correlates_sorted_entity_windows_and_dedupes_kinds() {
        let now = Utc::now();
        let signals = vec![
            SecuritySignal {
                ts: now + Duration::seconds(20),
                entity: "node-a".to_string(),
                kind: "privilege".to_string(),
                severity: 9,
            },
            SecuritySignal {
                ts: now,
                entity: "node-a".to_string(),
                kind: "scan".to_string(),
                severity: 3,
            },
            SecuritySignal {
                ts: now + Duration::seconds(10),
                entity: "node-a".to_string(),
                kind: "scan".to_string(),
                severity: 5,
            },
            SecuritySignal {
                ts: now + Duration::minutes(10),
                entity: "node-b".to_string(),
                kind: "scan".to_string(),
                severity: 7,
            },
        ];

        let correlations = correlate_security_events(&signals, Duration::seconds(30), 3);
        assert_eq!(correlations.len(), 1);
        assert_eq!(correlations[0].entity, "node-a");
        assert_eq!(correlations[0].kinds, vec!["privilege", "scan"]);
        assert_eq!(correlations[0].max_severity, 9);
        assert_eq!(correlations[0].count, 3);
        assert!(correlate_security_events(&signals, Duration::seconds(5), 2).is_empty());
    }
}
