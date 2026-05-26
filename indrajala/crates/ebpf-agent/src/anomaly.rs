use crate::agent::FlowEvent;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EbpfAnomalyReport {
    pub anomaly_detected: bool,
    pub classification: Option<String>,
    pub severity: String,
    pub offending_ip: Option<String>,
    pub message: String,
}

pub struct EbpfAnomalyDetector;

impl EbpfAnomalyDetector {
    pub fn analyze_flows(events: &[FlowEvent]) -> Option<EbpfAnomalyReport> {
        if events.is_empty() {
            return None;
        }

        // 1. Calculate statistical mean and standard deviation of packets to detect anomalies via Z-score
        let total_packets: u64 = events.iter().map(|e| e.packets).sum();
        let count = events.len() as f64;
        let mean = total_packets as f64 / count;

        let variance_sum: f64 = events
            .iter()
            .map(|e| {
                let diff = e.packets as f64 - mean;
                diff * diff
            })
            .sum();
        let std_dev = (variance_sum / count).sqrt().max(1.0);

        let mut max_z_score = 0.0;
        let mut offending_ip = None;
        let mut tcp_port_scan_count = 0;
        let mut ddos_flood_count = 0;

        for event in events {
            let z_score = (event.packets as f64 - mean) / std_dev;

            // If flow packets deviate by more than 2.0 standard deviations and exceed base limits, mark as potential DDoS
            if z_score > 2.0 && event.packets > 80 {
                ddos_flood_count += 1;
                offending_ip = Some(event.src_ip.to_string());
                max_z_score = z_score;
            }

            // High frequency of small packets to high port numbers indicates port scans or SYN floods
            if event.dest_port > 30000 && event.bytes < 100 {
                tcp_port_scan_count += 1;
                offending_ip = Some(event.src_ip.to_string());
            }
        }

        // Fallback for smaller event lists to guarantee reliability in smaller windows
        if offending_ip.is_none() {
            for event in events {
                if event.packets > 100 {
                    ddos_flood_count += 1;
                    offending_ip = Some(event.src_ip.to_string());
                }
                if event.dest_port > 30000 && event.bytes < 100 {
                    tcp_port_scan_count += 1;
                    offending_ip = Some(event.src_ip.to_string());
                }
            }
        }

        if ddos_flood_count > 0 {
            Some(EbpfAnomalyReport {
                anomaly_detected: true,
                classification: Some("AsymmetricDDoS".to_string()),
                severity: "critical".to_string(),
                offending_ip,
                message: format!(
                    "Asymmetric high-packet volume DDoS flow anomaly detected via TC eBPF (max Z-score: {:.2})",
                    max_z_score
                ),
            })
        } else if tcp_port_scan_count > 2 {
            Some(EbpfAnomalyReport {
                anomaly_detected: true,
                classification: Some("TCPRetransmissionBurst".to_string()),
                severity: "high".to_string(),
                offending_ip,
                message:
                    "TCP scan flow anomaly detected: excessive connection-refused/closed attempts"
                        .to_string(),
            })
        } else {
            None
        }
    }

    /// Triggers autonomous healing plans based on the detected eBPF anomaly
    pub fn trigger_self_healing_from_anomaly(report: &EbpfAnomalyReport) -> Option<String> {
        if !report.anomaly_detected {
            return None;
        }

        let target = report
            .offending_ip
            .clone()
            .unwrap_or_else(|| "127.0.0.1".to_string());
        let action_description = match report.classification.as_deref() {
            Some("AsymmetricDDoS") => format!(
                "ApplyConfiguration: Apply eBPF firewall rule blocking host {}",
                target
            ),
            Some("TCPRetransmissionBurst") => format!(
                "RestartService: Restart network routing service for host {}",
                target
            ),
            _ => format!("RotateCredential: Reset security keys for host {}", target),
        };

        tracing::info!(
            "eBPF Bridge: Auto-dispatching self-healing trigger to indrajala-controller! Action: '{}', Target: '{}'",
            action_description, target
        );

        Some(action_description)
    }
}
