use indrajala_distributed::{
    DistributedFollower, DistributedLeader, MemberList, MemberState, StateReplicator,
};

#[test]
fn test_raft_consensus_replication() {
    let replicator = StateReplicator::new("node-1");
    let key = "active_session_45";
    let val = "{\"user\":\"operator-1\"}";

    let rep_res = replicator.replicate_state(key, val);
    assert!(rep_res.is_ok());

    let val_read = replicator.read_state(key);
    assert!(val_read.is_some());
    assert_eq!(val_read.unwrap(), val);
}

#[test]
fn test_swim_gossip_protocol() {
    MemberList::update_member("node-2", MemberState::Alive);
    MemberList::update_member("node-3", MemberState::Suspect);

    assert_eq!(
        MemberList::get_member_state("node-2").unwrap(),
        MemberState::Alive
    );
    assert_eq!(
        MemberList::get_member_state("node-3").unwrap(),
        MemberState::Suspect
    );

    let alive = MemberList::get_alive_members();
    assert!(alive.contains(&"node-2".to_string()));

    // Gossip tick shifts suspect to dead
    MemberList::gossip_tick();
    assert_eq!(
        MemberList::get_member_state("node-3").unwrap(),
        MemberState::Dead
    );
}

#[test]
fn test_role_based_actions() {
    let leader = DistributedLeader::new("node-1");
    let follower = DistributedFollower::new("node-2");

    let heal_msg = leader.orchestrate_global_healing("DrainClusterNode");
    let diag_msg = follower.execute_local_diagnostic("CpuStatsScan");

    assert!(heal_msg.contains("orchestrated by Leader"));
    assert!(diag_msg.contains("completed on follower"));
}
