#![no_main]
//! Fuzz the self-update rollout planner with arbitrary unit names and risk values.

use indrajala_self_update::{UpdateUnit, plan_rollout};
use libfuzzer_sys::fuzz_target;
use semver::Version;
use std::collections::BTreeSet;

fuzz_target!(|data: &[u8]| {
    if data.len() < 2 {
        return;
    }
    let Ok(s) = std::str::from_utf8(data) else { return };
    let risk = data[0];
    let max_wave_risk = data[1] as u16 * 10;
    let unit = UpdateUnit {
        name: s.chars().take(64).collect(),
        current: Version::new(1, 0, 0),
        target: Version::new(2, 0, 0),
        dependencies: BTreeSet::new(),
        risk,
    };
    let _ = plan_rollout(&[unit], max_wave_risk);
});
