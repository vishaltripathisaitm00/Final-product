pub struct DomainAllowlist {
    pub allowed_patterns: Vec<String>,
}

impl DomainAllowlist {
    pub fn new(allowed_patterns: Vec<String>) -> Self {
        Self { allowed_patterns }
    }

    pub fn is_allowed(&self, url: &str) -> bool {
        let after_scheme = url.split_once("://").map_or(url, |(_, rest)| rest);
        let host = after_scheme
            .split('/')
            .next()
            .unwrap_or("")
            .split(':')
            .next()
            .unwrap_or("");

        for pattern in &self.allowed_patterns {
            if pattern == "*" {
                return true;
            }
            if let Some(suffix) = pattern.strip_prefix("*.") {
                if host == suffix || host.ends_with(&format!(".{suffix}")) {
                    return true;
                }
            } else if host == pattern {
                return true;
            }
        }
        false
    }
}
