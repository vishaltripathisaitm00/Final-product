//! Native Kubernetes manifest security scanner.
//!
//! Replaces the external `trivy config` shell-out. Vulnerability and
//! misconfiguration scanning is a capability INDRAJĀLA *provides* — it must
//! not depend on a binary downloaded at runtime. This module parses workload
//! manifests and flags well-known security misconfigurations (privileged
//! containers, root execution, host-namespace sharing, missing resource
//! limits, mutable root filesystems, dangerous Linux capabilities, floating
//! image tags). Pure in-process YAML policy checks — no external process and
//! no CVE database, so it works fully air-gapped.

use serde::{Deserialize, Serialize};
use serde_yaml::Value;

/// Severity of a single misconfiguration finding.
#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Critical,
    High,
    Medium,
    Low,
}

impl Severity {
    pub fn label(self) -> &'static str {
        match self {
            Severity::Critical => "CRITICAL",
            Severity::High => "HIGH",
            Severity::Medium => "MEDIUM",
            Severity::Low => "LOW",
        }
    }
}

/// One misconfiguration finding against one resource.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Finding {
    pub severity: Severity,
    /// Stable rule identifier, e.g. `IJ-PRIV`.
    pub rule: String,
    /// `Kind/name` (with `[container]` suffix for container-scoped rules).
    pub resource: String,
    pub message: String,
}

/// Aggregate result of scanning a manifest document set.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ScanReport {
    pub findings: Vec<Finding>,
    pub critical: usize,
    pub high: usize,
    pub medium: usize,
    pub low: usize,
    pub workloads_scanned: usize,
}

impl ScanReport {
    /// No HIGH or CRITICAL findings — safe to promote.
    pub fn clean(&self) -> bool {
        self.critical == 0 && self.high == 0
    }

    fn push(&mut self, finding: Finding) {
        match finding.severity {
            Severity::Critical => self.critical += 1,
            Severity::High => self.high += 1,
            Severity::Medium => self.medium += 1,
            Severity::Low => self.low += 1,
        }
        self.findings.push(finding);
    }

    /// One-line-per-finding human summary for a pipeline step's output.
    pub fn summary(&self) -> String {
        if self.findings.is_empty() {
            return format!(
                "{} workload(s) scanned — no misconfigurations found",
                self.workloads_scanned
            );
        }
        let mut lines = vec![format!(
            "{} workload(s) scanned — {} critical, {} high, {} medium, {} low",
            self.workloads_scanned, self.critical, self.high, self.medium, self.low
        )];
        lines.extend(self.findings.iter().map(|f| {
            format!(
                "[{}] {} · {} — {}",
                f.severity.label(),
                f.rule,
                f.resource,
                f.message
            )
        }));
        lines.join("\n")
    }
}

const WORKLOAD_KINDS: &[&str] = &[
    "Pod",
    "Deployment",
    "StatefulSet",
    "DaemonSet",
    "ReplicaSet",
    "ReplicationController",
    "Job",
    "CronJob",
];

const DANGEROUS_CAPS: &[&str] = &["ALL", "SYS_ADMIN", "NET_ADMIN", "SYS_PTRACE", "SYS_MODULE"];

/// Scan a (possibly multi-document) Kubernetes manifest string.
pub fn scan_manifests(yaml: &str) -> ScanReport {
    let mut report = ScanReport::default();
    for document in serde_yaml::Deserializer::from_str(yaml) {
        match Value::deserialize(document) {
            Ok(value) if !value.is_null() => scan_document(&value, &mut report),
            // A malformed document is skipped; schema validation is the
            // dry-run-apply step's job, not the scanner's.
            _ => {}
        }
    }
    report
}

fn scan_document(doc: &Value, report: &mut ScanReport) {
    let kind = doc.get("kind").and_then(Value::as_str).unwrap_or_default();
    if !WORKLOAD_KINDS.contains(&kind) {
        return;
    }
    let name = doc
        .get("metadata")
        .and_then(|m| m.get("name"))
        .and_then(Value::as_str)
        .unwrap_or("<unnamed>");
    let resource = format!("{kind}/{name}");

    let Some(pod_spec) = pod_spec_of(doc, kind) else {
        return;
    };
    report.workloads_scanned += 1;
    scan_pod_spec(pod_spec, &resource, report);
}

/// Locate the embedded pod spec for any workload kind.
fn pod_spec_of<'a>(doc: &'a Value, kind: &str) -> Option<&'a Value> {
    let spec = doc.get("spec")?;
    match kind {
        "Pod" => Some(spec),
        "CronJob" => spec
            .get("jobTemplate")?
            .get("spec")?
            .get("template")?
            .get("spec"),
        // Deployment / StatefulSet / DaemonSet / ReplicaSet / RC / Job
        _ => spec.get("template")?.get("spec"),
    }
}

fn scan_pod_spec(pod: &Value, resource: &str, report: &mut ScanReport) {
    for (field, label) in [
        ("hostNetwork", "host network"),
        ("hostPID", "host PID"),
        ("hostIPC", "host IPC"),
    ] {
        if pod.get(field).and_then(Value::as_bool) == Some(true) {
            report.push(Finding {
                severity: Severity::High,
                rule: "IJ-HOST-NS".into(),
                resource: resource.into(),
                message: format!("shares the {label} namespace with the host"),
            });
        }
    }

    if let Some(volumes) = pod.get("volumes").and_then(Value::as_sequence) {
        for volume in volumes {
            if volume.get("hostPath").is_some() {
                let vname = volume.get("name").and_then(Value::as_str).unwrap_or("?");
                report.push(Finding {
                    severity: Severity::High,
                    rule: "IJ-HOSTPATH".into(),
                    resource: resource.into(),
                    message: format!("mounts hostPath volume '{vname}' from the node filesystem"),
                });
            }
        }
    }

    if pod
        .get("automountServiceAccountToken")
        .and_then(Value::as_bool)
        != Some(false)
    {
        report.push(Finding {
            severity: Severity::Low,
            rule: "IJ-SA-TOKEN".into(),
            resource: resource.into(),
            message: "does not set automountServiceAccountToken: false".into(),
        });
    }

    let pod_sc = pod.get("securityContext");
    for collection in ["initContainers", "containers"] {
        if let Some(containers) = pod.get(collection).and_then(Value::as_sequence) {
            for container in containers {
                scan_container(container, pod_sc, resource, report);
            }
        }
    }
}

fn scan_container(
    container: &Value,
    pod_sc: Option<&Value>,
    resource: &str,
    report: &mut ScanReport,
) {
    let cname = container.get("name").and_then(Value::as_str).unwrap_or("?");
    let res = format!("{resource} [{cname}]");
    let sc = container.get("securityContext");

    // Effective boolean / int: container securityContext wins, else pod-level.
    let effective_bool = |field: &str| -> Option<bool> {
        sc.and_then(|s| s.get(field))
            .and_then(Value::as_bool)
            .or_else(|| pod_sc.and_then(|s| s.get(field)).and_then(Value::as_bool))
    };
    let effective_int = |field: &str| -> Option<i64> {
        sc.and_then(|s| s.get(field))
            .and_then(Value::as_i64)
            .or_else(|| pod_sc.and_then(|s| s.get(field)).and_then(Value::as_i64))
    };

    if sc
        .and_then(|s| s.get("privileged"))
        .and_then(Value::as_bool)
        == Some(true)
    {
        report.push(Finding {
            severity: Severity::Critical,
            rule: "IJ-PRIV".into(),
            resource: res.clone(),
            message: "runs as a privileged container — full host access".into(),
        });
    }

    if effective_bool("allowPrivilegeEscalation") != Some(false) {
        report.push(Finding {
            severity: Severity::Medium,
            rule: "IJ-PRIV-ESC".into(),
            resource: res.clone(),
            message: "does not set allowPrivilegeEscalation: false".into(),
        });
    }

    if effective_bool("runAsNonRoot") != Some(true) {
        report.push(Finding {
            severity: Severity::High,
            rule: "IJ-ROOT".into(),
            resource: res.clone(),
            message: "may run as root — set securityContext.runAsNonRoot: true".into(),
        });
    }
    if effective_int("runAsUser") == Some(0) {
        report.push(Finding {
            severity: Severity::High,
            rule: "IJ-UID0".into(),
            resource: res.clone(),
            message: "explicitly runs as UID 0 (root)".into(),
        });
    }

    if effective_bool("readOnlyRootFilesystem") != Some(true) {
        report.push(Finding {
            severity: Severity::Low,
            rule: "IJ-RO-FS".into(),
            resource: res.clone(),
            message: "writable root filesystem — set readOnlyRootFilesystem: true".into(),
        });
    }

    if let Some(added) = sc
        .and_then(|s| s.get("capabilities"))
        .and_then(|c| c.get("add"))
        .and_then(Value::as_sequence)
    {
        for cap in added {
            let name = cap.as_str().unwrap_or_default().to_ascii_uppercase();
            let severity = if DANGEROUS_CAPS.contains(&name.as_str()) {
                Severity::High
            } else {
                Severity::Medium
            };
            report.push(Finding {
                severity,
                rule: "IJ-CAP-ADD".into(),
                resource: res.clone(),
                message: format!("adds Linux capability {name}"),
            });
        }
    }

    let limits = container.get("resources").and_then(|r| r.get("limits"));
    if limits.and_then(|l| l.get("memory")).is_none() {
        report.push(Finding {
            severity: Severity::Medium,
            rule: "IJ-NO-MEM-LIMIT".into(),
            resource: res.clone(),
            message: "no memory limit — risks node memory exhaustion".into(),
        });
    }
    if limits.and_then(|l| l.get("cpu")).is_none() {
        report.push(Finding {
            severity: Severity::Low,
            rule: "IJ-NO-CPU-LIMIT".into(),
            resource: res.clone(),
            message: "no CPU limit set".into(),
        });
    }

    if let Some(image) = container.get("image").and_then(Value::as_str) {
        let last_segment = image.rsplit('/').next().unwrap_or(image);
        if image.ends_with(":latest") || !last_segment.contains(':') {
            report.push(Finding {
                severity: Severity::Medium,
                rule: "IJ-IMG-TAG".into(),
                resource: res.clone(),
                message: format!("image '{image}' uses a floating tag — pin a version or digest"),
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn flags_privileged_root_container() {
        let yaml = r#"
apiVersion: apps/v1
kind: Deployment
metadata:
  name: risky
spec:
  template:
    spec:
      containers:
        - name: app
          image: nginx:latest
          securityContext:
            privileged: true
"#;
        let report = scan_manifests(yaml);
        assert_eq!(report.workloads_scanned, 1);
        assert!(!report.clean());
        assert!(report.findings.iter().any(|f| f.rule == "IJ-PRIV"));
        assert!(report.findings.iter().any(|f| f.rule == "IJ-IMG-TAG"));
    }

    #[test]
    fn hardened_pod_is_clean_of_high_severity() {
        let yaml = r#"
apiVersion: v1
kind: Pod
metadata:
  name: hardened
spec:
  automountServiceAccountToken: false
  containers:
    - name: app
      image: registry.io/app:1.4.2
      securityContext:
        privileged: false
        allowPrivilegeEscalation: false
        runAsNonRoot: true
        readOnlyRootFilesystem: true
      resources:
        limits:
          cpu: "500m"
          memory: "256Mi"
"#;
        let report = scan_manifests(yaml);
        assert_eq!(report.workloads_scanned, 1);
        assert!(
            report.clean(),
            "hardened pod must have no HIGH/CRITICAL findings"
        );
    }

    #[test]
    fn flags_host_namespace_and_hostpath() {
        let yaml = r#"
apiVersion: v1
kind: Pod
metadata:
  name: hosty
spec:
  hostNetwork: true
  hostPID: true
  volumes:
    - name: root
      hostPath:
        path: /
  containers:
    - name: app
      image: busybox:1.36
      securityContext:
        runAsNonRoot: true
        allowPrivilegeEscalation: false
      resources:
        limits:
          cpu: "100m"
          memory: "64Mi"
"#;
        let report = scan_manifests(yaml);
        assert!(
            report
                .findings
                .iter()
                .filter(|f| f.rule == "IJ-HOST-NS")
                .count()
                == 2
        );
        assert!(report.findings.iter().any(|f| f.rule == "IJ-HOSTPATH"));
        assert!(!report.clean());
    }

    #[test]
    fn ignores_non_workload_documents() {
        let yaml = r#"
apiVersion: v1
kind: ConfigMap
metadata:
  name: settings
data:
  key: value
"#;
        let report = scan_manifests(yaml);
        assert_eq!(report.workloads_scanned, 0);
        assert!(report.clean());
    }

    #[test]
    fn scans_every_document_in_a_multi_doc_manifest() {
        let yaml = r#"
apiVersion: v1
kind: Pod
metadata:
  name: one
spec:
  containers:
    - name: a
      image: nginx
---
apiVersion: batch/v1
kind: CronJob
metadata:
  name: two
spec:
  jobTemplate:
    spec:
      template:
        spec:
          containers:
            - name: b
              image: alpine:3.20
"#;
        let report = scan_manifests(yaml);
        assert_eq!(report.workloads_scanned, 2);
        // 'nginx' has no tag -> floating-tag finding.
        assert!(report.findings.iter().any(|f| f.rule == "IJ-IMG-TAG"));
    }
}
