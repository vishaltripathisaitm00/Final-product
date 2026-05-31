#![no_main]
//! Fuzz SsoManager::authenticate with arbitrary byte sequences.
//! Exercises hex decode, JSON parsing, and JWT claim extraction in stub mode.

use indrajala_security::SsoManager;
use libfuzzer_sys::fuzz_target;
use std::sync::OnceLock;

fn manager() -> &'static SsoManager {
    static MGR: OnceLock<SsoManager> = OnceLock::new();
    MGR.get_or_init(SsoManager::new)
}

fuzz_target!(|data: &[u8]| {
    let Ok(s) = std::str::from_utf8(data) else { return };
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async {
        let _ = manager().authenticate(s).await;
    });
});
