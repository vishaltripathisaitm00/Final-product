pub mod accuracy_tracker;
pub mod chaos_verify;
pub mod continuous_daemon;
pub mod multi_agent_verify;
pub mod sandbox_verify;
pub mod web_enhanced_diagnosis;

use std::sync::Arc;

pub struct HealingVerifier {
    pub daemon: Arc<continuous_daemon::ContinuousDaemon>,
    pub verify: Arc<multi_agent_verify::MultiAgentVerify>,
    pub sandbox: Arc<sandbox_verify::SandboxVerify>,
    pub chaos: Arc<chaos_verify::ChaosVerify>,
    pub web_diag: Arc<web_enhanced_diagnosis::WebEnhancedDiagnosis>,
    pub accuracy: Arc<accuracy_tracker::AccuracyTracker>,
}

impl Default for HealingVerifier {
    fn default() -> Self {
        Self::new()
    }
}

impl HealingVerifier {
    pub fn new() -> Self {
        Self {
            daemon: Arc::new(continuous_daemon::ContinuousDaemon::new()),
            verify: Arc::new(multi_agent_verify::MultiAgentVerify::new()),
            sandbox: Arc::new(sandbox_verify::SandboxVerify::new()),
            chaos: Arc::new(chaos_verify::ChaosVerify::new()),
            web_diag: Arc::new(web_enhanced_diagnosis::WebEnhancedDiagnosis::new()),
            accuracy: Arc::new(accuracy_tracker::AccuracyTracker::new()),
        }
    }

    pub async fn start_continuous_daemon(&self, poll_interval_secs: u64) {
        tracing::info!("Starting background Continuous Healing Daemon task...");
        self.daemon.run_loop(poll_interval_secs).await;
    }
}
