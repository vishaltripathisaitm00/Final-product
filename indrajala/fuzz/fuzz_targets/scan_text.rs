#![no_main]
//! Fuzz SecurityAuditor::scan_tool_call with arbitrary tool names and arguments.

use indrajala_security_auditor::SecurityAuditor;
use libfuzzer_sys::fuzz_target;
use std::sync::OnceLock;

fn auditor() -> &'static SecurityAuditor {
    static A: OnceLock<SecurityAuditor> = OnceLock::new();
    A.get_or_init(SecurityAuditor::default)
}

fuzz_target!(|data: &[u8]| {
    if data.is_empty() {
        return;
    }
    let Ok(s) = std::str::from_utf8(data) else { return };
    let split = (data[0] as usize % s.len().max(1)).max(1).min(s.len());
    let (tool, args) = s.split_at(split);
    let _ = auditor().scan_tool_call(tool, args);
});
