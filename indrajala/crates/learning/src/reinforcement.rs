use crate::AgentStats;
use std::collections::HashMap;

pub trait ReinforcementLearningAgent: Send + Sync {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>>;
    fn select_action(&mut self, state: &State) -> Option<Action>;
    fn get_stats(&self) -> AgentStats;
}

#[derive(Debug, Clone)]
pub struct State {
    pub id: String,
    pub features: Vec<f64>,
    pub metadata: HashMap<String, String>,
}

impl State {
    pub fn new(id: impl Into<String>, features: Vec<f64>) -> Self {
        Self {
            id: id.into(),
            features,
            metadata: HashMap::new(),
        }
    }

    pub fn key(&self) -> String {
        format!("{}:{:?}", self.id, self.features)
    }

    pub fn available_actions(&self) -> Vec<Action> {
        vec![
            Action::new("noop", vec![]),
            Action::new("optimize", vec![0.1]),
            Action::new("scale_up", vec![1.0]),
            Action::new("scale_down", vec![-1.0]),
        ]
    }

    pub fn with_metadata(mut self, key: impl Into<String>, value: impl Into<String>) -> Self {
        self.metadata.insert(key.into(), value.into());
        self
    }
}

#[derive(Debug, Clone)]
pub struct Action {
    pub id: String,
    pub parameters: Vec<f64>,
    pub category: ActionCategory,
}

impl Action {
    pub fn new(id: impl Into<String>, parameters: Vec<f64>) -> Self {
        Self {
            id: id.into(),
            parameters,
            category: ActionCategory::General,
        }
    }

    pub fn with_category(mut self, category: ActionCategory) -> Self {
        self.category = category;
        self
    }

    pub fn key(&self) -> String {
        format!("{}:{:?}", self.id, self.parameters)
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum ActionCategory {
    General,
    Infrastructure,
    Security,
    Optimization,
    Healing,
    Exploration,
}

#[derive(Debug, Clone)]
pub struct Reward {
    pub value: f64,
    pub previous_state: State,
    pub reason: RewardReason,
}

impl Reward {
    pub fn new(value: f64, previous_state: State, reason: RewardReason) -> Self {
        Self {
            value,
            previous_state,
            reason,
        }
    }

    pub fn positive(value: f64, previous_state: State) -> Self {
        Self::new(value, previous_state, RewardReason::Success)
    }

    pub fn negative(value: f64, previous_state: State) -> Self {
        Self::new(-value, previous_state, RewardReason::Failure)
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum RewardReason {
    Success,
    Failure,
    Improvement,
    Regression,
    Timeout,
    CostReduction,
    PerformanceGain,
    SecurityThreatBlocked,
}

pub struct Environment {
    current_state: State,
    step_count: u64,
    episode_reward: f64,
}

impl Environment {
    pub fn new(initial_state: State) -> Self {
        Self {
            current_state: initial_state,
            step_count: 0,
            episode_reward: 0.0,
        }
    }

    pub fn reset(&mut self, new_state: State) -> State {
        self.current_state = new_state;
        self.step_count = 0;
        self.episode_reward = 0.0;
        self.current_state.clone()
    }

    pub fn step(&mut self, action: &Action) -> (State, f64, bool) {
        let reward = self.calculate_reward(action);
        self.episode_reward += reward;
        self.step_count += 1;

        self.current_state = self.transition_state(action);

        let done = self.is_terminal();

        (self.current_state.clone(), reward, done)
    }

    pub fn get_state(&self) -> &State {
        &self.current_state
    }

    pub fn get_episode_reward(&self) -> f64 {
        self.episode_reward
    }

    pub fn get_step_count(&self) -> u64 {
        self.step_count
    }

    fn calculate_reward(&self, action: &Action) -> f64 {
        match action.category {
            ActionCategory::Infrastructure => {
                if action.id == "scale_up" {
                    -1.0
                } else if action.id == "scale_down" {
                    1.0
                } else {
                    0.0
                }
            }
            ActionCategory::Security => 5.0,
            ActionCategory::Optimization => 2.0,
            ActionCategory::Healing => 3.0,
            _ => 0.0,
        }
    }

    fn transition_state(&self, action: &Action) -> State {
        let mut new_features = self.current_state.features.clone();

        if !action.parameters.is_empty() {
            for (i, param) in action.parameters.iter().enumerate() {
                if i < new_features.len() {
                    new_features[i] += param;
                }
            }
        }

        State::new(
            format!("{}_step{}", self.current_state.id, self.step_count),
            new_features,
        )
        .with_metadata("action", &action.id)
    }

    fn is_terminal(&self) -> bool {
        self.step_count >= 100
    }
}

pub struct Episode {
    pub states: Vec<State>,
    pub actions: Vec<Action>,
    pub rewards: Vec<f64>,
    pub total_reward: f64,
}

impl Episode {
    pub fn new() -> Self {
        Self {
            states: Vec::new(),
            actions: Vec::new(),
            rewards: Vec::new(),
            total_reward: 0.0,
        }
    }

    pub fn add_step(&mut self, state: State, action: Action, reward: f64) {
        self.states.push(state);
        self.actions.push(action);
        self.rewards.push(reward);
        self.total_reward += reward;
    }

    pub fn calculate_returns(&self, discount_factor: f64) -> Vec<f64> {
        let mut returns = Vec::with_capacity(self.rewards.len());
        let mut cumulative_return = 0.0;

        for reward in self.rewards.iter().rev() {
            cumulative_return = reward + discount_factor * cumulative_return;
            returns.push(cumulative_return);
        }

        returns.reverse();
        returns
    }

    pub fn len(&self) -> usize {
        self.states.len()
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }
}

impl Default for Episode {
    fn default() -> Self {
        Self::new()
    }
}

pub struct Trajectory {
    pub episodes: Vec<Episode>,
    pub best_episode: Option<usize>,
}

impl Trajectory {
    pub fn new() -> Self {
        Self {
            episodes: Vec::new(),
            best_episode: None,
        }
    }

    pub fn add_episode(&mut self, episode: Episode) {
        let idx = self.episodes.len();

        if self.best_episode.is_none()
            || episode.total_reward > self.episodes[self.best_episode.unwrap()].total_reward
        {
            self.best_episode = Some(idx);
        }

        self.episodes.push(episode);
    }

    pub fn get_best_episode(&self) -> Option<&Episode> {
        self.best_episode.map(|idx| &self.episodes[idx])
    }

    pub fn average_reward(&self) -> f64 {
        if self.episodes.is_empty() {
            return 0.0;
        }

        self.episodes.iter().map(|e| e.total_reward).sum::<f64>() / self.episodes.len() as f64
    }
}

impl Default for Trajectory {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_state() {
        let state = State::new("test", vec![1.0, 2.0, 3.0]);
        assert_eq!(state.id, "test");
        assert_eq!(state.features.len(), 3);
    }

    #[test]
    fn test_action() {
        let action = Action::new("scale", vec![1.0]).with_category(ActionCategory::Infrastructure);
        assert_eq!(action.id, "scale");
        assert_eq!(action.category, ActionCategory::Infrastructure);
    }

    #[test]
    fn test_reward() {
        let state = State::new("s1", vec![]);
        let reward = Reward::positive(10.0, state);
        assert_eq!(reward.value, 10.0);
    }

    #[test]
    fn test_episode() {
        let mut episode = Episode::new();
        let state = State::new("s1", vec![]);
        let action = Action::new("a1", vec![]);

        episode.add_step(state, action, 1.0);
        assert_eq!(episode.len(), 1);
        assert_eq!(episode.total_reward, 1.0);
    }

    #[test]
    fn test_trajectory() {
        let mut traj = Trajectory::new();
        let mut ep1 = Episode::new();
        let mut ep2 = Episode::new();

        ep1.add_step(State::new("s1", vec![]), Action::new("a1", vec![]), 5.0);
        ep2.add_step(State::new("s2", vec![]), Action::new("a2", vec![]), 10.0);

        traj.add_episode(ep1);
        traj.add_episode(ep2);

        assert_eq!(traj.best_episode, Some(1));
    }
}
