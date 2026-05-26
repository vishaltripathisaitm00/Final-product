use indrajala_supervision::{
    ActorRecovery, ActorWorker, RestartPolicy, RestartStrategy, SupervisionHealth, SupervisionTree,
};

#[test]
fn test_supervision_one_for_one_strategy() {
    let mut tree = SupervisionTree::new("api-supervisor", RestartStrategy::OneForOne);
    let worker1 = ActorWorker::new("http-server", "HyperWorker", RestartPolicy::Permanent);
    let worker2 = ActorWorker::new("websocket", "WsWorker", RestartPolicy::Permanent);

    tree.add_worker(worker1);
    tree.add_worker(worker2);

    // Simulate crash on http-server
    tree.workers[0].simulate_crash();
    let failed = SupervisionHealth::check_heartbeats(&mut tree);
    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0], "http-server");

    let restarted = tree.handle_actor_failure("http-server");
    assert_eq!(restarted.len(), 1);
    assert_eq!(restarted[0], "http-server");
    assert!(tree.workers[0].running);
    assert_eq!(tree.workers[0].restarts_count, 1);
}

#[test]
fn test_supervision_one_for_all_strategy() {
    let mut tree = SupervisionTree::new("storage-supervisor", RestartStrategy::OneForAll);
    let worker1 = ActorWorker::new("lmdb", "LmdbWorker", RestartPolicy::Permanent);
    let worker2 = ActorWorker::new("sqlite", "SqliteWorker", RestartPolicy::Permanent);

    tree.add_worker(worker1);
    tree.add_worker(worker2);

    let restarted = tree.handle_actor_failure("lmdb");
    assert_eq!(restarted.len(), 2);
    assert_eq!(tree.workers[0].restarts_count, 1);
    assert_eq!(tree.workers[1].restarts_count, 1);
}

#[test]
fn test_actor_recovery_checkpoint() {
    let mut worker = ActorWorker::new("curiosity-daemon", "DaemonWorker", RestartPolicy::Transient);
    ActorRecovery::restore_checkpoint(&mut worker, "{\"last_gap_id\":\"gap-1\"}");

    assert!(worker.running);
    assert_eq!(worker.restarts_count, 1);
    assert_eq!(
        worker.checkpoint_data.unwrap(),
        "{\"last_gap_id\":\"gap-1\"}"
    );
}
