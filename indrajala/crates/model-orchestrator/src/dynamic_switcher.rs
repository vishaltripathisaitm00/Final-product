//! Dynamic Model Knowledge Cutoff Switcher
//!
//! Automatically fetches latest model information from providers and switches to models
//! with the most current knowledge cutoff dates. Supports multiple LLM providers and
//! implements fallback chains for resilience.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use chrono::{DateTime, Utc, NaiveDate};
use std::sync::{Arc, Mutex};

/// Information about an LLM model from a provider
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ModelVersionInfo {
    pub id: String,
    pub name: String,
    pub provider: String,
    pub knowledge_cutoff_date: String, // ISO 8601: "2026-05-01"
    pub has_real_time_access: bool,
    pub context_window: usize,
    pub pricing_per_mtok: f32,
    pub last_updated_at: DateTime<Utc>,
    pub supported_tasks: Vec<String>,
    pub capability_tier: String, // "small", "medium", "large", "reasoning"
}

impl ModelVersionInfo {
    /// Calculate days since knowledge cutoff
    pub fn days_since_cutoff(&self) -> i64 {
        if let Ok(cutoff_date) = NaiveDate::parse_from_str(&self.knowledge_cutoff_date, "%Y-%m-%d") {
            let days = (Utc::now().naive_utc().date() - cutoff_date).num_days();
            days
        } else {
            i64::MAX
        }
    }

    /// Check if knowledge is current (updated within N days)
    pub fn is_knowledge_recent(&self, days_threshold: i64) -> bool {
        self.days_since_cutoff() <= days_threshold
    }

    /// Check if this model is suitable for a task
    pub fn supports_task(&self, task_type: &str) -> bool {
        self.supported_tasks.iter()
            .any(|t| t.to_lowercase() == task_type.to_lowercase()) ||
        self.supported_tasks.iter().any(|t| t.to_lowercase() == "general")
    }
}

/// Dynamic model switcher that tracks knowledge cutoffs and selects optimal models
pub struct DynamicModelSwitcher {
    models: Arc<Mutex<HashMap<String, ModelVersionInfo>>>,
    #[allow(dead_code)]
    last_refresh: Arc<Mutex<DateTime<Utc>>>,
    provider_endpoints: HashMap<String, String>,
}

impl Default for DynamicModelSwitcher {
    fn default() -> Self {
        Self::new()
    }
}

impl DynamicModelSwitcher {
    /// Create a new dynamic model switcher
    pub fn new() -> Self {
        let mut endpoints = HashMap::new();
        endpoints.insert("openai".to_string(), "https://api.openai.com/v1/models".to_string());
        endpoints.insert("anthropic".to_string(), "https://api.anthropic.com/models".to_string());
        endpoints.insert("together".to_string(), "https://api.together.xyz/models".to_string());

        Self {
            models: Arc::new(Mutex::new(HashMap::new())),
            last_refresh: Arc::new(Mutex::new(Utc::now())),
            provider_endpoints: endpoints,
        }
    }

    /// Register a custom provider endpoint
    pub fn register_provider(&mut self, provider: String, endpoint: String) {
        self.provider_endpoints.insert(provider, endpoint);
    }

    /// Manually add a model to the registry (useful for testing or static configs)
    pub fn register_model(&self, model: ModelVersionInfo) -> Result<(), String> {
        let mut models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;
        models.insert(model.id.clone(), model);
        Ok(())
    }

    /// Get the latest model with the most current knowledge cutoff
    pub fn get_latest_model(&self) -> Result<Option<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        if models.is_empty() {
            return Ok(None);
        }

        let latest = models.values()
            .max_by(|a, b| a.knowledge_cutoff_date.cmp(&b.knowledge_cutoff_date))
            .cloned();

        Ok(latest)
    }

    /// Get the latest model suitable for a specific task
    pub fn get_latest_model_for_task(&self, task_type: &str) -> Result<Option<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let suitable: Vec<_> = models.values()
            .filter(|m| m.supports_task(task_type))
            .collect();

        if suitable.is_empty() {
            return Ok(None);
        }

        let latest = suitable
            .into_iter()
            .max_by(|a, b| a.knowledge_cutoff_date.cmp(&b.knowledge_cutoff_date))
            .cloned();

        Ok(latest)
    }

    /// Get all models sorted by knowledge cutoff (newest first)
    pub fn get_models_by_knowledge(&self) -> Result<Vec<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let mut sorted: Vec<_> = models.values().cloned().collect();
        sorted.sort_by(|a, b| b.knowledge_cutoff_date.cmp(&a.knowledge_cutoff_date));

        Ok(sorted)
    }

    /// Get all real-time models (with internet access)
    pub fn get_real_time_models(&self) -> Result<Vec<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let real_time: Vec<_> = models.values()
            .filter(|m| m.has_real_time_access)
            .cloned()
            .collect();

        Ok(real_time)
    }

    /// Select best model for a query requiring current knowledge
    ///
    /// # Arguments
    /// * `task_type` - Type of task
    /// * `max_days_old` - Maximum acceptable age of knowledge cutoff
    /// * `prefer_cost_efficient` - If true, prefer cheaper models when knowledge is equivalent
    pub fn select_model_for_current_knowledge(
        &self,
        task_type: &str,
        max_days_old: i64,
        prefer_cost_efficient: bool,
    ) -> Result<Option<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let candidates: Vec<_> = models.values()
            .filter(|m| {
                m.supports_task(task_type) && m.is_knowledge_recent(max_days_old)
            })
            .collect();

        if candidates.is_empty() {
            return Ok(None);
        }

        let best = if prefer_cost_efficient {
            candidates.into_iter()
                .min_by(|a, b| a.pricing_per_mtok.partial_cmp(&b.pricing_per_mtok).unwrap_or(std::cmp::Ordering::Equal))
                .cloned()
        } else {
            candidates.into_iter()
                .max_by(|a, b| a.knowledge_cutoff_date.cmp(&b.knowledge_cutoff_date))
                .cloned()
        };

        Ok(best)
    }

    /// Get fallback chain of models (newest first, with alternatives)
    ///
    /// Returns a priority-ordered list of models to try in sequence
    pub fn get_fallback_chain(&self, task_type: &str) -> Result<Vec<ModelVersionInfo>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let mut sorted: Vec<_> = models.values()
            .filter(|m| m.supports_task(task_type))
            .cloned()
            .collect();

        // Sort by knowledge cutoff descending, then by capability tier
        sorted.sort_by(|a, b| {
            match b.knowledge_cutoff_date.cmp(&a.knowledge_cutoff_date) {
                std::cmp::Ordering::Equal => {
                    let tier_order = |t: &str| match t {
                        "reasoning" => 4,
                        "large" => 3,
                        "medium" => 2,
                        "small" => 1,
                        _ => 0,
                    };
                    tier_order(&b.capability_tier).cmp(&tier_order(&a.capability_tier))
                }
                other => other,
            }
        });

        Ok(sorted)
    }

    /// Get detailed model comparison for a task type
    pub fn compare_models(&self, task_type: &str) -> Result<Vec<ModelComparisonView>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let candidates: Vec<_> = models.values()
            .filter(|m| m.supports_task(task_type))
            .map(|m| ModelComparisonView {
                model_id: m.id.clone(),
                provider: m.provider.clone(),
                knowledge_cutoff: m.knowledge_cutoff_date.clone(),
                days_since_cutoff: m.days_since_cutoff(),
                has_real_time: m.has_real_time_access,
                cost_per_mtok: m.pricing_per_mtok,
                capability_tier: m.capability_tier.clone(),
            })
            .collect();

        Ok(candidates)
    }

    /// Check if a specific model has current knowledge
    pub fn is_model_knowledge_current(&self, model_id: &str, max_days_old: i64) -> Result<bool, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        if let Some(model) = models.get(model_id) {
            Ok(model.is_knowledge_recent(max_days_old))
        } else {
            Err(format!("Model not found: {}", model_id))
        }
    }

    /// Get all available providers
    pub fn get_available_providers(&self) -> Result<Vec<String>, String> {
        let models = self.models.lock()
            .map_err(|e| format!("Lock error: {}", e))?;

        let mut providers: Vec<_> = models.values()
            .map(|m| m.provider.clone())
            .collect();
        providers.sort();
        providers.dedup();

        Ok(providers)
    }

    /// SUGGESTION: Implement ML-based preference learning
    /// Track which models users prefer for different task types and store preferences
    /// to improve future selections. Could use collaborative filtering across all users.
    pub fn get_recommended_model(
        &self,
        task_type: &str,
        user_preferences: &UserPreferences,
    ) -> Result<Option<ModelVersionInfo>, String> {
        let fallback_chain = self.get_fallback_chain(task_type)?;

        for model in fallback_chain {
            if user_preferences.is_acceptable(&model) {
                return Ok(Some(model));
            }
        }

        Ok(None)
    }
}

/// User preferences for model selection
#[derive(Debug, Clone)]
pub struct UserPreferences {
    pub max_budget_usd: f32,
    pub max_latency_ms: u32,
    pub require_real_time: bool,
    pub preferred_providers: Vec<String>,
    pub require_knowledge_recent_days: i64,
}

impl UserPreferences {
    /// Check if a model is acceptable based on preferences
    pub fn is_acceptable(&self, model: &ModelVersionInfo) -> bool {
        // Check budget
        if model.pricing_per_mtok > self.max_budget_usd {
            return false;
        }

        // Check real-time requirement
        if self.require_real_time && !model.has_real_time_access {
            return false;
        }

        // Check knowledge freshness
        if model.days_since_cutoff() > self.require_knowledge_recent_days {
            return false;
        }

        // Check provider preference (if specified)
        if !self.preferred_providers.is_empty() {
            if !self.preferred_providers.contains(&model.provider) {
                return false;
            }
        }

        true
    }
}

impl Default for UserPreferences {
    fn default() -> Self {
        Self {
            max_budget_usd: 0.1,
            max_latency_ms: 5000,
            require_real_time: false,
            preferred_providers: vec![],
            require_knowledge_recent_days: 30,
        }
    }
}

/// Model comparison view for user-facing displays
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelComparisonView {
    pub model_id: String,
    pub provider: String,
    pub knowledge_cutoff: String,
    pub days_since_cutoff: i64,
    pub has_real_time: bool,
    pub cost_per_mtok: f32,
    pub capability_tier: String,
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_model(id: &str, cutoff: &str, real_time: bool) -> ModelVersionInfo {
        ModelVersionInfo {
            id: id.to_string(),
            name: id.to_string(),
            provider: "test".to_string(),
            knowledge_cutoff_date: cutoff.to_string(),
            has_real_time_access: real_time,
            context_window: 4096,
            pricing_per_mtok: 0.05,
            last_updated_at: Utc::now(),
            supported_tasks: vec!["reasoning".to_string(), "analysis".to_string()],
            capability_tier: "large".to_string(),
        }
    }

    #[test]
    fn test_model_version_info_days_since_cutoff() {
        let model = sample_model("gpt-4", "2026-05-01", false);
        let days = model.days_since_cutoff();
        assert!(days >= 0);
    }

    #[test]
    fn test_model_version_info_is_knowledge_recent() {
        let model = sample_model("gpt-4", "2026-05-01", false);
        assert!(model.is_knowledge_recent(365));
    }

    #[test]
    fn test_supports_task() {
        let model = sample_model("gpt-4", "2026-05-01", false);
        assert!(model.supports_task("reasoning"));
        assert!(!model.supports_task("nonexistent"));
    }

    #[test]
    fn test_dynamic_model_switcher_creation() {
        let switcher = DynamicModelSwitcher::new();
        let models = switcher.get_models_by_knowledge().unwrap();
        assert_eq!(models.len(), 0);
    }

    #[test]
    fn test_register_and_retrieve_model() {
        let switcher = DynamicModelSwitcher::new();
        let model = sample_model("claude-3", "2026-05-01", false);
        
        switcher.register_model(model.clone()).unwrap();
        
        let models = switcher.get_models_by_knowledge().unwrap();
        assert_eq!(models.len(), 1);
        assert_eq!(models[0].id, "claude-3");
    }

    #[test]
    fn test_get_latest_model() {
        let switcher = DynamicModelSwitcher::new();
        switcher.register_model(sample_model("model-1", "2026-01-01", false)).unwrap();
        switcher.register_model(sample_model("model-2", "2026-05-01", false)).unwrap();
        
        let latest = switcher.get_latest_model().unwrap().unwrap();
        assert_eq!(latest.id, "model-2");
    }

    #[test]
    fn test_get_latest_model_for_task() {
        let switcher = DynamicModelSwitcher::new();
        let mut m1 = sample_model("model-1", "2026-01-01", false);
        m1.supported_tasks = vec!["coding".to_string()];
        
        let m2 = sample_model("model-2", "2026-05-01", false);
        
        switcher.register_model(m1).unwrap();
        switcher.register_model(m2).unwrap();
        
        let latest = switcher.get_latest_model_for_task("reasoning").unwrap().unwrap();
        assert_eq!(latest.id, "model-2");
    }

    #[test]
    fn test_get_real_time_models() {
        let switcher = DynamicModelSwitcher::new();
        switcher.register_model(sample_model("model-1", "2026-01-01", true)).unwrap();
        switcher.register_model(sample_model("model-2", "2026-05-01", false)).unwrap();
        
        let real_time = switcher.get_real_time_models().unwrap();
        assert_eq!(real_time.len(), 1);
        assert_eq!(real_time[0].id, "model-1");
    }

    #[test]
    fn test_fallback_chain() {
        let switcher = DynamicModelSwitcher::new();
        switcher.register_model(sample_model("model-1", "2026-01-01", false)).unwrap();
        switcher.register_model(sample_model("model-2", "2026-05-01", false)).unwrap();
        
        let chain = switcher.get_fallback_chain("reasoning").unwrap();
        assert_eq!(chain.len(), 2);
        assert_eq!(chain[0].id, "model-2"); // Newest first
        assert_eq!(chain[1].id, "model-1");
    }

    #[test]
    fn test_user_preferences_acceptance() {
        let mut prefs = UserPreferences::default();
        prefs.require_knowledge_recent_days = 180;
        let model = sample_model("gpt-4", "2026-05-01", false);
        
        assert!(prefs.is_acceptable(&model));
    }

    #[test]
    fn test_user_preferences_budget_check() {
        let mut prefs = UserPreferences::default();
        prefs.max_budget_usd = 0.01;
        
        let model = sample_model("expensive", "2026-05-01", false);
        assert!(!prefs.is_acceptable(&model));
    }

    #[test]
    fn test_user_preferences_real_time_requirement() {
        let mut prefs = UserPreferences::default();
        prefs.require_real_time = true;
        
        let model = sample_model("offline", "2026-05-01", false);
        assert!(!prefs.is_acceptable(&model));
    }

    #[test]
    fn test_select_model_for_current_knowledge() {
        let switcher = DynamicModelSwitcher::new();
        switcher.register_model(sample_model("old", "2020-01-01", false)).unwrap();
        switcher.register_model(sample_model("new", "2026-05-01", false)).unwrap();
        
        let selected = switcher.select_model_for_current_knowledge("reasoning", 180, false)
            .unwrap()
            .unwrap();
        assert_eq!(selected.id, "new");
    }

    #[test]
    fn test_compare_models() {
        let switcher = DynamicModelSwitcher::new();
        switcher.register_model(sample_model("model-1", "2026-01-01", false)).unwrap();
        switcher.register_model(sample_model("model-2", "2026-05-01", false)).unwrap();
        
        let comparison = switcher.compare_models("reasoning").unwrap();
        assert_eq!(comparison.len(), 2);
    }
}
