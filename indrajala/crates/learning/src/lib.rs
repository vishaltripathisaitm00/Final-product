use anyhow::Result;
use std::collections::{HashMap, VecDeque};

pub mod bandit;
pub mod experience_replay;
pub mod policy_gradient;
pub mod q_learning;
pub mod reinforcement;

pub use bandit::{MultiArmedBandit, ThompsonSampling, UCB1};
pub use experience_replay::{ExperienceReplayBuffer, PrioritizedReplayBuffer};
pub use policy_gradient::{ActorCritic, PolicyGradient, PPO};
pub use q_learning::{DoubleQLearning, DuelingQLearning, QLearning};
pub use reinforcement::{Action, ReinforcementLearningAgent, Reward, State};

pub struct LearningEngine {
    agents: HashMap<String, Box<dyn ReinforcementLearningAgent>>,
    #[allow(dead_code)]
    global_episode_count: u64,
}

impl LearningEngine {
    pub fn new() -> Self {
        Self {
            agents: HashMap::new(),
            global_episode_count: 0,
        }
    }

    pub fn register_agent(
        &mut self,
        name: impl Into<String>,
        agent: Box<dyn ReinforcementLearningAgent>,
    ) {
        self.agents.insert(name.into(), agent);
    }

    pub fn train_step(
        &mut self,
        agent_name: &str,
        state: State,
        reward: Reward,
    ) -> Result<Option<Action>> {
        if let Some(agent) = self.agents.get_mut(agent_name) {
            agent.train(state, reward)
        } else {
            Err(anyhow::anyhow!("Agent not found: {}", agent_name))
        }
    }

    pub fn select_action(&mut self, agent_name: &str, state: &State) -> Result<Option<Action>> {
        if let Some(agent) = self.agents.get_mut(agent_name) {
            Ok(agent.select_action(state))
        } else {
            Err(anyhow::anyhow!("Agent not found: {}", agent_name))
        }
    }

    pub fn get_agent_stats(&self, agent_name: &str) -> Option<AgentStats> {
        self.agents.get(agent_name).map(|agent| agent.get_stats())
    }
}

#[derive(Debug, Clone)]
pub struct AgentStats {
    pub name: String,
    pub episode_count: u64,
    pub total_reward: f64,
    pub average_reward: f64,
    pub exploration_rate: f64,
}

impl Default for LearningEngine {
    fn default() -> Self {
        Self::new()
    }
}

pub struct SelfImprovementConfig {
    pub learning_rate: f64,
    pub exploration_rate: f64,
    pub discount_factor: f64,
    pub replay_buffer_size: usize,
    pub batch_size: usize,
    pub target_update_frequency: u64,
}

impl Default for SelfImprovementConfig {
    fn default() -> Self {
        Self {
            learning_rate: 0.001,
            exploration_rate: 0.1,
            discount_factor: 0.99,
            replay_buffer_size: 10000,
            batch_size: 32,
            target_update_frequency: 1000,
        }
    }
}

pub trait SelfImprovingSystem {
    fn evaluate_performance(&self) -> f64;
    fn identify_improvements(&self) -> Vec<ImprovementOpportunity>;
    fn apply_improvement(&mut self, improvement: &ImprovementOpportunity) -> Result<()>;
}

#[derive(Debug, Clone)]
pub struct ImprovementOpportunity {
    pub id: String,
    pub category: ImprovementCategory,
    pub description: String,
    pub expected_impact: f64,
    pub confidence: f64,
}

#[derive(Debug, Clone, PartialEq)]
pub enum ImprovementCategory {
    AlgorithmOptimization,
    ResourceAllocation,
    ConfigurationTuning,
    ArchitectureChange,
    DataQuality,
}

pub struct MetaLearningController {
    subsystems: Vec<Box<dyn SelfImprovingSystem>>,
    #[allow(dead_code)]
    improvement_history: VecDeque<ImprovementOpportunity>,
}

impl MetaLearningController {
    pub fn new() -> Self {
        Self {
            subsystems: Vec::new(),
            improvement_history: VecDeque::with_capacity(1000),
        }
    }

    pub fn register_subsystem(&mut self, subsystem: Box<dyn SelfImprovingSystem>) {
        self.subsystems.push(subsystem);
    }

    pub fn run_improvement_cycle(&mut self) -> Result<Vec<ImprovementOpportunity>> {
        let mut all_opportunities = Vec::new();

        for subsystem in &self.subsystems {
            let opportunities = subsystem.identify_improvements();
            for opp in &opportunities {
                if opp.confidence > 0.7 && opp.expected_impact > 0.1 {
                    all_opportunities.push(opp.clone());
                }
            }
        }

        all_opportunities.sort_by(|a, b| {
            let score_a = a.expected_impact * a.confidence;
            let score_b = b.expected_impact * b.confidence;
            score_b.partial_cmp(&score_a).unwrap()
        });

        Ok(all_opportunities)
    }
}

impl Default for MetaLearningController {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::q_learning::QLearning;
    use crate::reinforcement::{Reward, RewardReason, State};

    fn s(id: &str) -> State {
        State::new(id, vec![0.5])
    }

    #[test]
    fn test_learning_engine() {
        let engine = LearningEngine::new();
        assert!(engine.agents.is_empty());
    }

    #[test]
    fn learning_engine_default_is_empty() {
        let engine = LearningEngine::default();
        assert!(engine.agents.is_empty());
    }

    #[test]
    fn learning_engine_register_and_stats() {
        let mut engine = LearningEngine::new();
        engine.register_agent("q1", Box::new(QLearning::new(0.1, 0.99, 0.5)));
        let stats = engine.get_agent_stats("q1");
        assert!(stats.is_some());
        assert_eq!(stats.unwrap().name, "QLearning");
    }

    #[test]
    fn learning_engine_get_stats_missing_agent_returns_none() {
        let engine = LearningEngine::new();
        assert!(engine.get_agent_stats("nonexistent").is_none());
    }

    #[test]
    fn learning_engine_train_step_unknown_agent_errors() {
        let mut engine = LearningEngine::new();
        let reward = Reward::new(1.0, s("s0"), RewardReason::Success);
        let result = engine.train_step("unknown", s("s1"), reward);
        assert!(result.is_err());
    }

    #[test]
    fn learning_engine_select_action_unknown_agent_errors() {
        let mut engine = LearningEngine::new();
        let result = engine.select_action("missing", &s("s0"));
        assert!(result.is_err());
    }

    #[test]
    fn learning_engine_train_step_known_agent_ok() {
        let mut engine = LearningEngine::new();
        engine.register_agent("q1", Box::new(QLearning::new(0.1, 0.99, 0.0)));
        let reward = Reward::new(2.0, s("s0"), RewardReason::Improvement);
        let result = engine.train_step("q1", s("s1"), reward);
        assert!(result.is_ok());
    }

    #[test]
    fn learning_engine_select_action_known_agent_ok() {
        let mut engine = LearningEngine::new();
        engine.register_agent("q1", Box::new(QLearning::new(0.1, 0.99, 0.0)));
        let result = engine.select_action("q1", &s("s0"));
        assert!(result.is_ok());
    }

    #[test]
    fn self_improvement_config_default_values() {
        let cfg = SelfImprovementConfig::default();
        assert_eq!(cfg.learning_rate, 0.001);
        assert_eq!(cfg.exploration_rate, 0.1);
        assert_eq!(cfg.discount_factor, 0.99);
        assert_eq!(cfg.replay_buffer_size, 10000);
        assert_eq!(cfg.batch_size, 32);
        assert_eq!(cfg.target_update_frequency, 1000);
    }

    #[test]
    fn test_improvement_opportunity() {
        let opp = ImprovementOpportunity {
            id: "test-1".to_string(),
            category: ImprovementCategory::AlgorithmOptimization,
            description: "Test improvement".to_string(),
            expected_impact: 0.5,
            confidence: 0.8,
        };
        assert_eq!(opp.category, ImprovementCategory::AlgorithmOptimization);
    }

    #[test]
    fn improvement_opportunity_clone() {
        let opp = ImprovementOpportunity {
            id: "x".to_string(),
            category: ImprovementCategory::ResourceAllocation,
            description: "desc".to_string(),
            expected_impact: 0.3,
            confidence: 0.9,
        };
        let c = opp.clone();
        assert_eq!(c.id, "x");
        assert_eq!(c.category, ImprovementCategory::ResourceAllocation);
    }

    #[test]
    fn improvement_category_all_variants_ne() {
        assert_ne!(
            ImprovementCategory::AlgorithmOptimization,
            ImprovementCategory::ResourceAllocation
        );
        assert_ne!(
            ImprovementCategory::ConfigurationTuning,
            ImprovementCategory::ArchitectureChange
        );
        assert_ne!(
            ImprovementCategory::DataQuality,
            ImprovementCategory::ConfigurationTuning
        );
    }

    #[test]
    fn meta_learning_controller_default_is_empty() {
        let ctrl = MetaLearningController::default();
        assert!(ctrl.subsystems.is_empty());
    }

    #[test]
    fn meta_learning_run_improvement_cycle_no_subsystems_returns_empty() {
        let mut ctrl = MetaLearningController::new();
        let opportunities = ctrl.run_improvement_cycle().unwrap();
        assert!(opportunities.is_empty());
    }

    #[test]
    fn agent_stats_clone() {
        let stats = AgentStats {
            name: "QLearning".to_string(),
            episode_count: 10,
            total_reward: 50.0,
            average_reward: 5.0,
            exploration_rate: 0.1,
        };
        let c = stats.clone();
        assert_eq!(c.name, "QLearning");
        assert_eq!(c.episode_count, 10);
    }
}
