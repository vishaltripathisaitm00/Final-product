//! `gbrain-native` — Self-Wiring Knowledge Graph Engine
//!
//! Re-implemented in pure Rust with zero third-party dependencies,
//! enhanced with 2026 memory research (CogniFold, SAGE, CraniMem, GAAMA).

pub mod consolidation;
pub mod engine;
pub mod extraction;
pub mod gating;
pub mod graph;
pub mod jobs;
pub mod mcp;
pub mod models;
pub mod reconciliation;
pub mod schema;
pub mod search;
pub mod skills;
pub mod storage;
pub mod sync;
pub mod versioning;

pub use engine::GBrainEngine;
