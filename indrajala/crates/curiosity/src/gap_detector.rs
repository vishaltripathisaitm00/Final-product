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
