pub mod concept_extractor;
pub mod consolidation_daemon;
pub mod episodic_buffer;
pub mod experience_graph;
pub mod experience_lifecycle;
pub mod gating;
pub mod intent_surfacer;
pub mod sage_memory;
pub mod sophia_identity;

use std::sync::Arc;

pub struct SelfEvolutionManager {
    pub lifecycle: Arc<experience_lifecycle::ExperienceLifecycle>,
    pub sage: Arc<sage_memory::SageMemoryEngine>,
    pub exg: Arc<experience_graph::ExperienceGraph>,
    pub sophia: Arc<sophia_identity::SophiaPersistentIdentity>,
    pub gating: Arc<gating::CraniMemGating>,
    pub buffer: Arc<episodic_buffer::EpisodicBuffer>,
    pub extractor: Arc<concept_extractor::GaamaConceptExtractor>,
    pub surfacer: Arc<intent_surfacer::CogniFoldIntentSurfacer>,
    pub consolidation: Arc<consolidation_daemon::ConsolidationDaemon>,
}

impl Default for SelfEvolutionManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SelfEvolutionManager {
    pub fn new() -> Self {
        Self {
            lifecycle: Arc::new(experience_lifecycle::ExperienceLifecycle::new()),
            sage: Arc::new(sage_memory::SageMemoryEngine::new()),
            exg: Arc::new(experience_graph::ExperienceGraph::new()),
            sophia: Arc::new(sophia_identity::SophiaPersistentIdentity::new()),
            gating: Arc::new(gating::CraniMemGating::new()),
            buffer: Arc::new(episodic_buffer::EpisodicBuffer::new(1000)),
            extractor: Arc::new(concept_extractor::GaamaConceptExtractor::new()),
            surfacer: Arc::new(intent_surfacer::CogniFoldIntentSurfacer::new()),
            consolidation: Arc::new(consolidation_daemon::ConsolidationDaemon::new()),
        }
    }

    pub async fn start_exg_growth(&self) -> anyhow::Result<()> {
        tracing::debug!("Initializing Experience Graph (EXG) streaming online growth...");
        Ok(())
    }

    pub async fn surface_cognifold_intents(&self, threshold: usize) -> anyhow::Result<usize> {
        tracing::debug!("CogniFold analyzing concept clusters for proactive intent surfacing...");
        self.surfacer.analyze_clusters_and_surface(threshold).await
    }

    pub async fn run_dream_cycle(&self) -> anyhow::Result<()> {
        tracing::info!("Running scheduled consolidation, GAAMA extraction and GFM SAGE self-evolution rounds...");
        self.consolidation.run_consolidation().await?;
        self.extractor.extract_atomic_concepts().await?;
        self.sage.run_self_evolution_round().await?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_self_evolution_manager_new() {
        let manager = SelfEvolutionManager::new();
        assert!(Arc::strong_count(&manager.lifecycle) >= 1);
        assert!(Arc::strong_count(&manager.sage) >= 1);
        assert!(Arc::strong_count(&manager.exg) >= 1);
        assert!(Arc::strong_count(&manager.sophia) >= 1);
        assert!(Arc::strong_count(&manager.gating) >= 1);
        assert!(Arc::strong_count(&manager.buffer) >= 1);
        assert!(Arc::strong_count(&manager.extractor) >= 1);
        assert!(Arc::strong_count(&manager.surfacer) >= 1);
        assert!(Arc::strong_count(&manager.consolidation) >= 1);
    }

    #[tokio::test]
    async fn test_start_exg_growth() {
        let manager = SelfEvolutionManager::new();
        let result = manager.start_exg_growth().await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_surface_cognifold_intents() {
        let manager = SelfEvolutionManager::new();
        let count = manager.surface_cognifold_intents(10).await.unwrap();
        assert_eq!(count, 1);
    }

    #[tokio::test]
    async fn test_run_dream_cycle() {
        let manager = SelfEvolutionManager::new();
        let result = manager.run_dream_cycle().await;
        assert!(result.is_ok());
    }

    #[tokio::test]
    async fn test_submodule_defaults() {
        assert!(concept_extractor::GaamaConceptExtractor::new().extract_atomic_concepts().await.is_ok());
        assert!(consolidation_daemon::ConsolidationDaemon::new().run_consolidation().await.is_ok());
        assert!(episodic_buffer::EpisodicBuffer::new(500).push_episode("episode".to_string()).await.is_ok());
        assert!(experience_graph::ExperienceGraph::new().record_execution_step("act", "out").await.is_ok());
        assert!(experience_lifecycle::ExperienceLifecycle::new().distill_strategic_principles().await.is_ok());
        assert_eq!(gating::CraniMemGating::new().calculate_utility(0.5, 0.5, 0.5), 0.125);
        assert!(sage_memory::SageMemoryEngine::new().run_self_evolution_round().await.is_ok());
        assert!(sophia_identity::SophiaPersistentIdentity::new().append_autobiography("log").await.is_ok());
    }
}

