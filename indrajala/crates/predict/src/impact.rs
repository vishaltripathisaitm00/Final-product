use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum Severity {
    Info,
    Low,
    Medium,
    High,
    Critical,
}

impl Severity {
    pub fn weight(&self) -> f64 {
        match self {
            Severity::Critical => 100.0,
            Severity::High => 70.0,
            Severity::Medium => 40.0,
            Severity::Low => 15.0,
            Severity::Info => 5.0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BusinessImpactInput {
    pub severity: Severity,
    pub confidence: f64,
    pub platform_criticality: f64,
    pub traffic_multiplier: f64,
    pub time_of_day_factor: f64,
    pub revenue_per_minute_usd: Option<f64>,
    pub estimated_downtime_minutes: Option<u32>,
    pub users_affected: Option<u64>,
    pub affected_services: Vec<String>,
    pub sla_breach_risk: bool,
    pub mttr_estimate_mins: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BusinessImpactScore {
    pub score: f64,
    pub revenue_impact_usd: Option<f64>,
    pub users_affected: Option<u64>,
    pub affected_services: Vec<String>,
    pub sla_breach_risk: bool,
    pub mttr_estimate_mins: u32,
    pub explanation: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EvidencePoint {
    pub source: String,
    pub signal: String,
    pub weight: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RootCauseAnalysis {
    pub primary_cause: String,
    pub contributing_factors: Vec<String>,
    pub causal_chain: Vec<String>,
    pub evidence: Vec<EvidencePoint>,
    pub confidence: f64,
    pub similar_incidents: Vec<String>,
}

pub fn score_business_impact(input: BusinessImpactInput) -> BusinessImpactScore {
    let confidence = input.confidence.clamp(0.0, 1.0);
    let criticality = input.platform_criticality.clamp(0.0, 1.0);
    let traffic_multiplier = input.traffic_multiplier.max(0.0);
    let time_factor = input.time_of_day_factor.max(0.0);

    let base = input.severity.weight() * confidence * criticality;
    let adjusted = base * (1.0 + traffic_multiplier) * time_factor;
    let score = adjusted.clamp(0.0, 100.0);

    let revenue_impact_usd = match (
        input.revenue_per_minute_usd,
        input.estimated_downtime_minutes,
    ) {
        (Some(revenue), Some(minutes)) => {
            Some((revenue.max(0.0) * minutes as f64 * confidence).max(0.0))
        }
        _ => None,
    };

    BusinessImpactScore {
        score,
        revenue_impact_usd,
        users_affected: input.users_affected,
        affected_services: input.affected_services.clone(),
        sla_breach_risk: input.sla_breach_risk,
        mttr_estimate_mins: input.mttr_estimate_mins,
        explanation: format!(
            "base={base:.2}; adjusted={adjusted:.2}; severity_weight={:.0}; confidence={confidence:.2}; platform_criticality={criticality:.2}; traffic_multiplier={traffic_multiplier:.2}; time_of_day_factor={time_factor:.2}",
            input.severity.weight()
        ),
    }
}

pub fn analyze_root_cause(
    symptom: &str,
    evidence: Vec<EvidencePoint>,
    similar_incidents: Vec<String>,
) -> RootCauseAnalysis {
    let mut sorted = evidence;
    sorted.sort_by(|left, right| right.weight.total_cmp(&left.weight));

    let primary = sorted
        .first()
        .map(|point| format!("{}: {}", point.source, point.signal))
        .unwrap_or_else(|| symptom.to_string());

    let contributing_factors = sorted
        .iter()
        .skip(1)
        .take(5)
        .map(|point| format!("{}: {}", point.source, point.signal))
        .collect::<Vec<_>>();

    let total_weight = sorted
        .iter()
        .map(|point| point.weight.max(0.0))
        .sum::<f64>();
    let top_weight = sorted
        .first()
        .map(|point| point.weight.max(0.0))
        .unwrap_or(0.0);
    let confidence = if sorted.is_empty() {
        0.0
    } else {
        (0.45
            + (top_weight / total_weight.max(1e-9)) * 0.45
            + (similar_incidents.len().min(3) as f64 * 0.03))
            .clamp(0.0, 0.99)
    };

    let mut causal_chain = vec![primary.clone(), symptom.to_string()];
    if !similar_incidents.is_empty() {
        causal_chain.push("matched similar incident history".to_string());
    }

    RootCauseAnalysis {
        primary_cause: primary,
        contributing_factors,
        causal_chain,
        evidence: sorted,
        confidence,
        similar_incidents,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn basic_input(severity: Severity) -> BusinessImpactInput {
        BusinessImpactInput {
            severity,
            confidence: 1.0,
            platform_criticality: 1.0,
            traffic_multiplier: 0.0,
            time_of_day_factor: 1.0,
            revenue_per_minute_usd: None,
            estimated_downtime_minutes: None,
            users_affected: None,
            affected_services: vec![],
            sla_breach_risk: false,
            mttr_estimate_mins: 10,
        }
    }

    #[test]
    fn impact_score_clamps_and_explains_formula() {
        let score = score_business_impact(BusinessImpactInput {
            severity: Severity::Critical,
            confidence: 0.9,
            platform_criticality: 0.9,
            traffic_multiplier: 0.3,
            time_of_day_factor: 1.1,
            revenue_per_minute_usd: Some(100.0),
            estimated_downtime_minutes: Some(10),
            users_affected: Some(1200),
            affected_services: vec!["checkout".to_string()],
            sla_breach_risk: true,
            mttr_estimate_mins: 25,
        });
        assert_eq!(score.score, 100.0);
        assert_eq!(score.revenue_impact_usd, Some(900.0));
        assert!(score.explanation.contains("severity_weight=100"));
    }

    #[test]
    fn severity_weights_ordered() {
        assert!(Severity::Critical.weight() > Severity::High.weight());
        assert!(Severity::High.weight() > Severity::Medium.weight());
        assert!(Severity::Medium.weight() > Severity::Low.weight());
        assert!(Severity::Low.weight() > Severity::Info.weight());
    }

    #[test]
    fn score_zero_when_confidence_zero() {
        let mut input = basic_input(Severity::Critical);
        input.confidence = 0.0;
        let score = score_business_impact(input);
        assert_eq!(score.score, 0.0);
    }

    #[test]
    fn score_zero_when_criticality_zero() {
        let mut input = basic_input(Severity::High);
        input.platform_criticality = 0.0;
        let score = score_business_impact(input);
        assert_eq!(score.score, 0.0);
    }

    #[test]
    fn revenue_impact_none_when_inputs_partial() {
        let mut input = basic_input(Severity::Medium);
        input.revenue_per_minute_usd = Some(100.0);
        input.estimated_downtime_minutes = None;
        let score = score_business_impact(input);
        assert!(score.revenue_impact_usd.is_none());
    }

    #[test]
    fn revenue_impact_computed_with_both_fields() {
        let mut input = basic_input(Severity::Medium);
        input.revenue_per_minute_usd = Some(50.0);
        input.estimated_downtime_minutes = Some(5);
        let score = score_business_impact(input);
        assert!(score.revenue_impact_usd.is_some());
    }

    #[test]
    fn severity_serde_round_trip() {
        for s in [
            Severity::Info,
            Severity::Low,
            Severity::Medium,
            Severity::High,
            Severity::Critical,
        ] {
            let json = serde_json::to_string(&s).unwrap();
            let decoded: Severity = serde_json::from_str(&json).unwrap();
            assert_eq!(decoded.weight(), s.weight());
        }
    }

    #[test]
    fn analyze_root_cause_empty_evidence() {
        let rca = analyze_root_cause("pod crashing", vec![], vec![]);
        assert_eq!(rca.primary_cause, "pod crashing");
        assert!(rca.contributing_factors.is_empty());
        assert_eq!(rca.confidence, 0.0);
    }

    #[test]
    fn analyze_root_cause_uses_highest_weight_evidence_as_primary() {
        let evidence = vec![
            EvidencePoint {
                source: "logs".to_string(),
                signal: "OOM".to_string(),
                weight: 0.3,
            },
            EvidencePoint {
                source: "metrics".to_string(),
                signal: "cpu spike".to_string(),
                weight: 0.8,
            },
        ];
        let rca = analyze_root_cause("node issue", evidence, vec![]);
        assert!(rca.primary_cause.contains("cpu spike"));
    }

    #[test]
    fn analyze_root_cause_includes_similar_incidents_in_chain() {
        let evidence = vec![EvidencePoint {
            source: "s".to_string(),
            signal: "x".to_string(),
            weight: 1.0,
        }];
        let rca = analyze_root_cause("test", evidence, vec!["INC-001".to_string()]);
        assert!(rca
            .causal_chain
            .iter()
            .any(|s| s.contains("similar incident")));
    }

    #[test]
    fn analyze_root_cause_confidence_increases_with_similar_incidents() {
        let evidence = vec![EvidencePoint {
            source: "s".to_string(),
            signal: "x".to_string(),
            weight: 1.0,
        }];
        let rca_without = analyze_root_cause("test", evidence.clone(), vec![]);
        let rca_with = analyze_root_cause("test", evidence, vec!["INC-001".to_string()]);
        assert!(rca_with.confidence > rca_without.confidence);
    }
}
