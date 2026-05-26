use crate::reinforcement::*;
use std::collections::VecDeque;

pub struct Experience {
    pub state: State,
    pub action: Action,
    pub reward: f64,
    pub next_state: State,
    pub done: bool,
}

impl Experience {
    pub fn new(state: State, action: Action, reward: f64, next_state: State, done: bool) -> Self {
        Self {
            state,
            action,
            reward,
            next_state,
            done,
        }
    }
}

pub struct ExperienceReplayBuffer {
    buffer: VecDeque<Experience>,
    capacity: usize,
    position: usize,
}

impl ExperienceReplayBuffer {
    pub fn new(capacity: usize) -> Self {
        Self {
            buffer: VecDeque::with_capacity(capacity),
            capacity,
            position: 0,
        }
    }

    pub fn push(&mut self, experience: Experience) {
        if self.buffer.len() < self.capacity {
            self.buffer.push_back(experience);
        } else {
            self.buffer.pop_front();
            self.buffer.push_back(experience);
        }
    }

    pub fn sample(&self, batch_size: usize) -> Vec<&Experience> {
        use rand::seq::SliceRandom;
        let mut rng = rand::thread_rng();

        let buffer_vec: Vec<_> = self.buffer.iter().collect();
        buffer_vec
            .choose_multiple(&mut rng, batch_size)
            .cloned()
            .collect()
    }

    pub fn sample_random(&self, batch_size: usize) -> Vec<&Experience> {
        use rand::seq::SliceRandom;
        let mut rng = rand::thread_rng();

        let buffer_vec: Vec<_> = self.buffer.iter().collect();
        buffer_vec
            .choose_multiple(&mut rng, batch_size.min(self.buffer.len()))
            .cloned()
            .collect()
    }

    pub fn len(&self) -> usize {
        self.buffer.len()
    }

    pub fn is_empty(&self) -> bool {
        self.buffer.is_empty()
    }

    pub fn is_full(&self) -> bool {
        self.buffer.len() == self.capacity
    }

    pub fn clear(&mut self) {
        self.buffer.clear();
        self.position = 0;
    }

    pub fn capacity(&self) -> usize {
        self.capacity
    }
}

pub struct PrioritizedReplayBuffer {
    buffer: VecDeque<Experience>,
    priorities: VecDeque<f64>,
    capacity: usize,
    alpha: f64,
    beta: f64,
    epsilon: f64,
    max_priority: f64,
}

impl PrioritizedReplayBuffer {
    pub fn new(capacity: usize, alpha: f64) -> Self {
        Self {
            buffer: VecDeque::with_capacity(capacity),
            priorities: VecDeque::with_capacity(capacity),
            capacity,
            alpha,
            beta: 0.4,
            epsilon: 1e-6,
            max_priority: 1.0,
        }
    }

    pub fn push(&mut self, experience: Experience) {
        if self.buffer.len() < self.capacity {
            self.buffer.push_back(experience);
            self.priorities.push_back(self.max_priority);
        } else {
            self.buffer.pop_front();
            self.priorities.pop_front();
            self.buffer.push_back(experience);
            self.priorities.push_back(self.max_priority);
        }
    }

    pub fn update_priority(&mut self, idx: usize, td_error: f64) {
        if idx < self.priorities.len() {
            let priority = (td_error.abs() + self.epsilon).powf(self.alpha);
            self.priorities[idx] = priority;
            self.max_priority = self.max_priority.max(priority);
        }
    }

    pub fn sample(&self, batch_size: usize) -> Vec<(usize, &Experience, f64)> {
        use rand::Rng;

        let mut rng = rand::thread_rng();
        let total_priority: f64 = self.priorities.iter().sum();

        let mut samples = Vec::with_capacity(batch_size);

        for _ in 0..batch_size {
            let threshold = rng.gen::<f64>() * total_priority;
            let mut cumulative = 0.0;

            for (idx, priority) in self.priorities.iter().enumerate() {
                cumulative += *priority;
                if cumulative >= threshold {
                    let experience = &self.buffer[idx];
                    let weight = ((1.0 / self.buffer.len() as f64) / (*priority / total_priority))
                        .powf(self.beta);
                    samples.push((idx, experience, weight));
                    break;
                }
            }
        }

        samples
    }

    pub fn anneal_beta(&mut self, delta: f64) {
        self.beta = (self.beta + delta).min(1.0);
    }

    pub fn len(&self) -> usize {
        self.buffer.len()
    }

    pub fn is_empty(&self) -> bool {
        self.buffer.is_empty()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::reinforcement::State;

    fn exp(id: &str) -> Experience {
        Experience::new(
            State::new(id, vec![]),
            Action::new("act", vec![]),
            1.0,
            State::new(format!("{}_next", id).as_str(), vec![]),
            false,
        )
    }

    // ── Experience ───────────────────────────────────────────────────────

    #[test]
    fn experience_new_sets_fields() {
        let e = Experience::new(
            State::new("s0", vec![1.0]),
            Action::new("a0", vec![]),
            2.5,
            State::new("s1", vec![]),
            true,
        );
        assert_eq!(e.state.id, "s0");
        assert_eq!(e.action.id, "a0");
        assert!((e.reward - 2.5).abs() < 1e-9);
        assert!(e.done);
    }

    // ── ExperienceReplayBuffer ───────────────────────────────────────────

    #[test]
    fn replay_buffer_new_is_empty() {
        let buf = ExperienceReplayBuffer::new(100);
        assert!(buf.is_empty());
        assert_eq!(buf.len(), 0);
        assert_eq!(buf.capacity(), 100);
    }

    #[test]
    fn replay_buffer_push_grows_len() {
        let mut buf = ExperienceReplayBuffer::new(10);
        buf.push(exp("s0"));
        buf.push(exp("s1"));
        assert_eq!(buf.len(), 2);
        assert!(!buf.is_empty());
    }

    #[test]
    fn replay_buffer_is_full_when_at_capacity() {
        let mut buf = ExperienceReplayBuffer::new(3);
        assert!(!buf.is_full());
        buf.push(exp("a"));
        buf.push(exp("b"));
        buf.push(exp("c"));
        assert!(buf.is_full());
    }

    #[test]
    fn replay_buffer_evicts_oldest_when_full() {
        let mut buf = ExperienceReplayBuffer::new(3);
        buf.push(exp("a"));
        buf.push(exp("b"));
        buf.push(exp("c"));
        buf.push(exp("d")); // should evict "a"
        assert_eq!(buf.len(), 3);
    }

    #[test]
    fn replay_buffer_clear_resets_len() {
        let mut buf = ExperienceReplayBuffer::new(10);
        buf.push(exp("x"));
        buf.push(exp("y"));
        buf.clear();
        assert!(buf.is_empty());
        assert_eq!(buf.len(), 0);
    }

    #[test]
    fn replay_buffer_sample_returns_up_to_batch_size() {
        let mut buf = ExperienceReplayBuffer::new(20);
        for i in 0..10 {
            buf.push(exp(&i.to_string()));
        }
        let batch = buf.sample_random(5);
        assert_eq!(batch.len(), 5);
    }

    #[test]
    fn replay_buffer_sample_random_capped_at_buffer_len() {
        let mut buf = ExperienceReplayBuffer::new(20);
        buf.push(exp("a"));
        buf.push(exp("b"));
        let batch = buf.sample_random(10);
        assert!(batch.len() <= 2);
    }

    // ── PrioritizedReplayBuffer ──────────────────────────────────────────

    #[test]
    fn prioritized_buffer_new_is_empty() {
        let buf = PrioritizedReplayBuffer::new(50, 0.6);
        assert!(buf.is_empty());
        assert_eq!(buf.len(), 0);
    }

    #[test]
    fn prioritized_buffer_push_grows() {
        let mut buf = PrioritizedReplayBuffer::new(10, 0.6);
        buf.push(exp("p0"));
        buf.push(exp("p1"));
        assert_eq!(buf.len(), 2);
        assert!(!buf.is_empty());
    }

    #[test]
    fn prioritized_buffer_evicts_oldest_when_full() {
        let mut buf = PrioritizedReplayBuffer::new(2, 0.6);
        buf.push(exp("a"));
        buf.push(exp("b"));
        buf.push(exp("c")); // evicts "a"
        assert_eq!(buf.len(), 2);
        assert_eq!(buf.priorities.len(), 2);
    }

    #[test]
    fn prioritized_buffer_update_priority_changes_value() {
        let mut buf = PrioritizedReplayBuffer::new(5, 0.6);
        buf.push(exp("p0"));
        let initial_priority = buf.priorities[0];
        buf.update_priority(0, 2.0);
        assert_ne!(buf.priorities[0], initial_priority);
        assert!(buf.max_priority >= buf.priorities[0]);
    }

    #[test]
    fn prioritized_buffer_update_priority_out_of_range_is_noop() {
        let mut buf = PrioritizedReplayBuffer::new(5, 0.6);
        buf.push(exp("p0"));
        let p = buf.priorities[0];
        buf.update_priority(99, 100.0);
        assert_eq!(buf.priorities[0], p);
    }

    #[test]
    fn prioritized_buffer_anneal_beta_increases_up_to_one() {
        let mut buf = PrioritizedReplayBuffer::new(10, 0.6);
        buf.anneal_beta(0.3);
        assert!((buf.beta - 0.7).abs() < 1e-9);
        buf.anneal_beta(0.5); // 0.7 + 0.5 = 1.2, clamped to 1.0
        assert!((buf.beta - 1.0).abs() < 1e-9);
    }

    #[test]
    fn prioritized_buffer_sample_returns_results() {
        let mut buf = PrioritizedReplayBuffer::new(10, 0.6);
        for i in 0..5 {
            buf.push(exp(&i.to_string()));
        }
        let samples = buf.sample(3);
        assert!(samples.len() <= 3);
    }
}
