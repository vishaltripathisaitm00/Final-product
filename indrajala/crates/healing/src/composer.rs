//! # Agentic Runbook Composer
//!
//! Reconstructs or compiles a list of healing primitives (e.g. restart pod, drain node)
//! into a directed runbook. Validates blast-radius limits and static mutual exclusion rules.

use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use thiserror::Error;
use tracing::{error, info, warn};
use uuid::Uuid;

/// Errors associated with runbook composition.
#[derive(Debug, Error)]
pub enum ComposerError {
    #[error("Conflict detected: Primitives {0} and {1} cannot run concurrently on {2}")]
    Conflict(String, String, String),
    #[error("Blast radius violation: calculated blast radius {0}% exceeds limit of {1}%")]
    BlastRadiusViolation(f64, f64),
    #[error("Required primitive {0} not registered")]
    PrimitiveNotFound(String),
    #[error("Validation failed: {0}")]
    ValidationError(String),
}

/// A versioned, execution-ready healing primitive.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RemediationPrimitive {
    pub name: String,
    pub semver: String,
    pub pre_conditions: Vec<String>,
    pub post_conditions: Vec<String>,
    pub base_blast_radius_percent: f64,
    pub historical_success_rate: f64,
    /// WebAssembly bytecode shim for dynamic primitive execution (SUGGESTION implementation)
    pub wasm_binary: Option<Vec<u8>>,
}

/// Rollback strategies for runbooks when a checkpoint fails.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum RollbackStrategy {
    Atomic,
    BestEffort,
}

/// A structured sequence of checkpoint-enabled remediation steps.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Runbook {
    pub id: Uuid,
    pub steps: Vec<RemediationPrimitive>,
    pub checkpoints: Vec<String>,
    pub rollback_strategy: RollbackStrategy,
    pub calculated_blast_radius_percent: f64,
}

/// Static registry of versioned primitives.
pub struct PrimitiveRegistry {
    primitives: HashMap<String, RemediationPrimitive>,
    /// Static mutual-exclusion rules to prevent unsafe concurrent actions (e.g. scale_down & drain_node).
    conflict_matrix: HashSet<(String, String)>,
}

impl Default for PrimitiveRegistry {
    fn default() -> Self {
        Self::new()
    }
}

impl PrimitiveRegistry {
    /// Initialized with default system primitives.
    pub fn new() -> Self {
        let mut registry = Self {
            primitives: HashMap::new(),
            conflict_matrix: HashSet::new(),
        };
        registry.register_defaults();
        registry
    }

    fn register_defaults(&mut self) {
        self.register(RemediationPrimitive {
            name: "restart_pod".to_string(),
            semver: "1.0.0".to_string(),
            pre_conditions: vec!["pod_exists".to_string()],
            post_conditions: vec!["pod_running".to_string()],
            base_blast_radius_percent: 2.0,
            historical_success_rate: 0.98,
            wasm_binary: None,
        });

        self.register(RemediationPrimitive {
            name: "drain_node".to_string(),
            semver: "1.0.0".to_string(),
            pre_conditions: vec!["node_schedulable".to_string()],
            post_conditions: vec!["node_unschedulable".to_string(), "pods_evicted".to_string()],
            base_blast_radius_percent: 15.0,
            historical_success_rate: 0.94,
            wasm_binary: None,
        });

        self.register(RemediationPrimitive {
            name: "scale_up".to_string(),
            semver: "1.1.0".to_string(),
            pre_conditions: vec!["deployment_exists".to_string()],
            post_conditions: vec!["replicas_increased".to_string()],
            base_blast_radius_percent: 1.0,
            historical_success_rate: 0.99,
            wasm_binary: None,
        });

        // Add mutual exclusion conflicts to matrix
        self.conflict_matrix
            .insert(("drain_node".to_string(), "scale_up".to_string()));
        self.conflict_matrix
            .insert(("restart_pod".to_string(), "drain_node".to_string()));
    }

    pub fn register(&mut self, primitive: RemediationPrimitive) {
        self.primitives.insert(primitive.name.clone(), primitive);
    }

    /// Dynamically synthesizes a missing primitive from WebAssembly bytecodes (SUGGESTION implementation).
    pub fn synthesize_primitive_wasm(&mut self, name: &str, wasm: Vec<u8>) {
        info!("Synthesizing dynamic Wasm primitive: {}", name);
        self.register(RemediationPrimitive {
            name: name.to_string(),
            semver: "0.1.0-synthesized".to_string(),
            pre_conditions: vec!["sandbox_verified".to_string()],
            post_conditions: vec!["custom_criteria_met".to_string()],
            base_blast_radius_percent: 5.0,
            historical_success_rate: 0.95,
            wasm_binary: Some(wasm),
        });
    }

    /// Composes a sequence of primitives into an integrated runbook, validating blast radius and mutual conflicts.
    ///
    /// # Examples
    /// ```
    /// use indrajala_healing::composer::PrimitiveRegistry;
    ///
    /// let registry = PrimitiveRegistry::new();
    /// let runbook = registry.compose_runbook(&["restart_pod", "scale_up"], "pod-01", 10.0);
    /// assert!(runbook.is_ok());
    /// ```
    pub fn compose_runbook(
        &self,
        primitive_names: &[&str],
        target: &str,
        blast_radius_limit: f64,
    ) -> Result<Runbook, ComposerError> {
        let mut steps = Vec::new();
        let mut total_blast_radius = 0.0;

        // 1. Resolve and validate primitives exist
        for name in primitive_names {
            let prim = self
                .primitives
                .get(*name)
                .ok_or_else(|| ComposerError::PrimitiveNotFound(name.to_string()))?;
            steps.push(prim.clone());
            total_blast_radius += prim.base_blast_radius_percent;
        }

        // 2. Blast radius validation
        if total_blast_radius > blast_radius_limit {
            error!(
                "Runbook composition blocked! Calculated blast radius {:.2}% exceeds limit of {:.2}%",
                total_blast_radius, blast_radius_limit
            );
            return Err(ComposerError::BlastRadiusViolation(
                total_blast_radius,
                blast_radius_limit,
            ));
        }

        // 3. Static Conflict Matrix validation
        for i in 0..steps.len() {
            for j in i + 1..steps.len() {
                let name_a = &steps[i].name;
                let name_b = &steps[j].name;
                if self
                    .conflict_matrix
                    .contains(&(name_a.clone(), name_b.clone()))
                    || self
                        .conflict_matrix
                        .contains(&(name_b.clone(), name_a.clone()))
                {
                    warn!("Conflict detected in runbook formulation: {} and {} cannot run on target {}", name_a, name_b, target);
                    return Err(ComposerError::Conflict(
                        name_a.clone(),
                        name_b.clone(),
                        target.to_string(),
                    ));
                }
            }
        }

        // 4. Form checkpoints
        let checkpoints = steps
            .iter()
            .map(|s| format!("checkpoint_after_{}", s.name))
            .collect();

        Ok(Runbook {
            id: Uuid::new_v4(),
            steps,
            checkpoints,
            rollback_strategy: RollbackStrategy::Atomic,
            calculated_blast_radius_percent: total_blast_radius,
        })
    }
}
