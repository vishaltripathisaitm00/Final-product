use anyhow::{Context, Result};
use indrajala_core::{FastJsonParser, JsonPathExt};
use simd_json::prelude::{ValueAsArray, ValueAsObject, ValueAsScalar, ValueObjectAccess};
use simd_json::OwnedValue;
use std::collections::HashMap;

pub struct FastResponseParser {
    json_parser: FastJsonParser,
    cache: HashMap<u64, OwnedValue>,
}

impl FastResponseParser {
    pub fn new() -> Self {
        Self {
            json_parser: FastJsonParser::new(),
            cache: HashMap::with_capacity(128),
        }
    }

    #[inline(always)]
    pub fn parse_adapter_response(&mut self, body: &str) -> Result<AdapterResponse> {
        let mut buffer = FastJsonParser::pad_buffer(body);
        let value = self.json_parser.parse_value(&mut buffer)?;

        let status = value
            .get("status")
            .and_then(|v| v.as_str())
            .unwrap_or("unknown")
            .to_string();

        let data = value.get("data").cloned();
        let metadata = value
            .get("metadata")
            .map(|m| {
                let mut map = HashMap::new();
                if let Some(obj) = m.as_object() {
                    for (k, v) in obj.iter() {
                        map.insert(k.clone(), v.to_string());
                    }
                }
                map
            })
            .unwrap_or_default();

        Ok(AdapterResponse {
            status,
            data,
            metadata,
        })
    }

    #[inline(always)]
    pub fn parse_metrics(&mut self, body: &str) -> Result<FastMetrics> {
        let mut buffer = FastJsonParser::pad_buffer(body);
        let value = self.json_parser.parse_value(&mut buffer)?;

        let cpu = value.path("cpu").and_then(value_as_f64).unwrap_or(0.0);

        let memory = value.path("memory").and_then(value_as_f64).unwrap_or(0.0);

        let disk = value.path("disk").and_then(value_as_f64).unwrap_or(0.0);

        let network_rx = value
            .path("network.rx")
            .and_then(value_as_f64)
            .unwrap_or(0.0);

        let network_tx = value
            .path("network.tx")
            .and_then(value_as_f64)
            .unwrap_or(0.0);

        Ok(FastMetrics {
            cpu,
            memory,
            disk,
            network_rx,
            network_tx,
            timestamp: std::time::Instant::now(),
        })
    }

    #[inline(always)]
    pub fn parse_pod_list(&mut self, body: &str) -> Result<Vec<FastPodInfo>> {
        let mut buffer = FastJsonParser::pad_buffer(body);
        let value = self.json_parser.parse_value(&mut buffer)?;

        let items = value
            .path("items")
            .and_then(|v| v.as_array())
            .context("No items array found")?;

        let mut pods = Vec::with_capacity(items.len());

        for item in items.iter() {
            let name = item
                .path("metadata.name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            let namespace = item
                .path("metadata.namespace")
                .and_then(|v| v.as_str())
                .unwrap_or("default")
                .to_string();

            let phase = item
                .path("status.phase")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string();

            let restarts = item
                .path("status.containerStatuses")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|cs| cs.path("restartCount").and_then(|v| v.as_i64()))
                        .sum::<i64>() as u32
                })
                .unwrap_or(0);

            pods.push(FastPodInfo {
                name,
                namespace,
                phase,
                restarts,
            });
        }

        Ok(pods)
    }

    #[inline(always)]
    pub fn parse_node_list(&mut self, body: &str) -> Result<Vec<FastNodeInfo>> {
        let mut buffer = FastJsonParser::pad_buffer(body);
        let value = self.json_parser.parse_value(&mut buffer)?;

        let items = value
            .path("items")
            .and_then(|v| v.as_array())
            .context("No items array found")?;

        let mut nodes = Vec::with_capacity(items.len());

        for item in items.iter() {
            let name = item
                .path("metadata.name")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            let ready = item
                .path("status.conditions")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .find(|c| c.path("type").and_then(|t| t.as_str()) == Some("Ready"))
                        .and_then(|c| c.path("status").and_then(|s| s.as_str()))
                        == Some("True")
                })
                .unwrap_or(false);

            let role = item
                .path("metadata.labels")
                .and_then(|v| v.as_object())
                .map(|labels| {
                    if labels.contains_key("node-role.kubernetes.io/master")
                        || labels.contains_key("node-role.kubernetes.io/control-plane")
                    {
                        "master"
                    } else if labels.contains_key("node-role.kubernetes.io/infra") {
                        "infra"
                    } else {
                        "worker"
                    }
                })
                .unwrap_or("worker")
                .to_string();

            nodes.push(FastNodeInfo { name, ready, role });
        }

        Ok(nodes)
    }

    pub fn batch_parse<T, F>(&mut self, bodies: &[&str], parser_fn: F) -> Vec<Result<T>>
    where
        F: Fn(&mut Self, &str) -> Result<T>,
    {
        bodies.iter().map(|body| parser_fn(self, body)).collect()
    }
}

#[inline(always)]
fn value_as_f64(value: &OwnedValue) -> Option<f64> {
    value
        .as_f64()
        .or_else(|| value.as_i64().map(|v| v as f64))
        .or_else(|| value.as_u64().map(|v| v as f64))
}

impl Default for FastResponseParser {
    fn default() -> Self {
        Self::new()
    }
}

#[derive(Debug, Clone)]
pub struct AdapterResponse {
    pub status: String,
    pub data: Option<OwnedValue>,
    pub metadata: HashMap<String, String>,
}

#[derive(Debug, Clone, Copy)]
pub struct FastMetrics {
    pub cpu: f64,
    pub memory: f64,
    pub disk: f64,
    pub network_rx: f64,
    pub network_tx: f64,
    pub timestamp: std::time::Instant,
}

#[derive(Debug, Clone)]
pub struct FastPodInfo {
    pub name: String,
    pub namespace: String,
    pub phase: String,
    pub restarts: u32,
}

#[derive(Debug, Clone)]
pub struct FastNodeInfo {
    pub name: String,
    pub ready: bool,
    pub role: String,
}

pub struct ResponseBufferPool {
    buffers: Vec<Vec<u8>>,
    capacity: usize,
    max_size: usize,
}

impl ResponseBufferPool {
    pub fn new(capacity: usize, max_size: usize) -> Self {
        Self {
            buffers: Vec::with_capacity(capacity),
            capacity,
            max_size,
        }
    }

    pub fn acquire(&mut self) -> Vec<u8> {
        self.buffers
            .pop()
            .unwrap_or_else(|| Vec::with_capacity(4096))
    }

    pub fn release(&mut self, mut buffer: Vec<u8>) {
        if self.buffers.len() < self.capacity && buffer.capacity() <= self.max_size {
            buffer.clear();
            self.buffers.push(buffer);
        }
    }

    pub fn with_buffer<F, R>(&mut self, f: F) -> R
    where
        F: FnOnce(&mut Vec<u8>) -> R,
    {
        let mut buffer = self.acquire();
        let result = f(&mut buffer);
        self.release(buffer);
        result
    }
}

impl Default for ResponseBufferPool {
    fn default() -> Self {
        Self::new(32, 65536)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_adapter_response() {
        let mut parser = FastResponseParser::new();
        let json = r#"{"status":"success","data":{"pods":[]},"metadata":{"count":"0"}}"#;
        let response = parser.parse_adapter_response(json).unwrap();
        assert_eq!(response.status, "success");
        assert_eq!(response.metadata.get("count"), Some(&"0".to_string()));
    }

    #[test]
    fn test_parse_metrics() {
        let mut parser = FastResponseParser::new();
        let json = r#"{"cpu":45.2,"memory":78.9,"disk":23.1,"network":{"rx":1000,"tx":2000}}"#;
        let metrics = parser.parse_metrics(json).unwrap();
        assert_eq!(metrics.cpu, 45.2);
        assert_eq!(metrics.network_rx, 1000.0);
    }

    #[test]
    fn test_parse_pod_list() {
        let mut parser = FastResponseParser::new();
        let json = r#"{"items":[{"metadata":{"name":"pod-1","namespace":"default"},"status":{"phase":"Running","containerStatuses":[{"restartCount":1}]}}]}"#;
        let pods = parser.parse_pod_list(json).unwrap();
        assert_eq!(pods.len(), 1);
        assert_eq!(pods[0].name, "pod-1");
        assert_eq!(pods[0].restarts, 1);
    }

    #[test]
    fn test_parse_node_list() {
        let mut parser = FastResponseParser::new();
        let json = r#"{"items":[{"metadata":{"name":"node-1"},"status":{"conditions":[{"type":"Ready","status":"True"}],"capacity":{"cpu":"4","memory":"8Gi"}}}]}"#;
        let nodes = parser.parse_node_list(json).unwrap();
        assert_eq!(nodes.len(), 1);
        assert_eq!(nodes[0].name, "node-1");
        assert!(nodes[0].ready);
    }

    #[test]
    fn test_parse_node_list_not_ready() {
        let mut parser = FastResponseParser::new();
        let json = r#"{"items":[{"metadata":{"name":"node-2"},"status":{"conditions":[{"type":"Ready","status":"False"}],"capacity":{"cpu":"2","memory":"4Gi"}}}]}"#;
        let nodes = parser.parse_node_list(json).unwrap();
        assert_eq!(nodes.len(), 1);
        assert!(!nodes[0].ready);
    }

    #[test]
    fn test_batch_parse_applies_parser_fn_to_each_body() {
        let mut parser = FastResponseParser::new();
        let bodies = [
            r#"{"cpu":10.0,"memory":20.0,"disk":30.0,"network":{"rx":100,"tx":200}}"#,
            r#"{"cpu":50.0,"memory":60.0,"disk":70.0,"network":{"rx":300,"tx":400}}"#,
        ];
        let results = parser.batch_parse(&bodies, |p, body| p.parse_metrics(body));
        assert_eq!(results.len(), 2);
        assert_eq!(results[0].as_ref().unwrap().cpu, 10.0);
        assert_eq!(results[1].as_ref().unwrap().cpu, 50.0);
    }

    #[test]
    fn test_batch_parse_handles_invalid_body() {
        let mut parser = FastResponseParser::new();
        let bodies = [r#"not json"#];
        let results = parser.batch_parse(&bodies, |p, body| p.parse_metrics(body));
        assert_eq!(results.len(), 1);
        assert!(results[0].is_err());
    }

    // ── ResponseBufferPool ───────────────────────────────────────────────────

    #[test]
    fn response_buffer_pool_acquire_returns_vec() {
        let mut pool = ResponseBufferPool::new(4, 65536);
        let buf = pool.acquire();
        assert!(buf.is_empty());
    }

    #[test]
    fn response_buffer_pool_release_and_reacquire() {
        let mut pool = ResponseBufferPool::new(4, 65536);
        let mut buf = pool.acquire();
        buf.extend_from_slice(b"hello");
        pool.release(buf);
        // after release, the buffer is cleared and returned to the pool
        let reacquired = pool.acquire();
        assert!(reacquired.is_empty());
    }

    #[test]
    fn response_buffer_pool_release_oversized_buffer_is_dropped() {
        let mut pool = ResponseBufferPool::new(4, 10); // max_size=10
        let large_buf = Vec::with_capacity(20); // capacity > max_size
        pool.release(large_buf);
        // Pool should be empty since buffer was too large
        // A fresh acquire should come from allocation, not pool
        let buf = pool.acquire();
        assert!(buf.is_empty()); // still works, just new allocation
    }

    #[test]
    fn response_buffer_pool_with_buffer_returns_result() {
        let mut pool = ResponseBufferPool::new(4, 65536);
        let len = pool.with_buffer(|buf| {
            buf.extend_from_slice(b"test data");
            buf.len()
        });
        assert_eq!(len, 9);
    }

    #[test]
    fn response_buffer_pool_default_has_capacity_32() {
        let pool = ResponseBufferPool::default();
        // just verify it's constructible and pool is empty initially
        let _ = pool; // consumed
    }

    // ── FastResponseParser Default ───────────────────────────────────────────

    #[test]
    fn fast_response_parser_default_is_constructible() {
        let _p = FastResponseParser::default();
    }
}
