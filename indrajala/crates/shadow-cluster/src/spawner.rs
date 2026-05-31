use serde::{Deserialize, Serialize};
use tracing::info;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TopologySnapshot {
    pub nodes: Vec<String>,
    pub namespaces: Vec<String>,
    pub deployments: Vec<String>,
    pub services: Vec<String>,
    pub network_policies: Vec<String>,
}

pub struct ShadowCluster {
    pub topology: TopologySnapshot,
    pub api_server_url: String,
    pub is_healthy: bool,
}

impl ShadowCluster {
    pub async fn apply_fix(&mut self, patch_summary: &str) -> Result<bool, String> {
        info!(
            "Applying mock fix payload on shadow cluster: {}",
            patch_summary
        );
        tokio::time::sleep(tokio::time::Duration::from_millis(150)).await;

        // Simulates dry-run checking constraints
        if patch_summary.contains("crash") || patch_summary.contains("fail") {
            self.is_healthy = false;
            Err("Shadow dry-run validation failed: probe timed out on mock replica".to_string())
        } else {
            self.is_healthy = true;
            Ok(true)
        }
    }
}

pub async fn spawn_shadow_cluster(
    production_topology: &TopologySnapshot,
) -> Result<ShadowCluster, String> {
    info!(
        "Spawning lightweight in-process shadow cluster with {} nodes...",
        production_topology.nodes.len()
    );

    // Spin up concurrent tokio tasks simulating API Server, Kubelet, Scheduler, Controller Manager
    let api_server_handle = tokio::spawn(async {
        info!("Shadow API Server listening on port 6443 (in-memory)...");
        tokio::time::sleep(tokio::time::Duration::from_millis(50)).await;
    });

    let scheduler_handle = tokio::spawn(async {
        info!("Shadow Scheduler initialized...");
        tokio::time::sleep(tokio::time::Duration::from_millis(50)).await;
    });

    let controller_handle = tokio::spawn(async {
        info!("Shadow Controller Manager started...");
        tokio::time::sleep(tokio::time::Duration::from_millis(50)).await;
    });

    // Wait for mock components initialization
    let _ = tokio::join!(api_server_handle, scheduler_handle, controller_handle);

    Ok(ShadowCluster {
        topology: production_topology.clone(),
        api_server_url: "https://127.0.0.1:6443/in-process-shadow-context".to_string(),
        is_healthy: true,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_topology() -> TopologySnapshot {
        TopologySnapshot {
            nodes: vec!["node-1".to_string(), "node-2".to_string()],
            namespaces: vec!["default".to_string(), "kube-system".to_string()],
            deployments: vec!["nginx".to_string()],
            services: vec!["svc-api".to_string()],
            network_policies: vec![],
        }
    }

    #[tokio::test]
    async fn spawn_shadow_cluster_returns_healthy_cluster() {
        let topo = sample_topology();
        let cluster = spawn_shadow_cluster(&topo).await.unwrap();
        assert!(cluster.is_healthy);
        assert_eq!(cluster.topology.nodes.len(), 2);
    }

    #[tokio::test]
    async fn apply_fix_succeeds_for_safe_patch() {
        let topo = sample_topology();
        let mut cluster = spawn_shadow_cluster(&topo).await.unwrap();
        let result = cluster.apply_fix("increase replica count to 3").await;
        assert!(result.is_ok());
        assert!(cluster.is_healthy);
    }

    #[tokio::test]
    async fn apply_fix_fails_for_crash_keyword() {
        let topo = sample_topology();
        let mut cluster = spawn_shadow_cluster(&topo).await.unwrap();
        let result = cluster.apply_fix("force crash loop on pod/api").await;
        assert!(result.is_err());
        assert!(!cluster.is_healthy);
    }

    #[test]
    fn topology_snapshot_is_serde_roundtrippable() {
        let topo = sample_topology();
        let json = serde_json::to_string(&topo).unwrap();
        let back: TopologySnapshot = serde_json::from_str(&json).unwrap();
        assert_eq!(back.nodes, topo.nodes);
        assert_eq!(back.namespaces, topo.namespaces);
    }
}
