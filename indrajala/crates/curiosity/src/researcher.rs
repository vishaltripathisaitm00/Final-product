use crate::question_formulator::ResearchQuestion;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResearchFinding {
    pub gap_id: String,
    pub source_url: String,
    pub snippet: String,
    pub credibility_score: f64, // 0.0 to 1.0
}

pub struct Researcher;

impl Researcher {
    pub async fn research(question: &ResearchQuestion) -> Vec<ResearchFinding> {
        let mut findings = vec![];

        // Simulate scraping external documentation domains
        for domain in &question.target_domains {
            let credibility = match domain.as_str() {
                "kernel.org" => 0.99,
                "redhat.com" => 0.95,
                "kubernetes.io" => 0.95,
                "stackoverflow.com" => 0.70,
                _ => 0.50,
            };

            findings.push(ResearchFinding {
                gap_id: question.gap_id.clone(),
                source_url: format!("https://{}/kb/articles/outbound-tunes", domain),
                snippet: format!(
                    "For query '{}': Outbound socket drops are mitigated by adjusting socket parameters via sysctl net.core.netdev_max_backlog = 10000.",
                    question.query
                ),
                credibility_score: credibility,
            });
        }

        findings
    }
}
