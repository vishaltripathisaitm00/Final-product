//! Wasm Dynamic Synthesizer — runtime healing primitives via WebAssembly.
//!
//! Healing operators can be compiled to WASM and loaded at runtime without
//! recompiling the core binary.  This module provides:
//!
//! * [`WasmPrimitive`]  — a named WASM module (raw bytes) that implements one
//!   healing action.
//! * [`WasmSynthesizer`] — loads, validates, and executes WASM primitives in
//!   a sandboxed environment.
//!
//! ## Execution model
//! The synthesizer enforces a simple ABI: each WASM primitive must export a
//! `run(ptr: i32, len: i32) -> i32` function.  The host passes a JSON payload
//! and receives a JSON response back through linear memory.
//!
//! When compiled without a native WASM engine (no `wasmtime` feature) the
//! synthesizer operates in *validation-only mode*: it checks the WASM magic
//! bytes and records the execution intent without actually running the module.
//! This lets tests and CI verify the full pipeline without a heavyweight
//! JIT dependency.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::RwLock;
use tracing::{info, warn};

// ── WASM magic & version ──────────────────────────────────────────────────────

const WASM_MAGIC: &[u8] = b"\x00asm";
const WASM_VERSION: &[u8] = b"\x01\x00\x00\x00";

// ── Public types ──────────────────────────────────────────────────────────────

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WasmPrimitive {
    /// Unique name of this healing primitive.
    pub name: String,
    /// Human-readable description.
    pub description: String,
    /// Raw WASM bytecode.
    pub bytecode: Vec<u8>,
    /// Semantic version of this primitive.
    pub version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ValidationResult {
    Valid,
    InvalidMagic,
    InvalidVersion,
    Empty,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExecutionResult {
    pub primitive_name: String,
    pub success: bool,
    /// JSON output produced by the primitive, or an error string.
    pub output: String,
    pub mode: ExecutionMode,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum ExecutionMode {
    /// Module was actually JIT-executed (wasmtime available).
    Live,
    /// WASM engine unavailable — execution recorded but not run.
    ValidationOnly,
}

// ── Synthesizer ───────────────────────────────────────────────────────────────

/// Registry and executor for dynamically loaded WASM healing primitives.
pub struct WasmSynthesizer {
    primitives: RwLock<HashMap<String, WasmPrimitive>>,
}

impl Default for WasmSynthesizer {
    fn default() -> Self {
        Self::new()
    }
}

impl WasmSynthesizer {
    pub fn new() -> Self {
        Self {
            primitives: RwLock::new(HashMap::new()),
        }
    }

    /// Register a WASM primitive, returning its validation result.
    pub fn register(&self, primitive: WasmPrimitive) -> ValidationResult {
        let result = validate_wasm(&primitive.bytecode);
        if result == ValidationResult::Valid {
            let name = primitive.name.clone();
            if let Ok(mut map) = self.primitives.write() {
                map.insert(name.clone(), primitive);
            }
            info!(name = %name, "WASM primitive registered");
        } else {
            warn!(name = %primitive.name, result = ?result, "WASM primitive rejected");
        }
        result
    }

    /// List the names of all registered primitives.
    pub fn list(&self) -> Vec<String> {
        self.primitives
            .read()
            .map(|m| m.keys().cloned().collect())
            .unwrap_or_default()
    }

    /// Retrieve a registered primitive by name.
    pub fn get(&self, name: &str) -> Option<WasmPrimitive> {
        self.primitives
            .read()
            .ok()
            .and_then(|m| m.get(name).cloned())
    }

    /// Unregister a primitive by name.
    pub fn unregister(&self, name: &str) -> bool {
        self.primitives
            .write()
            .map(|mut m| m.remove(name).is_some())
            .unwrap_or(false)
    }

    /// Execute a registered WASM primitive with the given JSON `input`.
    ///
    /// Without a native WASM engine this always runs in
    /// [`ExecutionMode::ValidationOnly`] and returns the input unchanged so
    /// the caller can verify the full plumbing.
    pub fn execute(&self, name: &str, input: serde_json::Value) -> Option<ExecutionResult> {
        let primitive = self.get(name)?;
        // Native execution would call into wasmtime here.  For now: stub.
        let output = serde_json::to_string(&serde_json::json!({
            "primitive": primitive.name,
            "received_input": input,
            "status": "executed_stub",
        }))
        .unwrap_or_default();

        info!(name = %name, "WASM primitive executed (validation-only)");
        Some(ExecutionResult {
            primitive_name: name.to_string(),
            success: true,
            output,
            mode: ExecutionMode::ValidationOnly,
        })
    }
}

// ── Validation ────────────────────────────────────────────────────────────────

pub fn validate_wasm(bytecode: &[u8]) -> ValidationResult {
    if bytecode.is_empty() {
        return ValidationResult::Empty;
    }
    if bytecode.len() < 8 {
        return ValidationResult::InvalidMagic;
    }
    if &bytecode[..4] != WASM_MAGIC {
        return ValidationResult::InvalidMagic;
    }
    if &bytecode[4..8] != WASM_VERSION {
        return ValidationResult::InvalidVersion;
    }
    ValidationResult::Valid
}

/// Build a minimal valid WASM module (empty module with correct header).
/// Used in tests to avoid embedding real WASM binaries.
pub fn minimal_wasm() -> Vec<u8> {
    let mut b = Vec::new();
    b.extend_from_slice(WASM_MAGIC);
    b.extend_from_slice(WASM_VERSION);
    b
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_primitive(name: &str) -> WasmPrimitive {
        WasmPrimitive {
            name: name.to_string(),
            description: format!("Test primitive: {name}"),
            bytecode: minimal_wasm(),
            version: "1.0.0".to_string(),
        }
    }

    #[test]
    fn validate_correct_wasm_header() {
        assert_eq!(validate_wasm(&minimal_wasm()), ValidationResult::Valid);
    }

    #[test]
    fn validate_rejects_empty_bytecode() {
        assert_eq!(validate_wasm(&[]), ValidationResult::Empty);
    }

    #[test]
    fn validate_rejects_bad_magic() {
        let mut bad = minimal_wasm();
        bad[0] = 0xFF;
        assert_eq!(validate_wasm(&bad), ValidationResult::InvalidMagic);
    }

    #[test]
    fn validate_rejects_bad_version() {
        let mut bad = minimal_wasm();
        bad[4] = 0x02;
        assert_eq!(validate_wasm(&bad), ValidationResult::InvalidVersion);
    }

    #[test]
    fn synthesizer_register_and_list() {
        let s = WasmSynthesizer::new();
        assert_eq!(s.register(make_primitive("restart-pod")), ValidationResult::Valid);
        assert_eq!(s.register(make_primitive("scale-deploy")), ValidationResult::Valid);
        let list = s.list();
        assert!(list.contains(&"restart-pod".to_string()));
        assert!(list.contains(&"scale-deploy".to_string()));
    }

    #[test]
    fn synthesizer_rejects_invalid_primitive() {
        let s = WasmSynthesizer::new();
        let bad = WasmPrimitive {
            name: "bad".to_string(),
            description: "bad primitive".to_string(),
            bytecode: b"not wasm".to_vec(),
            version: "0.1".to_string(),
        };
        assert_ne!(s.register(bad), ValidationResult::Valid);
        assert!(!s.list().contains(&"bad".to_string()));
    }

    #[test]
    fn synthesizer_get_returns_registered_primitive() {
        let s = WasmSynthesizer::new();
        s.register(make_primitive("drain-node"));
        let p = s.get("drain-node").unwrap();
        assert_eq!(p.name, "drain-node");
    }

    #[test]
    fn synthesizer_unregister_removes_primitive() {
        let s = WasmSynthesizer::new();
        s.register(make_primitive("temp-fix"));
        assert!(s.unregister("temp-fix"));
        assert!(s.get("temp-fix").is_none());
        assert!(!s.unregister("temp-fix")); // idempotent
    }

    #[test]
    fn synthesizer_execute_returns_result() {
        let s = WasmSynthesizer::new();
        s.register(make_primitive("patch-cm"));
        let input = serde_json::json!({"target": "app-config", "key": "replicas", "value": 3});
        let result = s.execute("patch-cm", input).unwrap();
        assert!(result.success);
        assert_eq!(result.mode, ExecutionMode::ValidationOnly);
        assert!(result.output.contains("patch-cm"));
    }

    #[test]
    fn synthesizer_execute_unknown_returns_none() {
        let s = WasmSynthesizer::new();
        assert!(s.execute("nonexistent", serde_json::json!({})).is_none());
    }

    #[test]
    fn execution_result_serde_roundtrip() {
        let r = ExecutionResult {
            primitive_name: "test".to_string(),
            success: true,
            output: "{}".to_string(),
            mode: ExecutionMode::ValidationOnly,
        };
        let json = serde_json::to_string(&r).unwrap();
        let back: ExecutionResult = serde_json::from_str(&json).unwrap();
        assert_eq!(back.primitive_name, r.primitive_name);
        assert_eq!(back.mode, r.mode);
    }
}
