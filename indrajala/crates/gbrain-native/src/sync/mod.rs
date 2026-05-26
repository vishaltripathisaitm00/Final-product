use crate::models::{Page, PageKind};
use chrono::Utc;
use std::collections::HashMap;

pub struct WatcherIngester;

impl WatcherIngester {
    /// Ingests raw markdown strings, maps them to `Page` structures, and resolves
    /// frontmatter keys cleanly.
    pub fn ingest_markdown(slug: &str, raw_markdown: &str, frontmatter: &str) -> Page {
        let mut fields = HashMap::new();
        for line in frontmatter.lines() {
            if let Some((k, v)) = line.split_once(':') {
                fields.insert(k.trim().to_string(), v.trim().to_string());
            }
        }

        let title = fields
            .get("title")
            .cloned()
            .unwrap_or_else(|| slug.to_string());

        Page {
            id: uuid::Uuid::new_v4().to_string(),
            source_id: slug.to_string(),
            slug: slug.to_string(),
            page_kind: PageKind::Markdown,
            title,
            compiled_truth: raw_markdown.to_string(),
            timeline: vec![format!("Ingested page: {}", slug)],
            frontmatter: frontmatter.to_string(),
            emotional_weight: 1.0,
            effective_date: Utc::now(),
        }
    }
}
