#![no_main]
//! Fuzz JWT decode path: arbitrary bytes as bearer tokens through SsoManager stub mode.

use indrajala_security::SsoManager;
use libfuzzer_sys::fuzz_target;
use std::sync::OnceLock;

fn manager() -> &'static SsoManager {
    static MGR: OnceLock<SsoManager> = OnceLock::new();
    MGR.get_or_init(SsoManager::new)
}

fuzz_target!(|data: &[u8]| {
    let Ok(token) = std::str::from_utf8(data) else { return };
    let rt = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()
        .unwrap();
    rt.block_on(async {
        let _ = manager().authenticate(token).await;
    });
});
