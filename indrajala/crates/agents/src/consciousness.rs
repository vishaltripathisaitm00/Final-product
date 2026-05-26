//! Phase 9 consciousness loop and proactive engine.
//!
//! The loop is event-driven and deterministic. It receives user, schedule,
//! Kubernetes, webhook, research, and health events, then emits approval-aware
//! proactive action cards rather than directly mutating production systems.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio::sync::broadcast;
use uuid::Uuid;

#[derive(Debug, thiserror::Error)]
pub enum ConsciousnessError {
    #[error("invalid consciousness event: {0}")]
    InvalidEvent(String),
    #[error("event bus closed")]
    BusClosed,
}

pub type ConsciousnessResult<T> = Result<T, ConsciousnessError>;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum EventPriority {
    Low,
    Normal,
    High,
    Critical,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum EngineEventKind {
    UserMessage,
    ScheduledHealthCheck,
    KubernetesPodCrash,
    KubernetesDiskPressure,
    ResearchAlert,
    Webhook,
    MorningBriefing,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ProactiveSeverity {
    Info,
    Warning,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EngineEvent {
    pub event_id: String,
    pub kind: EngineEventKind,
    pub source: String,
    #[serde(default)]
    pub namespace: Option<String>,
    #[serde(default)]
    pub payload: Value,
    pub priority: EventPriority,
    pub received_at: DateTime<Utc>,
}

impl EngineEvent {
    pub fn new(kind: EngineEventKind, source: impl Into<String>, payload: Value) -> Self {
        let priority = infer_priority(kind, &payload);
        Self {
            event_id: Uuid::new_v4().to_string(),
            kind,
            source: source.into(),
            namespace: payload
                .get("namespace")
                .and_then(Value::as_str)
                .map(ToString::to_string),
            payload,
            priority,
            received_at: Utc::now(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ProactiveActionCard {
    pub card_id: String,
    pub title: String,
    pub summary: String,
    pub severity: ProactiveSeverity,
    pub endpoint: String,
    pub arguments: Value,
    pub requires_approval: bool,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConsciousnessRunRequest {
    pub event: EngineEvent,
    #[serde(default)]
    pub dry_run: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConsciousnessRunResult {
    pub event_id: String,
    pub accepted: bool,
    pub actions: Vec<ProactiveActionCard>,
    pub dry_run: bool,
    pub processed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MorningBriefRequest {
    #[serde(default)]
    pub namespace: Option<String>,
    #[serde(default)]
    pub include_research_alerts: bool,
}

#[derive(Clone)]
pub struct ConsciousnessLoop {
    tx: broadcast::Sender<EngineEvent>,
}

impl Default for ConsciousnessLoop {
    fn default() -> Self {
        Self::new(256)
    }
}

impl ConsciousnessLoop {
    pub fn new(capacity: usize) -> Self {
        let (tx, _) = broadcast::channel(capacity.max(16));
        Self { tx }
    }

    pub fn subscribe(&self) -> broadcast::Receiver<EngineEvent> {
        self.tx.subscribe()
    }

    pub fn publish(&self, event: EngineEvent) -> ConsciousnessResult<usize> {
        validate_event(&event)?;
        match self.tx.send(event) {
            Ok(receivers) => Ok(receivers),
            Err(_) => Ok(0),
        }
    }

    pub fn run_once(
        &self,
        request: ConsciousnessRunRequest,
    ) -> ConsciousnessResult<ConsciousnessRunResult> {
        validate_event(&request.event)?;
        let actions = evaluate_event(&request.event);
        if !request.dry_run {
            let _ = self.publish(request.event.clone());
        }
        Ok(ConsciousnessRunResult {
            event_id: request.event.event_id,
            accepted: true,
            actions,
            dry_run: request.dry_run,
            processed_at: Utc::now(),
        })
    }

    pub fn morning_brief(&self, request: MorningBriefRequest) -> ConsciousnessRunResult {
        let payload = json!({
            "namespace": request.namespace,
            "include_research_alerts": request.include_research_alerts,
        });
        let event = EngineEvent::new(EngineEventKind::MorningBriefing, "scheduler", payload);
        ConsciousnessRunResult {
            event_id: event.event_id.clone(),
            accepted: true,
            actions: evaluate_event(&event),
            dry_run: true,
            processed_at: Utc::now(),
        }
    }
}

pub fn evaluate_event(event: &EngineEvent) -> Vec<ProactiveActionCard> {
    match event.kind {
        EngineEventKind::UserMessage => vec![card(
            "New operator request",
            "Route this message through the meta-reasoning engine before proposing action.",
            ProactiveSeverity::Info,
            "/api/v1/neural/reason",
            json!({
                "query": event.payload.get("message").and_then(Value::as_str).unwrap_or_default(),
                "namespace": event.namespace,
            }),
            false,
        )],
        EngineEventKind::ScheduledHealthCheck => vec![card(
            "Scheduled health check",
            "Sample Rust, Python sidecar, LLM failure, and vector-store health.",
            ProactiveSeverity::Info,
            "/api/v1/neural/self-heal",
            json!({}),
            false,
        )],
        EngineEventKind::KubernetesPodCrash => vec![card(
            "Pod crash detected",
            "Inspect the namespace and run the ReAct loop in approval-aware mode.",
            ProactiveSeverity::Critical,
            "/api/v1/neural/react",
            json!({
                "query": pod_crash_query(event),
                "namespace": event.namespace.clone().unwrap_or_else(|| "default".to_string()),
                "approved": false,
            }),
            true,
        )],
        EngineEventKind::KubernetesDiskPressure => vec![card(
            "Disk pressure trend",
            "Generate a proactive remediation plan and request approval before mutation.",
            ProactiveSeverity::Warning,
            "/api/v1/neural/society",
            json!({
                "query": "Disk pressure trend detected. Research root cause, plan read-only checks, and propose approval-gated remediation.",
                "namespace": event.namespace,
            }),
            true,
        )],
        EngineEventKind::ResearchAlert => vec![card(
            "Research intelligence alert",
            "Analyze the new intelligence and cross-check it against local product entities.",
            ProactiveSeverity::Warning,
            "/api/v1/neural/research",
            json!({
                "query": event.payload.get("summary").and_then(Value::as_str).unwrap_or("Analyze research alert"),
                "sources": event.payload.get("sources").cloned().unwrap_or_else(|| json!([])),
            }),
            false,
        )],
        EngineEventKind::Webhook => vec![card(
            "Webhook event received",
            "Normalize the webhook payload into an A2A envelope for agent handoff.",
            ProactiveSeverity::Info,
            "/api/v1/neural/a2a/envelope",
            json!({
                "sender": event.source,
                "recipient": "indrajala-neural-engine",
                "role": "external_system",
                "task": "process_webhook",
                "content": event.payload.to_string(),
            }),
            false,
        )],
        EngineEventKind::MorningBriefing => vec![card(
            "Morning briefing",
            "Prepare a concise operator briefing from health, memory, research, and active risks.",
            ProactiveSeverity::Info,
            "/api/v1/neural/society",
            json!({
                "query": "Prepare a morning infrastructure briefing with health, memory, research alerts, and approval-gated next actions.",
                "namespace": event.namespace,
            }),
            false,
        )],
    }
}

pub fn validate_event(event: &EngineEvent) -> ConsciousnessResult<()> {
    if event.event_id.trim().is_empty() {
        return Err(ConsciousnessError::InvalidEvent(
            "event_id cannot be empty".to_string(),
        ));
    }
    if event.source.trim().is_empty() {
        return Err(ConsciousnessError::InvalidEvent(
            "source cannot be empty".to_string(),
        ));
    }
    Ok(())
}

fn infer_priority(kind: EngineEventKind, payload: &Value) -> EventPriority {
    match kind {
        EngineEventKind::KubernetesPodCrash => EventPriority::Critical,
        EngineEventKind::KubernetesDiskPressure | EngineEventKind::ResearchAlert => {
            EventPriority::High
        }
        EngineEventKind::UserMessage => payload
            .get("urgent")
            .and_then(Value::as_bool)
            .map(|urgent| {
                if urgent {
                    EventPriority::High
                } else {
                    EventPriority::Normal
                }
            })
            .unwrap_or(EventPriority::Normal),
        EngineEventKind::ScheduledHealthCheck | EngineEventKind::MorningBriefing => {
            EventPriority::Low
        }
        EngineEventKind::Webhook => EventPriority::Normal,
    }
}

fn pod_crash_query(event: &EngineEvent) -> String {
    let pod = event
        .payload
        .get("pod")
        .and_then(Value::as_str)
        .unwrap_or("unknown pod");
    let reason = event
        .payload
        .get("reason")
        .and_then(Value::as_str)
        .unwrap_or("pod crash");
    format!("Pod `{pod}` is failing with `{reason}`. Inspect safely and propose a fix.")
}

fn card(
    title: &str,
    summary: &str,
    severity: ProactiveSeverity,
    endpoint: &str,
    arguments: Value,
    requires_approval: bool,
) -> ProactiveActionCard {
    ProactiveActionCard {
        card_id: Uuid::new_v4().to_string(),
        title: title.to_string(),
        summary: summary.to_string(),
        severity,
        endpoint: endpoint.to_string(),
        arguments,
        requires_approval,
        created_at: Utc::now(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn valid_event(kind: EngineEventKind, payload: Value) -> EngineEvent {
        EngineEvent::new(kind, "test-source", payload)
    }

    // ── evaluate_event ──────────────────────────────────────────────────────

    #[test]
    fn pod_crash_event_routes_to_react_with_approval() {
        let event = EngineEvent::new(
            EngineEventKind::KubernetesPodCrash,
            "kube-watch",
            json!({"namespace": "prod", "pod": "api-0", "reason": "CrashLoopBackOff"}),
        );
        let actions = evaluate_event(&event);
        assert_eq!(event.priority, EventPriority::Critical);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/react");
        assert!(actions[0].requires_approval);
        assert_eq!(actions[0].arguments["namespace"], "prod");
    }

    #[test]
    fn scheduled_health_check_routes_to_self_heal() {
        let event = EngineEvent::new(EngineEventKind::ScheduledHealthCheck, "timer", json!({}));
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/self-heal");
        assert!(!actions[0].requires_approval);
    }

    #[test]
    fn event_bus_publishes_valid_event() {
        let loop_ = ConsciousnessLoop::new(16);
        let mut rx = loop_.subscribe();
        let event = EngineEvent::new(EngineEventKind::Webhook, "github", json!({"event": "push"}));
        assert_eq!(loop_.publish(event.clone()).unwrap(), 1);
        let received = rx.try_recv().unwrap();
        assert_eq!(received.event_id, event.event_id);
    }

    #[test]
    fn user_message_event_routes_to_reason_no_approval() {
        let event = valid_event(
            EngineEventKind::UserMessage,
            json!({"message": "show pod status"}),
        );
        let actions = evaluate_event(&event);
        assert_eq!(actions.len(), 1);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/reason");
        assert!(!actions[0].requires_approval);
        assert_eq!(actions[0].arguments["query"], "show pod status");
    }

    #[test]
    fn user_message_with_empty_message_uses_default_query() {
        let event = valid_event(EngineEventKind::UserMessage, json!({}));
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].arguments["query"], "");
    }

    #[test]
    fn disk_pressure_event_routes_to_society_with_approval() {
        let event = valid_event(
            EngineEventKind::KubernetesDiskPressure,
            json!({"namespace": "staging"}),
        );
        let actions = evaluate_event(&event);
        assert_eq!(actions.len(), 1);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/society");
        assert!(actions[0].requires_approval);
        assert_eq!(actions[0].severity, ProactiveSeverity::Warning);
    }

    #[test]
    fn research_alert_routes_to_research_no_approval() {
        let event = valid_event(
            EngineEventKind::ResearchAlert,
            json!({"summary": "CVE found", "sources": ["https://nvd.nist.gov"]}),
        );
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/research");
        assert!(!actions[0].requires_approval);
        assert_eq!(actions[0].arguments["query"], "CVE found");
    }

    #[test]
    fn research_alert_with_no_summary_uses_default() {
        let event = valid_event(EngineEventKind::ResearchAlert, json!({}));
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].arguments["query"], "Analyze research alert");
        assert_eq!(actions[0].arguments["sources"], json!([]));
    }

    #[test]
    fn webhook_event_routes_to_a2a_envelope() {
        let event = valid_event(
            EngineEventKind::Webhook,
            json!({"type": "deployment", "repo": "indrajala"}),
        );
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/a2a/envelope");
        assert!(!actions[0].requires_approval);
        assert_eq!(actions[0].arguments["sender"], "test-source");
        assert_eq!(actions[0].arguments["task"], "process_webhook");
    }

    #[test]
    fn morning_briefing_event_routes_to_society_no_approval() {
        let event = valid_event(EngineEventKind::MorningBriefing, json!({}));
        let actions = evaluate_event(&event);
        assert_eq!(actions[0].endpoint, "/api/v1/neural/society");
        assert!(!actions[0].requires_approval);
        assert_eq!(actions[0].severity, ProactiveSeverity::Info);
    }

    // ── validate_event ──────────────────────────────────────────────────────

    #[test]
    fn validate_event_accepts_valid_event() {
        let event = valid_event(EngineEventKind::Webhook, json!({}));
        assert!(validate_event(&event).is_ok());
    }

    #[test]
    fn validate_event_rejects_empty_event_id() {
        let mut event = valid_event(EngineEventKind::Webhook, json!({}));
        event.event_id = "   ".to_string();
        let err = validate_event(&event).unwrap_err();
        assert!(err.to_string().contains("event_id"));
    }

    #[test]
    fn validate_event_rejects_empty_source() {
        let mut event = valid_event(EngineEventKind::Webhook, json!({}));
        event.source = "".to_string();
        let err = validate_event(&event).unwrap_err();
        assert!(err.to_string().contains("source"));
    }

    // ── infer_priority ──────────────────────────────────────────────────────

    #[test]
    fn infer_priority_pod_crash_is_critical() {
        let p = EngineEvent::new(EngineEventKind::KubernetesPodCrash, "s", json!({})).priority;
        assert_eq!(p, EventPriority::Critical);
    }

    #[test]
    fn infer_priority_disk_pressure_is_high() {
        let p = EngineEvent::new(EngineEventKind::KubernetesDiskPressure, "s", json!({})).priority;
        assert_eq!(p, EventPriority::High);
    }

    #[test]
    fn infer_priority_research_alert_is_high() {
        let p = EngineEvent::new(EngineEventKind::ResearchAlert, "s", json!({})).priority;
        assert_eq!(p, EventPriority::High);
    }

    #[test]
    fn infer_priority_user_message_urgent_is_high() {
        let p =
            EngineEvent::new(EngineEventKind::UserMessage, "s", json!({"urgent": true})).priority;
        assert_eq!(p, EventPriority::High);
    }

    #[test]
    fn infer_priority_user_message_non_urgent_is_normal() {
        let p =
            EngineEvent::new(EngineEventKind::UserMessage, "s", json!({"urgent": false})).priority;
        assert_eq!(p, EventPriority::Normal);
    }

    #[test]
    fn infer_priority_user_message_no_flag_is_normal() {
        let p = EngineEvent::new(EngineEventKind::UserMessage, "s", json!({})).priority;
        assert_eq!(p, EventPriority::Normal);
    }

    #[test]
    fn infer_priority_scheduled_check_is_low() {
        let p = EngineEvent::new(EngineEventKind::ScheduledHealthCheck, "s", json!({})).priority;
        assert_eq!(p, EventPriority::Low);
    }

    #[test]
    fn infer_priority_morning_briefing_is_low() {
        let p = EngineEvent::new(EngineEventKind::MorningBriefing, "s", json!({})).priority;
        assert_eq!(p, EventPriority::Low);
    }

    #[test]
    fn infer_priority_webhook_is_normal() {
        let p = EngineEvent::new(EngineEventKind::Webhook, "s", json!({})).priority;
        assert_eq!(p, EventPriority::Normal);
    }

    // ── pod_crash_query ─────────────────────────────────────────────────────

    #[test]
    fn pod_crash_query_uses_pod_and_reason_from_payload() {
        let event = valid_event(
            EngineEventKind::KubernetesPodCrash,
            json!({"pod": "worker-3", "reason": "OOMKilled"}),
        );
        let actions = evaluate_event(&event);
        let query = actions[0].arguments["query"].as_str().unwrap();
        assert!(query.contains("worker-3"));
        assert!(query.contains("OOMKilled"));
    }

    #[test]
    fn pod_crash_query_defaults_when_payload_empty() {
        let event = valid_event(EngineEventKind::KubernetesPodCrash, json!({}));
        let actions = evaluate_event(&event);
        let query = actions[0].arguments["query"].as_str().unwrap();
        assert!(query.contains("unknown pod"));
        assert!(query.contains("pod crash"));
    }

    // ── ConsciousnessLoop ───────────────────────────────────────────────────

    #[test]
    fn consciousness_loop_default_constructs() {
        let _loop = ConsciousnessLoop::default();
    }

    #[test]
    fn consciousness_loop_publish_with_no_subscribers_returns_zero() {
        let loop_ = ConsciousnessLoop::new(16);
        let event = valid_event(EngineEventKind::Webhook, json!({}));
        assert_eq!(loop_.publish(event).unwrap(), 0);
    }

    #[test]
    fn consciousness_loop_publish_invalid_event_returns_error() {
        let loop_ = ConsciousnessLoop::new(16);
        let mut event = valid_event(EngineEventKind::Webhook, json!({}));
        event.event_id = "".to_string();
        assert!(loop_.publish(event).is_err());
    }

    #[test]
    fn run_once_dry_run_returns_actions_without_broadcast() {
        let loop_ = ConsciousnessLoop::new(16);
        let event = valid_event(EngineEventKind::ScheduledHealthCheck, json!({}));
        let req = ConsciousnessRunRequest {
            event,
            dry_run: true,
        };
        let result = loop_.run_once(req).unwrap();
        assert!(result.accepted);
        assert!(result.dry_run);
        assert_eq!(result.actions[0].endpoint, "/api/v1/neural/self-heal");
    }

    #[test]
    fn run_once_live_publishes_event() {
        let loop_ = ConsciousnessLoop::new(16);
        let mut rx = loop_.subscribe();
        let event = valid_event(EngineEventKind::ScheduledHealthCheck, json!({}));
        let event_id = event.event_id.clone();
        let req = ConsciousnessRunRequest {
            event,
            dry_run: false,
        };
        let result = loop_.run_once(req).unwrap();
        assert_eq!(result.event_id, event_id);
        assert!(!result.dry_run);
        assert!(rx.try_recv().is_ok());
    }

    #[test]
    fn run_once_invalid_event_returns_error() {
        let loop_ = ConsciousnessLoop::new(16);
        let mut event = valid_event(EngineEventKind::Webhook, json!({}));
        event.source = "  ".to_string();
        let req = ConsciousnessRunRequest {
            event,
            dry_run: true,
        };
        assert!(loop_.run_once(req).is_err());
    }

    #[test]
    fn morning_brief_returns_briefing_actions() {
        let loop_ = ConsciousnessLoop::new(16);
        let req = MorningBriefRequest {
            namespace: Some("production".to_string()),
            include_research_alerts: true,
        };
        let result = loop_.morning_brief(req);
        assert!(result.accepted);
        assert!(result.dry_run);
        assert_eq!(result.actions[0].endpoint, "/api/v1/neural/society");
    }

    #[test]
    fn morning_brief_no_namespace() {
        let loop_ = ConsciousnessLoop::new(16);
        let req = MorningBriefRequest {
            namespace: None,
            include_research_alerts: false,
        };
        let result = loop_.morning_brief(req);
        assert_eq!(result.actions[0].endpoint, "/api/v1/neural/society");
    }

    // ── EventPriority ordering ──────────────────────────────────────────────

    #[test]
    fn event_priority_ordering_critical_gt_high_gt_normal_gt_low() {
        assert!(EventPriority::Critical > EventPriority::High);
        assert!(EventPriority::High > EventPriority::Normal);
        assert!(EventPriority::Normal > EventPriority::Low);
    }

    // ── serde round-trips ───────────────────────────────────────────────────

    #[test]
    fn engine_event_serde_round_trip() {
        let event = valid_event(EngineEventKind::ResearchAlert, json!({"summary": "test"}));
        let json = serde_json::to_string(&event).unwrap();
        let decoded: EngineEvent = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.event_id, event.event_id);
        assert_eq!(decoded.kind, EngineEventKind::ResearchAlert);
    }

    #[test]
    fn consciousness_run_request_serde_round_trip() {
        let event = valid_event(EngineEventKind::Webhook, json!({}));
        let req = ConsciousnessRunRequest {
            event,
            dry_run: true,
        };
        let json = serde_json::to_string(&req).unwrap();
        let decoded: ConsciousnessRunRequest = serde_json::from_str(&json).unwrap();
        assert!(decoded.dry_run);
    }
}
