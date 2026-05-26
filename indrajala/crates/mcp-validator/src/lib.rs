//! `indrajala-mcp-validator` — MCP server validation pipeline (Neural.md Phase 9).
//!
//! A Rust port of the `mcpvals` evaluation framework, structured after the
//! `pulseengine-mcp` conformance runner: a battery of named [`ConformanceCheck`]s
//! is run against an MCP endpoint and scored into a [`ValidationReport`].
//!
//! This validates INDRAJĀLA's own `mcp-gateway` registry over the JSON-RPC
//! surface — tool listing, schema well-formedness, call correctness, latency,
//! and spec-conformant error handling — entirely in-process, so it runs
//! air-gapped and can gate the gateway before it accepts connections.

use std::time::Instant;

use indrajala_mcp_gateway::{handle_json_rpc, McpRegistry};
use serde_json::json;

/// How serious a failed check is.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CheckSeverity {
    /// Informational — does not affect strict validation.
    Info,
    /// A quality concern.
    Warning,
    /// A correctness/spec failure — fails strict validation.
    Critical,
}

/// The outcome of one conformance check.
#[derive(Debug, Clone)]
pub struct CheckResult {
    /// Check name.
    pub name: String,
    /// Whether the check passed.
    pub passed: bool,
    /// Severity if it failed.
    pub severity: CheckSeverity,
    /// Human-readable detail.
    pub detail: String,
}

/// Outcome of validating one MCP endpoint.
#[derive(Debug, Clone)]
pub struct ValidationReport {
    /// The endpoint that was validated.
    pub endpoint: String,
    /// Fraction of checks that passed, `0.0..=1.0`.
    pub score: f64,
    /// Whether the endpoint passed validation.
    pub passed: bool,
    /// Every check that ran.
    pub checks: Vec<CheckResult>,
}

impl ValidationReport {
    /// The checks that failed.
    pub fn failures(&self) -> Vec<&CheckResult> {
        self.checks.iter().filter(|c| !c.passed).collect()
    }
}

/// Errors surfaced by the MCP validator.
#[derive(Debug, thiserror::Error)]
pub enum ValidatorError {
    /// The MCP server could not be reached.
    #[error("mcp server unreachable: {0}")]
    Unreachable(String),
    /// The server failed a conformance check.
    #[error("conformance failure: {0}")]
    Conformance(String),
}

/// One named conformance check and the category it belongs to.
#[derive(Debug, Clone)]
pub struct ConformanceCheck {
    /// Check name.
    pub name: &'static str,
    /// Severity attributed to a failure.
    pub severity: CheckSeverity,
}

/// Validates MCP endpoints against the conformance battery.
#[derive(Debug, Clone)]
pub struct McpValidator {
    /// When set, any failed `Critical` check fails the whole report.
    strict: bool,
    /// Maximum acceptable `tools/call` latency, in milliseconds.
    latency_budget_ms: u128,
}

impl Default for McpValidator {
    fn default() -> Self {
        Self::new()
    }
}

impl McpValidator {
    /// A lenient validator — a report passes on a 70%+ score.
    pub fn new() -> Self {
        Self {
            strict: false,
            latency_budget_ms: 50,
        }
    }

    /// A strict validator — a report passes only when every `Critical` check does.
    pub fn strict() -> Self {
        Self {
            strict: true,
            latency_budget_ms: 50,
        }
    }

    /// Validate an INDRAJĀLA `mcp-gateway` registry over its JSON-RPC surface.
    pub fn validate_registry(&self, endpoint: &str, registry: &McpRegistry) -> ValidationReport {
        let mut checks = Vec::new();

        // 1. tools/list responds with a non-empty tool array.
        let list = handle_json_rpc(
            registry,
            &json!({"jsonrpc":"2.0","id":1,"method":"tools/list"}),
        );
        let tools = list
            .get("result")
            .and_then(|r| r.get("tools"))
            .and_then(|t| t.as_array())
            .cloned()
            .unwrap_or_default();
        checks.push(CheckResult {
            name: "tools/list returns tools".to_string(),
            passed: !tools.is_empty(),
            severity: CheckSeverity::Critical,
            detail: format!("{} tool(s) advertised", tools.len()),
        });

        // 2. Every advertised tool has a name and an object input schema.
        let well_formed = tools.iter().all(|tool| {
            tool.get("name")
                .and_then(|n| n.as_str())
                .is_some_and(|n| !n.is_empty())
                && tool
                    .get("input_schema")
                    .map(|s| s.is_object())
                    .unwrap_or(false)
        });
        checks.push(CheckResult {
            name: "tool descriptors are well-formed".to_string(),
            passed: well_formed,
            severity: CheckSeverity::Critical,
            detail: "each tool needs a non-empty name and an object input_schema".to_string(),
        });

        // 3. A tools/call roundtrip echoes its arguments (response correctness).
        let mut correctness_ok = true;
        if let Some(first) = tools
            .first()
            .and_then(|t| t.get("name"))
            .and_then(|n| n.as_str())
        {
            let started = Instant::now();
            let call = handle_json_rpc(
                registry,
                &json!({
                    "jsonrpc":"2.0","id":2,"method":"tools/call",
                    "params":{"name":first,"arguments":{"probe":"indrajala-conformance"}}
                }),
            );
            let elapsed = started.elapsed().as_millis();
            correctness_ok = call
                .pointer("/result/content/arguments/probe")
                .and_then(|v| v.as_str())
                == Some("indrajala-conformance");
            checks.push(CheckResult {
                name: "tools/call latency within budget".to_string(),
                passed: elapsed <= self.latency_budget_ms,
                severity: CheckSeverity::Warning,
                detail: format!("{elapsed} ms (budget {} ms)", self.latency_budget_ms),
            });
        }
        checks.push(CheckResult {
            name: "tools/call echoes arguments".to_string(),
            passed: correctness_ok,
            severity: CheckSeverity::Critical,
            detail: "a call must round-trip its arguments in the result".to_string(),
        });

        // 4. An invalid method yields a spec-conformant JSON-RPC error.
        let bad = handle_json_rpc(
            registry,
            &json!({"jsonrpc":"2.0","id":3,"method":"does/not/exist"}),
        );
        let error_conformant =
            bad.get("error").and_then(|e| e.get("code")).is_some() && bad.get("result").is_none();
        checks.push(CheckResult {
            name: "invalid method returns a JSON-RPC error".to_string(),
            passed: error_conformant,
            severity: CheckSeverity::Critical,
            detail: "unknown methods must return an `error` object, not a `result`".to_string(),
        });

        let total = checks.len();
        let passed_count = checks.iter().filter(|c| c.passed).count();
        let score = if total == 0 {
            0.0
        } else {
            passed_count as f64 / total as f64
        };
        let passed = if self.strict {
            checks
                .iter()
                .all(|c| c.passed || c.severity != CheckSeverity::Critical)
        } else {
            score >= 0.7
        };

        ValidationReport {
            endpoint: endpoint.to_string(),
            score,
            passed,
            checks,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use indrajala_mcp_gateway::default_registry;

    #[test]
    fn the_default_gateway_passes_validation() {
        let report =
            McpValidator::strict().validate_registry("indrajala-gateway", &default_registry());
        assert!(
            report.passed,
            "default gateway should pass: {:?}",
            report.failures()
        );
        assert_eq!(report.score, 1.0);
    }

    #[test]
    fn an_empty_registry_fails_strict_validation() {
        let report = McpValidator::strict().validate_registry("empty", &McpRegistry::default());
        assert!(
            !report.passed,
            "an empty registry has no tools to advertise"
        );
        assert!(!report.failures().is_empty());
    }

    #[test]
    fn every_check_runs() {
        let report = McpValidator::new().validate_registry("g", &default_registry());
        assert!(report.checks.len() >= 4);
        assert!(report.checks.iter().any(|c| c.name.contains("latency")));
    }
}
