use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, Hash, Ord, PartialOrd)]
#[serde(rename_all = "snake_case")]
pub enum Platform {
    Aks,
    Eks,
    Gke,
    OpenShift,
    /// Rancher-managed cluster running RKE2.
    RancherRke2,
    /// VMware Tanzu / TKG on vSphere.
    Tanzu,
    Vanilla,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ClusterSignals {
    pub api_groups: BTreeSet<String>,
    pub daemonsets: BTreeSet<String>,
    pub storage_classes: BTreeSet<String>,
    pub node_labels: BTreeSet<String>,
}

impl ClusterSignals {
    pub fn empty() -> Self {
        Self {
            api_groups: BTreeSet::new(),
            daemonsets: BTreeSet::new(),
            storage_classes: BTreeSet::new(),
            node_labels: BTreeSet::new(),
        }
    }

    pub fn with_api_group(mut self, value: impl Into<String>) -> Self {
        self.api_groups.insert(value.into());
        self
    }

    pub fn with_daemonset(mut self, value: impl Into<String>) -> Self {
        self.daemonsets.insert(value.into());
        self
    }

    pub fn with_storage_class(mut self, value: impl Into<String>) -> Self {
        self.storage_classes.insert(value.into());
        self
    }

    pub fn with_node_label(mut self, value: impl Into<String>) -> Self {
        self.node_labels.insert(value.into());
        self
    }
}

pub fn detect_platform(signals: &ClusterSignals) -> Platform {
    if signals
        .api_groups
        .iter()
        .any(|group| group.contains("route.openshift.io"))
        || signals
            .api_groups
            .iter()
            .any(|group| group.contains("security.openshift.io"))
    {
        Platform::OpenShift
    } else if signals
        .daemonsets
        .iter()
        .any(|item| item.contains("aws-node"))
        || signals
            .node_labels
            .iter()
            .any(|item| item.contains("eks.amazonaws.com"))
    {
        Platform::Eks
    } else if signals
        .daemonsets
        .iter()
        .any(|item| item.contains("gke-metadata-server"))
        || signals
            .node_labels
            .iter()
            .any(|item| item.contains("cloud.google.com/gke"))
    {
        Platform::Gke
    } else if signals
        .storage_classes
        .iter()
        .any(|item| item.contains("managed-csi"))
        || signals
            .node_labels
            .iter()
            .any(|item| item.contains("kubernetes.azure.com"))
    {
        Platform::Aks
    } else if signals
        .daemonsets
        .iter()
        .any(|item| item.contains("rke2-ingress-nginx") || item.contains("rancher-"))
        || signals
            .node_labels
            .iter()
            .any(|item| item.contains("rke.cattle.io") || item.contains("rke2.io"))
    {
        Platform::RancherRke2
    } else if signals
        .daemonsets
        .iter()
        .any(|item| item.contains("pinniped-concierge") || item.contains("antrea-"))
        || signals
            .node_labels
            .iter()
            .any(|item| {
                item.contains("vsphere.tanzu.vmware.com")
                    || item.contains("tkg.tanzu.vmware.com")
            })
    {
        Platform::Tanzu
    } else {
        Platform::Vanilla
    }
}

pub fn skill_name(platform: Platform) -> &'static str {
    match platform {
        Platform::Aks => "k8s-aks",
        Platform::Eks => "k8s-eks",
        Platform::Gke => "k8s-gke",
        Platform::OpenShift => "k8s-openshift",
        Platform::RancherRke2 => "k8s-rke2",
        Platform::Tanzu => "k8s-tanzu",
        Platform::Vanilla => "k8s-vanilla",
    }
}

pub fn startup_skill_catalog() -> Vec<(&'static str, &'static str)> {
    vec![
        (
            "k8s-aks",
            "Azure Kubernetes Service patterns: managed CSI, Azure LB, workload identity.",
        ),
        (
            "k8s-eks",
            "Amazon EKS patterns: EBS CSI, AWS Load Balancer Controller, IAM roles.",
        ),
        (
            "k8s-gke",
            "Google Kubernetes Engine patterns: GCE PD, GKE ingress, workload identity.",
        ),
        (
            "k8s-openshift",
            "OpenShift patterns: oc commands, routes, SCC, ClusterOperators.",
        ),
        (
            "k8s-rke2",
            "Rancher RKE2 patterns: rke2-ingress-nginx, Rancher Monitoring, cattle-system.",
        ),
        (
            "k8s-tanzu",
            "VMware Tanzu/TKG patterns: pinniped, antrea-node-init, vSphere CSI, TKG clusters.",
        ),
        (
            "k8s-vanilla",
            "Portable Kubernetes patterns for upstream clusters.",
        ),
    ]
}

pub trait PlatformAdapter {
    fn platform(&self) -> Platform;
    fn skill_name(&self) -> &'static str {
        skill_name(self.platform())
    }
    fn server_dry_run_args(&self) -> &'static [&'static str] {
        &["--dry-run=server"]
    }
}

#[derive(Debug, Clone, Copy)]
pub struct DetectedPlatformAdapter {
    platform: Platform,
}

impl DetectedPlatformAdapter {
    pub fn new(platform: Platform) -> Self {
        Self { platform }
    }
}

impl PlatformAdapter for DetectedPlatformAdapter {
    fn platform(&self) -> Platform {
        self.platform
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openshift_wins_when_route_api_exists() {
        let signals = ClusterSignals::empty().with_api_group("route.openshift.io/v1");
        assert_eq!(detect_platform(&signals), Platform::OpenShift);
        assert_eq!(skill_name(detect_platform(&signals)), "k8s-openshift");
    }

    #[test]
    fn openshift_via_security_api_group() {
        let signals = ClusterSignals::empty().with_api_group("security.openshift.io/v1");
        assert_eq!(detect_platform(&signals), Platform::OpenShift);
    }

    #[test]
    fn detects_major_managed_platforms() {
        assert_eq!(
            detect_platform(&ClusterSignals::empty().with_daemonset("aws-node")),
            Platform::Eks
        );
        assert_eq!(
            detect_platform(&ClusterSignals::empty().with_daemonset("gke-metadata-server")),
            Platform::Gke
        );
        assert_eq!(
            detect_platform(&ClusterSignals::empty().with_storage_class("managed-csi-premium")),
            Platform::Aks
        );
    }

    #[test]
    fn eks_detected_via_node_label() {
        let signals = ClusterSignals::empty().with_node_label("eks.amazonaws.com/nodegroup");
        assert_eq!(detect_platform(&signals), Platform::Eks);
    }

    #[test]
    fn gke_detected_via_node_label() {
        let signals = ClusterSignals::empty().with_node_label("cloud.google.com/gke-nodepool");
        assert_eq!(detect_platform(&signals), Platform::Gke);
    }

    #[test]
    fn aks_detected_via_node_label() {
        let signals = ClusterSignals::empty().with_node_label("kubernetes.azure.com/cluster");
        assert_eq!(detect_platform(&signals), Platform::Aks);
    }

    #[test]
    fn empty_signals_detects_vanilla() {
        assert_eq!(detect_platform(&ClusterSignals::empty()), Platform::Vanilla);
    }

    #[test]
    fn skill_name_covers_all_platforms() {
        assert_eq!(skill_name(Platform::Aks), "k8s-aks");
        assert_eq!(skill_name(Platform::Eks), "k8s-eks");
        assert_eq!(skill_name(Platform::Gke), "k8s-gke");
        assert_eq!(skill_name(Platform::OpenShift), "k8s-openshift");
        assert_eq!(skill_name(Platform::Vanilla), "k8s-vanilla");
    }

    #[test]
    fn startup_skill_catalog_covers_all_platforms() {
        let catalog = startup_skill_catalog();
        assert_eq!(catalog.len(), 7);
        let names: Vec<_> = catalog.iter().map(|(n, _)| *n).collect();
        assert!(names.contains(&"k8s-aks"));
        assert!(names.contains(&"k8s-rke2"));
        assert!(names.contains(&"k8s-tanzu"));
        assert!(names.contains(&"k8s-vanilla"));
    }

    #[test]
    fn detected_platform_adapter_skill_name() {
        let adapter = DetectedPlatformAdapter::new(Platform::Eks);
        assert_eq!(adapter.skill_name(), "k8s-eks");
        assert_eq!(adapter.platform(), Platform::Eks);
        assert_eq!(adapter.server_dry_run_args(), &["--dry-run=server"]);
    }

    #[test]
    fn rancher_rke2_detected_via_daemonset() {
        let signals = ClusterSignals::empty().with_daemonset("rke2-ingress-nginx-controller");
        assert_eq!(detect_platform(&signals), Platform::RancherRke2);
        assert_eq!(skill_name(Platform::RancherRke2), "k8s-rke2");
    }

    #[test]
    fn rancher_detected_via_node_label() {
        let signals = ClusterSignals::empty().with_node_label("rke.cattle.io/version=v1.28");
        assert_eq!(detect_platform(&signals), Platform::RancherRke2);
    }

    #[test]
    fn tanzu_detected_via_daemonset() {
        let signals = ClusterSignals::empty().with_daemonset("pinniped-concierge");
        assert_eq!(detect_platform(&signals), Platform::Tanzu);
        assert_eq!(skill_name(Platform::Tanzu), "k8s-tanzu");
    }

    #[test]
    fn tanzu_detected_via_node_label() {
        let signals =
            ClusterSignals::empty().with_node_label("vsphere.tanzu.vmware.com/cluster=tkg-1");
        assert_eq!(detect_platform(&signals), Platform::Tanzu);
    }

    #[test]
    fn platform_serde_round_trip() {
        for p in [
            Platform::Aks,
            Platform::Eks,
            Platform::Gke,
            Platform::OpenShift,
            Platform::RancherRke2,
            Platform::Tanzu,
            Platform::Vanilla,
        ] {
            let s = serde_json::to_string(&p).unwrap();
            let decoded: Platform = serde_json::from_str(&s).unwrap();
            assert_eq!(decoded, p);
        }
    }

    #[test]
    fn cluster_signals_builder_pattern() {
        let signals = ClusterSignals::empty()
            .with_api_group("test.io/v1")
            .with_daemonset("my-ds")
            .with_storage_class("fast-ssd")
            .with_node_label("my-label=value");
        assert!(signals.api_groups.contains("test.io/v1"));
        assert!(signals.daemonsets.contains("my-ds"));
        assert!(signals.storage_classes.contains("fast-ssd"));
        assert!(signals.node_labels.contains("my-label=value"));
    }

    #[test]
    fn cluster_signals_serde_round_trip() {
        let signals = ClusterSignals::empty().with_api_group("test.io/v1");
        let json = serde_json::to_string(&signals).unwrap();
        let decoded: ClusterSignals = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded, signals);
    }
}
