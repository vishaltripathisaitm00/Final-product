use crate::gap_detector::KnowledgeGap;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResearchQuestion {
    pub gap_id: String,
    pub query: String,
    pub target_domains: Vec<String>,
}

pub struct QuestionFormulator;

impl QuestionFormulator {
    pub fn formulate(gap: &KnowledgeGap) -> Vec<ResearchQuestion> {
        let mut questions = vec![];

        match gap.id.as_str() {
            "gap-1" => {
                questions.push(ResearchQuestion {
                    gap_id: gap.id.clone(),
                    query: "What kernel versions are vulnerable to pod restarts under memory limit stress?".to_string(),
                    target_domains: vec!["kubernetes.io".to_string(), "stackoverflow.com".to_string()],
                });
            }
            "gap-2" => {
                questions.push(ResearchQuestion {
                    gap_id: gap.id.clone(),
                    query: "How to tune Linux kernel net.core.netdev_max_backlog for outbound high queues?".to_string(),
                    target_domains: vec!["kernel.org".to_string(), "redhat.com".to_string()],
                });
            }
            _ => {
                questions.push(ResearchQuestion {
                    gap_id: gap.id.clone(),
                    query: format!("What is the primary cause of: {}?", gap.description),
                    target_domains: vec!["google.com".to_string()],
                });
            }
        }

        questions
    }
}
