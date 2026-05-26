use crate::models::{Link, LinkSource, LinkType};
use chrono::Utc;
use regex::Regex;
use std::collections::HashMap;

pub struct LinkExtractor {
    patterns: Vec<(Regex, LinkType, u8)>, // (regex, type, priority)
}

impl Default for LinkExtractor {
    fn default() -> Self {
        Self::new()
    }
}

impl LinkExtractor {
    pub fn new() -> Self {
        Self {
            patterns: vec![
                (
                    Regex::new(r"(?i)\b(?:founded|creates|launched)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::Founded,
                    1,
                ),
                (
                    Regex::new(r"(?i)\b(?:invested\s+in|funded|backed)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::InvestedIn,
                    2,
                ),
                (
                    Regex::new(r"(?i)\b(?:advises|consults|helps)\s+([a-zA-Z0-9_\-]+)\b").unwrap(),
                    LinkType::Advises,
                    3,
                ),
                (
                    Regex::new(r"(?i)\b(?:works\s+at|employed\s+by|joined)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::WorksAt,
                    4,
                ),
                (
                    Regex::new(r"(?i)\b(?:attended|graduated|studied\s+at)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::Attended,
                    5,
                ),
                (
                    Regex::new(r"(?i)\b(?:deployed\s+on|runs\s+on)\s+([a-zA-Z0-9_\-]+)\b").unwrap(),
                    LinkType::DeployedOn,
                    6,
                ),
                (
                    Regex::new(r"(?i)\b(?:depends\s+on|requires)\s+([a-zA-Z0-9_\-]+)\b").unwrap(),
                    LinkType::DependsOn,
                    7,
                ),
                (
                    Regex::new(r"(?i)\b(?:exposes|ports|binds)\s+([a-zA-Z0-9_\-]+)\b").unwrap(),
                    LinkType::Exposes,
                    8,
                ),
                (
                    Regex::new(r"(?i)\b(?:configured\s+by|settings\s+from)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::ConfiguredBy,
                    9,
                ),
                (
                    Regex::new(r"(?i)\b(?:monitored\s+by|alerts\s+to)\s+([a-zA-Z0-9_\-]+)\b")
                        .unwrap(),
                    LinkType::MonitoredBy,
                    10,
                ),
            ],
        }
    }

    /// Extract all links from a markdown document content
    pub fn extract_links(&self, page_id: &str, content: &str) -> Vec<Link> {
        let mut links = Vec::new();
        for (regex, link_type, _) in &self.patterns {
            for cap in regex.captures_iter(content) {
                if let Some(target) = cap.get(1) {
                    links.push(Link {
                        from_page_id: page_id.to_string(),
                        to_page_id: target.as_str().to_string(),
                        link_type: link_type.clone(),
                        context: cap.get(0).unwrap().as_str().to_string(),
                        link_source: LinkSource::Markdown,
                        origin_page_id: page_id.to_string(),
                        origin_field: None,
                        valid_from: Utc::now(),
                        valid_until: None,
                    });
                }
            }
        }
        links
    }
}

pub fn parse_frontmatter(content: &str) -> HashMap<String, String> {
    let mut metadata = HashMap::new();
    if content.starts_with("---") {
        let parts: Vec<&str> = content.split("---").collect();
        if parts.len() >= 3 {
            for line in parts[1].lines() {
                if let Some((key, val)) = line.split_once(':') {
                    metadata.insert(key.trim().to_string(), val.trim().to_string());
                }
            }
        }
    }
    metadata
}
