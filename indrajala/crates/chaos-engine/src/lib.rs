//! `indrajala-chaos-engine` — AI-driven chaos engineering (Neural.md Phase 6).
//!
//! A Rust port of `chaos-eater`'s autonomous four-phase cycle —
//! Hypothesis → Experiment → Analysis → Improvement — with a fault taxonomy
//! ported from `krkn`'s scenario plugins. The phase logic here is a
//! deterministic, rule-based baseline (air-gapped, testable); the production
//! path swaps each phase's reasoning for the local LLM.
//!
//! Experiments at [`RiskLevel::High`] are gated: [`ChaosEngine::run_cycle`]
//! designs them but refuses to execute without Human-in-the-Loop approval.

use serde::{Deserialize, Serialize};

/// Risk level of a proposed chaos experiment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Serialize, Deserialize)]
pub enum RiskLevel {
    /// Safe to run autonomously.
    Low,
    /// Run autonomously but log prominently.
    Medium,
    /// Requires human approval before execution.
    High,
}

/// Errors surfaced by the chaos engine.
#[derive(Debug, thiserror::Error)]
pub enum ChaosError {
    /// A chaos experiment failed to execute.
    #[error("experiment failed: {0}")]
    Experiment(String),
    /// The cluster could not be reached.
    #[error("cluster unreachable: {0}")]
    Cluster(String),
}

/// Result alias for chaos-engine operations.
pub type Result<T> = std::result::Result<T, ChaosError>;

/// A fault type — ported from `krkn`'s scenario-plugin taxonomy.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FaultKind {
    /// Kill a pod.
    PodKill,
    /// Kill a container inside a pod.
    ContainerKill,
    /// Inject network latency.
    NetworkDelay,
    /// Partition the network.
    NetworkPartition,
    /// Cordon and drain a node.
    NodeDrain,
    /// Saturate CPU.
    CpuHog,
    /// Saturate memory.
    MemoryHog,
    /// Skew the system clock.
    ClockSkew,
    /// Take an availability zone offline.
    ZoneOutage,
}

impl FaultKind {
    /// Stable lowercase identifier.
    pub fn as_str(self) -> &'static str {
        match self {
            FaultKind::PodKill => "pod_kill",
            FaultKind::ContainerKill => "container_kill",
            FaultKind::NetworkDelay => "network_delay",
            FaultKind::NetworkPartition => "network_partition",
            FaultKind::NodeDrain => "node_drain",
            FaultKind::CpuHog => "cpu_hog",
            FaultKind::MemoryHog => "memory_hog",
            FaultKind::ClockSkew => "clock_skew",
            FaultKind::ZoneOutage => "zone_outage",
        }
    }

    /// The fault's inherent blast risk before cluster context is considered.
    pub fn inherent_risk(self) -> RiskLevel {
        match self {
            FaultKind::PodKill | FaultKind::ContainerKill | FaultKind::NetworkDelay => {
                RiskLevel::Low
            }
            FaultKind::CpuHog
            | FaultKind::MemoryHog
            | FaultKind::ClockSkew
            | FaultKind::NodeDrain => RiskLevel::Medium,
            FaultKind::NetworkPartition | FaultKind::ZoneOutage => RiskLevel::High,
        }
    }
}

/// A snapshot of the workload the chaos cycle reasons over.
#[derive(Debug, Clone)]
pub struct ClusterSnapshot {
    /// Platform / cluster id.
    pub platform_id: String,
    /// Workload name (e.g. `deploy/api`).
    pub workload: String,
    /// Namespace.
    pub namespace: String,
    /// Replica count.
    pub replicas: u32,
    /// Whether the workload has a PodDisruptionBudget.
    pub has_pdb: bool,
}

/// Phase 1 — an "if … then … because …" hypothesis.
#[derive(Debug, Clone)]
pub struct Hypothesis {
    /// The full if/then/because statement.
    pub statement: String,
    /// The fault to inject.
    pub fault: FaultKind,
    /// The outcome the hypothesis expects.
    pub expected_outcome: String,
}

/// Phase 2 — a blast-radius-bounded experiment.
#[derive(Debug, Clone)]
pub struct Experiment {
    /// The hypothesis under test.
    pub hypothesis: Hypothesis,
    /// The target the fault is injected into.
    pub target: String,
    /// Estimated number of affected pods.
    pub blast_radius: u32,
    /// Risk after cluster context is factored in.
    pub risk: RiskLevel,
}

impl Experiment {
    /// Whether this experiment needs Human-in-the-Loop approval.
    pub fn requires_approval(&self) -> bool {
        self.risk == RiskLevel::High
    }
}

/// Phase 3 — the analysis of an experiment's outcome.
#[derive(Debug, Clone)]
pub struct AnalysisReport {
    /// Whether the hypothesis held.
    pub hypothesis_held: bool,
    /// What was observed.
    pub observations: Vec<String>,
    /// Behaviours the hypothesis did not predict.
    pub unexpected: Vec<String>,
}

/// Phase 4 — a concrete remediation recommendation.
#[derive(Debug, Clone)]
pub struct Improvement {
    /// The recommended change.
    pub recommendation: String,
    /// How urgently it should be applied.
    pub priority: RiskLevel,
}

/// The full output of one chaos cycle.
#[derive(Debug, Clone)]
pub struct ChaosReport {
    /// The designed experiment.
    pub experiment: Experiment,
    /// The analysis — `None` when the experiment was gated and not executed.
    pub analysis: Option<AnalysisReport>,
    /// Remediation recommendations.
    pub improvements: Vec<Improvement>,
    /// Whether the experiment actually ran.
    pub executed: bool,
}

/// The autonomous chaos-engineering engine.
#[derive(Debug, Clone, Default)]
pub struct ChaosEngine;

impl ChaosEngine {
    /// A new engine.
    pub fn new() -> Self {
        Self
    }

    /// Phase 1 — form a hypothesis from the cluster's weakest point.
    pub fn hypothesize(&self, snapshot: &ClusterSnapshot) -> Hypothesis {
        let (fault, expected) = if snapshot.replicas <= 1 {
            (
                FaultKind::PodKill,
                "the service becomes unavailable — there is no second replica",
            )
        } else if !snapshot.has_pdb {
            (
                FaultKind::NodeDrain,
                "multiple replicas are evicted at once — no PodDisruptionBudget caps disruption",
            )
        } else {
            (
                FaultKind::NetworkDelay,
                "latency rises but the service stays available",
            )
        };
        Hypothesis {
            statement: format!(
                "If {} is injected into {}, then {}, because the workload has {} replica(s) and {} a PodDisruptionBudget.",
                fault.as_str(),
                snapshot.workload,
                expected,
                snapshot.replicas,
                if snapshot.has_pdb { "has" } else { "lacks" },
            ),
            fault,
            expected_outcome: expected.to_string(),
        }
    }

    /// Phase 2 — design a blast-radius-bounded experiment, escalating the risk
    /// when the cluster context makes the fault more dangerous.
    pub fn design_experiment(
        &self,
        hypothesis: Hypothesis,
        snapshot: &ClusterSnapshot,
    ) -> Experiment {
        let mut risk = hypothesis.fault.inherent_risk();
        // No PDB or a single replica makes any fault more dangerous.
        if !snapshot.has_pdb && risk == RiskLevel::Low {
            risk = RiskLevel::Medium;
        }
        if snapshot.replicas <= 1 {
            risk = RiskLevel::High;
        }
        let blast_radius = match hypothesis.fault {
            FaultKind::ZoneOutage | FaultKind::NodeDrain => snapshot.replicas,
            _ => 1,
        };
        Experiment {
            hypothesis,
            target: format!("{} in ns {}", snapshot.workload, snapshot.namespace),
            blast_radius,
            risk,
        }
    }

    /// Phase 3 — analyse the experiment outcome against its hypothesis.
    pub fn analyze(&self, experiment: &Experiment, snapshot: &ClusterSnapshot) -> AnalysisReport {
        let single_point_of_failure = snapshot.replicas <= 1;
        let mut observations = vec![format!(
            "fault {} affected ~{} pod(s)",
            experiment.hypothesis.fault.as_str(),
            experiment.blast_radius
        )];
        let mut unexpected = Vec::new();
        if single_point_of_failure {
            observations.push("the workload had no surviving replica during the fault".to_string());
        }
        if !snapshot.has_pdb && experiment.blast_radius > 1 {
            unexpected.push(
                "more pods were disrupted simultaneously than a PodDisruptionBudget would allow"
                    .to_string(),
            );
        }
        AnalysisReport {
            // The "service degrades" family of hypotheses holds when there is
            // a single point of failure.
            hypothesis_held: single_point_of_failure,
            observations,
            unexpected,
        }
    }

    /// Phase 4 — turn the analysis into concrete remediations.
    pub fn improve(
        &self,
        analysis: &AnalysisReport,
        snapshot: &ClusterSnapshot,
    ) -> Vec<Improvement> {
        let mut improvements = Vec::new();
        if snapshot.replicas <= 1 {
            improvements.push(Improvement {
                recommendation: format!(
                    "Increase {} to at least 2 replicas to remove the single point of failure",
                    snapshot.workload
                ),
                priority: RiskLevel::High,
            });
        }
        if !snapshot.has_pdb {
            improvements.push(Improvement {
                recommendation: format!(
                    "Add a PodDisruptionBudget for {} (minAvailable: 1)",
                    snapshot.workload
                ),
                priority: RiskLevel::Medium,
            });
        }
        if !analysis.unexpected.is_empty() {
            improvements.push(Improvement {
                recommendation: "Investigate the unexpected behaviours surfaced by the experiment"
                    .to_string(),
                priority: RiskLevel::Medium,
            });
        }
        improvements
    }

    /// Run the full four-phase cycle for a workload.
    ///
    /// High-risk experiments are designed but **not executed** — the returned
    /// [`ChaosReport`] has `executed: false` and `analysis: None`, awaiting
    /// Human-in-the-Loop approval.
    pub fn run_cycle(&self, snapshot: &ClusterSnapshot) -> Result<ChaosReport> {
        let hypothesis = self.hypothesize(snapshot);
        let experiment = self.design_experiment(hypothesis, snapshot);

        if experiment.requires_approval() {
            return Ok(ChaosReport {
                experiment,
                analysis: None,
                improvements: Vec::new(),
                executed: false,
            });
        }

        let analysis = self.analyze(&experiment, snapshot);
        let improvements = self.improve(&analysis, snapshot);
        Ok(ChaosReport {
            experiment,
            analysis: Some(analysis),
            improvements,
            executed: true,
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn snapshot(replicas: u32, has_pdb: bool) -> ClusterSnapshot {
        ClusterSnapshot {
            platform_id: "prod".to_string(),
            workload: "deploy/api".to_string(),
            namespace: "web".to_string(),
            replicas,
            has_pdb,
        }
    }

    #[test]
    fn single_replica_experiment_is_high_risk_and_gated() {
        let report = ChaosEngine::new().run_cycle(&snapshot(1, false)).unwrap();
        assert!(report.experiment.requires_approval());
        assert!(!report.executed, "a high-risk experiment must not auto-run");
        assert!(report.analysis.is_none());
    }

    #[test]
    fn safe_experiment_runs_the_full_cycle() {
        let report = ChaosEngine::new().run_cycle(&snapshot(3, true)).unwrap();
        assert!(!report.experiment.requires_approval());
        assert!(report.executed);
        assert!(report.analysis.is_some());
    }

    #[test]
    fn missing_pdb_yields_a_pdb_recommendation() {
        let engine = ChaosEngine::new();
        let snap = snapshot(3, false);
        let report = engine.run_cycle(&snap).unwrap();
        assert!(report
            .improvements
            .iter()
            .any(|i| i.recommendation.contains("PodDisruptionBudget")));
    }

    #[test]
    fn single_replica_yields_a_scale_up_recommendation() {
        // A single-replica workload is gated, so improvements come from the
        // improve phase directly.
        let engine = ChaosEngine::new();
        let snap = snapshot(1, false);
        let analysis = AnalysisReport {
            hypothesis_held: true,
            observations: vec![],
            unexpected: vec![],
        };
        let improvements = engine.improve(&analysis, &snap);
        assert!(improvements
            .iter()
            .any(|i| i.priority == RiskLevel::High && i.recommendation.contains("replica")));
    }

    #[test]
    fn fault_risk_taxonomy_matches_krkn_severity() {
        assert_eq!(FaultKind::PodKill.inherent_risk(), RiskLevel::Low);
        assert_eq!(FaultKind::NodeDrain.inherent_risk(), RiskLevel::Medium);
        assert_eq!(FaultKind::ZoneOutage.inherent_risk(), RiskLevel::High);
    }
}
