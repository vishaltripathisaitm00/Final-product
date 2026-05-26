// crates/hardening/src/lib.rs — INDRAJĀLA
//! Hardening engine: declarative profiles (YAML) executed step-by-step over
//! SSH with mandatory backup → execute → verify → audit guarantees.

pub mod executor;
pub mod profile;

pub use executor::etcd::{run_etcd_hardening, EtcdHardeningOutcome};
pub use executor::runner::{run_profile, HardeningReport, HardeningStepResult, StepStatus};
pub use executor::verifier::{run_checks, CheckDetail, CheckStatus, VerificationSummary};
pub use profile::loader::{load_builtin_profiles, BuiltinProfileSet};
pub use profile::registry::HardeningProfileRegistry;
pub use profile::schema::{ComplianceCheck, HardeningProfile, HardeningStep, Severity, TargetOs};
