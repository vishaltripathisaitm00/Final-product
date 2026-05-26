// src/indrajala/mod.rs - Indrajala (c)

//! Connected and disconnected autonomous inference runtime for Indrajala.

pub mod api;
pub mod client;
pub mod config;
pub mod error;
pub mod fallback;
pub mod kube;
pub mod models;
pub mod pipeline;
pub mod prompts;

pub use api::state::AppState as InferenceAppState;
pub use config::{AppConfig, PlatformConfig};
pub use error::IndrjalaError;
pub use fallback::FallbackEngine;
pub use models::{
    EnginePhaseStatus, EngineStatusMap, GuiConfig, JobState, JobStatus, KubePlatform,
    ModelOverrides, Phase, PhaseDuration, PipelineOutput, PlatformModelOverride, PlatformSelection,
    PlatformUsed, ProviderKeyRequest, ProviderKeyStatus, ProviderTestRequest, ProviderTestResponse,
    RunAcceptedResponse, RunRequest,
};
pub use pipeline::InferencePipeline;
