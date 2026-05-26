use crate::models::{Link, Page};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum QueryMode {
    NaiveVector,
    Local,
    Global,
    Hybrid,
    GraphOnly,
    NaiveHybrid,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchResult {
    pub page_id: String,
    pub title: String,
    pub score: f32,
}

pub struct HybridSearch;

impl HybridSearch {
    /// Perform the hybrid search based on EdgeQuake and GBrain specs.
    pub fn search(
        query: &str,
        mode: QueryMode,
        pages: &[Page],
        links: &[Link],
    ) -> Vec<SearchResult> {
        let mut scores = HashMap::new();

        // 1. Base keyword scoring
        for page in pages {
            let mut score = 0.0f32;
            if page.title.to_lowercase().contains(&query.to_lowercase()) {
                score += 10.0;
            }
            let count = page
                .compiled_truth
                .to_lowercase()
                .matches(&query.to_lowercase())
                .count();
            score += count as f32 * 0.5;

            if score > 0.0 {
                scores.insert(page.id.clone(), score);
            }
        }

        // 2. Backlink Boost & Mode Tuning
        for (page_id, score) in scores.iter_mut() {
            let backlink_count = links.iter().filter(|l| &l.to_page_id == page_id).count();

            // Formula: score *= 1.0 + 0.05 * ln(1 + backlink_count)
            let boost = 1.0 + 0.05 * ((1 + backlink_count) as f64).ln() as f32;

            match mode {
                QueryMode::NaiveVector => {} // Pure content matching
                QueryMode::Local => {
                    *score *= boost * 1.2; // Emphasize local neighbors
                }
                QueryMode::Global => {
                    *score *= boost * 1.5; // Emphasize global connectivity
                }
                QueryMode::Hybrid | QueryMode::NaiveHybrid => {
                    *score *= boost;
                }
                QueryMode::GraphOnly => {
                    *score = boost; // Only graph signals
                }
            }
        }

        let mut results: Vec<SearchResult> = scores
            .into_iter()
            .map(|(page_id, score)| {
                let page = pages.iter().find(|p| p.id == page_id).unwrap();
                SearchResult {
                    page_id,
                    title: page.title.clone(),
                    score,
                }
            })
            .collect();

        results.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap());
        results
    }
}
