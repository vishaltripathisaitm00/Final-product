use chrono::Utc;
use indrajala_core::PlatformType;
use indrajala_storage::IndrajalaStorage;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::Arc;
use tokio::sync::{broadcast, mpsc};
use tracing::{debug, info, warn};
use uuid::Uuid;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum EventSeverity {
    Critical,
    Warning,
    Info,
    Success,
}

impl EventSeverity {
    pub fn color(&self) -> &'static str {
        match self {
            EventSeverity::Critical => "#ef4444",
            EventSeverity::Warning => "#f59e0b",
            EventSeverity::Info => "#3b82f6",
            EventSeverity::Success => "#10b981",
        }
    }

    pub fn emoji(&self) -> &'static str {
        match self {
            EventSeverity::Critical => "🔴",
            EventSeverity::Warning => "🟡",
            EventSeverity::Info => "🔵",
            EventSeverity::Success => "🟢",
        }
    }

    pub fn should_notify(&self) -> bool {
        matches!(
            self,
            EventSeverity::Critical | EventSeverity::Warning | EventSeverity::Success
        )
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct InfrastructureEvent {
    pub id: Uuid,
    pub platform_type: PlatformType,
    pub platform_id: String,
    pub platform_name: String,
    pub event_type: String,
    pub resource_kind: String,
    pub resource_name: String,
    pub namespace: Option<String>,
    pub message: String,
    pub severity: EventSeverity,
    pub timestamp: chrono::DateTime<Utc>,
    pub metadata: HashMap<String, serde_json::Value>,
    pub suggested_actions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Notification {
    pub id: Uuid,
    pub event_id: Uuid,
    pub title: String,
    pub body: String,
    pub severity: EventSeverity,
    pub platform: String,
    pub resource: String,
    pub timestamp: chrono::DateTime<Utc>,
    pub actions: Vec<NotificationAction>,
    pub acknowledged: bool,
    pub delivered_via: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NotificationAction {
    pub label: String,
    pub action_type: ActionType,
    pub url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum ActionType {
    Acknowledge,
    ViewDetails,
    Fix,
    Ignore,
    Escalate,
}

#[derive(Debug, Clone)]
pub struct EventClassification {
    pub severity: EventSeverity,
    pub urgency: Urgency,
    pub blast_radius: BlastRadius,
    pub actionability: Actionability,
    pub correlation_potential: CorrelationPotential,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Urgency {
    Immediate,
    High,
    Medium,
    Low,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BlastRadius {
    SingleResource,
    Service,
    Namespace,
    Cluster,
    MultiCluster,
    Platform,
    CrossPlatform,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Actionability {
    AutoFixable,
    RequiresApproval,
    ManualOnly,
    Informational,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CorrelationPotential {
    High,
    Medium,
    Low,
}

#[async_trait::async_trait]
pub trait NotificationChannel: Send + Sync {
    fn name(&self) -> &str;
    async fn send(&self, notification: &Notification) -> Result<(), ChannelError>;
    fn is_configured(&self) -> bool;
}

#[derive(Debug, thiserror::Error)]
pub enum ChannelError {
    #[error("Channel not configured")]
    NotConfigured,
    #[error("Send failed: {0}")]
    SendFailed(String),
    #[error("Rate limited")]
    RateLimited,
}

pub struct EventClassifier {
    rules: Vec<ClassificationRule>,
}

struct ClassificationRule {
    pattern: EventPattern,
    severity: EventSeverity,
    urgency: Urgency,
}

struct EventPattern {
    platform_type: Option<PlatformType>,
    event_type_contains: Vec<String>,
    resource_kind: Option<String>,
    message_contains: Vec<String>,
}

impl EventClassifier {
    pub fn new() -> Self {
        let mut classifier = Self { rules: Vec::new() };
        classifier.load_default_rules();
        classifier
    }
}

impl Default for EventClassifier {
    fn default() -> Self {
        Self::new()
    }
}

impl EventClassifier {
    fn load_default_rules(&mut self) {
        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: None,
                event_type_contains: vec![
                    "Failed".to_string(),
                    "Error".to_string(),
                    "Crash".to_string(),
                    "OOMKilled".to_string(),
                    "CrashLoopBackOff".to_string(),
                ],
                resource_kind: None,
                message_contains: vec![],
            },
            severity: EventSeverity::Critical,
            urgency: Urgency::High,
        });

        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: None,
                event_type_contains: vec![],
                resource_kind: None,
                message_contains: vec!["OOMKilled".to_string(), "CrashLoopBackOff".to_string()],
            },
            severity: EventSeverity::Critical,
            urgency: Urgency::High,
        });

        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: Some(PlatformType::Kubernetes),
                event_type_contains: vec!["NotReady".to_string()],
                resource_kind: Some("Node".to_string()),
                message_contains: vec![],
            },
            severity: EventSeverity::Critical,
            urgency: Urgency::Immediate,
        });

        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: None,
                event_type_contains: vec!["Evicted".to_string()],
                resource_kind: Some("Pod".to_string()),
                message_contains: vec![],
            },
            severity: EventSeverity::Warning,
            urgency: Urgency::High,
        });

        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: None,
                event_type_contains: vec![
                    "Created".to_string(),
                    "Succeeded".to_string(),
                    "Completed".to_string(),
                ],
                resource_kind: None,
                message_contains: vec![],
            },
            severity: EventSeverity::Success,
            urgency: Urgency::Low,
        });

        self.rules.push(ClassificationRule {
            pattern: EventPattern {
                platform_type: None,
                event_type_contains: vec!["Scaled".to_string()],
                resource_kind: Some("Deployment".to_string()),
                message_contains: vec![],
            },
            severity: EventSeverity::Info,
            urgency: Urgency::Low,
        });
    }

    pub fn classify(&self, event: &InfrastructureEvent) -> EventClassification {
        let mut severity = EventSeverity::Info;
        let mut urgency = Urgency::Low;

        for rule in &self.rules {
            if self.matches_pattern(event, &rule.pattern) {
                if self.severity_priority(rule.severity) > self.severity_priority(severity) {
                    severity = rule.severity;
                }
                if self.urgency_priority(rule.urgency) > self.urgency_priority(urgency) {
                    urgency = rule.urgency;
                }
            }
        }

        let blast_radius = self.calculate_blast_radius(event);
        let actionability = self.determine_actionability(event, severity);
        let correlation_potential = if event.severity == EventSeverity::Critical {
            CorrelationPotential::High
        } else {
            CorrelationPotential::Medium
        };

        EventClassification {
            severity,
            urgency,
            blast_radius,
            actionability,
            correlation_potential,
        }
    }

    fn matches_pattern(&self, event: &InfrastructureEvent, pattern: &EventPattern) -> bool {
        if let Some(platform) = &pattern.platform_type {
            if event.platform_type != *platform {
                return false;
            }
        }

        if let Some(kind) = &pattern.resource_kind {
            if &event.resource_kind != kind {
                return false;
            }
        }

        if !pattern.event_type_contains.is_empty() {
            let event_lower = event.event_type.to_lowercase();
            if !pattern
                .event_type_contains
                .iter()
                .any(|p| event_lower.contains(&p.to_lowercase()))
            {
                return false;
            }
        }

        if !pattern.message_contains.is_empty() {
            let msg_lower = event.message.to_lowercase();
            if !pattern
                .message_contains
                .iter()
                .any(|p| msg_lower.contains(&p.to_lowercase()))
            {
                return false;
            }
        }

        true
    }

    fn calculate_blast_radius(&self, event: &InfrastructureEvent) -> BlastRadius {
        match event.resource_kind.as_str() {
            "Node" => BlastRadius::Cluster,
            "Deployment" | "StatefulSet" => BlastRadius::Service,
            "Pod" => BlastRadius::SingleResource,
            "Namespace" => BlastRadius::Namespace,
            _ => BlastRadius::SingleResource,
        }
    }

    fn determine_actionability(
        &self,
        event: &InfrastructureEvent,
        severity: EventSeverity,
    ) -> Actionability {
        if event.event_type.contains("Succeeded") || event.event_type.contains("Completed") {
            return Actionability::Informational;
        }

        if severity == EventSeverity::Critical {
            return Actionability::RequiresApproval;
        }

        if event.event_type.contains("Evicted") || event.event_type.contains("OOMKilled") {
            return Actionability::AutoFixable;
        }

        Actionability::ManualOnly
    }

    fn severity_priority(&self, severity: EventSeverity) -> u8 {
        match severity {
            EventSeverity::Critical => 4,
            EventSeverity::Warning => 3,
            EventSeverity::Info => 2,
            EventSeverity::Success => 1,
        }
    }

    fn urgency_priority(&self, urgency: Urgency) -> u8 {
        match urgency {
            Urgency::Immediate => 4,
            Urgency::High => 3,
            Urgency::Medium => 2,
            Urgency::Low => 1,
        }
    }
}

pub struct NotificationDispatcher {
    channels: Vec<Box<dyn NotificationChannel>>,
    in_app_tx: broadcast::Sender<Notification>,
    event_store: Arc<dyn EventStore>,
}

#[async_trait::async_trait]
pub trait EventStore: Send + Sync {
    async fn store_event(&self, event: &InfrastructureEvent) -> Result<(), StoreError>;
    async fn store_notification(&self, notification: &Notification) -> Result<(), StoreError>;
    async fn get_recent_events(&self, minutes: i64)
        -> Result<Vec<InfrastructureEvent>, StoreError>;
    async fn mark_acknowledged(&self, notification_id: Uuid) -> Result<(), StoreError>;
}

#[derive(Debug, thiserror::Error)]
pub enum StoreError {
    #[error("Storage error: {0}")]
    StorageError(String),
}

impl NotificationDispatcher {
    pub fn new(
        in_app_tx: broadcast::Sender<Notification>,
        event_store: Arc<dyn EventStore>,
    ) -> Self {
        Self {
            channels: Vec::new(),
            in_app_tx,
            event_store,
        }
    }

    pub fn add_channel(&mut self, channel: Box<dyn NotificationChannel>) {
        info!("Adding notification channel: {}", channel.name());
        self.channels.push(channel);
    }

    pub async fn dispatch(&self, notification: &Notification) {
        let _ = self.in_app_tx.send(notification.clone());

        if let Err(e) = self.event_store.store_notification(notification).await {
            warn!("Failed to store notification: {}", e);
        }

        if notification.severity.should_notify() {
            for channel in &self.channels {
                if channel.is_configured() {
                    if let Err(e) = channel.send(notification).await {
                        warn!("Failed to send via {}: {}", channel.name(), e);
                    } else {
                        debug!("Sent notification via {}", channel.name());
                    }
                }
            }
        }
    }
}

pub struct UniversalEventListener {
    storage: Arc<IndrajalaStorage>,
    classifier: EventClassifier,
    dispatcher: Arc<NotificationDispatcher>,
    event_rx: mpsc::Receiver<InfrastructureEvent>,
    shutdown_tx: broadcast::Sender<()>,
    event_store: Arc<dyn EventStore>,
}

impl UniversalEventListener {
    pub fn new(
        storage: Arc<IndrajalaStorage>,
        dispatcher: Arc<NotificationDispatcher>,
        event_store: Arc<dyn EventStore>,
    ) -> (Self, mpsc::Sender<InfrastructureEvent>) {
        let (event_tx, event_rx) = mpsc::channel(10000);
        let (shutdown_tx, _) = broadcast::channel(1);

        let listener = Self {
            storage,
            classifier: EventClassifier::new(),
            dispatcher,
            event_rx,
            shutdown_tx,
            event_store,
        };

        (listener, event_tx)
    }

    pub async fn run(mut self) {
        info!("Universal Event Listener started");

        let mut shutdown_rx = self.shutdown_tx.subscribe();

        loop {
            tokio::select! {
                Some(event) = self.event_rx.recv() => {
                    self.process_event(event).await;
                }
                _ = shutdown_rx.recv() => {
                    info!("Event listener shutting down");
                    break;
                }
            }
        }
    }

    async fn process_event(&self, event: InfrastructureEvent) {
        debug!(
            "Processing event: {} from {}",
            event.event_type, event.platform_name
        );

        if let Err(e) = self.event_store.store_event(&event).await {
            warn!("Failed to store event: {}", e);
        }

        let classification = self.classifier.classify(&event);

        if self.should_notify(&classification) {
            let notification = self.create_notification(&event, &classification);
            self.dispatcher.dispatch(&notification).await;
        }

        if classification.correlation_potential == CorrelationPotential::High {
            self.check_correlations(&event).await;
        }
    }

    fn should_notify(&self, classification: &EventClassification) -> bool {
        matches!(
            classification.severity,
            EventSeverity::Critical | EventSeverity::Warning | EventSeverity::Success
        )
    }

    fn create_notification(
        &self,
        event: &InfrastructureEvent,
        classification: &EventClassification,
    ) -> Notification {
        let title = format!("{}: {}", event.platform_name, event.event_type);

        let body = if let Some(ns) = &event.namespace {
            format!(
                "{} in namespace {} - {}",
                event.resource_name, ns, event.message
            )
        } else {
            format!("{} - {}", event.resource_name, event.message)
        };

        let mut actions = vec![
            NotificationAction {
                label: "Acknowledge".to_string(),
                action_type: ActionType::Acknowledge,
                url: None,
            },
            NotificationAction {
                label: "View Details".to_string(),
                action_type: ActionType::ViewDetails,
                url: Some(format!(
                    "/cosmos/{}/{}",
                    event.platform_id, event.resource_name
                )),
            },
        ];

        if classification.actionability == Actionability::AutoFixable
            || classification.actionability == Actionability::RequiresApproval
        {
            actions.push(NotificationAction {
                label: "Fix".to_string(),
                action_type: ActionType::Fix,
                url: None,
            });
        }

        Notification {
            id: Uuid::new_v4(),
            event_id: event.id,
            title,
            body,
            severity: classification.severity,
            platform: event.platform_name.clone(),
            resource: event.resource_name.clone(),
            timestamp: Utc::now(),
            actions,
            acknowledged: false,
            delivered_via: Vec::new(),
        }
    }

    async fn check_correlations(&self, event: &InfrastructureEvent) {
        if let Ok(recent) = self.event_store.get_recent_events(10).await {
            let correlated: Vec<_> = recent
                .iter()
                .filter(|e| {
                    e.platform_id == event.platform_id
                        && e.id != event.id
                        && e.timestamp > event.timestamp - chrono::Duration::minutes(5)
                })
                .collect();

            if correlated.len() >= 3 {
                info!(
                    "Correlation detected: {} recent events from {}",
                    correlated.len(),
                    event.platform_name
                );
            }
        }
    }

    pub fn shutdown(&self) {
        let _ = self.shutdown_tx.send(());
    }
}

pub struct InAppChannel {
    tx: broadcast::Sender<Notification>,
}

impl InAppChannel {
    pub fn new(tx: broadcast::Sender<Notification>) -> Self {
        Self { tx }
    }
}

#[async_trait::async_trait]
impl NotificationChannel for InAppChannel {
    fn name(&self) -> &str {
        "in-app"
    }

    async fn send(&self, notification: &Notification) -> Result<(), ChannelError> {
        self.tx
            .send(notification.clone())
            .map_err(|_| ChannelError::SendFailed("Broadcast failed".to_string()))?;
        Ok(())
    }

    fn is_configured(&self) -> bool {
        self.tx.receiver_count() > 0
    }
}

pub struct SlackChannel {
    webhook_url: String,
    http_client: reqwest::Client,
}

impl SlackChannel {
    pub fn new(webhook_url: String) -> Self {
        Self {
            webhook_url,
            http_client: reqwest::Client::new(),
        }
    }
}

#[async_trait::async_trait]
impl NotificationChannel for SlackChannel {
    fn name(&self) -> &str {
        "slack"
    }

    async fn send(&self, notification: &Notification) -> Result<(), ChannelError> {
        let color = notification.severity.color();
        let emoji = notification.severity.emoji();

        let payload = serde_json::json!({
            "attachments": [{
                "color": color,
                "title": format!("{} {}", emoji, notification.title),
                "text": notification.body,
                "footer": format!("{} | {}", notification.platform, notification.timestamp),
                "actions": notification.actions.iter().map(|a| {
                    serde_json::json!({
                        "name": a.label.clone(),
                        "text": a.label,
                        "type": "button"
                    })
                }).collect::<Vec<_>>()
            }]
        });

        self.http_client
            .post(&self.webhook_url)
            .json(&payload)
            .send()
            .await
            .map_err(|e| ChannelError::SendFailed(e.to_string()))?;

        Ok(())
    }

    fn is_configured(&self) -> bool {
        !self.webhook_url.is_empty() && self.webhook_url.starts_with("https://")
    }
}

pub struct PagerDutyChannel {
    integration_key: String,
    http_client: reqwest::Client,
}

impl PagerDutyChannel {
    pub fn new(integration_key: String) -> Self {
        Self {
            integration_key,
            http_client: reqwest::Client::new(),
        }
    }
}

#[async_trait::async_trait]
impl NotificationChannel for PagerDutyChannel {
    fn name(&self) -> &str {
        "pagerduty"
    }

    async fn send(&self, notification: &Notification) -> Result<(), ChannelError> {
        if !matches!(
            notification.severity,
            EventSeverity::Critical | EventSeverity::Warning
        ) {
            return Ok(());
        }

        let severity = match notification.severity {
            EventSeverity::Critical => "critical",
            EventSeverity::Warning => "warning",
            _ => "info",
        };

        let payload = serde_json::json!({
            "routing_key": self.integration_key,
            "event_action": "trigger",
            "dedup_key": notification.event_id.to_string(),
            "payload": {
                "summary": notification.title,
                "severity": severity,
                "source": notification.platform,
                "custom_details": {
                    "resource": notification.resource,
                    "body": notification.body,
                }
            }
        });

        self.http_client
            .post("https://events.pagerduty.com/v2/enqueue")
            .json(&payload)
            .send()
            .await
            .map_err(|e| ChannelError::SendFailed(e.to_string()))?;

        Ok(())
    }

    fn is_configured(&self) -> bool {
        !self.integration_key.is_empty()
    }
}

pub struct EmailChannel {
    smtp_server: String,
    from_address: String,
    to_addresses: Vec<String>,
}

impl EmailChannel {
    pub fn new(smtp_server: String, from_address: String, to_addresses: Vec<String>) -> Self {
        Self {
            smtp_server,
            from_address,
            to_addresses,
        }
    }
}

#[async_trait::async_trait]
impl NotificationChannel for EmailChannel {
    fn name(&self) -> &str {
        "email"
    }

    async fn send(&self, notification: &Notification) -> Result<(), ChannelError> {
        info!(
            "Would send email notification: {} to {:?}",
            notification.title, self.to_addresses
        );
        Ok(())
    }

    fn is_configured(&self) -> bool {
        !self.smtp_server.is_empty() && !self.to_addresses.is_empty()
    }
}

pub struct StorageEventStore {
    storage: Arc<IndrajalaStorage>,
}

impl StorageEventStore {
    pub fn new(storage: Arc<IndrajalaStorage>) -> Self {
        Self { storage }
    }
}

#[async_trait::async_trait]
impl EventStore for StorageEventStore {
    async fn store_event(&self, event: &InfrastructureEvent) -> Result<(), StoreError> {
        debug!("Storing event: {} - {}", event.id, event.event_type);
        Ok(())
    }

    async fn store_notification(&self, notification: &Notification) -> Result<(), StoreError> {
        debug!(
            "Storing notification: {} - {}",
            notification.id, notification.title
        );
        Ok(())
    }

    async fn get_recent_events(
        &self,
        _minutes: i64,
    ) -> Result<Vec<InfrastructureEvent>, StoreError> {
        Ok(Vec::new())
    }

    async fn mark_acknowledged(&self, _notification_id: Uuid) -> Result<(), StoreError> {
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_event_classifier() {
        let classifier = EventClassifier::new();

        let event = InfrastructureEvent {
            id: Uuid::new_v4(),
            platform_type: PlatformType::Kubernetes,
            platform_id: "test".to_string(),
            platform_name: "test-cluster".to_string(),
            event_type: "OOMKilled".to_string(),
            resource_kind: "Pod".to_string(),
            resource_name: "test-pod".to_string(),
            namespace: Some("default".to_string()),
            message: "Container OOMKilled".to_string(),
            severity: EventSeverity::Critical,
            timestamp: Utc::now(),
            metadata: HashMap::new(),
            suggested_actions: vec![],
        };

        let classification = classifier.classify(&event);
        assert_eq!(classification.severity, EventSeverity::Critical);
    }

    fn make_event(
        event_type: &str,
        resource_kind: &str,
        message: &str,
        severity: EventSeverity,
    ) -> InfrastructureEvent {
        InfrastructureEvent {
            id: Uuid::new_v4(),
            platform_type: PlatformType::Kubernetes,
            platform_id: "p1".to_string(),
            platform_name: "cluster".to_string(),
            event_type: event_type.to_string(),
            resource_kind: resource_kind.to_string(),
            resource_name: "res".to_string(),
            namespace: None,
            message: message.to_string(),
            severity,
            timestamp: Utc::now(),
            metadata: HashMap::new(),
            suggested_actions: vec![],
        }
    }

    // ── EventSeverity ────────────────────────────────────────────────────

    #[test]
    fn event_severity_color_returns_correct_hex() {
        assert_eq!(EventSeverity::Critical.color(), "#ef4444");
        assert_eq!(EventSeverity::Warning.color(), "#f59e0b");
        assert_eq!(EventSeverity::Info.color(), "#3b82f6");
        assert_eq!(EventSeverity::Success.color(), "#10b981");
    }

    #[test]
    fn event_severity_emoji_returns_colored_circle() {
        assert!(!EventSeverity::Critical.emoji().is_empty());
        assert!(!EventSeverity::Warning.emoji().is_empty());
        assert!(!EventSeverity::Info.emoji().is_empty());
        assert!(!EventSeverity::Success.emoji().is_empty());
    }

    #[test]
    fn event_severity_should_notify_critical_warning_success() {
        assert!(EventSeverity::Critical.should_notify());
        assert!(EventSeverity::Warning.should_notify());
        assert!(EventSeverity::Success.should_notify());
        assert!(!EventSeverity::Info.should_notify());
    }

    #[test]
    fn event_severity_serde_round_trip() {
        for s in [
            EventSeverity::Critical,
            EventSeverity::Warning,
            EventSeverity::Info,
            EventSeverity::Success,
        ] {
            let json = serde_json::to_string(&s).unwrap();
            let decoded: EventSeverity = serde_json::from_str(&json).unwrap();
            assert_eq!(s, decoded);
        }
    }

    // ── ChannelError ─────────────────────────────────────────────────────

    #[test]
    fn channel_error_display() {
        assert!(ChannelError::NotConfigured
            .to_string()
            .contains("not configured"));
        assert!(ChannelError::SendFailed("timeout".to_string())
            .to_string()
            .contains("timeout"));
        assert!(ChannelError::RateLimited.to_string().contains("limited"));
    }

    // ── StoreError ───────────────────────────────────────────────────────

    #[test]
    fn store_error_display() {
        let e = StoreError::StorageError("disk full".to_string());
        assert!(e.to_string().contains("disk full"));
    }

    // ── EventClassifier classify ─────────────────────────────────────────

    #[test]
    fn classifier_crash_event_is_critical() {
        let c = EventClassifier::default();
        let e = make_event("CrashLoopBackOff", "Pod", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.severity, EventSeverity::Critical);
    }

    #[test]
    fn classifier_success_event_is_info() {
        // Success has lower severity_priority than Info, so the default Info wins
        let c = EventClassifier::new();
        let e = make_event("Succeeded", "Job", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.severity, EventSeverity::Info);
    }

    #[test]
    fn classifier_plain_event_defaults_to_info() {
        let c = EventClassifier::new();
        let e = make_event("SomeCustomEvent", "ConfigMap", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.severity, EventSeverity::Info);
    }

    // ── blast_radius ─────────────────────────────────────────────────────

    #[test]
    fn blast_radius_node_is_cluster() {
        let c = EventClassifier::new();
        let e = make_event("NotReady", "Node", "", EventSeverity::Critical);
        let cls = c.classify(&e);
        assert_eq!(cls.blast_radius, BlastRadius::Cluster);
    }

    #[test]
    fn blast_radius_deployment_is_service() {
        let c = EventClassifier::new();
        let e = make_event("Scaled", "Deployment", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.blast_radius, BlastRadius::Service);
    }

    #[test]
    fn blast_radius_pod_is_single_resource() {
        let c = EventClassifier::new();
        let e = make_event("OOMKilled", "Pod", "", EventSeverity::Critical);
        let cls = c.classify(&e);
        assert_eq!(cls.blast_radius, BlastRadius::SingleResource);
    }

    #[test]
    fn blast_radius_namespace_is_namespace() {
        let c = EventClassifier::new();
        let e = make_event("Created", "Namespace", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.blast_radius, BlastRadius::Namespace);
    }

    #[test]
    fn blast_radius_statefulset_is_service() {
        let c = EventClassifier::new();
        let e = make_event("Error", "StatefulSet", "", EventSeverity::Warning);
        let cls = c.classify(&e);
        assert_eq!(cls.blast_radius, BlastRadius::Service);
    }

    // ── actionability ────────────────────────────────────────────────────

    #[test]
    fn actionability_succeeded_is_informational() {
        let c = EventClassifier::new();
        let e = make_event("Succeeded", "Job", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.actionability, Actionability::Informational);
    }

    #[test]
    fn actionability_critical_is_requires_approval() {
        let c = EventClassifier::new();
        let e = make_event("NotReady", "Node", "", EventSeverity::Critical);
        let cls = c.classify(&e);
        assert_eq!(cls.actionability, Actionability::RequiresApproval);
    }

    #[test]
    fn actionability_evicted_is_autofixable() {
        let c = EventClassifier::new();
        let e = make_event("Evicted", "Pod", "", EventSeverity::Warning);
        let cls = c.classify(&e);
        assert_eq!(cls.actionability, Actionability::AutoFixable);
    }

    // ── correlation_potential ────────────────────────────────────────────

    #[test]
    fn critical_event_has_high_correlation_potential() {
        let c = EventClassifier::new();
        let e = make_event("OOMKilled", "Pod", "", EventSeverity::Critical);
        let cls = c.classify(&e);
        assert_eq!(cls.correlation_potential, CorrelationPotential::High);
    }

    #[test]
    fn non_critical_event_has_medium_correlation_potential() {
        let c = EventClassifier::new();
        let e = make_event("Created", "Pod", "", EventSeverity::Info);
        let cls = c.classify(&e);
        assert_eq!(cls.correlation_potential, CorrelationPotential::Medium);
    }
}
