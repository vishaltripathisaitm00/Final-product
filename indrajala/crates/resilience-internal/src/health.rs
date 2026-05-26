use crate::breakers::{BreakerState, CircuitBreaker};

pub struct ComponentHealth;

impl ComponentHealth {
    pub fn calculate_score(breaker: &CircuitBreaker) -> f64 {
        match breaker.state {
            BreakerState::Closed => {
                let ratio = breaker.failure_count as f64 / breaker.threshold as f64;
                (1.0 - ratio * 0.5).clamp(0.5, 1.0)
            }
            BreakerState::HalfOpen => 0.5,
            BreakerState::Open => 0.0,
        }
    }
}
