use indrajala_distributed_braincore::{
    BrainCoreInstance, BrainCoreRouter, InferenceFallbackManager, SessionAffinity,
};

#[test]
fn test_distributed_braincore_suite_sequential() {
    // 1. Test load balancing
    BrainCoreRouter::clear();

    let mut inst1 = BrainCoreInstance::new("http://gpu-node-1:8090");
    inst1.active_requests = 12; // loaded

    let mut inst2 = BrainCoreInstance::new("http://gpu-node-2:8090");
    inst2.active_requests = 2; // least loaded

    BrainCoreRouter::register_instance(inst1);
    BrainCoreRouter::register_instance(inst2);

    let selected = BrainCoreRouter::select_best_instance();
    assert!(selected.is_ok());
    assert_eq!(selected.unwrap(), "http://gpu-node-2:8090");

    // 2. Test fallback cascade chain
    BrainCoreRouter::clear(); // force all down

    let resolved = InferenceFallbackManager::resolve_inference_endpoint();
    assert!(resolved.contains("localhost:8000")); // fallback to local sidecar GGUF

    // 3. Test sticky session affinity
    SessionAffinity::clear();
    let session = "session_x_984";
    let node = "http://gpu-node-3:8090";

    SessionAffinity::assign_instance(session, node);
    let lookup = SessionAffinity::get_assigned_instance(session);

    assert!(lookup.is_some());
    assert_eq!(lookup.unwrap(), node);
}
