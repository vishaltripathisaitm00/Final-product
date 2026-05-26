use crate::{reinforcement::*, AgentStats};
use ndarray::Array1;

pub struct PolicyGradient {
    #[allow(dead_code)]
    theta: Array1<f64>,
    #[allow(dead_code)]
    learning_rate: f64,
    episode_count: u64,
    total_reward: f64,
}

impl PolicyGradient {
    pub fn new(num_features: usize, learning_rate: f64) -> Self {
        Self {
            theta: Array1::zeros(num_features),
            learning_rate,
            episode_count: 0,
            total_reward: 0.0,
        }
    }

    #[allow(dead_code)]
    fn softmax(&self, values: &Array1<f64>) -> Array1<f64> {
        let exp_values = values.mapv(|v| v.exp());
        let sum_exp = exp_values.sum();
        exp_values / sum_exp
    }

    #[allow(dead_code)]
    fn policy(&self, state: &State) -> Array1<f64> {
        let features = Array1::from(state.features.clone());
        let logits = &features * &self.theta;
        self.softmax(&logits)
    }
}

impl ReinforcementLearningAgent for PolicyGradient {
    fn train(&mut self, _state: State, _reward: Reward) -> anyhow::Result<Option<Action>> {
        self.episode_count += 1;
        Ok(None)
    }

    fn select_action(&mut self, _state: &State) -> Option<Action> {
        Some(Action::new("policy_action", vec![]))
    }

    fn get_stats(&self) -> AgentStats {
        AgentStats {
            name: "PolicyGradient".to_string(),
            episode_count: self.episode_count,
            total_reward: self.total_reward,
            average_reward: 0.0,
            exploration_rate: 0.0,
        }
    }
}

pub struct ActorCritic {
    actor: PolicyGradient,
    critic_weights: Array1<f64>,
    value_learning_rate: f64,
}

impl ActorCritic {
    pub fn new(num_features: usize, actor_lr: f64, critic_lr: f64) -> Self {
        Self {
            actor: PolicyGradient::new(num_features, actor_lr),
            critic_weights: Array1::zeros(num_features),
            value_learning_rate: critic_lr,
        }
    }

    fn estimate_value(&self, state: &State) -> f64 {
        let features = Array1::from(state.features.clone());
        features.dot(&self.critic_weights)
    }
}

impl ReinforcementLearningAgent for ActorCritic {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>> {
        self.actor.train(state.clone(), reward.clone())?;

        let current_value = self.estimate_value(&state);
        let td_error = reward.value - current_value;

        let features = Array1::from(state.features);
        self.critic_weights =
            &self.critic_weights + self.value_learning_rate * td_error * &features;

        Ok(None)
    }

    fn select_action(&mut self, state: &State) -> Option<Action> {
        self.actor.select_action(state)
    }

    fn get_stats(&self) -> AgentStats {
        self.actor.get_stats()
    }
}

pub struct PPO {
    policy: PolicyGradient,
    #[allow(dead_code)]
    old_policy: PolicyGradient,
    clip_epsilon: f64,
    value_function: Array1<f64>,
}

impl PPO {
    pub fn new(num_features: usize, learning_rate: f64) -> Self {
        let policy = PolicyGradient::new(num_features, learning_rate);
        let old_policy = PolicyGradient::new(num_features, learning_rate);

        Self {
            policy,
            old_policy,
            clip_epsilon: 0.2,
            value_function: Array1::zeros(num_features),
        }
    }

    fn compute_advantage(&self, state: &State, reward: f64, next_state: &State) -> f64 {
        let current_value = self
            .value_function
            .dot(&Array1::from(state.features.clone()));
        let next_value = self
            .value_function
            .dot(&Array1::from(next_state.features.clone()));

        reward + 0.99 * next_value - current_value
    }
}

impl ReinforcementLearningAgent for PPO {
    fn train(&mut self, state: State, reward: Reward) -> anyhow::Result<Option<Action>> {
        let advantage = self.compute_advantage(&reward.previous_state, reward.value, &state);

        let ratio: f64 = 1.0;
        let clipped = ratio.clamp(1.0 - self.clip_epsilon, 1.0 + self.clip_epsilon);

        let _loss = -(advantage * ratio.min(clipped));

        self.policy.episode_count += 1;

        Ok(None)
    }

    fn select_action(&mut self, state: &State) -> Option<Action> {
        self.policy.select_action(state)
    }

    fn get_stats(&self) -> AgentStats {
        self.policy.get_stats()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reinforcement::{Reward, RewardReason};

    fn s(id: &str, features: Vec<f64>) -> State {
        State::new(id, features)
    }

    // ── PolicyGradient ───────────────────────────────────────────────────

    #[test]
    fn policy_gradient_new() {
        let pg = PolicyGradient::new(4, 0.01);
        assert_eq!(pg.theta.len(), 4);
        assert_eq!(pg.learning_rate, 0.01);
        assert_eq!(pg.episode_count, 0);
        assert_eq!(pg.total_reward, 0.0);
    }

    #[test]
    fn policy_gradient_train_increments_episode() {
        let mut pg = PolicyGradient::new(2, 0.01);
        let reward = Reward::new(1.0, s("s0", vec![0.1, 0.2]), RewardReason::Success);
        pg.train(s("s1", vec![0.3, 0.4]), reward).unwrap();
        assert_eq!(pg.episode_count, 1);
    }

    #[test]
    fn policy_gradient_select_action_returns_action() {
        let mut pg = PolicyGradient::new(2, 0.01);
        let action = pg.select_action(&s("s0", vec![0.5, 0.5]));
        assert!(action.is_some());
        assert_eq!(action.unwrap().id, "policy_action");
    }

    #[test]
    fn policy_gradient_get_stats_name() {
        let pg = PolicyGradient::new(3, 0.001);
        let stats = pg.get_stats();
        assert_eq!(stats.name, "PolicyGradient");
        assert_eq!(stats.episode_count, 0);
        assert_eq!(stats.exploration_rate, 0.0);
    }

    // ── ActorCritic ──────────────────────────────────────────────────────

    #[test]
    fn actor_critic_new() {
        let ac = ActorCritic::new(3, 0.01, 0.005);
        assert_eq!(ac.critic_weights.len(), 3);
        assert_eq!(ac.value_learning_rate, 0.005);
    }

    #[test]
    fn actor_critic_estimate_value_initial_is_zero() {
        let ac = ActorCritic::new(3, 0.01, 0.005);
        let v = ac.estimate_value(&s("s0", vec![1.0, 2.0, 3.0]));
        assert_eq!(v, 0.0);
    }

    #[test]
    fn actor_critic_train_updates_critic_weights() {
        let mut ac = ActorCritic::new(2, 0.01, 1.0);
        let reward = Reward::new(5.0, s("s0", vec![1.0, 0.0]), RewardReason::Improvement);
        ac.train(s("s1", vec![1.0, 0.0]), reward).unwrap();
        // After training, critic_weights should be non-zero
        let val = ac.estimate_value(&s("s1", vec![1.0, 0.0]));
        // Initial value was 0, reward was 5.0, td_error=5.0, update = 1.0 * 5.0 * [1,0] = [5,0]
        assert!((val - 5.0).abs() < 1e-6);
    }

    #[test]
    fn actor_critic_select_action_delegates_to_actor() {
        let mut ac = ActorCritic::new(2, 0.01, 0.005);
        let action = ac.select_action(&s("s0", vec![0.1, 0.2]));
        assert!(action.is_some());
    }

    #[test]
    fn actor_critic_get_stats_name() {
        let ac = ActorCritic::new(4, 0.01, 0.005);
        let stats = ac.get_stats();
        assert_eq!(stats.name, "PolicyGradient");
    }

    // ── PPO ─────────────────────────────────────────────────────────────

    #[test]
    fn ppo_new() {
        let ppo = PPO::new(5, 0.001);
        assert_eq!(ppo.clip_epsilon, 0.2);
        assert_eq!(ppo.value_function.len(), 5);
    }

    #[test]
    fn ppo_compute_advantage_initial_zero_value() {
        let ppo = PPO::new(2, 0.001);
        // With zero value function, advantage = reward + 0.99 * 0 - 0 = reward
        let adv = ppo.compute_advantage(&s("s0", vec![0.0, 0.0]), 3.0, &s("s1", vec![0.0, 0.0]));
        assert!((adv - 3.0).abs() < 1e-9);
    }

    #[test]
    fn ppo_train_increments_episode_count() {
        let mut ppo = PPO::new(2, 0.001);
        let reward = Reward::new(1.0, s("s0", vec![0.0, 0.0]), RewardReason::Success);
        ppo.train(s("s1", vec![0.0, 0.0]), reward).unwrap();
        assert_eq!(ppo.policy.episode_count, 1);
    }

    #[test]
    fn ppo_select_action_returns_policy_action() {
        let mut ppo = PPO::new(2, 0.001);
        let a = ppo.select_action(&s("s0", vec![0.1, 0.2]));
        assert!(a.is_some());
    }

    #[test]
    fn ppo_get_stats_name() {
        let ppo = PPO::new(3, 0.001);
        assert_eq!(ppo.get_stats().name, "PolicyGradient");
    }
}
