pub mod config;
pub mod engine;
pub mod metrics;

pub use config::SovereignConfig;
pub use engine::SovereignEngine;
pub use metrics::SelfImprovementMetrics;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_sovereign_config_default() {
        let config = SovereignConfig::default();
        assert!(config.enabled);
        assert!(config.self_evolution.sage_memory_enabled);
        assert_eq!(config.self_training.lora_rank, 16);
        assert!(!config.self_training.seal_enabled);
    }

    #[test]
    fn test_sovereign_config_serde() {
        let config = SovereignConfig::default();
        let serialized = serde_json::to_string(&config).unwrap();
        let deserialized: SovereignConfig = serde_json::from_str(&serialized).unwrap();
        assert_eq!(deserialized.enabled, config.enabled);
        assert_eq!(deserialized.self_evolution.episodic_buffer_size, config.self_evolution.episodic_buffer_size);
    }

    #[test]
    fn test_self_improvement_metrics() {
        let metrics = SelfImprovementMetrics::new();
        metrics.record_task();
        metrics.record_skill();
        metrics.record_routing();
        metrics.record_weight_update();
        metrics.record_self_modification();
        metrics.record_internet_search();
        metrics.record_intent();

        assert_eq!(metrics.tasks_executed.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.skills_derived.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.models_routed.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.weight_updates_triggered.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.self_modifications_passed.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.internet_searches.load(std::sync::atomic::Ordering::Relaxed), 1);
        assert_eq!(metrics.dynamic_intents_surfaced.load(std::sync::atomic::Ordering::Relaxed), 1);
    }

    #[tokio::test]
    async fn test_sovereign_engine_new() {
        let config = SovereignConfig::default();
        let engine = SovereignEngine::new(config);
        assert!(engine.config.enabled);
    }

    #[tokio::test]
    async fn test_sovereign_engine_start_disabled() {
        let mut config = SovereignConfig::default();
        config.enabled = false;
        let engine = SovereignEngine::new(config);
        let result = engine.start().await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_sovereign_engine_start_enabled() {
        let temp_dir = std::env::temp_dir().join("indrajala_sovereign_test");
        std::fs::create_dir_all(&temp_dir).unwrap();

        let mut config = SovereignConfig::default();
        config.skills.skill_library_path = temp_dir.to_string_lossy().to_string();

        let engine = SovereignEngine::new(config);
        let result = engine.start().await;
        assert!(result.is_ok());

        std::fs::remove_dir_all(&temp_dir).ok();
    }
}

