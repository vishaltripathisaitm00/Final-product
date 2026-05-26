pub mod archive;
pub mod mutator;
pub mod population;
pub mod sandbox;
pub mod validator;

use std::sync::Arc;

pub struct SelfModificationManager {
    pub population: Arc<population::PopulationPool>,
    pub validator: Arc<validator::Validator>,
    pub archive: Arc<archive::WinnerArchive>,
    pub mutator: Arc<mutator::CodeMutator>,
    pub sandbox: Arc<sandbox::DockerSandbox>,
}

impl Default for SelfModificationManager {
    fn default() -> Self {
        Self::new()
    }
}

impl SelfModificationManager {
    pub fn new() -> Self {
        Self {
            population: Arc::new(population::PopulationPool::new()),
            validator: Arc::new(validator::Validator::new()),
            archive: Arc::new(archive::WinnerArchive::new()),
            mutator: Arc::new(mutator::CodeMutator::new()),
            sandbox: Arc::new(sandbox::DockerSandbox::new()),
        }
    }

    pub async fn evolve_react_loop(&self) -> anyhow::Result<()> {
        tracing::info!("Starting Darwin-Gödel self-modification generation step...");
        let mutants = self.mutator.generate_mutated_react_strategies(5).await?;
        for mutant in mutants {
            let isolated = self.sandbox.execute_sandbox_tests(&mutant).await?;
            if isolated {
                let passed = self.validator.validate_mutant(&mutant).await?;
                if passed {
                    tracing::info!("Mutant validated successfully! Promoting to population pool");
                    self.population.promote(mutant.clone()).await?;
                    self.archive.archive_winner(mutant).await?;
                    break;
                }
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::population::MutantVariant;

    #[tokio::test]
    async fn test_self_modification_manager_new() {
        let manager = SelfModificationManager::new();
        assert!(Arc::strong_count(&manager.population) >= 1);
        assert!(Arc::strong_count(&manager.validator) >= 1);
        assert!(Arc::strong_count(&manager.archive) >= 1);
        assert!(Arc::strong_count(&manager.mutator) >= 1);
        assert!(Arc::strong_count(&manager.sandbox) >= 1);
    }

    #[tokio::test]
    async fn test_mutator_generate_strategies() {
        let temp_dir = std::env::temp_dir().join("indrajala_self_mod_test1");
        std::fs::create_dir_all(&temp_dir).unwrap();
        std::env::set_var("WORKSPACE_DIR", temp_dir.to_string_lossy().to_string());
        
        let mutator = mutator::CodeMutator::new();
        let mutants = mutator.generate_mutated_react_strategies(3).await.unwrap();
        assert_eq!(mutants.len(), 3);
        for (i, mutant) in mutants.iter().enumerate() {
            assert_eq!(mutant.id, format!("mutant_g{}", i));
            assert!(std::path::Path::new(&mutant.react_strategy_code).exists());
            assert!(mutant.score > 0.89);
        }
        
        std::fs::remove_dir_all(&temp_dir).ok();
        std::env::remove_var("WORKSPACE_DIR");
    }

    #[tokio::test]
    async fn test_sandbox_execution() {
        let sandbox = sandbox::DockerSandbox::new();
        let mutant = MutantVariant {
            id: "test_m1".to_string(),
            react_strategy_code: "dummy_path.rs".to_string(),
            score: 0.95,
        };
        let result = sandbox.execute_sandbox_tests(&mutant).await.unwrap();
        assert!(result);
    }

    #[tokio::test]
    async fn test_validator_nonexistent_file() {
        let validator = validator::Validator::new();
        let mutant = MutantVariant {
            id: "test_missing".to_string(),
            react_strategy_code: "nonexistent_file_path.rs".to_string(),
            score: 0.95,
        };
        let result = validator.validate_mutant(&mutant).await.unwrap();
        assert!(!result);
    }

    #[tokio::test]
    async fn test_population_pool_promotion() {
        let pool = population::PopulationPool::new();
        let mutant = MutantVariant {
            id: "test_promote".to_string(),
            react_strategy_code: "some_code.rs".to_string(),
            score: 0.96,
        };
        pool.promote(mutant).await.unwrap();
    }

    #[tokio::test]
    async fn test_winner_archive() {
        let archive = archive::WinnerArchive::new();
        let mutant = MutantVariant {
            id: "test_winner".to_string(),
            react_strategy_code: "some_code.rs".to_string(),
            score: 0.99,
        };
        archive.archive_winner(mutant).await.unwrap();
    }

    #[tokio::test]
    async fn test_evolve_react_loop_full() {
        let temp_dir = std::env::temp_dir().join("indrajala_self_mod_test2");
        std::fs::create_dir_all(&temp_dir).unwrap();
        std::env::set_var("WORKSPACE_DIR", temp_dir.to_string_lossy().to_string());

        let manager = SelfModificationManager::new();
        let result = manager.evolve_react_loop().await;
        assert!(result.is_ok());

        std::fs::remove_dir_all(&temp_dir).ok();
        std::env::remove_var("WORKSPACE_DIR");
    }
}

