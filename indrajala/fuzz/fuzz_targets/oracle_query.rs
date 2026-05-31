#![no_main]
//! Fuzz the oracle TF-IDF tokeniser and vector transform with arbitrary text.

use indrajala_oracle::{TfIdf};
use libfuzzer_sys::fuzz_target;
use std::sync::OnceLock;

fn tfidf() -> &'static std::sync::Mutex<TfIdf> {
    static TFIDF: OnceLock<std::sync::Mutex<TfIdf>> = OnceLock::new();
    TFIDF.get_or_init(|| {
        let mut t = TfIdf::new();
        t.fit(&["pod restart loop", "network packet drop", "disk write spike"]);
        std::sync::Mutex::new(t)
    })
}

fuzz_target!(|data: &[u8]| {
    let Ok(text) = std::str::from_utf8(data) else { return };
    if let Ok(t) = tfidf().lock() {
        let _ = t.transform(text);
    }
});
