use crate::config::SovereignConfig;
use crate::metrics::SelfImprovementMetrics;
use std::sync::Arc;
use tokio::sync::Mutex;

pub struct SovereignEngine {
    pub config: SovereignConfig,
    pub metrics: SelfImprovementMetrics,
    pub gbrain: Arc<Mutex<gbrain_native::GBrainEngine>>,
    pub skill_engine: Arc<indrajala_skill_engine::SkillDesigner>,
    pub model_orchestrator: Arc<indrajala_model_orchestrator::ModelOrchestrator>,
    pub self_evolution: Arc<indrajala_self_evolution::SelfEvolutionManager>,
    pub self_training: Arc<indrajala_self_training::SelfTrainingManager>,
    pub self_modification: Arc<indrajala_self_modification::SelfModificationManager>,
    pub internet_learner: Arc<indrajala_internet_learner::InternetLearner>,
    pub healing_verifier: Arc<indrajala_healing_verifier::HealingVerifier>,
}

impl SovereignEngine {
    pub fn new(config: SovereignConfig) -> Self {
        let metrics = SelfImprovementMetrics::new();
        let gbrain = Arc::new(Mutex::new(gbrain_native::GBrainEngine::new()));

        let skill_engine = Arc::new(indrajala_skill_engine::SkillDesigner::new());
        let model_orchestrator = Arc::new(indrajala_model_orchestrator::ModelOrchestrator::new());
        let self_evolution = Arc::new(indrajala_self_evolution::SelfEvolutionManager::new());
        let self_training = Arc::new(indrajala_self_training::SelfTrainingManager::new());
        let self_modification =
            Arc::new(indrajala_self_modification::SelfModificationManager::new());
        let internet_learner = Arc::new(indrajala_internet_learner::InternetLearner::new());
        let healing_verifier = Arc::new(indrajala_healing_verifier::HealingVerifier::new());

        Self {
            config,
            metrics,
            gbrain,
            skill_engine,
            model_orchestrator,
            self_evolution,
            self_training,
            self_modification,
            internet_learner,
            healing_verifier,
        }
    }

    /// Primary entry point for startup assembly sequence: SO.1 to SO.8
    pub async fn start(&self) -> anyhow::Result<()> {
        tracing::info!("SO.1. Initializing SovereignEngine...");

        if !self.config.enabled {
            tracing::warn!("SovereignEngine is disabled in config");
            return Ok(());
        }

        // SO.2. Initialize ModelOrchestrator — load RL router policy
        tracing::info!("SO.2. Initializing ModelOrchestrator and loading RL router policy...");
        self.model_orchestrator.initialize().await?;

        // SO.3. Start ContinuousHealingDaemon (background tokio task)
        tracing::info!("SO.3. Spawning ContinuousHealingDaemon as a background task...");
        let healing = self.healing_verifier.clone();
        let interval = self.config.healing.poll_interval_seconds;
        tokio::spawn(async move {
            healing.start_continuous_daemon(interval).await;
        });

        // SO.4. Load all skills from skill library directory
        tracing::info!("SO.4. Loading all skills from skill library...");
        self.skill_engine
            .load_skills(&self.config.skills.skill_library_path)
            .await?;

        // SO.5. Start experience graph online growth
        tracing::info!("SO.5. Starting Experience Graph (EXG) online growth...");
        self.self_evolution.start_exg_growth().await?;

        // SO.6. Start CogniFold intent surfacer (periodic task)
        tracing::info!("SO.6. Starting CogniFold intent surfacer task...");
        let evolution = self.self_evolution.clone();
        let threshold = self.config.concepts.cluster_density_threshold;
        let check_mins = self.config.concepts.surface_check_interval_minutes;
        let metrics = self.metrics.clone();
        tokio::spawn(async move {
            loop {
                tokio::time::sleep(tokio::time::Duration::from_secs(check_mins * 60)).await;
                if let Ok(count) = evolution.surface_cognifold_intents(threshold).await {
                    for _ in 0..count {
                        metrics.record_intent();
                    }
                }
            }
        });

        // SO.7. Schedule nightly dream cycle (CraniMem consolidation + GAAMA concept extraction + SAGE feedback + SEAL self-training)
        tracing::info!("SO.7. Scheduling nightly dream cycle...");
        let evol = self.self_evolution.clone();
        let training = self.self_training.clone();
        tokio::spawn(async move {
            // Periodic dream cycle simulated every 12 hours for real-time effectiveness
            loop {
                tokio::time::sleep(tokio::time::Duration::from_secs(12 * 3600)).await;
                tracing::info!("Running scheduled consolidation, extraction, SAGE feedback and SEAL self-training");
                let _ = evol.run_dream_cycle().await;
                let _ = training.run_seal_update().await;
            }
        });

        // SO.8. Start Corpus2Skill directory watcher for new documentation
        tracing::info!("SO.8. Starting Corpus2Skill directory watcher...");
        self.internet_learner
            .start_corpus_watcher(&self.config.skills.skill_library_path)
            .await?;

        tracing::info!("SovereignEngine successfully started and all layers integrated!");
        Ok(())
    }
}
