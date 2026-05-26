pub mod complexity_classifier;
pub mod conductor;
pub mod free_tier;
pub mod global_optimizer;
pub mod health_tracker;
pub mod rl_router;
pub mod dynamic_switcher;

use std::sync::Arc;
pub use dynamic_switcher::{
    DynamicModelSwitcher, ModelVersionInfo, UserPreferences, ModelComparisonView,
};

pub struct ModelOrchestrator {
    pub rl_router: Arc<rl_router::RlRouter>,
    pub conductor: Arc<conductor::SakanaConductor>,
    pub free_tier: Arc<free_tier::FreeTierAggregator>,
    pub optimizer: Arc<global_optimizer::GlobalOptimizer>,
    pub classifier: Arc<complexity_classifier::ComplexityClassifier>,
    pub health: Arc<health_tracker::HealthTracker>,
    pub dynamic_switcher: Arc<DynamicModelSwitcher>,
}

impl Default for ModelOrchestrator {
    fn default() -> Self {
        Self::new()
    }
}

impl ModelOrchestrator {
    pub fn new() -> Self {
        Self {
            rl_router: Arc::new(rl_router::RlRouter::new()),
            conductor: Arc::new(conductor::SakanaConductor::new()),
            free_tier: Arc::new(free_tier::FreeTierAggregator::new()),
            optimizer: Arc::new(global_optimizer::GlobalOptimizer::new()),
            classifier: Arc::new(complexity_classifier::ComplexityClassifier::new()),
            health: Arc::new(health_tracker::HealthTracker::new()),
            dynamic_switcher: Arc::new(DynamicModelSwitcher::new()),
        }
    }

    pub async fn initialize(&self) -> anyhow::Result<()> {
        tracing::debug!("Loading RL router policy parameters and warming gateways...");
        tracing::debug!("Initializing dynamic model switcher with knowledge cutoff tracking...");
        Ok(())
    }

    pub async fn route_task(&self, query: &str) -> anyhow::Result<String> {
        let complexity = self.classifier.classify_complexity(query).await?;
        let selected_model = self.rl_router.select_optimal_model(&complexity).await?;
        tracing::info!(
            "Routing query of complexity '{:?}' to model: '{}'",
            complexity,
            selected_model
        );

        let healthy = self.health.check_provider_health(&selected_model).await?;
        let final_model = if healthy {
            selected_model
        } else {
            self.free_tier.get_fallback(&selected_model).await?
        };

        tracing::info!("Executing inference on model: {}", final_model);
        Ok(format!("Inference response from model: {}", final_model))
    }

    /// Route task to a model with the latest knowledge cutoff
    ///
    /// # Arguments
    /// * `query` - The user's query
    /// * `require_current_knowledge` - If true, prefer models with recent knowledge cutoffs
    /// * `max_knowledge_age_days` - Maximum acceptable age of knowledge cutoff
    ///
    /// # Returns
    /// Model name selected based on knowledge cutoff preference
    ///
    /// # Example
    /// ```ignore
    /// let model = orchestrator.route_task_with_knowledge_awareness(
    ///     "What's the latest in AI safety?",
    ///     true,
    ///     30
    /// ).await?;
    /// // Returns model with knowledge cutoff from 2026 if available
    /// ```
    pub async fn route_task_with_knowledge_awareness(
        &self,
        query: &str,
        require_current_knowledge: bool,
        max_knowledge_age_days: i64,
    ) -> anyhow::Result<String> {
        let complexity = self.classifier.classify_complexity(query).await?;
        
        // First, try to select based on knowledge cutoff if current knowledge is required
        if require_current_knowledge {
            if let Ok(latest) = self.dynamic_switcher.get_latest_model() {
                if let Some(model) = latest {
                    if model.is_knowledge_recent(max_knowledge_age_days) {
                        tracing::info!(
                            "Routing to model with latest knowledge cutoff: {} (cutoff: {})",
                            model.id, model.knowledge_cutoff_date
                        );
                        return Ok(format!("Routing to {}", model.id));
                    }
                }
            }
        }

        // Fallback to standard complexity-based routing
        let selected_model = self.rl_router.select_optimal_model(&complexity).await?;
        let healthy = self.health.check_provider_health(&selected_model).await?;
        let final_model = if healthy {
            selected_model
        } else {
            self.free_tier.get_fallback(&selected_model).await?
        };

        tracing::info!("Executing inference on model: {}", final_model);
        Ok(format!("Inference response from model: {}", final_model))
    }

    /// Get the latest model information with knowledge cutoff details
    pub fn get_latest_model_info(&self) -> anyhow::Result<Option<ModelVersionInfo>> {
        self.dynamic_switcher.get_latest_model()
            .map_err(|e| anyhow::anyhow!("Failed to get latest model: {}", e))
    }

    /// Get models suitable for knowledge-intensive queries
    pub fn get_models_for_current_knowledge(
        &self,
        max_days_old: i64,
    ) -> anyhow::Result<Vec<ModelVersionInfo>> {
        let all_models = self.dynamic_switcher.get_models_by_knowledge()
            .map_err(|e| anyhow::anyhow!("Failed to get models: {}", e))?;

        let recent = all_models
            .into_iter()
            .filter(|m| m.is_knowledge_recent(max_days_old))
            .collect();

        Ok(recent)
    }

    /// Compare models for a specific task type
    pub fn compare_models_for_task(&self, task_type: &str) -> anyhow::Result<Vec<ModelComparisonView>> {
        self.dynamic_switcher.compare_models(task_type)
            .map_err(|e| anyhow::anyhow!("Failed to compare models: {}", e))
    }

    /// Get fallback chain for resilient model routing
    pub fn get_fallback_chain(&self, task_type: &str) -> anyhow::Result<Vec<ModelVersionInfo>> {
        self.dynamic_switcher.get_fallback_chain(task_type)
            .map_err(|e| anyhow::anyhow!("Failed to get fallback chain: {}", e))
    }
}
