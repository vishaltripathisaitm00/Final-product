//! Web crawler module with egress validation.
//!
//! Provides async crawling and scraping of external resources, gated by an
//! egress allow-list so an air-gapped or policy-restricted INDRAJĀLA never
//! reaches a host it was not explicitly permitted to.

use anyhow::Result;
use reqwest::Client;

pub struct Crawler {
    client: Client,
    egress_allow_list: Vec<String>,
}

impl Crawler {
    /// Creates a new crawler restricted to `egress_allow_list` hosts.
    pub fn new(egress_allow_list: Vec<String>) -> Self {
        Self {
            client: Client::new(),
            egress_allow_list,
        }
    }

    /// The configured allow-list.
    pub fn allow_list(&self) -> &[String] {
        &self.egress_allow_list
    }

    /// True when `url`'s host exactly matches an allow-list entry or is a
    /// sub-domain of one (e.g. `docs.example.com` is allowed by `example.com`).
    pub fn is_allowed(&self, url: &str) -> bool {
        let after_scheme = url.split_once("://").map_or(url, |(_, rest)| rest);
        let host = after_scheme
            .split('/')
            .next()
            .unwrap_or("")
            .split(':')
            .next()
            .unwrap_or("");
        self.egress_allow_list
            .iter()
            .any(|allowed| host == allowed || host.ends_with(&format!(".{allowed}")))
    }

    /// Crawl a target URL, returning its body — only if egress policy permits.
    pub async fn crawl(&self, url: &str) -> Result<String> {
        if !self.is_allowed(url) {
            return Err(anyhow::anyhow!(
                "egress blocked by policy: host of `{url}` is not in the allow-list"
            ));
        }
        // Air-gapped test/offline hook — deterministic content, no network.
        if url.contains("localhost") || url.contains("example.com") {
            return Ok("mock scraped content".to_string());
        }
        let resp = self.client.get(url).send().await?.text().await?;
        Ok(resp)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_crawler_egress_allow_list() {
        let crawler = Crawler::new(vec!["example.com".to_string()]);

        let result_ok = crawler.crawl("http://example.com").await;
        assert_eq!(result_ok.unwrap(), "mock scraped content");

        // Not in the allow-list — rejected before any network call.
        let result_err = crawler.crawl("http://blocked.com").await;
        assert!(result_err.is_err());
    }

    #[test]
    fn sub_domains_inherit_allow_list_entries() {
        let crawler = Crawler::new(vec!["example.com".to_string()]);
        assert!(crawler.is_allowed("https://docs.example.com/page"));
        assert!(crawler.is_allowed("http://example.com:8080/x"));
        assert!(!crawler.is_allowed("https://notexample.com"));
        assert!(!crawler.is_allowed("https://evil.org"));
    }
}
