// crates/narada_local/src/lib.rs — INDRAJĀLA
//! HTTP-side bridge to a separate locally-deployed NĀRADA service.
//!
//! Distinct from `crates/narada` (in-process model code). This crate's job is
//! pure transport + intent / danger / confidence routing.

pub mod adapter;
pub mod confidence;
pub mod danger;
pub mod intent;

pub use adapter::{CommandSuggestion, NaradaLocalAdapter, PredictionResult, SessionContext};
pub use confidence::{route_ai_request, AiRequest, AiResponse};
pub use danger::{DangerAnalysis, DangerLevel};
pub use intent::Intent;
