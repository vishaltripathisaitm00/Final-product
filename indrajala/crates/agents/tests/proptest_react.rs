use indrajala_agents::react::{
    MemoryMessage, MemoryRole, SafetyDecision, SafetyGate, SidecarMessage, ToolRisk, ToolSpec,
    WorkingMemory,
};
use proptest::prelude::*;
use serde_json::json;

proptest! {
    #![proptest_config(ProptestConfig::with_cases(1000))]

    #[test]
    fn prop_working_memory_never_exceeds_capacity(capacity in 1usize..64, contents in proptest::collection::vec("[a-zA-Z0-9 _./:-]{0,128}", 0..256)) {
        let mut memory = WorkingMemory::new(capacity);
        for content in contents {
            memory.push(MemoryMessage::new(MemoryRole::User, content));
            prop_assert!(memory.len() <= capacity);
        }
    }

    #[test]
    fn prop_safety_gate_is_idempotent(
        name in "[a-z_]{3,24}",
        replicas in 0i64..12,
        current in 0i64..12,
        approved in any::<bool>(),
        dry_run in proptest::option::of(any::<bool>())
    ) {
        let gate = SafetyGate;
        let risk = if name.contains("delete") { ToolRisk::Destructive } else { ToolRisk::Mutating };
        let spec = ToolSpec {
            name,
            description: "generated tool".to_string(),
            parameters_schema: json!({"type":"object"}),
            risk,
        };
        let mut args = json!({"replicas": replicas, "current_replicas": current});
        if let Some(value) = dry_run {
            args["dry_run"] = json!(value);
        }
        let first = gate.evaluate(&spec, &args, approved);
        let second = gate.evaluate(&spec, &args, approved);
        prop_assert_eq!(first, second);
    }

    #[test]
    fn prop_sidecar_message_json_roundtrip(role in "(system|user|assistant|tool)", content in "[ -~]{0,512}") {
        let message = SidecarMessage { role, content };
        let encoded = serde_json::to_string(&message).unwrap();
        let decoded: SidecarMessage = serde_json::from_str(&encoded).unwrap();
        prop_assert_eq!(message, decoded);
    }
}

#[test]
fn destructive_without_approval_needs_approval() {
    let gate = SafetyGate;
    let spec = ToolSpec {
        name: "kubectl_delete".to_string(),
        description: "delete resource".to_string(),
        parameters_schema: json!({"type":"object"}),
        risk: ToolRisk::Destructive,
    };
    assert!(matches!(
        gate.evaluate(&spec, &json!({"name":"prod"}), false),
        SafetyDecision::RequiresApproval { .. }
    ));
}
