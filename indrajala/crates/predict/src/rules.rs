use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "snake_case")]
pub enum RuleSeverity {
    Info,
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RuleInput {
    pub cert_expiry_days: Option<i64>,
    pub disk_usage_percent: Option<f64>,
    pub node_version_eol: bool,
    pub pod_crash_loop_count_1h: Option<u32>,
    pub cpu_usage_percent_15m: Option<f64>,
}

impl RuleInput {
    pub fn empty() -> Self {
        Self {
            cert_expiry_days: None,
            disk_usage_percent: None,
            node_version_eol: false,
            pod_crash_loop_count_1h: None,
            cpu_usage_percent_15m: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RulePrediction {
    pub rule_id: String,
    pub title: String,
    pub severity: RuleSeverity,
    pub confidence: f64,
    pub evidence: String,
    pub remediation_hint: String,
}

#[derive(Debug, Clone, Default)]
pub struct RuleEngine;

impl RuleEngine {
    pub fn evaluate(input: &RuleInput) -> Vec<RulePrediction> {
        let mut findings = Vec::new();

        if let Some(days) = input.cert_expiry_days {
            if days < 7 {
                findings.push(prediction(
                    "cert_expiry_lt_7d",
                    "Certificate expires in less than 7 days",
                    RuleSeverity::Critical,
                    format!("cert_expiry_days={days}"),
                    "Rotate or renew the certificate immediately; validate dependent workloads after rollout.",
                ));
            } else if days < 30 {
                findings.push(prediction(
                    "cert_expiry_lt_30d",
                    "Certificate expires in less than 30 days",
                    RuleSeverity::Critical,
                    format!("cert_expiry_days={days}"),
                    "Schedule certificate renewal and notify service owners before the maintenance window.",
                ));
            }
        }

        if let Some(disk) = input.disk_usage_percent {
            if disk > 95.0 {
                findings.push(prediction(
                    "disk_usage_gt_95pct",
                    "Disk usage is above 95%",
                    RuleSeverity::Critical,
                    format!("disk_usage_percent={disk:.2}"),
                    "Free space, expand the volume, or move data after approval-gated dry-run validation.",
                ));
            } else if disk > 85.0 {
                findings.push(prediction(
                    "disk_usage_gt_85pct",
                    "Disk usage is above 85%",
                    RuleSeverity::High,
                    format!("disk_usage_percent={disk:.2}"),
                    "Review growth trend and prepare an expansion or cleanup plan.",
                ));
            }
        }

        if input.node_version_eol {
            findings.push(prediction(
                "node_version_eol",
                "Node version is end-of-life",
                RuleSeverity::High,
                "node_version_eol=true".to_string(),
                "Plan an upgrade with drain/cordon strategy and rollback revision capture.",
            ));
        }

        if let Some(crashes) = input.pod_crash_loop_count_1h {
            if crashes > 5 {
                findings.push(prediction(
                    "pod_crash_loop_gt_5_1h",
                    "Pod crash-loop count is above 5 in 1 hour",
                    RuleSeverity::Critical,
                    format!("pod_crash_loop_count_1h={crashes}"),
                    "Collect logs/events and request approval before restart, rollback, or config mutation.",
                ));
            }
        }

        if let Some(cpu) = input.cpu_usage_percent_15m {
            if cpu > 90.0 {
                findings.push(prediction(
                    "cpu_usage_gt_90pct_15m",
                    "CPU usage is above 90% for 15 minutes",
                    RuleSeverity::High,
                    format!("cpu_usage_percent_15m={cpu:.2}"),
                    "Check saturation, autoscaling limits, and noisy-neighbor patterns before mutation.",
                ));
            }
        }

        findings.sort_by(|left, right| right.severity.cmp(&left.severity));
        findings
    }
}

fn prediction(
    rule_id: &str,
    title: &str,
    severity: RuleSeverity,
    evidence: String,
    remediation_hint: &str,
) -> RulePrediction {
    RulePrediction {
        rule_id: rule_id.to_string(),
        title: title.to_string(),
        severity,
        confidence: 1.0,
        evidence,
        remediation_hint: remediation_hint.to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rule_engine_reports_critical_findings_first() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cert_expiry_days: Some(3),
            disk_usage_percent: Some(88.0),
            node_version_eol: false,
            pod_crash_loop_count_1h: Some(9),
            cpu_usage_percent_15m: Some(91.0),
        });

        assert_eq!(findings.first().unwrap().severity, RuleSeverity::Critical);
        assert!(findings
            .iter()
            .any(|finding| finding.rule_id == "pod_crash_loop_gt_5_1h"));
        assert!(findings.iter().all(|finding| finding.confidence == 1.0));
    }

    #[test]
    fn empty_input_produces_no_findings() {
        let findings = RuleEngine::evaluate(&RuleInput::empty());
        assert!(findings.is_empty());
    }

    #[test]
    fn cert_expiry_lt_7d_fires_critical() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cert_expiry_days: Some(3),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "cert_expiry_lt_7d");
        assert_eq!(findings[0].severity, RuleSeverity::Critical);
    }

    #[test]
    fn cert_expiry_lt_30d_fires_critical() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cert_expiry_days: Some(15),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "cert_expiry_lt_30d");
        assert_eq!(findings[0].severity, RuleSeverity::Critical);
    }

    #[test]
    fn cert_expiry_above_30d_no_cert_finding() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cert_expiry_days: Some(90),
            ..RuleInput::empty()
        });
        assert!(!findings
            .iter()
            .any(|f| f.rule_id.starts_with("cert_expiry")));
    }

    #[test]
    fn disk_gt_95pct_fires_critical() {
        let findings = RuleEngine::evaluate(&RuleInput {
            disk_usage_percent: Some(96.0),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "disk_usage_gt_95pct");
        assert_eq!(findings[0].severity, RuleSeverity::Critical);
    }

    #[test]
    fn disk_gt_85pct_fires_high() {
        let findings = RuleEngine::evaluate(&RuleInput {
            disk_usage_percent: Some(90.0),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "disk_usage_gt_85pct");
        assert_eq!(findings[0].severity, RuleSeverity::High);
    }

    #[test]
    fn disk_below_85pct_no_disk_finding() {
        let findings = RuleEngine::evaluate(&RuleInput {
            disk_usage_percent: Some(80.0),
            ..RuleInput::empty()
        });
        assert!(!findings.iter().any(|f| f.rule_id.starts_with("disk_usage")));
    }

    #[test]
    fn node_version_eol_fires_high() {
        let findings = RuleEngine::evaluate(&RuleInput {
            node_version_eol: true,
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "node_version_eol");
        assert_eq!(findings[0].severity, RuleSeverity::High);
    }

    #[test]
    fn pod_crash_loop_gt_5_fires_critical() {
        let findings = RuleEngine::evaluate(&RuleInput {
            pod_crash_loop_count_1h: Some(10),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "pod_crash_loop_gt_5_1h");
        assert_eq!(findings[0].severity, RuleSeverity::Critical);
    }

    #[test]
    fn pod_crash_loop_exactly_5_no_finding() {
        let findings = RuleEngine::evaluate(&RuleInput {
            pod_crash_loop_count_1h: Some(5),
            ..RuleInput::empty()
        });
        assert!(!findings.iter().any(|f| f.rule_id.starts_with("pod_crash")));
    }

    #[test]
    fn cpu_gt_90pct_fires_high() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cpu_usage_percent_15m: Some(95.0),
            ..RuleInput::empty()
        });
        assert_eq!(findings.len(), 1);
        assert_eq!(findings[0].rule_id, "cpu_usage_gt_90pct_15m");
        assert_eq!(findings[0].severity, RuleSeverity::High);
    }

    #[test]
    fn cpu_at_exactly_90pct_no_finding() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cpu_usage_percent_15m: Some(90.0),
            ..RuleInput::empty()
        });
        assert!(!findings.iter().any(|f| f.rule_id.starts_with("cpu_usage")));
    }

    #[test]
    fn rule_severity_ordering_critical_gt_high_gt_medium_gt_low_gt_info() {
        assert!(RuleSeverity::Critical > RuleSeverity::High);
        assert!(RuleSeverity::High > RuleSeverity::Medium);
        assert!(RuleSeverity::Medium > RuleSeverity::Low);
        assert!(RuleSeverity::Low > RuleSeverity::Info);
    }

    #[test]
    fn rule_prediction_has_evidence_field_populated() {
        let findings = RuleEngine::evaluate(&RuleInput {
            cert_expiry_days: Some(5),
            ..RuleInput::empty()
        });
        assert!(!findings[0].evidence.is_empty());
        assert!(findings[0].evidence.contains("5"));
    }

    #[test]
    fn rule_engine_default_is_constructible() {
        let _engine = RuleEngine;
    }

    #[test]
    fn rule_input_serde_roundtrip() {
        let input = RuleInput {
            cert_expiry_days: Some(10),
            disk_usage_percent: Some(88.5),
            node_version_eol: true,
            pod_crash_loop_count_1h: Some(7),
            cpu_usage_percent_15m: Some(92.0),
        };
        let json = serde_json::to_string(&input).unwrap();
        let back: RuleInput = serde_json::from_str(&json).unwrap();
        assert_eq!(back.cert_expiry_days, Some(10));
        assert_eq!(back.disk_usage_percent, Some(88.5));
        assert!(back.node_version_eol);
    }

    #[test]
    fn rule_prediction_serde_roundtrip() {
        let findings = RuleEngine::evaluate(&RuleInput {
            node_version_eol: true,
            ..RuleInput::empty()
        });
        let json = serde_json::to_string(&findings).unwrap();
        let back: Vec<RulePrediction> = serde_json::from_str(&json).unwrap();
        assert_eq!(back[0].rule_id, "node_version_eol");
    }
}
