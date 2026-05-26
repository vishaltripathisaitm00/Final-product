// src/indrajala/kube/mod.rs - Indrajala (c)

//! Kubernetes log sources for GKE, EKS, AKS, vanilla Kubernetes, and OpenShift.

pub mod aks;
pub mod eks;
pub mod gke;
pub mod k8s;
pub mod openshift;
pub mod source;

pub use aks::AksLogSource;
pub use eks::EksLogSource;
pub use gke::GkeLogSource;
pub use k8s::KubernetesLogSource;
pub use openshift::OpenShiftLogSource;
pub use source::{source_for_platform, KubeApiLogSource, LogSource};
