#![no_main]
//! Fuzz EdgePlacementRing placement with fuzz-derived workload fields.

use indrajala_edge::{EdgeNode, EdgePlacementRing, EdgeProtocol, EdgeWorkload};
use libfuzzer_sys::fuzz_target;
use std::sync::{Mutex, OnceLock};
use uuid::Uuid;

fn ring() -> &'static Mutex<EdgePlacementRing> {
    static RING: OnceLock<Mutex<EdgePlacementRing>> = OnceLock::new();
    RING.get_or_init(|| {
        let mut r = EdgePlacementRing::default();
        r.add_node(
            EdgeNode {
                id: Uuid::new_v4(),
                region: "eu-west-1".to_string(),
                cpu_millis: 2000,
                memory_mb: 512,
                protocols: vec![EdgeProtocol::Mqtt, EdgeProtocol::Http],
                online: true,
            },
            3,
        );
        Mutex::new(r)
    })
}

fuzz_target!(|data: &[u8]| {
    if data.len() < 4 {
        return;
    }
    let cpu = u32::from_le_bytes([data[0], data[1], 0, 0]);
    let mem = u32::from_le_bytes([data[2], data[3], 0, 0]);
    let workload = EdgeWorkload {
        id: Uuid::new_v4(),
        tenant: "fuzz".to_string(),
        cpu_millis: cpu,
        memory_mb: mem,
        required_protocol: EdgeProtocol::Mqtt,
    };
    if let Ok(r) = ring().lock() {
        let _ = r.place(&workload);
    }
});
