#![no_main]
//! Fuzz the auth challenge signature verification path.
//! Exercises hex decode, nonce lookup, and JWT issuance with arbitrary input.

use indrajala_security::{AuthManager, MasterKey};
use libfuzzer_sys::fuzz_target;
use std::sync::{Arc, OnceLock};

fn manager() -> &'static AuthManager {
    static MGR: OnceLock<AuthManager> = OnceLock::new();
    MGR.get_or_init(|| {
        let key = MasterKey::generate(3).expect("fuzz master key");
        AuthManager::new(Arc::new(key), 5, 3600)
    })
}

fuzz_target!(|data: &[u8]| {
    if data.len() < 4 {
        return;
    }
    let split = (data[0] as usize % data.len().saturating_sub(1)).max(1);
    let Ok(challenge_id) = std::str::from_utf8(&data[..split]) else { return };
    let Ok(sig_hex)      = std::str::from_utf8(&data[split..]) else { return };
    let rt = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
    rt.block_on(async {
        let _ = manager().verify_challenge(challenge_id, sig_hex, Some("127.0.0.1")).await;
    });
});
