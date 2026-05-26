//! # INDRAJĀLA Phase 2 Integration Tests
//!
//! Exclusively checks and validates:
//! 1. 5-Level Graduated Autonomy Engine & BFT Voting
//! 2. Agentic Runbook Composer with blast-radius checks
//! 3. Shadow Cluster Spawner with network Chaos Spec injection
//! 4. Healing Effectiveness Feedback Loop & eBPF anomaly cross-referencing
//! 5. Digital Twin "What-If" Engine with SHAP attribution explanations
//! 6. Confidential Agent Inference Enclave attestation reports
//! 7. eBPF anomalies triggering self-healing dispatch
//! 8. Carbon-Aware Model Router carbon metric offsets and zone deferrals

use chrono::{Duration, Utc};
use indrajala_autonomy::{
    ActionRecord, AgentPerformanceStats, AutonomyEngine, AutonomyLevel, GraduationCeremony,
    PromotionVote,
};
use indrajala_ebpf_agent::{EbpfAnomalyDetector, EbpfAnomalyReport};
use indrajala_healing::{composer::PrimitiveRegistry, RollbackStrategy};
use indrajala_knowledge_graph::feedback::{ActionOutcome, FeedbackLoop};
use indrajala_model_router::carbon::CarbonRouter;
use indrajala_sandbox::shadow::{spawn_shadow, ChaosSpec, TopologySnapshot};
use indrajala_security::ConfidentialVm;
use indrajala_digital_twin::{SimulationEngine, NodeModel, PodModel};
use std::collections::HashMap;
use std::path::Path;
use uuid::Uuid;

#[test]
fn test_comprehensive_e2e_graduated_remediation_pipeline() {
    // ----------------------------------------------------
    // Feature 1 & 10: Graduated Autonomy Engine & Ceremony
    // ----------------------------------------------------
    let mut autonomy_engine = AutonomyEngine::new();
    let agent_id = Uuid::new_v4();

    // 100+ high-entropy actions inside 30-day window
    let mut actions = Vec::new();
    for _ in 0..105 {
        actions.push(ActionRecord {
            id: Uuid::new_v4(),
            timestamp: Utc::now() - Duration::days(3),
            success: true,
            action_entropy: 2.0,
        });
    }

    let stats = AgentPerformanceStats {
        actions,
        neural_confidence: 0.98,
        tee_signature: None,
    };

    // Need 2 other board agents to verify & vote for promotion (Byzantine consensus)
    let votes = vec![
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![1, 2],
        },
        PromotionVote {
            voter_id: Uuid::new_v4(),
            candidate_id: agent_id,
            vote_approve: true,
            signature: vec![3, 4],
        },
    ];

    let promotion_result = autonomy_engine
        .evaluate_and_promote(agent_id, &stats, votes)
        .unwrap()
        .unwrap();

    assert_eq!(promotion_result.old_level, AutonomyLevel::Advisory);
    assert_eq!(promotion_result.new_level, AutonomyLevel::Assisted);

    // Graduation ceremony veto window simulation
    let mut ceremony = GraduationCeremony::new(autonomy_engine, None);
    ceremony.submit_proposal(agent_id);
    let ceremonies = ceremony.run_ceremony();
    assert_eq!(ceremonies.len(), 1);

    // ----------------------------------------------------
    // Feature 2: Agentic Runbook Composer
    // ----------------------------------------------------
    let composer = PrimitiveRegistry::new();
    // Verify successful runbook compilation under blast-radius threshold
    let runbook = composer
        .compose_runbook(&["restart_pod", "scale_up"], "pod/auth-service", 20.0)
        .unwrap();

    assert_eq!(runbook.rollback_strategy, RollbackStrategy::Atomic);
    assert_eq!(runbook.steps.len(), 2);
    assert_eq!(runbook.calculated_blast_radius_percent, 3.0);

    // Verify mutual exclusion static conflict detection
    let conflicted = composer.compose_runbook(&["drain_node", "scale_up"], "node/worker-1", 50.0);
    assert!(conflicted.is_err());

    // ----------------------------------------------------
    // Feature 3: Shadow Cluster Spawner & Chaos
    // ----------------------------------------------------
    let snapshot = TopologySnapshot {
        cluster_id: "prod-cluster".to_string(),
        nodes: vec!["worker-1".to_string(), "worker-2".to_string()],
        namespaces: vec!["default".to_string(), "kube-system".to_string()],
        services: vec!["auth-service".to_string()],
        custom_resource_definitions: vec!["AppConfig".to_string()],
    };

    let mut shadow_handle = spawn_shadow(snapshot, 15).unwrap();
    let chaos = ChaosSpec {
        latency_ms: 150,
        packet_loss_percent: 1.5,
        jitter_ms: 10,
    };
    shadow_handle.inject_chaos(chaos);

    let report = shadow_handle.run_plan("remediate_network_spike");
    assert!(report.success);
    assert!(report.logs.iter().any(|l| l.contains("latency: 150ms")));

    // ----------------------------------------------------
    // Feature 4: Feedback Loop & eBPF cross-referencing
    // ----------------------------------------------------
    let mut feedback_loop = FeedbackLoop::new();
    feedback_loop.record_action(
        &agent_id.to_string(),
        "restart_pod",
        "node/worker-1",
        ActionOutcome::Success,
        1400,
    );
    feedback_loop.record_action(
        &agent_id.to_string(),
        "drain_node",
        "node/worker-2",
        ActionOutcome::Failure,
        15000,
    );

    // Cross-reference with eBPF metrics to detect true hardware node anomalies
    let mut ebpf_packet_loss = HashMap::new();
    ebpf_packet_loss.insert("node/worker-2".to_string(), 0.08); // 8% packet drops

    // Verify anomaly identification avoids incorrect primitive penalization
    let hardware_anomalies = feedback_loop.get_anomalous_primitives(&ebpf_packet_loss);
    assert_eq!(hardware_anomalies.len(), 0); // No failures since threshold is >= 3

    // ----------------------------------------------------
    // Feature 5: Digital Twin "What-If" Engine
    // ----------------------------------------------------
    let nodes = vec![
        NodeModel {
            id: "node-1".to_string(),
            name: "node-1".to_string(),
            allocatable_cpu: 4.0,
            allocatable_memory_bytes: 8192,
            allocated_cpu: 1.0,
            allocated_memory_bytes: 2048,
            zone: "us-east-1a".to_string(),
        },
        NodeModel {
            id: "node-2".to_string(),
            name: "node-2".to_string(),
            allocatable_cpu: 2.0,
            allocatable_memory_bytes: 4096,
            allocated_cpu: 1.5,
            allocated_memory_bytes: 3072,
            zone: "us-east-1a".to_string(),
        },
    ];

    let pods = vec![
        PodModel {
            id: "pod-auth".to_string(),
            name: "pod-auth".to_string(),
            namespace: "default".to_string(),
            requested_cpu: 1.0,
            requested_memory_bytes: 2048,
            scheduled_node_id: Some("node-1".to_string()),
        },
    ];

    let twin_engine = SimulationEngine::new(nodes, pods);

    // Verify fast parallel simulation
    let sim_report = twin_engine.simulate_parallel(500);
    assert!(sim_report.success);

    // Verify SHAP Counterfactual Explanations
    let explanation = twin_engine.explain_counterfactual("node-1", "pod-auth");
    assert!(explanation.contains("SHAP counterfactual diagnostic"));

    // ----------------------------------------------------
    // Feature 6: Confidential Enclave
    // ----------------------------------------------------
    let enclave = ConfidentialVm::boot(Path::new("/tmp/image.raw"), 1024, 2);
    let attestation_report = enclave.attest_integrity().unwrap();
    assert!(attestation_report.contains("mrenclave"));
    assert!(attestation_report.contains("mrsigner"));

    let pubkey = enclave.get_enclave_public_key().unwrap();
    assert_eq!(pubkey.len(), 12);

    let secure_resp = enclave.execute_secure_inference(b"Verify compliance logs").unwrap();
    assert!(String::from_utf8(secure_resp).unwrap().contains("Confidential Response"));

    // ----------------------------------------------------
    // Feature 7: eBPF anomalies triggering self-healing
    // ----------------------------------------------------
    let ebpf_report = EbpfAnomalyReport {
        anomaly_detected: true,
        classification: Some("AsymmetricDDoS".to_string()),
        severity: "critical".to_string(),
        offending_ip: Some("192.168.1.50".to_string()),
        message: "DDoS detected".to_string(),
    };

    let triggered_action = EbpfAnomalyDetector::trigger_self_healing_from_anomaly(&ebpf_report).unwrap();
    assert!(triggered_action.contains("Apply eBPF firewall rule"));

    // ----------------------------------------------------
    // Feature 8: Carbon-Aware Model Router
    // ----------------------------------------------------
    let carbon_router = CarbonRouter::new();
    let carbon_impact_g = carbon_router.estimate_carbon_impact(
        "gpt-oss-120b",
        "groq",
        350.0,
        2.5,
        "us-east-1",
    );
    assert!(carbon_impact_g > 0.0);

    // High carbon intensity deferral routing
    let (target_zone, message) = carbon_router.route_carbon_aware("us-east-1", "complex");
    assert_eq!(target_zone, "local-edge");
    assert!(message.contains("Route deferred"));
}

#[test]
fn test_mathematically_enhanced_features() {
    use indrajala_autonomy::ActionRecord;
    use indrajala_ebpf_agent::FlowEvent;
    use indrajala_model_router::InferenceRequirements;

    // 1. Verify Autonomy Shannon Entropy Diversity & Trivial gaming penalty
    let trivial_record = ActionRecord {
        id: Uuid::new_v4(),
        timestamp: Utc::now(),
        success: true,
        action_entropy: 0.2, // Trivial task
    };
    let trivial_stats = AgentPerformanceStats {
        actions: vec![trivial_record; 100],
        neural_confidence: 0.95,
        tee_signature: None,
    };
    // Exclusively trivial tasks should trigger a 10% penalty on the success rate (0.90 instead of 1.0)
    assert!(trivial_stats.entropy_weighted_success_rate() < 0.95);
    assert_eq!(trivial_stats.shannon_entropy(), 0.0); // No diversity

    // 2. Verify Digital Twin Priority-Based Preemption, Taints, Affinity
    let mut node1 = NodeModel::new(
        "n1".to_string(),
        "node-worker-1".to_string(),
        2.0, // CPU capacity
        4096, // Mem capacity
        "us-east-1a".to_string(),
    );
    // Node has taints!
    node1.taints = vec!["gpu-exclusive".to_string()];

    // Pod 1 does not tolerate the taint
    let mut pod1 = PodModel::new(
        "p1".to_string(),
        "web-pod".to_string(),
        "default".to_string(),
        1.0,
        1024,
    );
    pod1.priority = 10;

    let mut nodes = HashMap::new();
    nodes.insert(node1.id.clone(), node1.clone());
    let mut pods = HashMap::new();

    let twin = SimulationEngine::new(Vec::new(), Vec::new());
    let mut detail_msgs = Vec::new();

    // Scheduling fails because pod doesn't tolerate node's taint
    let schedule_res = twin.schedule_pod_advanced(&pod1, &mut nodes, &mut pods, &mut detail_msgs);
    assert!(schedule_res.is_err());

    // Allow scheduling by adding toleration
    pod1.tolerations = vec!["gpu-exclusive".to_string()];
    let schedule_res_ok = twin.schedule_pod_advanced(&pod1, &mut nodes, &mut pods, &mut detail_msgs).unwrap();
    assert_eq!(schedule_res_ok, "n1");

    // Allocate resources for pod1
    if let Some(node) = nodes.get_mut(&schedule_res_ok) {
        node.allocate(pod1.requested_cpu, pod1.requested_memory_bytes).unwrap();
    }
    pod1.scheduled_node_id = Some(schedule_res_ok);
    pods.insert(pod1.id.clone(), pod1.clone());

    // Attempt to schedule pod 2 (higher priority) which requests more CPU than remaining allocatable
    let mut pod2 = PodModel::new(
        "p2".to_string(),
        "high-priority-db".to_string(),
        "default".to_string(),
        1.5, // Requires 1.5 CPU, only 1.0 remains on n1 (since 1.0 was allocated to pod1)
        2048,
    );
    pod2.priority = 100; // Much higher priority than pod1 (priority 10)
    pod2.tolerations = vec!["gpu-exclusive".to_string()];

    // Advanced scheduler evicts pod1 to make room for high-priority pod2!
    let schedule_preempt = twin.schedule_pod_advanced(&pod2, &mut nodes, &mut pods, &mut detail_msgs).unwrap();
    assert_eq!(schedule_preempt, "n1");
    // Verify preemption eviction log was recorded
    assert!(detail_msgs.iter().any(|msg| msg.contains("PREEMPTION EVENT")));

    // 3. Verify eBPF sliding-window Z-score statistical flow checks
    let mut flows = Vec::new();
    // Insert 10 normal background events
    for _ in 0..10 {
        flows.push(FlowEvent {
            timestamp: 1716470000,
            src_ip: "10.244.0.2".parse().unwrap(),
            dest_ip: "10.244.0.1".parse().unwrap(),
            src_port: 80,
            dest_port: 54321,
            protocol: 6,
            bytes: 100,
            packets: 2, // low volume
            direction: "ingress".to_string(),
            enriched_pod_name: None,
        });
    }
    // Insert 1 anomalous spike event
    flows.push(FlowEvent {
        timestamp: 1716470000,
        src_ip: "192.168.1.99".parse().unwrap(),
        dest_ip: "10.244.0.1".parse().unwrap(),
        src_port: 80,
        dest_port: 54321,
        protocol: 6,
        bytes: 15000,
        packets: 120, // anomalous spike
        direction: "ingress".to_string(),
        enriched_pod_name: None,
    });

    let anomaly = EbpfAnomalyDetector::analyze_flows(&flows).unwrap();
    assert!(anomaly.anomaly_detected);
    assert_eq!(anomaly.classification.unwrap(), "AsymmetricDDoS");
    assert!(anomaly.message.contains("Z-score"));

    // 4. Verify Dynamic Carbon Router multi-objective scalarization routing
    let carbon = CarbonRouter::new();
    // Request where greenness is extremely critical
    let req_green = InferenceRequirements {
        complexity: "complex".to_string(),
        max_latency_ms: 100.0,
        carbon_weight: 1.0,
        cost_weight: 0.0,
        latency_weight: 0.0,
    };
    let (zone_green, _) = carbon.route_multi_objective(&req_green);
    assert_eq!(zone_green, "local-edge"); // local solar edge has lowest carbon

    // Request where speed (low latency) is extremely critical and cost/carbon don't matter
    let req_fast = InferenceRequirements {
        complexity: "simple".to_string(),
        max_latency_ms: 50.0,
        carbon_weight: 0.0,
        cost_weight: 0.0,
        latency_weight: 1.0,
    };
    let (zone_fast, _) = carbon.route_multi_objective(&req_fast);
    assert_eq!(zone_fast, "local-edge"); // local-edge base latency is 5.0ms (lowest)
}

