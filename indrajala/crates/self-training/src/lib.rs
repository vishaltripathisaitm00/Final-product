pub mod base_learner;
pub mod data_generator;
pub mod knowledge_incorporation;
pub mod meta_learner;
pub mod reward;

use std::sync::Arc;

pub struct SelfTrainingManager {
    pub meta: Arc<meta_learner::MetaLearner>,
    pub base: Arc<base_learner::BaseLearner>,
    pub reward: Arc<reward::RewardCalculator>,
    pub generator: Arc<data_generator::DataGenerator>,
    pub incorporation: Arc<knowledge_incorporation::KnowledgeIncorporator>,
}

impl Default for SelfTrainingManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SelfTrainingManager {
    pub fn new() -> Self {
        Self {
            meta: Arc::new(meta_learner::MetaLearner::new()),
            base: Arc::new(base_learner::BaseLearner::new()),
            reward: Arc::new(reward::RewardCalculator::new()),
            generator: Arc::new(data_generator::DataGenerator::new()),
            incorporation: Arc::new(knowledge_incorporation::KnowledgeIncorporator::new()),
        }
    }

    pub async fn run_seal_update(&self) -> anyhow::Result<()> {
        tracing::info!("Running SEAL weight self-update loop...");
        let instructions = self.meta.generate_self_edit_instructions().await?;
        let dataset = self.generator.generate_data("system_knowledge").await?;
        self.base
            .execute_lora_tuning(&instructions, &dataset)
            .await?;
        let _score = self.reward.calculate_reward().await?;
        tracing::info!("SEAL weight self-update complete");
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[tokio::test]
    async fn test_self_training_manager_new() {
        let manager = SelfTrainingManager::new();
        assert!(Arc::strong_count(&manager.meta) >= 1);
        assert!(Arc::strong_count(&manager.base) >= 1);
        assert!(Arc::strong_count(&manager.reward) >= 1);
        assert!(Arc::strong_count(&manager.generator) >= 1);
        assert!(Arc::strong_count(&manager.incorporation) >= 1);
    }

    #[tokio::test]
    async fn test_meta_learner_instructions() {
        let meta = meta_learner::MetaLearner::new();
        let insts = meta.generate_self_edit_instructions().await.unwrap();
        assert!(!insts.is_empty());
        assert!(insts.contains("Optimize"));
    }

    #[tokio::test]
    async fn test_data_generator() {
        let generator = data_generator::DataGenerator::new();
        let dataset = generator.generate_data("test_source").await.unwrap();
        assert!(!dataset.is_empty());
        assert!(dataset.contains("Sample"));
    }

    #[tokio::test]
    async fn test_reward_calculator() {
        let reward = reward::RewardCalculator::new();
        let val = reward.calculate_reward().await.unwrap();
        assert!(val > 0.0);
        assert_eq!(val, 0.95);
    }

    #[tokio::test]
    async fn test_knowledge_incorporation() {
        let incorporator = knowledge_incorporation::KnowledgeIncorporator::new();
        let res = incorporator.incorporate_documentation("Super important new system docs").await;
        assert!(res.is_ok());
    }

    #[tokio::test]
    async fn test_base_learner_lora_tuning_offline() {
        // Point url to a non-existent or localhost endpoint to verify graceful fallback handling
        std::env::set_var("BRAINCORE_URL", "http://127.0.0.1:9999");
        let base = base_learner::BaseLearner::new();
        let result = base.execute_lora_tuning("optimize", "data").await;
        assert!(result.is_ok()); // fallback must handle gracefully and return Ok
        std::env::remove_var("BRAINCORE_URL");
    }

    #[tokio::test]
    async fn test_run_seal_update_full() {
        std::env::set_var("BRAINCORE_URL", "http://127.0.0.1:9999");
        let manager = SelfTrainingManager::new();
        let result = manager.run_seal_update().await;
        assert!(result.is_ok());
        std::env::remove_var("BRAINCORE_URL");
    }
}

