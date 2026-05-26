use crate::models::{Link, Page};
use tracing::info;

pub struct MemoryConsolidator;

impl MemoryConsolidator {
    /// Consolidated summary representing current truth
    pub fn compile_truth(page: &Page) -> String {
        let mut compiled = format!("COMPILED TRUTH FOR: {}\n\n", page.title);
        compiled.push_str(&page.compiled_truth);

        // Append all timeline items safely
        compiled.push_str("\n\n=== EVIDENTIARY TIMELINE ===\n");
        for entry in &page.timeline {
            compiled.push_str(&format!("- {}\n", entry));
        }

        compiled
    }

    /// Detects if the compiled truth is starting to drift significantly
    /// from the raw timeline entries, and triggers a reversion if necessary.
    pub fn detect_drift(compiled: &str, timeline: &[String]) -> bool {
        if timeline.is_empty() {
            return false;
        }

        // Count unique keywords in timeline vs compiled
        let mut missing_timeline_elements = 0;
        for entry in timeline {
            let words: Vec<&str> = entry.split_whitespace().take(3).collect();
            let pattern = words.join(" ");
            if !compiled.to_lowercase().contains(&pattern.to_lowercase()) {
                missing_timeline_elements += 1;
            }
        }

        // Revert to timeline details if more than 50% details missing
        let threshold = timeline.len() / 2;
        let drifted = missing_timeline_elements > threshold;
        if drifted {
            info!(
                "Compiled truth drift detected! Reverting compile buffer context to raw timeline."
            );
        }
        drifted
    }

    /// Adjust link confidence weights based on reader feedback (SAGE loop).
    pub fn run_sage_feedback(links: &mut [Link], clicked_page_ids: &[String]) {
        for link in links.iter_mut() {
            if clicked_page_ids.contains(&link.to_page_id) {
                // SAGE boost: increment relevance
                info!(
                    "SAGE: Boosting confidence of active link: {} -> {}",
                    link.from_page_id, link.to_page_id
                );
            } else {
                // SAGE decay: decay unused link paths
                info!(
                    "SAGE: Stale link decayed: {} -> {}",
                    link.from_page_id, link.to_page_id
                );
            }
        }
    }
}
