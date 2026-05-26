// crates/hardening/src/profile/schema.rs — INDRAJĀLA
//! Declarative profile schema (YAML deserialisation).

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HardeningProfile {
    pub id: String,
    pub name: String,
    pub version: String,
    #[serde(default)]
    pub target_os: Vec<TargetOs>,
    #[serde(default)]
    pub description: String,
    pub steps: Vec<HardeningStep>,
    #[serde(default)]
    pub checks: Vec<ComplianceCheck>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum TargetOs {
    Rhel8,
    Rhel9,
    Ubuntu2004,
    Ubuntu2204,
    Debian11,
    Debian12,
    Fedora,
    Rhcos,
    K8sControlPlane,
    K8sWorker,
    Etcd,
    Other(String),
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct HardeningStep {
    pub id: String,
    pub description: String,
    #[serde(default)]
    pub commands: Vec<String>,
    #[serde(default)]
    pub rollback_cmd: Vec<String>,
    #[serde(default)]
    pub files_affected: Vec<String>,
    #[serde(default)]
    pub requires_approval: bool,
    #[serde(default = "default_severity")]
    pub severity: Severity,
    #[serde(default)]
    pub skip_if: Option<String>,
    #[serde(default)]
    pub checks: Vec<ComplianceCheck>,
}

fn default_severity() -> Severity {
    Severity::Medium
}

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Critical,
    High,
    Medium,
    Low,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ComplianceCheck {
    pub id: String,
    pub description: String,
    pub check_cmd: String,
    #[serde(default)]
    pub remediation: String,
    #[serde(default)]
    pub cis_id: Option<String>,
}
