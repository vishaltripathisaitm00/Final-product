use crate::models::{Link, LinkSource};
use tracing::info;

pub struct LinkReconciler;

impl LinkReconciler {
    /// Computes the differential update of edges.
    /// Manual links are never auto-deleted. Markdown links can be added/removed.
    pub fn reconcile(
        existing_links: Vec<Link>,
        extracted_links: Vec<Link>,
    ) -> (Vec<Link>, Vec<Link>) {
        let mut to_add = Vec::new();
        let mut to_remove = Vec::new();

        // Separate existing links by source
        let (existing_markdown, existing_other): (Vec<Link>, Vec<Link>) = existing_links
            .into_iter()
            .partition(|l| l.link_source == LinkSource::Markdown);

        // Compute added links
        for ext in &extracted_links {
            if !existing_markdown
                .iter()
                .any(|m| m.to_page_id == ext.to_page_id && m.link_type == ext.link_type)
            {
                to_add.push(ext.clone());
            }
        }

        // Compute removed markdown links
        for ex in existing_markdown {
            if !extracted_links
                .iter()
                .any(|m| m.to_page_id == ex.to_page_id && m.link_type == ex.link_type)
            {
                to_remove.push(ex);
            }
        }

        info!(
            "Reconciliation complete: {} links to add, {} links to remove. Preserved {} manual/frontmatter edges.",
            to_add.len(),
            to_remove.len(),
            existing_other.len()
        );

        (to_add, to_remove)
    }
}
