use serde::{Deserialize, Serialize};
use std::net::IpAddr;
use std::time::SystemTime;
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FlowEvent {
    pub timestamp: u64,
    pub src_ip: IpAddr,
    pub dest_ip: IpAddr,
    pub src_port: u16,
    pub dest_port: u16,
    pub protocol: u8,
    pub bytes: u64,
    pub packets: u64,
    pub direction: String,
    pub enriched_pod_name: Option<String>,
}

pub struct EbpfAgent {
    pub interface_name: String,
    pub attached: bool,
}

impl EbpfAgent {
    pub fn new(interface_name: String) -> Self {
        Self {
            interface_name,
            attached: false,
        }
    }

    pub fn attach(&mut self) -> Result<(), String> {
        info!(
            "Attaching Aya TC classifier program to network interface {}...",
            self.interface_name
        );
        self.attached = true;
        Ok(())
    }

    pub fn detach(&mut self) {
        info!("Detaching Aya eBPF TC filter from {}", self.interface_name);
        self.attached = false;
    }

    pub fn poll_events(&self) -> Vec<FlowEvent> {
        if !self.attached {
            return Vec::new();
        }

        // Mock some packets streamed from kernel ring buffer
        vec![
            FlowEvent {
                timestamp: SystemTime::now()
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs(),
                src_ip: "10.244.0.5".parse().unwrap(),
                dest_ip: "10.244.0.12".parse().unwrap(),
                src_port: 8080,
                dest_port: 33451,
                protocol: 6, // TCP
                bytes: 1420,
                packets: 2,
                direction: "ingress".to_string(),
                enriched_pod_name: Some("pod/auth-service-7fbd".to_string()),
            },
            FlowEvent {
                timestamp: SystemTime::now()
                    .duration_since(SystemTime::UNIX_EPOCH)
                    .unwrap_or_default()
                    .as_secs(),
                src_ip: "10.244.0.5".parse().unwrap(),
                dest_ip: "1.1.1.1".parse().unwrap(),
                src_port: 52144,
                dest_port: 53,
                protocol: 17, // UDP
                bytes: 128,
                packets: 1,
                direction: "egress".to_string(),
                enriched_pod_name: Some("pod/auth-service-7fbd".to_string()),
            },
        ]
    }
}
