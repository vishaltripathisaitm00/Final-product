#![allow(warnings)]

pub mod fast_response;
pub mod generic;
pub mod kanban;
pub mod kubernetes;
pub mod openshift;
pub mod openshift_oauth;

pub use fast_response::{
    FastMetrics, FastNodeInfo, FastPodInfo, FastResponseParser, ResponseBufferPool,
};
pub use generic::{
    adapter_catalog, platform_type_from_key, supported_platform_keys, GenericReadOnlyAdapter,
};
pub use kanban::{KanbanAdapter, KanbanCard, KanbanColumn};
pub use indrajala_core::PlatformAdapter;
pub use kubernetes::KubernetesAdapter;
pub use openshift::OpenShiftAdapter;
pub use openshift_oauth::{exchange_password_for_token, parse_basic_credential};
