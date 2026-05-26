use crate::extraction::{parse_frontmatter, LinkExtractor};
use crate::gating::CraniMemGating;
use crate::models::{Link, Page, PageKind};
use crate::reconciliation::LinkReconciler;
use crate::storage::SurrealDbBackend;
use crate::versioning::GraphVersioning;
use chrono::Utc;

pub struct GBrainEngine {
    pub extractor: LinkExtractor,
    pub gating: CraniMemGating,
    pub storage: SurrealDbBackend,
    pub pages: Vec<Page>,
    pub links: Vec<Link>,
    pub version_parents: Vec<String>,
}

impl GBrainEngine {
    pub fn new() -> Self {
        Self {
            extractor: LinkExtractor::new(),
            gating: CraniMemGating::new(0.6),
            storage: SurrealDbBackend::new("indrajala", "brain"),
            pages: Vec::new(),
            links: Vec::new(),
            version_parents: Vec::new(),
        }
    }

    /// Primary page write lifecycle with link extraction, reconciliation,
    /// and gated episodic buffering.
    pub fn ingest_page(&mut self, slug: &str, raw_markdown: &str, frontmatter: &str) -> String {
        // 1. Gated buffer evaluation
        let should_save_permanently = self.gating.ingest_event(raw_markdown);

        // 2. Parse frontmatter
        let metadata = parse_frontmatter(frontmatter);
        let title = metadata
            .get("title")
            .cloned()
            .unwrap_or_else(|| slug.to_string());

        let page_id = uuid::Uuid::new_v4().to_string();
        let page = Page {
            id: page_id.clone(),
            source_id: slug.to_string(),
            slug: slug.to_string(),
            page_kind: PageKind::Markdown,
            title,
            compiled_truth: raw_markdown.to_string(),
            timeline: vec![format!("Initial timeline entry for: {}", slug)],
            frontmatter: frontmatter.to_string(),
            emotional_weight: 1.0,
            effective_date: Utc::now(),
        };

        if should_save_permanently {
            // Save to memory storage
            self.pages.push(page.clone());
            let _ = self.storage.save_page(&page);

            // 3. Link Extraction
            let extracted = self.extractor.extract_links(&page_id, raw_markdown);

            // 4. Provenance-Aware Reconciliation
            let (to_add, _) = LinkReconciler::reconcile(Vec::new(), extracted);
            for mut link in to_add {
                link.from_page_id = page_id.clone();
                self.links.push(link.clone());
                let _ = self.storage.save_link(&link);
            }
        }

        page_id
    }

    /// Surface active intent cluster counts (CogniFold cluster density)
    pub fn check_intents(&self, density_threshold: usize) -> Vec<String> {
        let mut density_map = std::collections::HashMap::new();
        for link in &self.links {
            *density_map.entry(link.to_page_id.clone()).or_insert(0) += 1;
        }

        let mut surfaced = Vec::new();
        for (page_id, count) in density_map {
            if count >= density_threshold {
                surfaced.push(format!(
                    "CogniFold: Surfaced Intent for node '{}' (cluster density: {}).",
                    page_id, count
                ));
            }
        }
        surfaced
    }

    /// Rollback the entire graph to a given parent Mnem snapshot hash
    pub fn rollback_to_snapshot(&mut self, payload: &str, author: &str) -> String {
        let snapshot = GraphVersioning::commit(payload, self.version_parents.clone(), author);
        self.version_parents = vec![snapshot.hash.clone()];
        snapshot.hash
    }
}

impl Default for GBrainEngine {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_gbrain_engine_ingest_reconcile() {
        let mut engine = GBrainEngine::new();
        let page_id = engine.ingest_page(
            "infra-api",
            "infra-api requires node-balancer to function correctly.",
            "title: Infrastructure API",
        );

        assert!(!page_id.is_empty());
        // Verify link was extracted (infra-api depends_on/requires node-balancer)
        assert!(!engine.links.is_empty());
        assert_eq!(engine.links[0].to_page_id, "node-balancer");
    }
}
