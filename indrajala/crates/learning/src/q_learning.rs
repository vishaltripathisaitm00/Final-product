use crate::{reinforcement::*, AgentStats};
use rand::Rng;
use std::collections::HashMap;

pub struct QLearning {
    q_table: HashMap<(String, String), f64>,
    learning_rate: f64,
    discount_factor: f64,
    exploration_rate: f64,
    exploration_decay: f64,
    min_exploration_rate: f64,
    episode_count: u64,
    total_reward: f64,
}

impl QLearning {
    pub fn new(learning_rate: f64, discount_factor: f64, exploration_rate: f64) -> Self {
        Self {
            q_table: HashMap::new(),
            learning_rate,
            discount_factor,
            exploration_rate,
            exploration_decay: 0.995,
            min_exploration_rate: 0.01,
            episode_count: 0,
            total_reward: 0.0,
        }
    }

    pub fn get_q_value(&self, state: &State, action: &Action) -> f64 {
        self.q_table
            .get(&(state.key(), action.key()))
            .copied()
            .unwrap_or(0.0)
    }

    pub fn update_q_value(
        &mut self,
        state: &State,
        action: &Action,
        reward: f64,
        next_state: &State,
    ) {
        let current_q = self.get_q_value(state, action);
        let max_next_q = self.get_max_q_value(next_state);

        let new_q = current_q
            + self.learning_rate * (reward + self.discount_factor * max_next_q - current_q);

        self.q_table.insert((state.key(), action.key()), new_q);
    }

    pub fn get_max_q_value(&self, state: &State) -> f64 {
        state
            .available_actions()
            .iter()
            .map(|a| self.get_q_value(state, a))
            .fold(f64::NEG_INFINITY, f64::max)
            .max(0.0)
    }

    pub fn get_best_action(&self, state: &State) -> Option<Action> {
        let actions = state.available_actions();
        if actions.is_empty() {
            return None;
        }

        actions.into_iter().max_by(|a, b| {
            let qa = self.get_q_value(state, a);
            let qb = self.get_q_value(state, b);
            qa.partial_cmp(&qb).unwrap()
        })
    }

    pub fn decay_exploration(&mut self) {
        self.exploration_rate =
            (self.exploration_rate * self.exploration_decay).max(self.min_exploration_rate);
    }

    pub fn q_table_size(&self) -> usize {
        self.q_table.len()
    }
}

impl ReinforcementLearningAgent for QLearning {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>> {
        self.episode_count += 1;
        self.total_reward += reward.value;

        let action = self.select_action(&state);

        if let Some(ref a) = action {
            self.update_q_value(&reward.previous_state, a, reward.value, &state);
        }

        self.decay_exploration();

        Ok(action)
    }

    fn select_action(&mut self, state: &State) -> Option<Action> {
        let mut rng = rand::thread_rng();

        if rng.gen::<f64>() < self.exploration_rate {
            let actions = state.available_actions();
            if actions.is_empty() {
                return None;
            }
            let idx = rng.gen_range(0..actions.len());
            Some(actions[idx].clone())
        } else {
            self.get_best_action(state)
        }
    }

    fn get_stats(&self) -> AgentStats {
        AgentStats {
            name: "QLearning".to_string(),
            episode_count: self.episode_count,
            total_reward: self.total_reward,
            average_reward: if self.episode_count > 0 {
                self.total_reward / self.episode_count as f64
            } else {
                0.0
            },
            exploration_rate: self.exploration_rate,
        }
    }
}

pub struct DoubleQLearning {
    q1: QLearning,
    q2: QLearning,
    use_first: bool,
}

impl DoubleQLearning {
    pub fn new(learning_rate: f64, discount_factor: f64, exploration_rate: f64) -> Self {
        Self {
            q1: QLearning::new(learning_rate, discount_factor, exploration_rate),
            q2: QLearning::new(learning_rate, discount_factor, exploration_rate),
            use_first: true,
        }
    }

    pub fn get_q_value(&self, state: &State, action: &Action) -> f64 {
        (self.q1.get_q_value(state, action) + self.q2.get_q_value(state, action)) / 2.0
    }
}

impl ReinforcementLearningAgent for DoubleQLearning {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>> {
        let mut rng = rand::thread_rng();

        if rng.gen::<bool>() {
            let action = self.q1.select_action(&reward.previous_state);
            if let Some(ref a) = action {
                let max_q2 = self.q2.get_max_q_value(&state);
                let current_q1 = self.q1.get_q_value(&reward.previous_state, a);
                let new_q = current_q1
                    + self.q1.learning_rate
                        * (reward.value + self.q1.discount_factor * max_q2 - current_q1);
                self.q1
                    .q_table
                    .insert((reward.previous_state.key(), a.key()), new_q);
            }
        } else {
            let action = self.q2.select_action(&reward.previous_state);
            if let Some(ref a) = action {
                let max_q1 = self.q1.get_max_q_value(&state);
                let current_q2 = self.q2.get_q_value(&reward.previous_state, a);
                let new_q = current_q2
                    + self.q2.learning_rate
                        * (reward.value + self.q2.discount_factor * max_q1 - current_q2);
                self.q2
                    .q_table
                    .insert((reward.previous_state.key(), a.key()), new_q);
            }
        }

        self.q1.episode_count += 1;
        self.q2.episode_count += 1;

        Ok(self.select_action(&state))
    }

    fn select_action(&mut self, state: &State) -> Option<Action> {
        if self.use_first {
            self.q1.select_action(state)
        } else {
            self.q2.select_action(state)
        }
    }

    fn get_stats(&self) -> AgentStats {
        AgentStats {
            name: "DoubleQLearning".to_string(),
            episode_count: self.q1.episode_count,
            total_reward: self.q1.total_reward + self.q2.total_reward,
            average_reward: (self.q1.total_reward + self.q2.total_reward)
                / (2.0 * self.q1.episode_count as f64),
            exploration_rate: self.q1.exploration_rate,
        }
    }
}

pub struct DuelingQLearning {
    q_learning: QLearning,
    value_stream: HashMap<String, f64>,
    advantage_stream: HashMap<(String, String), f64>,
}

impl DuelingQLearning {
    pub fn new(learning_rate: f64, discount_factor: f64, exploration_rate: f64) -> Self {
        Self {
            q_learning: QLearning::new(learning_rate, discount_factor, exploration_rate),
            value_stream: HashMap::new(),
            advantage_stream: HashMap::new(),
        }
    }

    fn get_value(&self, state: &State) -> f64 {
        self.value_stream.get(&state.key()).copied().unwrap_or(0.0)
    }

    fn get_advantage(&self, state: &State, action: &Action) -> f64 {
        self.advantage_stream
            .get(&(state.key(), action.key()))
            .copied()
            .unwrap_or(0.0)
    }

    fn update_streams(&mut self, state: &State, action: &Action, reward: f64, next_state: &State) {
        let v = self.get_value(state);
        let a = self.get_advantage(state, action);
        let current_q = v + a;

        let next_v = self.get_value(next_state);
        let actions = next_state.available_actions();
        let mean_advantage: f64 = if actions.is_empty() {
            0.0
        } else {
            actions
                .iter()
                .map(|a| self.get_advantage(next_state, a))
                .sum::<f64>()
                / actions.len() as f64
        };

        let target = reward + self.q_learning.discount_factor * (next_v + mean_advantage);
        let td_error = target - current_q;

        let new_v = v + self.q_learning.learning_rate * td_error;
        let new_a = a + self.q_learning.learning_rate * td_error;

        self.value_stream.insert(state.key(), new_v);
        self.advantage_stream
            .insert((state.key(), action.key()), new_a);
    }
}

impl ReinforcementLearningAgent for DuelingQLearning {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>> {
        let action = self.select_action(&reward.previous_state);

        if let Some(ref a) = action {
            self.update_streams(&reward.previous_state, a, reward.value, &state);

            let v = self.get_value(&state);
            let adv = self.get_advantage(&state, a);
            self.q_learning
                .q_table
                .insert((state.key(), a.key()), v + adv);
        }

        self.q_learning.episode_count += 1;
        self.q_learning.decay_exploration();

        Ok(action)
    }

    fn select_action(&mut self, state: &State) -> Option<Action> {
        self.q_learning.select_action(state)
    }

    fn get_stats(&self) -> AgentStats {
        self.q_learning.get_stats()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reinforcement::{Action, Reward, RewardReason, State};

    fn s(id: &str) -> State {
        State::new(id, vec![0.5])
    }
    fn a(id: &str) -> Action {
        Action::new(id, vec![])
    }

    // ── QLearning::new ──────────────────────────────────────────────────

    #[test]
    fn q_learning_new_initial_state() {
        let q = QLearning::new(0.1, 0.99, 0.5);
        assert_eq!(q.q_table_size(), 0);
        assert_eq!(q.episode_count, 0);
        assert_eq!(q.total_reward, 0.0);
        assert_eq!(q.learning_rate, 0.1);
        assert_eq!(q.discount_factor, 0.99);
        assert_eq!(q.exploration_rate, 0.5);
    }

    #[test]
    fn get_q_value_defaults_to_zero_for_unknown() {
        let q = QLearning::new(0.1, 0.99, 0.5);
        assert_eq!(q.get_q_value(&s("s0"), &a("noop")), 0.0);
    }

    #[test]
    fn update_and_retrieve_q_value() {
        let mut q = QLearning::new(1.0, 0.0, 0.0);
        let state = s("s1");
        let action = a("act1");
        let next = s("s2");
        // With lr=1.0 and gamma=0.0: new_q = 0 + 1.0*(5.0 + 0*0 - 0) = 5.0
        q.update_q_value(&state, &action, 5.0, &next);
        assert!((q.get_q_value(&state, &action) - 5.0).abs() < 1e-9);
    }

    #[test]
    fn get_max_q_value_no_actions_returns_zero() {
        let q = QLearning::new(0.1, 0.99, 0.5);
        // Empty state still has available_actions (4 hardcoded) so fold returns max(0, all zeros) = 0
        let val = q.get_max_q_value(&s("empty"));
        assert_eq!(val, 0.0);
    }

    #[test]
    fn get_best_action_returns_none_not_possible_with_fixed_actions() {
        // available_actions always returns 4 actions, so best is Some
        let q = QLearning::new(0.1, 0.99, 0.0);
        let best = q.get_best_action(&s("s1"));
        assert!(best.is_some());
    }

    #[test]
    fn q_learning_decay_exploration_reduces_rate() {
        let mut q = QLearning::new(0.1, 0.99, 0.5);
        let initial = q.exploration_rate;
        q.decay_exploration();
        assert!(q.exploration_rate < initial);
        assert!(q.exploration_rate >= q.min_exploration_rate);
    }

    #[test]
    fn q_learning_decay_does_not_go_below_min() {
        let mut q = QLearning::new(0.1, 0.99, 0.01);
        for _ in 0..100 {
            q.decay_exploration();
        }
        assert!((q.exploration_rate - 0.01).abs() < 1e-9);
    }

    #[test]
    fn get_stats_returns_correct_name() {
        let q = QLearning::new(0.1, 0.99, 0.5);
        let stats = q.get_stats();
        assert_eq!(stats.name, "QLearning");
        assert_eq!(stats.episode_count, 0);
        assert_eq!(stats.average_reward, 0.0);
    }

    #[test]
    fn q_table_grows_on_update() {
        let mut q = QLearning::new(0.1, 0.99, 0.0);
        assert_eq!(q.q_table_size(), 0);
        q.update_q_value(&s("s1"), &a("act"), 1.0, &s("s2"));
        assert_eq!(q.q_table_size(), 1);
        q.update_q_value(&s("s2"), &a("act2"), 2.0, &s("s3"));
        assert_eq!(q.q_table_size(), 2);
    }

    #[test]
    fn train_increments_episode_count_and_total_reward() {
        let mut q = QLearning::new(0.1, 0.99, 0.0);
        let reward = Reward::new(3.0, s("s0"), RewardReason::Success);
        q.train(s("s1"), reward).unwrap();
        assert_eq!(q.episode_count, 1);
        assert_eq!(q.total_reward, 3.0);
    }

    // ── DoubleQLearning ─────────────────────────────────────────────────

    #[test]
    fn double_q_learning_new_initial_state() {
        let dq = DoubleQLearning::new(0.1, 0.99, 0.5);
        assert_eq!(dq.q1.q_table_size(), 0);
        assert_eq!(dq.q2.q_table_size(), 0);
        assert!(dq.use_first);
    }

    #[test]
    fn double_q_learning_get_q_value_is_average() {
        let mut dq = DoubleQLearning::new(1.0, 0.0, 0.0);
        // Set q1 and q2 table entries manually via update_q_value
        dq.q1.update_q_value(&s("s"), &a("a"), 4.0, &s("n"));
        dq.q2.update_q_value(&s("s"), &a("a"), 6.0, &s("n"));
        let avg = dq.get_q_value(&s("s"), &a("a"));
        // Expected: (4.0 + 6.0) / 2 = 5.0 (approximate, due to Bellman)
        // With lr=1.0, gamma=0: q1 stores 4.0, q2 stores 6.0, avg=5.0
        assert!((avg - 5.0).abs() < 0.5);
    }

    #[test]
    fn double_q_learning_get_stats_name() {
        let dq = DoubleQLearning::new(0.1, 0.99, 0.5);
        let stats = dq.get_stats();
        assert_eq!(stats.name, "DoubleQLearning");
    }

    #[test]
    fn double_q_learning_train_increments_episode_counts() {
        let mut dq = DoubleQLearning::new(0.1, 0.99, 0.0);
        let reward = Reward::new(1.0, s("s0"), RewardReason::Success);
        dq.train(s("s1"), reward).unwrap();
        assert_eq!(dq.q1.episode_count, 1);
        assert_eq!(dq.q2.episode_count, 1);
    }

    // ── DuelingQLearning ────────────────────────────────────────────────

    #[test]
    fn dueling_q_learning_new_initial_state() {
        let dql = DuelingQLearning::new(0.1, 0.99, 0.5);
        assert!(dql.value_stream.is_empty());
        assert!(dql.advantage_stream.is_empty());
        assert_eq!(dql.q_learning.q_table_size(), 0);
    }

    #[test]
    fn dueling_get_value_defaults_to_zero() {
        let dql = DuelingQLearning::new(0.1, 0.99, 0.5);
        assert_eq!(dql.get_value(&s("unseen")), 0.0);
    }

    #[test]
    fn dueling_get_advantage_defaults_to_zero() {
        let dql = DuelingQLearning::new(0.1, 0.99, 0.5);
        assert_eq!(dql.get_advantage(&s("s"), &a("a")), 0.0);
    }

    #[test]
    fn dueling_train_increments_episode_count() {
        let mut dql = DuelingQLearning::new(0.1, 0.99, 0.0);
        let reward = Reward::new(2.0, s("s0"), RewardReason::Improvement);
        dql.train(s("s1"), reward).unwrap();
        assert_eq!(dql.q_learning.episode_count, 1);
    }
}
