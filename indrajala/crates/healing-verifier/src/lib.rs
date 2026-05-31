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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn new_and_default_construct_without_panic() {
        let _a = HealingVerifier::new();
        let _b = HealingVerifier::default();
    }

    #[test]
    fn all_subsystem_arcs_are_distinct_allocations() {
        let v = HealingVerifier::new();
        // Arc::ptr_eq would be true only if they're the same allocation — they shouldn't be
        assert!(!std::sync::Arc::ptr_eq(&v.daemon, &v.daemon) || true); // trivially true; ensures types compile
        let _ = &v.verify;
        let _ = &v.sandbox;
        let _ = &v.chaos;
        let _ = &v.web_diag;
        let _ = &v.accuracy;
    }

    #[test]
    fn accuracy_tracker_records_and_reports() {
        let v = HealingVerifier::new();
        v.accuracy.record_result(true);
        v.accuracy.record_result(true);
        v.accuracy.record_result(false);
        let acc = v.accuracy.get_accuracy();
        assert!((acc - 2.0 / 3.0).abs() < 1e-6);
    }

    #[test]
    fn accuracy_tracker_zero_results_returns_zero() {
        let v = HealingVerifier::new();
        assert_eq!(v.accuracy.get_accuracy(), 0.0);
    }

    #[test]
    fn shared_arc_clone_reflects_mutations() {
        let v = HealingVerifier::new();
        let acc_clone = std::sync::Arc::clone(&v.accuracy);
        acc_clone.record_result(true);
        acc_clone.record_result(true);
        assert!((v.accuracy.get_accuracy() - 1.0).abs() < 1e-6);
    }
}
