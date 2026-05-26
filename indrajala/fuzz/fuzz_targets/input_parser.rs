#![no_main]

use indrajala_oracle::OracleQuery;
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    if let Ok(question) = std::str::from_utf8(data) {
        let _ = OracleQuery::new(question);
    }
});
