use crate::models::{Link, Page};

pub struct SurrealDbBackend {
    pub namespace: String,
    pub database: String,
}

impl SurrealDbBackend {
    pub fn new(ns: &str, db: &str) -> Self {
        Self {
            namespace: ns.to_string(),
            database: db.to_string(),
        }
    }

    /// Simulate writing page compiled truth into SurrealDB
    pub fn save_page(&self, page: &Page) -> Result<String, String> {
        Ok(format!(
            "Successfully saved page '{}' (id: {}) to SurrealDB!",
            page.title, page.id
        ))
    }

    /// Simulate relating two pages via typed RELATE patterns
    pub fn save_link(&self, link: &Link) -> Result<String, String> {
        Ok(format!(
            "RELATE page:{} -> {:?} -> page:{} saved to SurrealDB!",
            link.from_page_id, link.link_type, link.to_page_id
        ))
    }
}
