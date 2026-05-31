use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KnowledgeGap {
    pub id: String,
    pub description: String,
    pub priority: u8, // 1 to 5
}

pub struct GapDetector;

impl GapDetector {
    pub fn identify_gaps() -> Vec<KnowledgeGap> {
        vec![
            KnowledgeGap {
                id: "gap-1".to_string(),
                description: "Repeated pod restart loop on node-7".to_string(),
                priority: 2,
            },
            KnowledgeGap {
                id: "gap-2".to_string(),
                description: "Kernel network packet drops under heavy outbound queue load"
                    .to_string(),
                priority: 1,
            },
            KnowledgeGap {
                id: "gap-3".to_string(),
                description:
                    "Unexplained disk-write spikes on transactional databases during backup"
                        .to_string(),
                priority: 3,
            },
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn identify_gaps_returns_non_empty_list() {
        let gaps = GapDetector::identify_gaps();
        assert!(!gaps.is_empty());
    }

    #[test]
    fn all_gaps_have_valid_priority() {
        for gap in GapDetector::identify_gaps() {
            assert!(gap.priority >= 1 && gap.priority <= 5, "priority out of range: {}", gap.priority);
        }
    }

    #[test]
    fn all_gaps_have_non_empty_fields() {
        for gap in GapDetector::identify_gaps() {
            assert!(!gap.description.is_empty());
            assert!(!gap.id.is_empty());
        }
    }

    #[test]
    fn knowledge_gap_is_serde_roundtrippable() {
        let gap = KnowledgeGap {
            id: "test-gap".to_string(),
            description: "test description".to_string(),
            priority: 3,
        };
        let json = serde_json::to_string(&gap).unwrap();
        let back: KnowledgeGap = serde_json::from_str(&json).unwrap();
        assert_eq!(back.id, gap.id);
        assert_eq!(back.priority, gap.priority);
    }
}
