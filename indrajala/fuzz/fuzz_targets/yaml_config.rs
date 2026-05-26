#![no_main]

use indrajala_core::IndrajalaConfig;
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let _ = serde_yaml::from_slice::<IndrajalaConfig>(data);
});
