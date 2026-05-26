use crate::models::{Link, LinkType};
use chrono::{DateTime, Utc};
use std::collections::{HashSet, VecDeque};

pub struct GraphTraverser;

impl GraphTraverser {
    /// Traverses the knowledge graph up to a depth of 10.
    pub fn traverse(
        start_page_id: &str,
        depth: usize,
        direction: &str, // "in", "out", "both"
        link_type_filter: Option<LinkType>,
        query_time: DateTime<Utc>,
        links: &[Link],
    ) -> HashSet<String> {
        let mut visited = HashSet::new();
        let mut queue = VecDeque::new();

        // Clamp depth to maximum 10 for DoS protection
        let clamped_depth = depth.min(10);

        queue.push_back((start_page_id.to_string(), 0));
        visited.insert(start_page_id.to_string());

        while let Some((curr, curr_depth)) = queue.pop_front() {
            if curr_depth >= clamped_depth {
                continue;
            }

            for link in links {
                // 1. Temporal validity filter
                if link.valid_from > query_time {
                    continue;
                }
                if let Some(until) = link.valid_until {
                    if until <= query_time {
                        continue;
                    }
                }

                // 2. Link type filter
                if let Some(ref filter) = link_type_filter {
                    if &link.link_type != filter {
                        continue;
                    }
                }

                // 3. Direction-based queue push
                let matches_out =
                    (direction == "out" || direction == "both") && link.from_page_id == curr;
                let matches_in =
                    (direction == "in" || direction == "both") && link.to_page_id == curr;

                if matches_out && !visited.contains(&link.to_page_id) {
                    visited.insert(link.to_page_id.clone());
                    queue.push_back((link.to_page_id.clone(), curr_depth + 1));
                }
                if matches_in && !visited.contains(&link.from_page_id) {
                    visited.insert(link.from_page_id.clone());
                    queue.push_back((link.from_page_id.clone(), curr_depth + 1));
                }
            }
        }

        visited
    }
}
