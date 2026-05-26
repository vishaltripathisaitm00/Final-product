#![allow(dead_code)]

pub mod bci;
pub mod conversation;
pub mod engine;
pub mod events;
pub mod hdc;
pub mod liquid_nn;
pub mod live_queries;
pub mod multimodal;
pub mod quantum;
pub mod runtime;
pub mod tool_router;
pub mod vision;
pub mod voice;

pub use bci::{decode_intent_from_bands, BciBandPower, BciIntent};
pub use conversation::{ConversationMemory, ConversationTurn};
pub use engine::{KnowledgeEntry, NaradaEngine, NaradaQuery, NaradaResponse, QueryIntent};
pub use events::{
    ActionType, Actionability, BlastRadius, ChannelError, CorrelationPotential, EmailChannel,
    EventClassification, EventClassifier, EventSeverity, EventStore, InAppChannel,
    InfrastructureEvent, Notification, NotificationAction, NotificationChannel,
    NotificationDispatcher, PagerDutyChannel, SlackChannel, StorageEventStore, StoreError,
    UniversalEventListener, Urgency,
};
pub use hdc::{HdcEncoder, HyperVector};
pub use liquid_nn::{LiquidCell, LiquidNetwork};
pub use live_queries::{InfraQueryIntent, LiveQueryEngine, LiveQueryResult};
pub use multimodal::{fuse_modalities, Modality, MultimodalInput, MultimodalSignal};
pub use quantum::{QuantumEvent, QuantumEventState};
pub use runtime::{
    estimate_tokens, MultimodalRuntime, MultimodalRuntimeConfig, OptimizedPrompt, RuntimeArtifact,
    RuntimeTask, TokenBudget, TokenOptimizer, TokenSegment,
};
pub use tool_router::ToolRouter;
pub use vision::{analyze_image_manifest, DiagramPrimitive, VisionAnalysis};
pub use voice::{parse_voice_command, VoiceCommand};
