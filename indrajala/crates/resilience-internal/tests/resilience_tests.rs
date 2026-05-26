use indrajala_resilience_internal::{
    BreakerState, Bulkhead, CircuitBreaker, ComponentHealth, DegradationManager, DegradationTier,
};
use std::time::Duration;

#[test]
fn test_circuit_breaker_transitions() {
    let mut breaker = CircuitBreaker::new("llm-inference", 3, Duration::from_secs(1));
    assert_eq!(breaker.state, BreakerState::Closed);

    // Record failures
    breaker.record_failure();
    breaker.record_failure();
    assert_eq!(breaker.state, BreakerState::Closed);

    breaker.record_failure();
    assert_eq!(breaker.state, BreakerState::Open);
    assert!(!breaker.allow_request());

    // Recover via success
    breaker.state = BreakerState::HalfOpen;
    breaker.record_success();
    assert_eq!(breaker.state, BreakerState::Closed);
    assert!(breaker.allow_request());
}

#[test]
fn test_bulkhead_concurrency_limiting() {
    let mut bulkhead = Bulkhead::new("database-writes", 2);

    assert!(bulkhead.acquire().is_ok());
    assert!(bulkhead.acquire().is_ok());
    // Third acquire should be saturated
    assert!(bulkhead.acquire().is_err());

    bulkhead.release();
    assert!(bulkhead.acquire().is_ok());
}

#[test]
fn test_degradation_tier_authorizations() {
    DegradationManager::set_tier(DegradationTier::Full);
    assert!(DegradationManager::can_remediate());
    assert!(DegradationManager::can_query());

    DegradationManager::set_tier(DegradationTier::ReadOnly);
    assert!(!DegradationManager::can_remediate());
    assert!(DegradationManager::can_query());

    DegradationManager::set_tier(DegradationTier::SelfDestruct);
    assert!(!DegradationManager::can_remediate());
    assert!(!DegradationManager::can_query());
}

#[test]
fn test_component_health_score() {
    let mut breaker = CircuitBreaker::new("telemetry", 4, Duration::from_secs(1));
    assert_eq!(ComponentHealth::calculate_score(&breaker), 1.0);

    breaker.record_failure();
    assert!(ComponentHealth::calculate_score(&breaker) < 1.0);

    breaker.record_failure();
    breaker.record_failure();
    breaker.record_failure();
    assert_eq!(ComponentHealth::calculate_score(&breaker), 0.0);
}
