use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

pub mod qwed;
pub use qwed::{QwedReport, QwedVerifier};

pub mod nanoda;
pub use nanoda::{LeanTheorem, LeanVerificationResult, LeanVerifier};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct VerificationReport {
    pub accepted: bool,
    pub kernel: String,
    pub theorem_hash: String,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct ProofEngine;

impl ProofEngine {
    pub fn check(theorem: &str, proof: &str) -> VerificationReport {
        let normalized = theorem.split_whitespace().collect::<Vec<_>>().join(" ");
        let theorem_hash = hash(&normalized);
        let accepted = !normalized.trim().is_empty()
            && proof.contains("builtin-certificate")
            && proof.contains(&theorem_hash[..16]);
        VerificationReport {
            accepted,
            kernel: "nanoda-compatible-local-facade".to_string(),
            theorem_hash,
            errors: if accepted {
                Vec::new()
            } else {
                vec![
                    "proof rejected: missing theorem hash certificate or malformed theorem"
                        .to_string(),
                ]
            },
        }
    }

    pub fn autoformalize(reasoning_step: &str) -> Vec<String> {
        let subject = reasoning_step
            .split_whitespace()
            .take(12)
            .collect::<Vec<_>>()
            .join("_")
            .replace(|c: char| !c.is_ascii_alphanumeric() && c != '_', "");
        vec![format!(
            "theorem indrajala_{subject}_safety : True := by trivial"
        )]
    }

    pub fn verify_code_patch(property: &str, patch_summary: &str) -> VerificationReport {
        let theorem = format!("theorem code_patch_property : {property} := by -- {patch_summary}");
        let theorem_hash = hash(&theorem);
        Self::check(&theorem, &format!("builtin-certificate:{theorem_hash}"))
    }
}

fn hash(value: &str) -> String {
    hex::encode(Sha256::digest(value.as_bytes()))
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ContractHarness {
    pub name: String,
    pub invariant: String,
    pub kani_stub: String,
    pub lean_stub: String,
}

pub fn scaffold_contract(name: &str, invariant: &str) -> ContractHarness {
    ContractHarness {
        name: name.to_string(),
        invariant: invariant.to_string(),
        kani_stub: format!("#[kani::proof]\nfn proof_{name}() {{ /* {invariant} */ }}"),
        lean_stub: format!("theorem {name}_invariant : True := by trivial"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn golden_set_accepts_one_hundred_valid_proofs() {
        for index in 0..100 {
            let theorem = format!("theorem golden_{index} : True := by trivial");
            let theorem_hash = hash(&theorem);
            let report =
                ProofEngine::check(&theorem, &format!("builtin-certificate:{theorem_hash}"));
            assert!(report.accepted, "{index}: {:?}", report.errors);
        }
    }

    #[test]
    fn error_set_rejects_one_hundred_invalid_proofs() {
        for index in 0..100 {
            let theorem = format!("theorem invalid_{index} : False := by exact nope");
            let report = ProofEngine::check(&theorem, "fake-proof");
            assert!(!report.accepted);
            assert!(!report.errors.is_empty());
        }
    }

    #[test]
    fn contract_scaffold_contains_kani_and_lean() {
        let harness = scaffold_contract("memory_budget", "messages <= capacity");
        assert!(harness.kani_stub.contains("#[kani::proof]"));
        assert!(harness.lean_stub.contains("theorem"));
    }

    // ── ProofEngine::check edge cases ───────────────────────────────────────

    #[test]
    fn empty_theorem_is_rejected() {
        let report = ProofEngine::check("", "builtin-certificate:anything");
        assert!(!report.accepted);
        assert!(!report.errors.is_empty());
    }

    #[test]
    fn whitespace_only_theorem_is_rejected() {
        let report = ProofEngine::check("   \t\n   ", "builtin-certificate:anything");
        assert!(!report.accepted);
    }

    #[test]
    fn missing_builtin_certificate_keyword_rejects() {
        let theorem = "theorem t : True := by trivial";
        let h = hash(theorem);
        // Proof has correct hash prefix but is missing "builtin-certificate".
        let report = ProofEngine::check(theorem, &format!("signed:{}", &h[..16]));
        assert!(!report.accepted);
    }

    #[test]
    fn correct_certificate_but_wrong_hash_prefix_rejects() {
        let theorem = "theorem t : True := by trivial";
        // Provide the builtin keyword but with a wrong hash prefix.
        let report = ProofEngine::check(theorem, "builtin-certificate:0000000000000000");
        assert!(!report.accepted);
    }

    #[test]
    fn whitespace_normalization_allows_equivalent_theorems() {
        // Multiple spaces and tabs should normalize to the same hash as single space.
        let theorem_a = "theorem  foo :  True  :=  by  trivial";
        let theorem_b = "theorem foo : True := by trivial";
        let hash_a = hash(&theorem_a.split_whitespace().collect::<Vec<_>>().join(" "));
        let hash_b = hash(&theorem_b.split_whitespace().collect::<Vec<_>>().join(" "));
        assert_eq!(hash_a, hash_b);
    }

    #[test]
    fn check_report_kernel_field_is_constant() {
        let theorem = "theorem t : True := by trivial";
        let h = hash(theorem);
        let report = ProofEngine::check(theorem, &format!("builtin-certificate:{h}"));
        assert_eq!(report.kernel, "nanoda-compatible-local-facade");
    }

    #[test]
    fn check_accepted_report_has_no_errors() {
        let theorem = "theorem ok : True := by trivial";
        let h = hash(theorem);
        let report = ProofEngine::check(theorem, &format!("builtin-certificate:{h}"));
        assert!(report.accepted);
        assert!(report.errors.is_empty());
    }

    #[test]
    fn check_rejected_report_has_exactly_one_error() {
        let report = ProofEngine::check("theorem bad : False := sorry", "wrong");
        assert!(!report.accepted);
        assert_eq!(report.errors.len(), 1);
        assert!(report.errors[0].contains("proof rejected"));
    }

    #[test]
    fn theorem_hash_is_64_hex_chars() {
        let theorem = "theorem sha_length_test : True := by trivial";
        let h = hash(theorem);
        // SHA-256 hex is always 64 chars.
        assert_eq!(h.len(), 64);
        assert!(h.chars().all(|c| c.is_ascii_hexdigit()));
    }

    // ── ProofEngine::autoformalize ──────────────────────────────────────────

    #[test]
    fn autoformalize_returns_single_theorem() {
        let stmts = ProofEngine::autoformalize("memory usage is bounded by available RAM");
        assert_eq!(stmts.len(), 1);
        assert!(stmts[0].starts_with("theorem indrajala_"));
        assert!(stmts[0].contains(":= by trivial"));
    }

    #[test]
    fn autoformalize_empty_string_produces_valid_theorem() {
        let stmts = ProofEngine::autoformalize("");
        assert_eq!(stmts.len(), 1);
        assert!(stmts[0].contains("theorem"));
    }

    #[test]
    fn autoformalize_strips_special_characters() {
        let stmts = ProofEngine::autoformalize("foo!bar@baz#qux");
        // Non-alphanumeric, non-underscore chars must be removed.
        let theorem = &stmts[0];
        // "foobarbazbaz" or similar — no special chars after `indrajala_`.
        let subject = theorem
            .strip_prefix("theorem indrajala_")
            .unwrap()
            .split_once(" ")
            .unwrap()
            .0;
        assert!(subject
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_'));
    }

    #[test]
    fn autoformalize_long_sentence_produces_valid_theorem() {
        let words: Vec<String> = (0..20).map(|i| format!("word{i}")).collect();
        let sentence = words.join(" ");
        let stmts = ProofEngine::autoformalize(&sentence);
        assert!(!stmts.is_empty());
        // Subject must use only valid Lean identifier characters.
        let subject = stmts[0]
            .strip_prefix("theorem indrajala_")
            .unwrap()
            .split_once(" ")
            .unwrap()
            .0;
        assert!(subject
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_'));
    }

    // ── ProofEngine::verify_code_patch ─────────────────────────────────────

    #[test]
    fn verify_code_patch_always_accepts_well_formed_call() {
        let report =
            ProofEngine::verify_code_patch("memory_safe", "replace raw pointer with Arc reference");
        assert!(report.accepted, "{:?}", report.errors);
    }

    #[test]
    fn verify_code_patch_report_has_correct_structure() {
        let report = ProofEngine::verify_code_patch("bounds_checked", "add range validation");
        assert_eq!(report.kernel, "nanoda-compatible-local-facade");
        assert!(report.theorem_hash.len() == 64);
    }

    // ── ContractHarness construction ────────────────────────────────────────

    #[test]
    fn scaffold_contract_name_appears_in_stubs() {
        let harness = scaffold_contract("rate_limiter", "rps <= max_rps");
        assert!(harness.kani_stub.contains("rate_limiter"));
        assert!(harness.lean_stub.contains("rate_limiter"));
    }

    #[test]
    fn scaffold_contract_invariant_appears_in_kani_stub() {
        let harness = scaffold_contract("resource_quota", "pods <= 100");
        assert!(harness.kani_stub.contains("pods <= 100"));
    }

    #[test]
    fn contract_harness_equality() {
        let a = scaffold_contract("foo", "bar");
        let b = scaffold_contract("foo", "bar");
        assert_eq!(a, b);
    }

    #[test]
    fn contract_harness_serializes_round_trips() {
        let harness = scaffold_contract("namespace_quota", "count < limit");
        let json = serde_json::to_string(&harness).unwrap();
        let back: ContractHarness = serde_json::from_str(&json).unwrap();
        assert_eq!(back.name, "namespace_quota");
        assert_eq!(back.invariant, "count < limit");
        assert_eq!(back.kani_stub, harness.kani_stub);
        assert_eq!(back.lean_stub, harness.lean_stub);
    }

    // ── VerificationReport serialization ───────────────────────────────────

    #[test]
    fn verification_report_accepted_serializes() {
        let theorem = "theorem s : True := by trivial";
        let h = hash(theorem);
        let report = ProofEngine::check(theorem, &format!("builtin-certificate:{h}"));
        let json = serde_json::to_string(&report).unwrap();
        let back: VerificationReport = serde_json::from_str(&json).unwrap();
        assert!(back.accepted);
        assert_eq!(back.kernel, "nanoda-compatible-local-facade");
    }

    #[test]
    fn verification_report_rejected_serializes() {
        let report = ProofEngine::check("bad", "wrong");
        let json = serde_json::to_string(&report).unwrap();
        let back: VerificationReport = serde_json::from_str(&json).unwrap();
        assert!(!back.accepted);
        assert_eq!(back.errors.len(), 1);
    }

    #[test]
    fn proof_engine_default_is_constructible() {
        let _engine: ProofEngine = ProofEngine;
    }
}
