//! Auto-remediation deployment patching payload generation and rollout executors
pub struct RemediationCortex;

impl RemediationCortex {
    pub fn construct_rollout_restart_payload(deployment: &str, namespace: &str) -> String {
        format!(
            "kubectl patch deployment {} -n {} -p '{{\"spec\":{{\"template\":{{\"metadata\":{{\"annotations\":{{\"restartedAt\":\"{:?}\"}}}}}}}}}}'",
            deployment,
            namespace,
            chrono::Utc::now()
        )
    }
}
