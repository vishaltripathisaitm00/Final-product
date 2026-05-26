use crate::live_queries::InfraQueryIntent;
use std::collections::HashMap;

#[derive(Debug, Clone)]
pub struct ToolRouter {
    intent_map: HashMap<String, Vec<String>>,
    all_tools: Vec<String>,
}

impl Default for ToolRouter {
    fn default() -> Self {
        Self::new()
    }
}

impl ToolRouter {
    pub fn new() -> Self {
        let mut intent_map = HashMap::new();

        // Populate standard mapped intents
        intent_map.insert(
            "inspect_status".to_string(),
            vec![
                "kubectl_get_pods".to_string(),
                "kubectl_describe".to_string(),
                "kubectl_logs".to_string(),
            ],
        );
        intent_map.insert(
            "fix_remediation".to_string(),
            vec!["kubectl_apply".to_string(), "kubectl_scale".to_string()],
        );
        intent_map.insert(
            "delete_resource".to_string(),
            vec!["kubectl_delete".to_string()],
        );

        let all_tools = vec![
            "kubectl_get_pods".to_string(),
            "kubectl_describe".to_string(),
            "kubectl_logs".to_string(),
            "kubectl_apply".to_string(),
            "kubectl_scale".to_string(),
            "kubectl_delete".to_string(),
            "web_access".to_string(),
            "defer".to_string(),
        ];

        Self {
            intent_map,
            all_tools,
        }
    }

    pub fn route(&self, intent: &str) -> Vec<String> {
        let normalized = intent.to_lowercase();
        if let Some(tools) = self.intent_map.get(&normalized) {
            let mut routed = tools.clone();
            // Always allow Defer and WebAccess as utility fallback options
            routed.push("defer".to_string());
            if !routed.contains(&"web_access".to_string()) {
                routed.push("web_access".to_string());
            }
            routed
        } else {
            // Default to general read-only tools + fallbacks
            vec![
                "kubectl_get_pods".to_string(),
                "kubectl_describe".to_string(),
                "kubectl_logs".to_string(),
                "web_access".to_string(),
                "defer".to_string(),
            ]
        }
    }

    pub fn route_by_infra_intent(&self, intent: &InfraQueryIntent) -> Vec<String> {
        match intent {
            InfraQueryIntent::CountNodes { .. }
            | InfraQueryIntent::CountPods { .. }
            | InfraQueryIntent::CountServices { .. }
            | InfraQueryIntent::CountDeployments { .. }
            | InfraQueryIntent::NodeStatus { .. }
            | InfraQueryIntent::PodStatus { .. }
            | InfraQueryIntent::ServiceStatus { .. }
            | InfraQueryIntent::CpuUsage { .. }
            | InfraQueryIntent::MemoryUsage { .. }
            | InfraQueryIntent::DiskUsage { .. }
            | InfraQueryIntent::ClusterHealth { .. }
            | InfraQueryIntent::NamespaceHealth { .. }
            | InfraQueryIntent::PodHealth { .. }
            | InfraQueryIntent::RecentEvents { .. }
            | InfraQueryIntent::FailedPods { .. }
            | InfraQueryIntent::HighRestartPods { .. }
            | InfraQueryIntent::CompareClusters { .. }
            | InfraQueryIntent::CompareNamespaces { .. }
            | InfraQueryIntent::MonthlyCost { .. }
            | InfraQueryIntent::ResourceCost { .. } => self.route("inspect_status"),
            InfraQueryIntent::Unknown { .. } => self.route("general"),
        }
    }
}
