use anyhow::{Context, Result};
use indrajala_core::{FastJsonParser, JsonPathExt};
use simd_json::prelude::{ValueAsArray, ValueAsScalar, ValueObjectAccess};
use simd_json::OwnedValue;
use std::collections::{HashMap, HashSet, VecDeque};

pub struct FastKnowledgeQuery {
    parser: FastJsonParser,
    cache: HashMap<String, OwnedValue>,
    query_stats: QueryStats,
}

#[derive(Default)]
struct QueryStats {
    hits: u64,
    misses: u64,
    avg_parse_time_us: f64,
}

impl FastKnowledgeQuery {
    pub fn new() -> Self {
        Self {
            parser: FastJsonParser::new(),
            cache: HashMap::with_capacity(1024),
            query_stats: QueryStats::default(),
        }
    }

    pub fn query(&mut self, json_data: &str, path: &str) -> Result<Option<OwnedValue>> {
        let cache_key = format!("{}:{}", blake3::hash(json_data.as_bytes()), path);

        if let Some(cached) = self.cache.get(&cache_key) {
            self.query_stats.hits += 1;
            return Ok(Some(cached.clone()));
        }

        self.query_stats.misses += 1;
        let start = std::time::Instant::now();

        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let value = self.parser.parse_value(&mut buffer)?;

        let result = value.path(path).cloned();

        let elapsed = start.elapsed().as_micros() as f64;
        self.update_avg_parse_time(elapsed);

        if let Some(result_value) = &result {
            if self.cache.len() < 1024 {
                self.cache.insert(cache_key, result_value.clone());
            }
        }

        Ok(result)
    }

    pub fn batch_query(
        &mut self,
        json_data: &str,
        paths: &[&str],
    ) -> Result<HashMap<String, Option<OwnedValue>>> {
        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let value = self.parser.parse_value(&mut buffer)?;

        let mut results = HashMap::with_capacity(paths.len());
        for path in paths {
            results.insert(path.to_string(), value.path(path).cloned());
        }

        Ok(results)
    }

    pub fn search_entries(
        &mut self,
        json_data: &str,
        field: &str,
        value: &str,
    ) -> Result<Vec<OwnedValue>> {
        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let root = self.parser.parse_value(&mut buffer)?;

        let entries = root
            .get("entries")
            .and_then(|e| e.as_array())
            .context("No entries array found")?;

        let mut results = Vec::new();
        for entry in entries.iter() {
            if let Some(field_value) = entry.get(field) {
                if field_value.to_string().contains(value) {
                    results.push(entry.clone());
                }
            }
        }

        Ok(results)
    }

    pub fn aggregate_numeric(
        &mut self,
        json_data: &str,
        field_path: &str,
    ) -> Result<AggregationResult> {
        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let root = self.parser.parse_value(&mut buffer)?;

        let entries = root
            .get("entries")
            .and_then(|e| e.as_array())
            .context("No entries array found")?;

        let mut values = Vec::with_capacity(entries.len());
        for entry in entries.iter() {
            if let Some(v) = entry.path(field_path).and_then(value_as_f64) {
                values.push(v);
            }
        }

        values.sort_by(|a, b| a.partial_cmp(b).unwrap());

        let count = values.len() as f64;
        let sum: f64 = values.iter().sum();
        let mean = sum / count.max(1.0);

        let variance = if count > 1.0 {
            values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / count
        } else {
            0.0
        };

        let median = if values.is_empty() {
            0.0
        } else if values.len() % 2 == 0 {
            (values[values.len() / 2 - 1] + values[values.len() / 2]) / 2.0
        } else {
            values[values.len() / 2]
        };

        let min = values.first().copied().unwrap_or(0.0);
        let max = values.last().copied().unwrap_or(0.0);

        let p95_idx = (count * 0.95) as usize;
        let p99_idx = (count * 0.99) as usize;
        let p95 = values
            .get(p95_idx.min(values.len().saturating_sub(1)))
            .copied()
            .unwrap_or(max);
        let p99 = values
            .get(p99_idx.min(values.len().saturating_sub(1)))
            .copied()
            .unwrap_or(max);

        Ok(AggregationResult {
            count: values.len(),
            sum,
            mean,
            median,
            min,
            max,
            variance,
            std_dev: variance.sqrt(),
            p95,
            p99,
        })
    }

    pub fn extract_keywords(
        &mut self,
        json_data: &str,
        text_field: &str,
        top_n: usize,
    ) -> Result<Vec<(String, u32)>> {
        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let root = self.parser.parse_value(&mut buffer)?;

        let entries = root
            .get("entries")
            .and_then(|e| e.as_array())
            .unwrap_or(&Vec::new())
            .clone();

        let mut freq: HashMap<String, u32> = HashMap::new();
        let stop_words: HashSet<&str> = [
            "the", "a", "an", "is", "are", "was", "were", "be", "been", "being", "have", "has",
            "had", "do", "does", "did", "will", "would", "could", "should", "may", "might", "must",
            "shall", "can", "need", "dare", "ought", "used", "to", "of", "in", "for", "on", "with",
            "at", "by", "from", "as", "into", "through", "during", "before", "after", "above",
            "below", "between", "under", "and", "but", "or", "yet", "so", "if", "because",
            "although", "though", "while", "where", "when", "that", "which", "who", "whom",
            "whose", "what", "this", "these", "those", "i", "you", "he", "she", "it", "we", "they",
            "me", "him", "her", "us", "them",
        ]
        .iter()
        .cloned()
        .collect();

        for entry in entries.iter() {
            if let Some(text) = entry.get(text_field).and_then(|t| t.as_str()) {
                for word in text.to_lowercase().split_whitespace() {
                    let clean: String = word.chars().filter(|c| c.is_alphanumeric()).collect();
                    if clean.len() > 2 && !stop_words.contains(clean.as_str()) {
                        *freq.entry(clean).or_insert(0) += 1;
                    }
                }
            }
        }

        let mut sorted: Vec<_> = freq.into_iter().collect();
        sorted.sort_by_key(|entry| std::cmp::Reverse(entry.1));
        sorted.truncate(top_n);

        Ok(sorted)
    }

    pub fn compute_tf_idf(&mut self, json_data: &str, query: &str) -> Result<Vec<(usize, f64)>> {
        let mut buffer = FastJsonParser::pad_buffer(json_data);
        let root = self.parser.parse_value(&mut buffer)?;

        let entries = root
            .get("entries")
            .and_then(|e| e.as_array())
            .context("No entries array")?;

        let query_terms: Vec<String> = query
            .to_lowercase()
            .split_whitespace()
            .map(|s| s.chars().filter(|c| c.is_alphanumeric()).collect())
            .filter(|s: &String| !s.is_empty())
            .collect();

        let doc_count = entries.len() as f64;
        let mut doc_freq: HashMap<String, u32> = HashMap::new();

        for entry in entries.iter() {
            let text = entry.get("text").and_then(|t| t.as_str()).unwrap_or("");
            let words: HashSet<String> = text
                .to_lowercase()
                .split_whitespace()
                .map(|s| s.chars().filter(|c| c.is_alphanumeric()).collect())
                .collect();

            for term in &query_terms {
                if words.contains(term) {
                    *doc_freq.entry(term.clone()).or_insert(0) += 1;
                }
            }
        }

        let mut scores: Vec<(usize, f64)> = Vec::new();

        for (idx, entry) in entries.iter().enumerate() {
            let text = entry.get("text").and_then(|t| t.as_str()).unwrap_or("");
            let words: Vec<String> = text
                .to_lowercase()
                .split_whitespace()
                .map(|s| s.chars().filter(|c| c.is_alphanumeric()).collect())
                .collect();

            let mut score = 0.0;
            for term in &query_terms {
                let tf = words.iter().filter(|w| *w == term).count() as f64;
                let tf_norm = tf / words.len().max(1) as f64;
                let df = *doc_freq.get(term).unwrap_or(&1) as f64;
                let idf = (doc_count / df).ln();
                score += tf_norm * idf;
            }

            if score > 0.0 {
                scores.push((idx, score));
            }
        }

        scores.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap());
        Ok(scores)
    }

    fn update_avg_parse_time(&mut self, elapsed_us: f64) {
        let total = self.query_stats.hits + self.query_stats.misses;
        let prev = self.query_stats.avg_parse_time_us;
        self.query_stats.avg_parse_time_us =
            (prev * (total - 1) as f64 + elapsed_us) / total as f64;
    }

    pub fn get_stats(&self) -> (u64, u64, f64) {
        (
            self.query_stats.hits,
            self.query_stats.misses,
            self.query_stats.avg_parse_time_us,
        )
    }

    pub fn clear_cache(&mut self) {
        self.cache.clear();
    }
}

#[inline(always)]
fn value_as_f64(value: &OwnedValue) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_i64().map(|v| v as f64))
        .or_else(|| value.as_u64().map(|v| v as f64))
}

impl Default for FastKnowledgeQuery {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone)]
pub struct AggregationResult {
    pub count: usize,
    pub sum: f64,
    pub mean: f64,
    pub median: f64,
    pub min: f64,
    pub max: f64,
    pub variance: f64,
    pub std_dev: f64,
    pub p95: f64,
    pub p99: f64,
}

pub struct StreamingKnowledgeProcessor {
    buffer: VecDeque<String>,
    parser: FastJsonParser,
    max_buffer_size: usize,
    processed_count: u64,
}

impl StreamingKnowledgeProcessor {
    pub fn new(max_buffer_size: usize) -> Self {
        Self {
            buffer: VecDeque::with_capacity(max_buffer_size),
            parser: FastJsonParser::new(),
            max_buffer_size,
            processed_count: 0,
        }
    }

    pub fn feed(&mut self, chunk: &str) {
        if self.buffer.len() >= self.max_buffer_size {
            self.buffer.pop_front();
        }
        self.buffer.push_back(chunk.to_string());
    }

    pub fn process_batch<T, F>(&mut self, processor: F) -> Vec<T>
    where
        F: Fn(&OwnedValue) -> Option<T>,
    {
        let mut results = Vec::with_capacity(self.buffer.len());

        for chunk in &self.buffer {
            let mut buf = FastJsonParser::pad_buffer(chunk);
            if let Ok(value) = self.parser.parse_value(&mut buf) {
                if let Some(result) = processor(&value) {
                    results.push(result);
                }
                self.processed_count += 1;
            }
        }

        self.buffer.clear();
        results
    }

    pub fn get_processed_count(&self) -> u64 {
        self.processed_count
    }
}

impl Default for StreamingKnowledgeProcessor {
    fn default() -> Self {
        Self::new(1000)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_query() {
        let mut query = FastKnowledgeQuery::new();
        let json = r#"{"name": "test", "nested": {"value": 42}}"#;
        let result = query.query(json, "nested.value").unwrap();
        assert!(result.is_some());
    }

    #[test]
    fn test_aggregate() {
        let mut query = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"score": 10}, {"score": 20}, {"score": 30}]}"#;
        let result = query.aggregate_numeric(json, "score").unwrap();
        assert_eq!(result.count, 3);
        assert_eq!(result.mean, 20.0);
    }

    #[test]
    fn query_missing_path_returns_none() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"a": 1}"#;
        let result = q.query(json, "b.c").unwrap();
        assert!(result.is_none());
    }

    #[test]
    fn query_cache_hit() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"x": 99}"#;
        q.query(json, "x").unwrap();
        q.query(json, "x").unwrap();
        let (hits, misses, _) = q.get_stats();
        assert_eq!(hits, 1);
        assert_eq!(misses, 1);
    }

    #[test]
    fn query_default_is_same_as_new() {
        let mut q = FastKnowledgeQuery::default();
        let result = q.query(r#"{"k": 1}"#, "k").unwrap();
        assert!(result.is_some());
    }

    #[test]
    fn clear_cache_resets_hits() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"a": 1}"#;
        q.query(json, "a").unwrap();
        q.clear_cache();
        q.query(json, "a").unwrap();
        let (hits, misses, _) = q.get_stats();
        assert_eq!(hits, 0);
        assert_eq!(misses, 2);
    }

    #[test]
    fn batch_query_multiple_paths() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"a": 1, "b": 2}"#;
        let results = q.batch_query(json, &["a", "b", "c"]).unwrap();
        assert_eq!(results.len(), 3);
        assert!(results["a"].is_some());
        assert!(results["b"].is_some());
        assert!(results["c"].is_none());
    }

    #[test]
    fn search_entries_finds_matching() {
        let mut q = FastKnowledgeQuery::new();
        let json =
            r#"{"entries": [{"name": "pod-alpha"}, {"name": "pod-beta"}, {"name": "node-1"}]}"#;
        let results = q.search_entries(json, "name", "pod").unwrap();
        assert_eq!(results.len(), 2);
    }

    #[test]
    fn search_entries_no_matches() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"name": "node-1"}]}"#;
        let results = q.search_entries(json, "name", "pod").unwrap();
        assert!(results.is_empty());
    }

    #[test]
    fn search_entries_missing_field_skipped() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"other": "pod-1"}, {"name": "pod-2"}]}"#;
        let results = q.search_entries(json, "name", "pod").unwrap();
        assert_eq!(results.len(), 1);
    }

    #[test]
    fn aggregate_empty_entries() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": []}"#;
        let result = q.aggregate_numeric(json, "value").unwrap();
        assert_eq!(result.count, 0);
        assert_eq!(result.sum, 0.0);
        assert_eq!(result.min, 0.0);
        assert_eq!(result.max, 0.0);
    }

    #[test]
    fn aggregate_even_count_median() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"v": 10}, {"v": 20}, {"v": 30}, {"v": 40}]}"#;
        let result = q.aggregate_numeric(json, "v").unwrap();
        assert_eq!(result.count, 4);
        assert_eq!(result.median, 25.0);
    }

    #[test]
    fn aggregate_single_entry() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"v": 42}]}"#;
        let result = q.aggregate_numeric(json, "v").unwrap();
        assert_eq!(result.count, 1);
        assert_eq!(result.variance, 0.0);
    }

    #[test]
    fn extract_keywords_basic() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"text": "kubernetes pod crashed crashed"}, {"text": "node memory OOM"}]}"#;
        let kw = q.extract_keywords(json, "text", 5).unwrap();
        assert!(!kw.is_empty());
        assert!(kw.iter().any(|(w, _)| w == "crashed"));
    }

    #[test]
    fn extract_keywords_filters_stop_words() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"text": "the pod is crashing"}]}"#;
        let kw = q.extract_keywords(json, "text", 10).unwrap();
        assert!(!kw.iter().any(|(w, _)| w == "the" || w == "is"));
    }

    #[test]
    fn compute_tfidf_scores_relevant_docs_higher() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"text": "pod crash oom memory"}, {"text": "everything running fine healthy"}]}"#;
        let scores = q.compute_tf_idf(json, "pod crash").unwrap();
        assert!(!scores.is_empty());
        assert_eq!(scores[0].0, 0); // first entry has higher score
    }

    #[test]
    fn compute_tfidf_empty_query_no_results() {
        let mut q = FastKnowledgeQuery::new();
        let json = r#"{"entries": [{"text": "something"}]}"#;
        let scores = q.compute_tf_idf(json, "   ").unwrap();
        assert!(scores.is_empty());
    }

    #[test]
    fn streaming_processor_feed_and_process() {
        let mut proc = StreamingKnowledgeProcessor::new(10);
        proc.feed(r#"{"value": 42}"#);
        proc.feed(r#"{"value": 99}"#);
        let results: Vec<i64> = proc.process_batch(|v| {
            use simd_json::prelude::ValueAsScalar;
            use simd_json::prelude::ValueObjectAccess;
            v.get("value").and_then(|n| n.as_i64())
        });
        assert_eq!(results.len(), 2);
        assert_eq!(proc.get_processed_count(), 2);
    }

    #[test]
    fn streaming_processor_evicts_oldest_when_full() {
        let mut proc = StreamingKnowledgeProcessor::new(2);
        proc.feed("chunk1");
        proc.feed("chunk2");
        proc.feed("chunk3");
        assert_eq!(proc.buffer.len(), 2);
    }

    #[test]
    fn streaming_processor_default() {
        let proc = StreamingKnowledgeProcessor::default();
        assert_eq!(proc.get_processed_count(), 0);
    }
}
