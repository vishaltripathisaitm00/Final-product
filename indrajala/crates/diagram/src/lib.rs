use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum DiagramKind {
    Hld,
    Lld,
    Runbook,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagramNode {
    pub id: String,
    pub label: String,
    pub icon: String,
    pub layer: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagramEdge {
    pub from: String,
    pub to: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ArchitectureDiagram {
    pub id: Uuid,
    pub title: String,
    pub kind: DiagramKind,
    pub nodes: Vec<DiagramNode>,
    pub edges: Vec<DiagramEdge>,
}

impl ArchitectureDiagram {
    pub fn new(title: impl Into<String>, kind: DiagramKind) -> Self {
        Self {
            id: Uuid::new_v4(),
            title: title.into(),
            kind,
            nodes: Vec::new(),
            edges: Vec::new(),
        }
    }

    pub fn add_node(
        &mut self,
        id: impl Into<String>,
        label: impl Into<String>,
        icon: impl Into<String>,
        layer: impl Into<String>,
    ) {
        self.nodes.push(DiagramNode {
            id: sanitize_id(&id.into()),
            label: label.into(),
            icon: icon.into(),
            layer: layer.into(),
        });
    }

    pub fn add_edge(
        &mut self,
        from: impl Into<String>,
        to: impl Into<String>,
        label: impl Into<String>,
    ) {
        self.edges.push(DiagramEdge {
            from: sanitize_id(&from.into()),
            to: sanitize_id(&to.into()),
            label: label.into(),
        });
    }

    pub fn to_mermaid(&self) -> String {
        let mut out = String::from("flowchart LR\n");
        let mut layers: BTreeMap<&str, Vec<&DiagramNode>> = BTreeMap::new();
        for node in &self.nodes {
            layers.entry(&node.layer).or_default().push(node);
        }
        for (layer, nodes) in layers {
            out.push_str(&format!(
                "  subgraph {}[\"{}\"]\n",
                sanitize_id(layer),
                escape(layer)
            ));
            for node in nodes {
                out.push_str(&format!(
                    "    {}[\"{} {}\"]\n",
                    node.id,
                    escape(&node.icon),
                    escape(&node.label)
                ));
            }
            out.push_str("  end\n");
        }
        let mut seen = BTreeSet::new();
        for edge in &self.edges {
            let key = (&edge.from, &edge.to, &edge.label);
            if seen.insert(key) {
                out.push_str(&format!(
                    "  {} -->|\"{}\"| {}\n",
                    edge.from,
                    escape(&edge.label),
                    edge.to
                ));
            }
        }
        out
    }

    pub fn component_table(&self) -> Vec<Vec<String>> {
        self.nodes
            .iter()
            .map(|node| {
                vec![
                    node.id.clone(),
                    node.label.clone(),
                    node.layer.clone(),
                    node.icon.clone(),
                ]
            })
            .collect()
    }
}

pub fn icon_catalog() -> Vec<&'static str> {
    vec![
        "cluster",
        "node",
        "pod",
        "service",
        "ingress",
        "database",
        "cache",
        "queue",
        "topic",
        "bucket",
        "volume",
        "secret",
        "certificate",
        "firewall",
        "gateway",
        "load-balancer",
        "lambda",
        "vm",
        "container",
        "registry",
        "git",
        "pipeline",
        "runner",
        "artifact",
        "monitor",
        "log",
        "trace",
        "metric",
        "alert",
        "user",
        "team",
        "role",
        "policy",
        "audit",
        "vault",
        "key",
        "backup",
        "restore",
        "snapshot",
        "dns",
        "cdn",
        "vpn",
        "router",
        "switch",
        "waf",
        "ids",
        "siem",
        "endpoint",
        "browser",
        "mobile",
        "desktop",
        "api",
        "graphql",
        "grpc",
        "webhook",
        "scheduler",
        "cron",
        "worker",
        "agent",
        "edge",
        "iot",
        "mqtt",
        "coap",
        "modbus",
        "opcua",
        "camera",
        "sensor",
        "gpu",
        "model",
        "embedding",
        "vector-db",
        "warehouse",
        "lake",
        "stream",
        "batch",
        "transform",
        "report",
        "dashboard",
        "notebook",
        "payment",
        "ledger",
        "tenant",
        "namespace",
        "project",
        "folder",
        "document",
        "diagram",
        "runbook",
        "change",
        "approval",
        "rollback",
        "health",
        "cost",
        "budget",
        "tag",
        "region",
        "zone",
        "datacenter",
        "rack",
        "host",
        "disk",
        "memory",
        "cpu",
    ]
}

pub fn from_platforms(
    title: impl Into<String>,
    platforms: impl IntoIterator<Item = (String, String, String)>,
) -> ArchitectureDiagram {
    let mut diagram = ArchitectureDiagram::new(title, DiagramKind::Hld);
    diagram.add_node("aether", "AETHER Console", "dashboard", "control");
    diagram.add_node("narada", "NĀRADA Oracle", "model", "intelligence");
    diagram.add_edge("aether", "narada", "asks");
    for (id, name, kind) in platforms {
        diagram.add_node(&id, name, kind.clone(), "platforms");
        diagram.add_edge("narada", id, "observes");
    }
    diagram
}

fn sanitize_id(input: &str) -> String {
    let mut out = input
        .chars()
        .map(|ch| if ch.is_ascii_alphanumeric() { ch } else { '_' })
        .collect::<String>();
    if out.is_empty() || out.chars().next().is_some_and(|ch| ch.is_ascii_digit()) {
        out.insert(0, 'n');
    }
    out
}

fn escape(input: &str) -> String {
    input.replace('"', "'")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn emits_mermaid_with_layers() {
        let diagram = from_platforms(
            "prod",
            [(
                "k8s".to_string(),
                "Kubernetes".to_string(),
                "cluster".to_string(),
            )],
        );
        let mermaid = diagram.to_mermaid();
        assert!(mermaid.contains("flowchart LR"));
        assert!(mermaid.contains("Kubernetes"));
        assert!(icon_catalog().len() >= 100);
    }
}
