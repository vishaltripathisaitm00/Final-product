use chrono::{Duration, Utc};
use indrajala_autonomy::{
    ActionRecord, AgentPerformanceStats, AutonomyEngine, AutonomyLevel, GraduationCeremony,
    PromotionVote,
};
use uuid::Uuid;

#[test]
fn test_rolling_window_promotion_workflow() {
    let mut engine = AutonomyEngine::new();
    let agent_id = Uuid::new_v4();

    // Setup 100 successful high-entropy actions inside the 30-day window
    let mut actions = Vec::new();
    for _ in 0..110 {
        actions.push(ActionRecord {
            id: Uuid::new_v4(),
            timestamp: Utc::now() - Duration::days(5),
            success: true,
            action_entropy: 2.0,
        });
    }

    let stats = AgentPerformanceStats {
        actions,
        neural_confidence: 0.98,
        tee_signature: None,
    };

    // Need 2 other agents to vote for validation (Byzantine consensus)
    let votes = vec![
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![1, 2, 3],
        },
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![4, 5, 6],
        },
    ];

    // Evaluate promotion
    let change = engine
        .evaluate_and_promote(agent_id, &stats, votes)
        .unwrap()
        .unwrap();

    assert_eq!(change.old_level, AutonomyLevel::Advisory);
    assert_eq!(change.new_level, AutonomyLevel::Assisted);
}

#[test]
fn test_demotion_on_multiple_failures() {
    let mut engine = AutonomyEngine::new();
    let agent_id = Uuid::new_v4();

    // First promote agent to Assisted
    let mut actions = vec![
        ActionRecord {
            id: Uuid::new_v4(),
            timestamp: Utc::now() - Duration::days(5),
            success: true,
            action_entropy: 1.5
        };
        105
    ];

    let stats = AgentPerformanceStats {
        actions: actions.clone(),
        neural_confidence: 0.98,
        tee_signature: None,
    };

    let votes = vec![
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![],
        },
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![],
        },
    ];

    let _ = engine
        .evaluate_and_promote(agent_id, &stats, votes)
        .unwrap();

    // Now inject 3 failures within 24 hours
    actions.push(ActionRecord {
        id: Uuid::new_v4(),
        timestamp: Utc::now() - Duration::hours(2),
        success: false,
        action_entropy: 1.0,
    });
    actions.push(ActionRecord {
        id: Uuid::new_v4(),
        timestamp: Utc::now() - Duration::hours(3),
        success: false,
        action_entropy: 1.0,
    });

    let stats_fail = AgentPerformanceStats {
        actions,
        neural_confidence: 0.98,
        tee_signature: None,
    };

    let change = engine
        .evaluate_and_promote(agent_id, &stats_fail, vec![])
        .unwrap()
        .unwrap();

    assert_eq!(change.old_level, AutonomyLevel::Assisted);
    assert_eq!(change.new_level, AutonomyLevel::Advisory);
}

#[test]
fn test_probationary_reversion() {
    let engine = AutonomyEngine::new();
    let mut ceremony = GraduationCeremony::new(engine, None);
    let agent_id = Uuid::new_v4();

    // Boot agent into assisted with ceremony
    ceremony.submit_proposal(agent_id);
    let promotions = ceremony.run_ceremony();
    assert_eq!(promotions.len(), 1);

    // Verify agent is in probation. Inject a failure within probation window (24h)
    let stats = AgentPerformanceStats {
        actions: vec![ActionRecord {
            id: Uuid::new_v4(),
            timestamp: Utc::now(),
            success: false,
            action_entropy: 1.0,
        }],
        neural_confidence: 0.95,
        tee_signature: None,
    };

    let penalty = ceremony
        .verify_probation(agent_id, &stats)
        .unwrap()
        .unwrap();
    assert_eq!(penalty.old_level, AutonomyLevel::Assisted);
    assert_eq!(penalty.new_level, AutonomyLevel::Advisory);
}
