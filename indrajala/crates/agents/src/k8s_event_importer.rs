//! Native Kubernetes event importer → `/api/v2/signals/ingest`.
//!
//! Polls the Kubernetes Events API (v1) and forwards new events to the
//! INDRAJĀLA signal ingest endpoint so they appear in the alert feed without
//! requiring an external Prometheus Alertmanager deployment.
//!
//! Configuration via environment variables:
//! * `K8S_API_URL`        — Kubernetes API server base URL
//!   (default: `https://kubernetes.default.svc`)
//! * `K8S_TOKEN`          — bearer token (mounted at
//!   `/var/run/secrets/kubernetes.io/serviceaccount/token` in-cluster)
//! * `K8S_NAMESPACE`      — namespace to watch (`""` = all namespaces)
//! * `K8S_POLL_INTERVAL`  — poll interval in seconds (default: `15`)
//! * `INDRAJALA_INGEST_URL` — signal ingest endpoint
//!   (default: `http://localhost:8080/api/v2/signals/ingest`)
//!
//! When `K8S_API_URL` is unset the importer runs in *dry-run mode*: it
//! simulates event discovery and logs what it would ingest, but makes no HTTP
//! calls.

use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::time::Duration;
use tracing::{debug, info, warn};

// ── Public types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct K8sEvent {
    pub uid: String,
    pub namespace: String,
    pub name: String,
    pub reason: String,
    pub message: String,
    pub event_type: String,
    pub involved_object_kind: String,
    pub involved_object_name: String,
    pub count: u32,
    pub first_time: String,
    pub last_time: String,
}

impl K8sEvent {
    pub fn severity(&self) -> &'static str {
        match self.event_type.as_str() {
            "Warning" => "warning",
            _ => "info",
        }
    }

    pub fn signal_type(&self) -> &'static str {
        match self.reason.as_str() {
            r if r.contains("OOMKill") || r.contains("Killed") => "oom_kill",
            r if r.contains("BackOff") || r.contains("CrashLoop") => "crash_loop",
            r if r.contains("Failed") || r.contains("Error") => "pod_error",
            r if r.contains("Evicted") => "eviction",
            r if r.contains("Scheduled") || r.contains("Pulled") || r.contains("Started") => {
                "lifecycle"
            }
            _ => "k8s_event",
        }
    }
}

// ── Configuration ─────────────────────────────────────────────────────────────

#[derive(Debug, Clone)]
pub struct ImporterConfig {
    pub k8s_api_url: Option<String>,
    pub k8s_token: Option<String>,
    pub namespace: String,
    pub poll_interval: Duration,
    pub ingest_url: String,
}

impl ImporterConfig {
    pub fn from_env() -> Self {
        let k8s_api_url = std::env::var("K8S_API_URL")
            .ok()
            .filter(|s| !s.is_empty())
            .or_else(|| {
                // Auto-detect in-cluster: check for the service account token.
                if std::path::Path::new(
                    "/var/run/secrets/kubernetes.io/serviceaccount/token",
                )
                .exists()
                {
                    Some("https://kubernetes.default.svc".to_string())
                } else {
                    None
                }
            });

        let k8s_token = std::env::var("K8S_TOKEN").ok().or_else(|| {
            std::fs::read_to_string(
                "/var/run/secrets/kubernetes.io/serviceaccount/token",
            )
            .ok()
        });

        let namespace = std::env::var("K8S_NAMESPACE").unwrap_or_default();
        let poll_secs: u64 = std::env::var("K8S_POLL_INTERVAL")
            .ok()
            .and_then(|s| s.parse().ok())
            .unwrap_or(15);
        let ingest_url = std::env::var("INDRAJALA_INGEST_URL")
            .unwrap_or_else(|_| "http://localhost:8080/api/v2/signals/ingest".to_string());

        Self {
            k8s_api_url,
            k8s_token,
            namespace,
            poll_interval: Duration::from_secs(poll_secs),
            ingest_url,
        }
    }

    pub fn is_live(&self) -> bool {
        self.k8s_api_url.is_some()
    }
}

// ── Importer ──────────────────────────────────────────────────────────────────

pub struct K8sEventImporter {
    config: ImporterConfig,
    http: reqwest::Client,
    seen_uids: HashSet<String>,
}

impl K8sEventImporter {
    pub fn new(config: ImporterConfig) -> Self {
        if config.is_live() {
            info!(
                api = %config.k8s_api_url.as_deref().unwrap_or(""),
                namespace = %config.namespace,
                interval_s = ?config.poll_interval.as_secs(),
                "K8sEventImporter: live mode"
            );
        } else {
            info!("K8sEventImporter: dry-run mode (K8S_API_URL unset)");
        }
        Self {
            config,
            http: reqwest::Client::builder()
                .danger_accept_invalid_certs(true) // in-cluster self-signed CA
                .build()
                .unwrap_or_default(),
            seen_uids: HashSet::new(),
        }
    }

    /// Run the import loop indefinitely.  Call from a `tokio::spawn` task.
    pub async fn run(&mut self) {
        loop {
            match self.tick().await {
                Ok(n) => {
                    if n > 0 {
                        info!("K8sEventImporter: forwarded {n} new events");
                    }
                }
                Err(e) => warn!("K8sEventImporter tick error: {e}"),
            }
            tokio::time::sleep(self.config.poll_interval).await;
        }
    }

    /// One poll cycle: fetch events → filter new ones → post to ingest.
    /// Returns the count of newly forwarded events.
    pub async fn tick(&mut self) -> anyhow::Result<usize> {
        let events = self.fetch_events().await?;
        let new_events: Vec<K8sEvent> = events
            .into_iter()
            .filter(|e| !self.seen_uids.contains(&e.uid))
            .collect();

        for event in &new_events {
            self.seen_uids.insert(event.uid.clone());
            self.post_signal(event).await;
        }
        Ok(new_events.len())
    }

    async fn fetch_events(&self) -> anyhow::Result<Vec<K8sEvent>> {
        let Some(api) = &self.config.k8s_api_url else {
            // Dry-run: return empty list.
            debug!("K8sEventImporter: dry-run — skipping K8s API fetch");
            return Ok(Vec::new());
        };

        let path = if self.config.namespace.is_empty() {
            format!("{api}/api/v1/events")
        } else {
            format!("{api}/api/v1/namespaces/{}/events", self.config.namespace)
        };

        let mut req = self.http.get(&path);
        if let Some(tok) = &self.config.k8s_token {
            req = req.bearer_auth(tok);
        }

        let body: serde_json::Value = req.send().await?.json().await?;
        let events = parse_k8s_events(&body);
        Ok(events)
    }

    async fn post_signal(&self, event: &K8sEvent) {
        let payload = serde_json::json!({
            "source": "kubernetes-event-importer",
            "source_event_id": event.uid,
            "signal_type": event.signal_type(),
            "severity": event.severity(),
            "namespace": event.namespace,
            "service_name": event.involved_object_name,
            "title": format!("[{}] {} — {}", event.event_type, event.reason, event.involved_object_name),
            "body": event.message,
        });

        match self
            .http
            .post(&self.config.ingest_url)
            .json(&payload)
            .send()
            .await
        {
            Ok(r) if r.status().is_success() => {
                debug!(uid = %event.uid, "signal ingested");
            }
            Ok(r) => warn!(
                uid = %event.uid,
                status = %r.status(),
                "ingest returned non-success"
            ),
            Err(e) => warn!(uid = %event.uid, error = %e, "ingest post failed"),
        }
    }
}

// ── K8s API response parser ────────────────────────────────────────────────────

fn parse_k8s_events(body: &serde_json::Value) -> Vec<K8sEvent> {
    body["items"]
        .as_array()
        .map(|items| items.iter().filter_map(parse_event_item).collect())
        .unwrap_or_default()
}

fn parse_event_item(item: &serde_json::Value) -> Option<K8sEvent> {
    let uid = item["metadata"]["uid"].as_str()?.to_string();
    let namespace = item["metadata"]["namespace"]
        .as_str()
        .unwrap_or("")
        .to_string();
    let name = item["metadata"]["name"].as_str().unwrap_or("").to_string();
    let reason = item["reason"].as_str().unwrap_or("Unknown").to_string();
    let message = item["message"].as_str().unwrap_or("").to_string();
    let event_type = item["type"].as_str().unwrap_or("Normal").to_string();
    let involved_object_kind = item["involvedObject"]["kind"]
        .as_str()
        .unwrap_or("")
        .to_string();
    let involved_object_name = item["involvedObject"]["name"]
        .as_str()
        .unwrap_or("")
        .to_string();
    let count = item["count"].as_u64().unwrap_or(1) as u32;
    let first_time = item["firstTimestamp"].as_str().unwrap_or("").to_string();
    let last_time = item["lastTimestamp"].as_str().unwrap_or("").to_string();

    Some(K8sEvent {
        uid,
        namespace,
        name,
        reason,
        message,
        event_type,
        involved_object_kind,
        involved_object_name,
        count,
        first_time,
        last_time,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_event(uid: &str, reason: &str, kind: &str) -> K8sEvent {
        K8sEvent {
            uid: uid.to_string(),
            namespace: "default".to_string(),
            name: format!("{uid}.event"),
            reason: reason.to_string(),
            message: "test message".to_string(),
            event_type: "Warning".to_string(),
            involved_object_kind: kind.to_string(),
            involved_object_name: "my-pod".to_string(),
            count: 1,
            first_time: "2026-05-31T00:00:00Z".to_string(),
            last_time: "2026-05-31T00:00:00Z".to_string(),
        }
    }

    #[test]
    fn config_dry_run_without_k8s_api_url() {
        unsafe { std::env::remove_var("K8S_API_URL"); }
        let cfg = ImporterConfig::from_env();
        assert!(!cfg.is_live());
    }

    #[test]
    fn config_live_when_k8s_api_url_set() {
        unsafe {
            std::env::set_var("K8S_API_URL", "https://k8s.example.com");
            std::env::set_var("K8S_TOKEN", "tok");
        }
        let cfg = ImporterConfig::from_env();
        assert!(cfg.is_live());
        unsafe {
            std::env::remove_var("K8S_API_URL");
            std::env::remove_var("K8S_TOKEN");
        }
    }

    #[test]
    fn severity_warning_event() {
        let e = make_event("u1", "BackOff", "Pod");
        assert_eq!(e.severity(), "warning");
    }

    #[test]
    fn signal_type_oomkill() {
        let e = make_event("u2", "OOMKilling", "Pod");
        assert_eq!(e.signal_type(), "oom_kill");
    }

    #[test]
    fn signal_type_crash_loop() {
        let e = make_event("u3", "BackOff", "Pod");
        assert_eq!(e.signal_type(), "crash_loop");
    }

    #[test]
    fn signal_type_default_k8s_event() {
        let e = make_event("u4", "Unknown", "Node");
        assert_eq!(e.signal_type(), "k8s_event");
    }

    #[test]
    fn parse_k8s_events_from_api_response() {
        let body = serde_json::json!({
            "items": [{
                "metadata": { "uid": "abc-123", "namespace": "prod", "name": "evt.abc" },
                "reason": "OOMKilling",
                "message": "Container exceeded memory limit",
                "type": "Warning",
                "involvedObject": { "kind": "Pod", "name": "api-pod-xyz" },
                "count": 3,
                "firstTimestamp": "2026-05-31T00:00:00Z",
                "lastTimestamp": "2026-05-31T01:00:00Z",
            }]
        });
        let events = parse_k8s_events(&body);
        assert_eq!(events.len(), 1);
        assert_eq!(events[0].uid, "abc-123");
        assert_eq!(events[0].namespace, "prod");
        assert_eq!(events[0].count, 3);
        assert_eq!(events[0].signal_type(), "oom_kill");
    }

    #[test]
    fn parse_k8s_events_empty_items() {
        let body = serde_json::json!({ "items": [] });
        assert!(parse_k8s_events(&body).is_empty());
    }

    #[tokio::test]
    async fn tick_dry_run_returns_zero() {
        unsafe { std::env::remove_var("K8S_API_URL"); }
        let cfg = ImporterConfig::from_env();
        let mut importer = K8sEventImporter::new(cfg);
        let n = importer.tick().await.unwrap();
        assert_eq!(n, 0);
    }

    #[test]
    fn k8s_event_serde_roundtrip() {
        let e = make_event("uid-serde", "Evicted", "Pod");
        let json = serde_json::to_string(&e).unwrap();
        let back: K8sEvent = serde_json::from_str(&json).unwrap();
        assert_eq!(back, e);
    }
}
