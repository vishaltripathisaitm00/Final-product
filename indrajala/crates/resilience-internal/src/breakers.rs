use std::time::{Duration, Instant};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum BreakerState {
    Closed,
    Open,
    HalfOpen,
}

pub struct CircuitBreaker {
    pub name: String,
    pub state: BreakerState,
    pub failure_count: u32,
    pub threshold: u32,
    pub last_state_change: Instant,
    pub cooldown: Duration,
}

impl CircuitBreaker {
    pub fn new(name: &str, threshold: u32, cooldown: Duration) -> Self {
        Self {
            name: name.to_string(),
            state: BreakerState::Closed,
            failure_count: 0,
            threshold,
            last_state_change: Instant::now(),
            cooldown,
        }
    }

    pub fn allow_request(&mut self) -> bool {
        match self.state {
            BreakerState::Closed => true,
            BreakerState::Open => {
                if self.last_state_change.elapsed() >= self.cooldown {
                    self.state = BreakerState::HalfOpen;
                    self.last_state_change = Instant::now();
                    true
                } else {
                    false
                }
            }
            BreakerState::HalfOpen => true,
        }
    }

    pub fn record_success(&mut self) {
        self.failure_count = 0;
        if self.state == BreakerState::HalfOpen {
            self.state = BreakerState::Closed;
            self.last_state_change = Instant::now();
        }
    }

    pub fn record_failure(&mut self) {
        self.failure_count += 1;
        if self.failure_count >= self.threshold {
            self.state = BreakerState::Open;
            self.last_state_change = Instant::now();
        }
    }
}
