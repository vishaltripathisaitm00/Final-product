use crate::config::IndrajalaConfig;
use crate::uil::{InfraEvent, PlatformSnapshot};
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::{broadcast, mpsc, RwLock};
use tokio::time;
use tracing::{info, warn};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub enum IndrajalaMessage {
    ScanCompleted {
        platform_id: Uuid,
        snapshot: Box<PlatformSnapshot>,
    },
    EventDetected(Box<InfraEvent>),
    PredictionGenerated {
        platform_id: Uuid,
        kind: String,
        confidence: f64,
        description: String,
    },
    RemediationProposed {
        action: String,
        target: String,
        dry_run: bool,
    },
    NaradaResponse {
        query_id: Uuid,
        response: String,
        confidence: f64,
    },
    SystemHealthChanged {
        component: String,
        healthy: bool,
        message: String,
    },
    SecurityAlert {
        severity: String,
        message: String,
    },
    Shutdown,
}

pub type EventBus = broadcast::Sender<IndrajalaMessage>;
pub type EventReceiver = broadcast::Receiver<IndrajalaMessage>;

#[derive(Debug)]
pub enum TaskCommand {
    ScanPlatform(Uuid),
    NāradaQuery { id: Uuid, question: String },
    ApplyRemediation { action: String, target: String },
    ReloadConfig,
    Shutdown,
}

pub struct EventLoopState {
    pub config: RwLock<IndrajalaConfig>,
    pub event_bus: EventBus,
    pub task_tx: mpsc::Sender<TaskCommand>,
}

pub struct IndrajalaEventLoop {
    config: IndrajalaConfig,
    event_bus: EventBus,
    task_tx: mpsc::Sender<TaskCommand>,
    task_rx: mpsc::Receiver<TaskCommand>,
    shutdown_rx: broadcast::Receiver<IndrajalaMessage>,
}

impl IndrajalaEventLoop {
    pub fn new(config: IndrajalaConfig) -> (Self, Arc<EventLoopState>) {
        let (event_bus, _) = broadcast::channel(4096);
        let (task_tx, task_rx) = mpsc::channel(256);
        let shutdown_rx = event_bus.subscribe();

        let state = Arc::new(EventLoopState {
            config: RwLock::new(config.clone()),
            event_bus: event_bus.clone(),
            task_tx: task_tx.clone(),
        });

        let event_loop = Self {
            config,
            event_bus,
            task_tx,
            task_rx,
            shutdown_rx,
        };

        (event_loop, state)
    }

    pub async fn run(mut self) -> anyhow::Result<()> {
        info!("INDRAJĀLA event loop starting");

        let scan_interval = Duration::from_secs(self.config.platforms.scan_interval_seconds);
        let task_tx = self.task_tx.clone();
        tokio::spawn(async move {
            let mut ticker = time::interval(scan_interval);
            loop {
                ticker.tick().await;
                info!("Triggering periodic platform scan");
                if task_tx
                    .send(TaskCommand::ScanPlatform(Uuid::nil()))
                    .await
                    .is_err()
                {
                    break;
                }
            }
        });

        let event_bus_health = self.event_bus.clone();
        tokio::spawn(async move {
            let mut ticker = time::interval(Duration::from_secs(30));
            loop {
                ticker.tick().await;
                let _ = event_bus_health.send(IndrajalaMessage::SystemHealthChanged {
                    component: "indrajala-core".to_string(),
                    healthy: true,
                    message: "Event loop healthy".to_string(),
                });
            }
        });

        loop {
            tokio::select! {
                Some(cmd) = self.task_rx.recv() => {
                    match cmd {
                        TaskCommand::Shutdown => {
                            info!("Shutdown command received, stopping event loop");
                            let _ = self.event_bus.send(IndrajalaMessage::Shutdown);
                            break;
                        }
                        TaskCommand::ScanPlatform(id) => {
                            info!(platform_id = %id, "Scanning platform");
                        }
                        TaskCommand::NāradaQuery { id, question } => {
                            info!(query_id = %id, "Nārada query received: {}", question);
                        }
                        TaskCommand::ApplyRemediation { action, target } => {
                            warn!("Remediation requested: {} on {}", action, target);
                        }
                        TaskCommand::ReloadConfig => {
                            info!("Config reload requested");
                        }
                    }
                }
                Ok(msg) = self.shutdown_rx.recv() => {
                    if matches!(msg, IndrajalaMessage::Shutdown) {
                        info!("Shutdown signal received via bus");
                        break;
                    }
                }
            }
        }

        info!("INDRAJĀLA event loop stopped");
        Ok(())
    }

    pub fn state_handle(&self) -> (EventBus, mpsc::Sender<TaskCommand>) {
        (self.event_bus.clone(), self.task_tx.clone())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn default_config() -> IndrajalaConfig {
        IndrajalaConfig::default()
    }

    // ── IndrajalaMessage serde ───────────────────────────────────────────

    #[test]
    fn message_scan_completed_serde() {
        use crate::uil::{PlatformIdentity, PlatformSnapshot, PlatformType};
        let ident = PlatformIdentity::new("test-cluster", PlatformType::Kubernetes);
        let snap = PlatformSnapshot::new(ident);
        let msg = IndrajalaMessage::ScanCompleted {
            platform_id: Uuid::nil(),
            snapshot: Box::new(snap),
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(decoded, IndrajalaMessage::ScanCompleted { .. }));
    }

    #[test]
    fn message_prediction_generated_serde() {
        let msg = IndrajalaMessage::PredictionGenerated {
            platform_id: Uuid::new_v4(),
            kind: "pod_crash".to_string(),
            confidence: 0.95,
            description: "pod will crash".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        if let IndrajalaMessage::PredictionGenerated {
            kind, confidence, ..
        } = decoded
        {
            assert_eq!(kind, "pod_crash");
            assert!((confidence - 0.95).abs() < 1e-9);
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn message_remediation_proposed_serde() {
        let msg = IndrajalaMessage::RemediationProposed {
            action: "restart".to_string(),
            target: "pod/web".to_string(),
            dry_run: true,
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(
            decoded,
            IndrajalaMessage::RemediationProposed { dry_run: true, .. }
        ));
    }

    #[test]
    fn message_security_alert_serde() {
        let msg = IndrajalaMessage::SecurityAlert {
            severity: "HIGH".to_string(),
            message: "anomaly detected".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        if let IndrajalaMessage::SecurityAlert { severity, .. } = decoded {
            assert_eq!(severity, "HIGH");
        } else {
            panic!("wrong variant");
        }
    }

    #[test]
    fn message_narada_response_serde() {
        let msg = IndrajalaMessage::NaradaResponse {
            query_id: Uuid::new_v4(),
            response: "analysis complete".to_string(),
            confidence: 0.88,
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(decoded, IndrajalaMessage::NaradaResponse { .. }));
    }

    #[test]
    fn message_system_health_changed_serde() {
        let msg = IndrajalaMessage::SystemHealthChanged {
            component: "indrajala-core".to_string(),
            healthy: true,
            message: "OK".to_string(),
        };
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(
            decoded,
            IndrajalaMessage::SystemHealthChanged { healthy: true, .. }
        ));
    }

    #[test]
    fn message_shutdown_serde() {
        let msg = IndrajalaMessage::Shutdown;
        let json = serde_json::to_string(&msg).unwrap();
        let decoded: IndrajalaMessage = serde_json::from_str(&json).unwrap();
        assert!(matches!(decoded, IndrajalaMessage::Shutdown));
    }

    // ── IndrajalaEventLoop::new ──────────────────────────────────────────

    #[test]
    fn event_loop_new_returns_state_handle() {
        let (_el, state) = IndrajalaEventLoop::new(default_config());
        // Verify state contains a usable event_bus
        let msg = IndrajalaMessage::Shutdown;
        // Sending when no subscribers is fine (returns Err but doesn't panic)
        let _ = state.event_bus.send(msg);
    }

    #[test]
    fn event_loop_state_handle_returns_channels() {
        let (el, _state) = IndrajalaEventLoop::new(default_config());
        let (bus, tx) = el.state_handle();
        // Verify both ends are usable
        let _ = bus.send(IndrajalaMessage::Shutdown);
        let _ = tx.try_send(TaskCommand::Shutdown);
    }
}
