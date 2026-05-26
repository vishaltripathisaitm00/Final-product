use rand::Rng;
use statrs::distribution::{Beta, ContinuousCDF};

pub trait MultiArmedBandit: Send + Sync {
    fn select_arm(&mut self) -> usize;
    fn update(&mut self, arm: usize, reward: f64);
    fn get_arm_stats(&self, arm: usize) -> ArmStats;
}

#[derive(Debug, Clone, Copy)]
pub struct ArmStats {
    pub pulls: u64,
    pub total_reward: f64,
    pub average_reward: f64,
}

pub struct UCB1 {
    num_arms: usize,
    pulls: Vec<u64>,
    rewards: Vec<f64>,
    total_pulls: u64,
    exploration_constant: f64,
}

impl UCB1 {
    pub fn new(num_arms: usize) -> Self {
        Self {
            num_arms,
            pulls: vec![0; num_arms],
            rewards: vec![0.0; num_arms],
            total_pulls: 0,
            exploration_constant: 2.0_f64.sqrt(),
        }
    }

    pub fn with_exploration_constant(mut self, c: f64) -> Self {
        self.exploration_constant = c;
        self
    }
}

impl MultiArmedBandit for UCB1 {
    fn select_arm(&mut self) -> usize {
        let mut best_arm = 0;
        let mut best_score = f64::NEG_INFINITY;

        for arm in 0..self.num_arms {
            let score = if self.pulls[arm] == 0 {
                f64::INFINITY
            } else {
                let avg_reward = self.rewards[arm] / self.pulls[arm] as f64;
                let exploration = self.exploration_constant
                    * ((self.total_pulls as f64).ln() / self.pulls[arm] as f64).sqrt();
                avg_reward + exploration
            };

            if score > best_score {
                best_score = score;
                best_arm = arm;
            }
        }

        best_arm
    }

    fn update(&mut self, arm: usize, reward: f64) {
        if arm < self.num_arms {
            self.pulls[arm] += 1;
            self.rewards[arm] += reward;
            self.total_pulls += 1;
        }
    }

    fn get_arm_stats(&self, arm: usize) -> ArmStats {
        if arm < self.num_arms {
            ArmStats {
                pulls: self.pulls[arm],
                total_reward: self.rewards[arm],
                average_reward: if self.pulls[arm] > 0 {
                    self.rewards[arm] / self.pulls[arm] as f64
                } else {
                    0.0
                },
            }
        } else {
            ArmStats {
                pulls: 0,
                total_reward: 0.0,
                average_reward: 0.0,
            }
        }
    }
}

pub struct ThompsonSampling {
    num_arms: usize,
    alpha: Vec<f64>,
    beta: Vec<f64>,
}

impl ThompsonSampling {
    pub fn new(num_arms: usize) -> Self {
        Self {
            num_arms,
            alpha: vec![1.0; num_arms],
            beta: vec![1.0; num_arms],
        }
    }

    fn sample_beta(&self, alpha: f64, beta: f64) -> f64 {
        let dist = Beta::new(alpha, beta).unwrap();
        let mut rng = rand::thread_rng();
        dist.inverse_cdf(rng.gen())
    }
}

impl MultiArmedBandit for ThompsonSampling {
    fn select_arm(&mut self) -> usize {
        let mut best_arm = 0;
        let mut best_sample = f64::NEG_INFINITY;

        for arm in 0..self.num_arms {
            let sample = self.sample_beta(self.alpha[arm], self.beta[arm]);
            if sample > best_sample {
                best_sample = sample;
                best_arm = arm;
            }
        }

        best_arm
    }

    fn update(&mut self, arm: usize, reward: f64) {
        if arm < self.num_arms {
            self.alpha[arm] += reward;
            self.beta[arm] += 1.0 - reward;
        }
    }

    fn get_arm_stats(&self, arm: usize) -> ArmStats {
        if arm < self.num_arms {
            let expected_value = self.alpha[arm] / (self.alpha[arm] + self.beta[arm]);
            ArmStats {
                pulls: (self.alpha[arm] + self.beta[arm] - 2.0) as u64,
                total_reward: expected_value * (self.alpha[arm] - 1.0),
                average_reward: expected_value,
            }
        } else {
            ArmStats {
                pulls: 0,
                total_reward: 0.0,
                average_reward: 0.0,
            }
        }
    }
}

pub struct EpsilonGreedy {
    num_arms: usize,
    epsilon: f64,
    pulls: Vec<u64>,
    rewards: Vec<f64>,
}

impl EpsilonGreedy {
    pub fn new(num_arms: usize, epsilon: f64) -> Self {
        Self {
            num_arms,
            epsilon,
            pulls: vec![0; num_arms],
            rewards: vec![0.0; num_arms],
        }
    }
}

impl MultiArmedBandit for EpsilonGreedy {
    fn select_arm(&mut self) -> usize {
        let mut rng = rand::thread_rng();

        if rng.gen::<f64>() < self.epsilon {
            rng.gen_range(0..self.num_arms)
        } else {
            let mut best_arm = 0;
            let mut best_avg = f64::NEG_INFINITY;

            for arm in 0..self.num_arms {
                let avg = if self.pulls[arm] > 0 {
                    self.rewards[arm] / self.pulls[arm] as f64
                } else {
                    0.0
                };

                if avg > best_avg {
                    best_avg = avg;
                    best_arm = arm;
                }
            }

            best_arm
        }
    }

    fn update(&mut self, arm: usize, reward: f64) {
        if arm < self.num_arms {
            self.pulls[arm] += 1;
            self.rewards[arm] += reward;
        }
    }

    fn get_arm_stats(&self, arm: usize) -> ArmStats {
        if arm < self.num_arms {
            ArmStats {
                pulls: self.pulls[arm],
                total_reward: self.rewards[arm],
                average_reward: if self.pulls[arm] > 0 {
                    self.rewards[arm] / self.pulls[arm] as f64
                } else {
                    0.0
                },
            }
        } else {
            ArmStats {
                pulls: 0,
                total_reward: 0.0,
                average_reward: 0.0,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── UCB1 ─────────────────────────────────────────────────────────────

    #[test]
    fn ucb1_new_all_pulls_zero() {
        let b = UCB1::new(3);
        assert_eq!(b.pulls, vec![0, 0, 0]);
        assert_eq!(b.rewards, vec![0.0, 0.0, 0.0]);
        assert_eq!(b.total_pulls, 0);
        assert_eq!(b.num_arms, 3);
    }

    #[test]
    fn ucb1_with_exploration_constant_updates_field() {
        let b = UCB1::new(4).with_exploration_constant(1.0);
        assert_eq!(b.exploration_constant, 1.0);
    }

    #[test]
    fn ucb1_select_arm_with_no_pulls_picks_first_arm() {
        let mut b = UCB1::new(5);
        // All arms have INFINITY score; first one wins
        let arm = b.select_arm();
        assert_eq!(arm, 0);
    }

    #[test]
    fn ucb1_update_tracks_pulls_and_rewards() {
        let mut b = UCB1::new(3);
        b.update(0, 1.0);
        b.update(0, 0.5);
        b.update(1, 2.0);
        assert_eq!(b.pulls[0], 2);
        assert_eq!(b.pulls[1], 1);
        assert_eq!(b.total_pulls, 3);
        assert!((b.rewards[0] - 1.5).abs() < 1e-9);
    }

    #[test]
    fn ucb1_update_out_of_range_arm_ignored() {
        let mut b = UCB1::new(3);
        b.update(10, 5.0);
        assert_eq!(b.total_pulls, 0);
    }

    #[test]
    fn ucb1_get_arm_stats_zero_pulls() {
        let b = UCB1::new(3);
        let stats = b.get_arm_stats(1);
        assert_eq!(stats.pulls, 0);
        assert_eq!(stats.total_reward, 0.0);
        assert_eq!(stats.average_reward, 0.0);
    }

    #[test]
    fn ucb1_get_arm_stats_with_pulls() {
        let mut b = UCB1::new(3);
        b.update(2, 4.0);
        b.update(2, 6.0);
        let stats = b.get_arm_stats(2);
        assert_eq!(stats.pulls, 2);
        assert!((stats.total_reward - 10.0).abs() < 1e-9);
        assert!((stats.average_reward - 5.0).abs() < 1e-9);
    }

    #[test]
    fn ucb1_get_arm_stats_out_of_bounds() {
        let b = UCB1::new(3);
        let stats = b.get_arm_stats(99);
        assert_eq!(stats.pulls, 0);
        assert_eq!(stats.total_reward, 0.0);
    }

    #[test]
    fn ucb1_prefers_higher_reward_arm_after_pulls() {
        let mut b = UCB1::new(2).with_exploration_constant(0.0);
        b.update(0, 1.0); // arm0: avg=1.0
        b.update(1, 5.0); // arm1: avg=5.0
        let arm = b.select_arm();
        assert_eq!(arm, 1);
    }

    // ── ThompsonSampling ────────────────────────────────────────────────

    #[test]
    fn thompson_new_initializes_uniform_priors() {
        let ts = ThompsonSampling::new(4);
        assert_eq!(ts.alpha, vec![1.0, 1.0, 1.0, 1.0]);
        assert_eq!(ts.beta, vec![1.0, 1.0, 1.0, 1.0]);
        assert_eq!(ts.num_arms, 4);
    }

    #[test]
    fn thompson_update_increments_alpha_and_beta() {
        let mut ts = ThompsonSampling::new(3);
        ts.update(0, 1.0);
        assert!((ts.alpha[0] - 2.0).abs() < 1e-9);
        assert!((ts.beta[0] - 1.0).abs() < 1e-9);
        ts.update(0, 0.0);
        assert!((ts.beta[0] - 2.0).abs() < 1e-9);
    }

    #[test]
    fn thompson_update_out_of_range_ignored() {
        let mut ts = ThompsonSampling::new(2);
        ts.update(5, 1.0);
        assert_eq!(ts.alpha[0], 1.0);
    }

    #[test]
    fn thompson_get_arm_stats_out_of_bounds() {
        let ts = ThompsonSampling::new(2);
        let s = ts.get_arm_stats(99);
        assert_eq!(s.pulls, 0);
        assert_eq!(s.total_reward, 0.0);
    }

    #[test]
    fn thompson_get_arm_stats_expected_value() {
        let mut ts = ThompsonSampling::new(3);
        ts.update(0, 1.0);
        ts.update(0, 1.0);
        ts.update(0, 0.0);
        let stats = ts.get_arm_stats(0);
        assert!((stats.average_reward - 3.0 / 5.0).abs() < 1e-9);
    }

    #[test]
    fn thompson_select_arm_returns_valid_index() {
        let mut ts = ThompsonSampling::new(5);
        let arm = ts.select_arm();
        assert!(arm < 5);
    }

    // ── EpsilonGreedy ────────────────────────────────────────────────────

    #[test]
    fn epsilon_greedy_new_fields() {
        let eg = EpsilonGreedy::new(4, 0.1);
        assert_eq!(eg.num_arms, 4);
        assert_eq!(eg.epsilon, 0.1);
        assert_eq!(eg.pulls, vec![0; 4]);
        assert_eq!(eg.rewards, vec![0.0; 4]);
    }

    #[test]
    fn epsilon_greedy_update_tracks_stats() {
        let mut eg = EpsilonGreedy::new(3, 0.0);
        eg.update(1, 3.0);
        eg.update(1, 7.0);
        assert_eq!(eg.pulls[1], 2);
        assert!((eg.rewards[1] - 10.0).abs() < 1e-9);
    }

    #[test]
    fn epsilon_greedy_update_out_of_range_ignored() {
        let mut eg = EpsilonGreedy::new(3, 0.1);
        eg.update(10, 5.0);
        assert_eq!(eg.pulls.iter().sum::<u64>(), 0);
    }

    #[test]
    fn epsilon_greedy_get_arm_stats_zero_pulls() {
        let eg = EpsilonGreedy::new(2, 0.1);
        let s = eg.get_arm_stats(0);
        assert_eq!(s.pulls, 0);
        assert_eq!(s.average_reward, 0.0);
    }

    #[test]
    fn epsilon_greedy_get_arm_stats_with_pulls() {
        let mut eg = EpsilonGreedy::new(2, 0.0);
        eg.update(0, 4.0);
        let s = eg.get_arm_stats(0);
        assert_eq!(s.pulls, 1);
        assert!((s.total_reward - 4.0).abs() < 1e-9);
        assert!((s.average_reward - 4.0).abs() < 1e-9);
    }

    #[test]
    fn epsilon_greedy_get_arm_stats_out_of_bounds() {
        let eg = EpsilonGreedy::new(3, 0.1);
        let s = eg.get_arm_stats(99);
        assert_eq!(s.pulls, 0);
    }

    #[test]
    fn epsilon_greedy_select_arm_with_zero_epsilon_picks_best() {
        let mut eg = EpsilonGreedy::new(3, 0.0);
        eg.update(1, 10.0);
        let arm = eg.select_arm();
        assert_eq!(arm, 1);
    }

    // ── ArmStats ─────────────────────────────────────────────────────────

    #[test]
    fn arm_stats_clone_and_copy() {
        let s = ArmStats {
            pulls: 5,
            total_reward: 20.0,
            average_reward: 4.0,
        };
        let c = s;
        assert_eq!(c.pulls, 5);
        assert!((c.total_reward - 20.0).abs() < 1e-9);
    }
}
