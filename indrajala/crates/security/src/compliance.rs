use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
pub enum ComplianceFramework {
    Soc2,
    Iso27001,
    PciDss,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
pub enum ComplianceState {
    Pass,
    Fail,
    NotApplicable,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ComplianceControl {
    pub framework: ComplianceFramework,
    pub id: String,
    pub title: String,
    pub state: ComplianceState,
    pub evidence_uri: Option<String>,
    pub assessed_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ComplianceAssessment {
    pub framework: ComplianceFramework,
    pub total: usize,
    pub passed: usize,
    pub failed: usize,
    pub score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum EvidenceSourceKind {
    AuditLog,
    Configuration,
    VulnerabilityScan,
    AccessReview,
    IncidentRecord,
    BackupRecord,
    ChangeRecord,
    VendorAttestation,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvidenceArtifact {
    pub id: String,
    pub source: EvidenceSourceKind,
    pub uri: String,
    pub sha256: String,
    pub captured_at: DateTime<Utc>,
    pub tags: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ControlEvidence {
    pub framework: ComplianceFramework,
    pub control_id: String,
    pub title: String,
    pub required_sources: Vec<EvidenceSourceKind>,
    pub artifacts: Vec<EvidenceArtifact>,
    pub state: ComplianceState,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvidencePack {
    pub id: String,
    pub generated_at: DateTime<Utc>,
    pub frameworks: Vec<ComplianceFramework>,
    pub controls: Vec<ControlEvidence>,
    pub assessments: Vec<ComplianceAssessment>,
    pub gaps: Vec<String>,
}

#[derive(Debug, Clone, Default)]
pub struct EvidenceAutomationEngine {
    artifacts: Vec<EvidenceArtifact>,
}

impl ComplianceAssessment {
    pub fn from_controls(framework: ComplianceFramework, controls: &[ComplianceControl]) -> Self {
        let relevant = controls.iter().filter(|control| {
            control.framework == framework && control.state != ComplianceState::NotApplicable
        });
        let mut total = 0usize;
        let mut passed = 0usize;
        let mut failed = 0usize;
        for control in relevant {
            total += 1;
            match control.state {
                ComplianceState::Pass => passed += 1,
                ComplianceState::Fail => failed += 1,
                ComplianceState::NotApplicable => {}
            }
        }
        Self {
            framework,
            total,
            passed,
            failed,
            score: if total == 0 {
                1.0
            } else {
                passed as f64 / total as f64
            },
        }
    }
}

impl EvidenceAutomationEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn with_artifacts(artifacts: Vec<EvidenceArtifact>) -> Self {
        Self { artifacts }
    }

    pub fn add_artifact(&mut self, artifact: EvidenceArtifact) {
        self.artifacts.push(artifact);
    }

    pub fn generate_pack(&self, frameworks: &[ComplianceFramework]) -> EvidencePack {
        let requested = frameworks.iter().copied().collect::<BTreeSet<_>>();
        let controls = control_catalog()
            .into_iter()
            .filter(|control| requested.contains(&control.framework))
            .map(|control| self.resolve_control(control))
            .collect::<Vec<_>>();
        let compliance_controls = controls
            .iter()
            .map(|control| ComplianceControl {
                framework: control.framework,
                id: control.control_id.clone(),
                title: control.title.clone(),
                state: control.state,
                evidence_uri: control
                    .artifacts
                    .first()
                    .map(|artifact| artifact.uri.clone()),
                assessed_at: Utc::now(),
            })
            .collect::<Vec<_>>();
        let assessments = requested
            .iter()
            .map(|framework| ComplianceAssessment::from_controls(*framework, &compliance_controls))
            .collect::<Vec<_>>();
        let gaps = controls
            .iter()
            .filter(|control| control.state == ComplianceState::Fail)
            .map(|control| {
                format!(
                    "{:?} {} missing {:?}",
                    control.framework, control.control_id, control.required_sources
                )
            })
            .collect::<Vec<_>>();

        let pack_hash = blake3::hash(format!("{:?}{:?}", requested, Utc::now()).as_bytes())
            .to_hex()
            .to_string();

        EvidencePack {
            id: format!("evidence-pack-{}", &pack_hash.as_str()[0..16]),
            generated_at: Utc::now(),
            frameworks: requested.into_iter().collect(),
            controls,
            assessments,
            gaps,
        }
    }

    fn resolve_control(&self, control: ControlRequirement) -> ControlEvidence {
        let by_source = self.artifacts.iter().fold(
            BTreeMap::<String, Vec<EvidenceArtifact>>::new(),
            |mut map, item| {
                map.entry(format!("{:?}", item.source))
                    .or_default()
                    .push(item.clone());
                map
            },
        );
        let mut artifacts = Vec::new();
        let mut satisfied = true;
        for source in &control.required_sources {
            let key = format!("{:?}", source);
            if let Some(matches) = by_source.get(&key) {
                if let Some(item) = matches
                    .iter()
                    .filter(|artifact| artifact.tags.iter().any(|tag| control.tags.contains(tag)))
                    .max_by_key(|artifact| artifact.captured_at)
                    .or_else(|| matches.iter().max_by_key(|artifact| artifact.captured_at))
                {
                    artifacts.push(item.clone());
                } else {
                    satisfied = false;
                }
            } else {
                satisfied = false;
            }
        }
        ControlEvidence {
            framework: control.framework,
            control_id: control.id.to_string(),
            title: control.title.to_string(),
            required_sources: control.required_sources,
            artifacts,
            state: if satisfied {
                ComplianceState::Pass
            } else {
                ComplianceState::Fail
            },
        }
    }
}

pub fn evidence_artifact(
    source: EvidenceSourceKind,
    uri: impl Into<String>,
    payload: &[u8],
    tags: Vec<String>,
) -> EvidenceArtifact {
    let uri = uri.into();
    let artifact_hash = blake3::hash(format!("{uri}{}", Utc::now()).as_bytes())
        .to_hex()
        .to_string();
    EvidenceArtifact {
        id: format!("ev-{}", &artifact_hash.as_str()[0..16]),
        source,
        uri,
        sha256: hex::encode(Sha256::digest(payload)),
        captured_at: Utc::now(),
        tags,
    }
}

#[derive(Debug, Clone)]
struct ControlRequirement {
    framework: ComplianceFramework,
    id: &'static str,
    title: &'static str,
    required_sources: Vec<EvidenceSourceKind>,
    tags: Vec<String>,
}

fn control_catalog() -> Vec<ControlRequirement> {
    use ComplianceFramework::*;
    use EvidenceSourceKind::*;
    vec![
        requirement(
            Soc2,
            "CC1.1",
            "Ethics and governance",
            [Configuration],
            ["governance"],
        ),
        requirement(Soc2, "CC2.1", "Board communication", [AuditLog], ["audit"]),
        requirement(
            Soc2,
            "CC3.2",
            "Risk assessment",
            [VulnerabilityScan],
            ["risk"],
        ),
        requirement(
            Soc2,
            "CC4.1",
            "Control monitoring",
            [AuditLog, Configuration],
            ["monitoring"],
        ),
        requirement(
            Soc2,
            "CC5.2",
            "Access control enforcement",
            [AccessReview],
            ["access"],
        ),
        requirement(
            Soc2,
            "CC6.1",
            "Logical access security",
            [AccessReview, AuditLog],
            ["identity"],
        ),
        requirement(
            Soc2,
            "CC6.6",
            "Vulnerability management",
            [VulnerabilityScan],
            ["vulnerability"],
        ),
        requirement(
            Soc2,
            "CC7.2",
            "Anomaly detection",
            [IncidentRecord],
            ["incident"],
        ),
        requirement(
            Soc2,
            "CC7.4",
            "Incident response",
            [IncidentRecord, ChangeRecord],
            ["response"],
        ),
        requirement(
            Soc2,
            "A1.2",
            "Availability backup",
            [BackupRecord],
            ["backup"],
        ),
        requirement(
            Iso27001,
            "A.5.1",
            "Information security policy",
            [Configuration],
            ["policy"],
        ),
        requirement(
            Iso27001,
            "A.5.15",
            "Access control",
            [AccessReview],
            ["access"],
        ),
        requirement(
            Iso27001,
            "A.5.23",
            "Cloud service security",
            [VendorAttestation],
            ["vendor"],
        ),
        requirement(
            Iso27001,
            "A.5.24",
            "Incident planning",
            [IncidentRecord],
            ["incident"],
        ),
        requirement(
            Iso27001,
            "A.8.8",
            "Technical vulnerability management",
            [VulnerabilityScan],
            ["vulnerability"],
        ),
        requirement(
            Iso27001,
            "A.8.9",
            "Configuration management",
            [Configuration, ChangeRecord],
            ["config"],
        ),
        requirement(
            Iso27001,
            "A.8.13",
            "Information backup",
            [BackupRecord],
            ["backup"],
        ),
        requirement(Iso27001, "A.8.15", "Logging", [AuditLog], ["logging"]),
        requirement(
            Iso27001,
            "A.8.16",
            "Monitoring",
            [AuditLog, IncidentRecord],
            ["monitoring"],
        ),
        requirement(
            Iso27001,
            "A.8.32",
            "Change management",
            [ChangeRecord],
            ["change"],
        ),
        requirement(
            PciDss,
            "1.2.1",
            "Network security controls",
            [Configuration],
            ["network"],
        ),
        requirement(
            PciDss,
            "2.2.1",
            "Secure configuration",
            [Configuration],
            ["config"],
        ),
        requirement(
            PciDss,
            "3.5.1",
            "Key protection",
            [Configuration, AccessReview],
            ["crypto"],
        ),
        requirement(
            PciDss,
            "6.3.3",
            "Vulnerability remediation",
            [VulnerabilityScan, ChangeRecord],
            ["vulnerability"],
        ),
        requirement(
            PciDss,
            "7.2.1",
            "Least privilege access",
            [AccessReview],
            ["access"],
        ),
        requirement(
            PciDss,
            "8.3.1",
            "MFA enforcement",
            [AccessReview, Configuration],
            ["mfa"],
        ),
        requirement(
            PciDss,
            "10.2.1",
            "Audit log coverage",
            [AuditLog],
            ["audit"],
        ),
        requirement(
            PciDss,
            "11.3.1",
            "External vulnerability scans",
            [VulnerabilityScan],
            ["scan"],
        ),
        requirement(
            PciDss,
            "12.10.1",
            "Incident response plan",
            [IncidentRecord],
            ["incident"],
        ),
    ]
}

fn requirement<const N: usize, const M: usize>(
    framework: ComplianceFramework,
    id: &'static str,
    title: &'static str,
    required_sources: [EvidenceSourceKind; N],
    tags: [&str; M],
) -> ControlRequirement {
    ControlRequirement {
        framework,
        id,
        title,
        required_sources: required_sources.into_iter().collect(),
        tags: tags.into_iter().map(ToOwned::to_owned).collect(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evidence_pack_scores_frameworks() {
        let engine = EvidenceAutomationEngine::with_artifacts(vec![
            evidence_artifact(
                EvidenceSourceKind::AuditLog,
                "memory://audit",
                b"audit",
                vec!["audit".to_string(), "logging".to_string()],
            ),
            evidence_artifact(
                EvidenceSourceKind::AccessReview,
                "memory://access",
                b"access",
                vec!["access".to_string(), "identity".to_string()],
            ),
        ]);
        let pack = engine.generate_pack(&[ComplianceFramework::Soc2]);
        assert_eq!(pack.frameworks, vec![ComplianceFramework::Soc2]);
        assert!(!pack.controls.is_empty());
        assert!(pack.assessments[0].total > 0);
    }
}
