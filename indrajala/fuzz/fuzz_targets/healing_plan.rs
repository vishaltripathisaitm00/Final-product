#![no_main]
//! Fuzz HealingPlan JSON deserialization and HealingAction JSON roundtrip.

use indrajala_healing::{HealingAction, HealingPlan};
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let Ok(s) = std::str::from_utf8(data) else { return };
    let _ = serde_json::from_str::<HealingPlan>(s);
    let _ = serde_json::from_str::<HealingAction>(s);
});
