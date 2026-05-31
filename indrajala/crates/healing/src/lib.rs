pub mod approval;
pub mod backup;
pub mod executor;
pub mod rollback;
pub mod strategies;
pub mod validation;
pub mod wasm_synthesizer;

pub use approval::{ApprovalDecision, ApprovalPolicy, ApprovalStatus, ApprovalTicket};
pub use backup::{BackupArtifact, BackupPlan, BackupScope};
pub use executor::{
    CompletionEvidence, HealingAction, HealingExecution, HealingExecutor, HealingIntent,
    HealingPlan,
};
pub use rollback::{RollbackOutcome, RollbackPlan, RollbackStep};
pub use strategies::{
    optimize_incident_context, select_strategy, train_from_incident_feedback, EffectivenessTracker,
    HealingSignal, IncidentFeedback, OptimizedIncidentContext, StrategyDecision, StrategyTemplate,
};
pub use validation::{ValidationCheck, ValidationReport, ValidationState};
pub use wasm_synthesizer::{
    minimal_wasm, validate_wasm, ExecutionMode, ExecutionResult, ValidationResult, WasmPrimitive,
    WasmSynthesizer,
};

pub mod composer;
pub use composer::{
    ComposerError, PrimitiveRegistry, RemediationPrimitive, RollbackStrategy, Runbook,
};
