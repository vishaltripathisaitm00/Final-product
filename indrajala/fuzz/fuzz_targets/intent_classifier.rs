#![no_main]
//! Fuzz the voice command intent classifier with arbitrary transcript text.

use indrajala_narada::parse_voice_command;
use libfuzzer_sys::fuzz_target;

fuzz_target!(|data: &[u8]| {
    let Ok(text) = std::str::from_utf8(data) else { return };
    let _ = parse_voice_command(text);
});
