// crates/hardening/src/profile/loader.rs — INDRAJĀLA
//! Built-in profile loader. Profiles are embedded into the binary at build
//! time via `include_str!` so deployments remain air-gap-safe.

use super::schema::HardeningProfile;

pub struct BuiltinProfileSet {
    pub profiles: Vec<HardeningProfile>,
}

/// Embedded YAML strings for each shipped profile.
const CIS_UBUNTU_2204_YAML: &str = include_str!("../../profiles/cis_ubuntu2204.yaml");
const CIS_RHEL9_YAML: &str = include_str!("../../profiles/cis_rhel9.yaml");
const CIS_K8S_CONTROL_PLANE_YAML: &str = include_str!("../../profiles/cis_k8s_control_plane.yaml");
const CIS_ETCD_YAML: &str = include_str!("../../profiles/cis_etcd.yaml");
const SBI_BANKING_YAML: &str = include_str!("../../profiles/sbi_banking_policy.yaml");

pub fn load_builtin_profiles() -> BuiltinProfileSet {
    let raw = [
        CIS_UBUNTU_2204_YAML,
        CIS_RHEL9_YAML,
        CIS_K8S_CONTROL_PLANE_YAML,
        CIS_ETCD_YAML,
        SBI_BANKING_YAML,
    ];
    let mut profiles = Vec::with_capacity(raw.len());
    for yaml in raw {
        match serde_yaml::from_str::<HardeningProfile>(yaml) {
            Ok(p) => profiles.push(p),
            Err(e) => tracing::warn!("failed to parse embedded hardening profile: {e}"),
        }
    }
    BuiltinProfileSet { profiles }
}
