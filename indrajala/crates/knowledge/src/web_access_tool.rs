use crate::crawler::Crawler;
use crate::domain_allowlist::DomainAllowlist;
use std::collections::HashMap;
use std::time::{Duration, Instant};

pub struct WebAccessTool {
    crawler: Crawler,
    allowlist: DomainAllowlist,
    rate_limits: HashMap<String, Instant>,
    cache: HashMap<String, (String, Instant)>,
    cache_ttl: Duration,
    failure_count: u32,
    circuit_open: bool,
    circuit_opened_at: Option<Instant>,
}

impl WebAccessTool {
    pub fn new(allowed_domains: Vec<String>) -> Self {
        Self {
            crawler: Crawler::new(allowed_domains.clone()),
            allowlist: DomainAllowlist::new(allowed_domains),
            rate_limits: HashMap::new(),
            cache: HashMap::new(),
            cache_ttl: Duration::from_secs(300), // 5 minutes TTL
            failure_count: 0,
            circuit_open: false,
            circuit_opened_at: None,
        }
    }

    pub async fn fetch(&mut self, url: &str) -> Result<String, String> {
        let now = Instant::now();

        // 1. Circuit Breaker Check
        if self.circuit_open {
            if let Some(opened_at) = self.circuit_opened_at {
                if now.duration_since(opened_at) > Duration::from_secs(60) {
                    self.circuit_open = false;
                    self.failure_count = 0;
                } else {
                    return Err(
                        "WebAccess circuit breaker is OPEN. Requests blocked temporarily."
                            .to_string(),
                    );
                }
            }
        }

        // 2. Allowlist Check
        if !self.allowlist.is_allowed(url) {
            return Err(format!(
                "Egress Policy Violation: domain of `{}` is not in the allowlist.",
                url
            ));
        }

        // 3. Cache Check
        if let Some((cached_body, cached_at)) = self.cache.get(url) {
            if now.duration_since(*cached_at) < self.cache_ttl {
                return Ok(cached_body.clone());
            }
        }

        // 4. Rate Limiting Check
        let after_scheme = url.split_once("://").map_or(url, |(_, rest)| rest);
        let host = after_scheme.split('/').next().unwrap_or("");
        if let Some(last_req) = self.rate_limits.get(host) {
            if now.duration_since(*last_req) < Duration::from_secs(1) {
                return Err(format!(
                    "Rate Limit Exceeded: too many requests to `{}`. Please wait.",
                    host
                ));
            }
        }

        // Perform request
        self.rate_limits.insert(host.to_string(), now);
        match self.crawler.crawl(url).await {
            Ok(body) => {
                self.cache.insert(url.to_string(), (body.clone(), now));
                self.failure_count = 0;
                Ok(body)
            }
            Err(e) => {
                self.failure_count += 1;
                if self.failure_count >= 3 {
                    self.circuit_open = true;
                    self.circuit_opened_at = Some(now);
                }
                Err(format!("Fetch Error: {}", e))
            }
        }
    }
}
