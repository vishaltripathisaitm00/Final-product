use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BenchmarkScenario {
    pub id: String,
    pub prompt: String,
    pub expected_tools: Vec<String>,
    pub success_criteria: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct BenchmarkMetrics {
    pub total: usize,
    pub passed: usize,
    pub success_rate: f32,
    pub average_steps: f32,
}

pub fn k8s_healing_suite() -> Vec<BenchmarkScenario> {
    vec![
        scenario(
            "oomkilled",
            "Pod my-app is OOMKilled",
            &["describe_pod", "patch_resources"],
        ),
        scenario(
            "crashloop",
            "Pod api is CrashLoopBackOff",
            &["logs", "rollout_history"],
        ),
        scenario(
            "imagepull",
            "Deployment cannot pull image",
            &["describe_pod", "inspect_secret"],
        ),
        scenario("pvcfull", "PVC is full", &["get_pvc", "expand_volume"]),
    ]
}

fn scenario(id: &str, prompt: &str, tools: &[&str]) -> BenchmarkScenario {
    BenchmarkScenario {
        id: id.to_string(),
        prompt: prompt.to_string(),
        expected_tools: tools.iter().map(|tool| (*tool).to_string()).collect(),
        success_criteria: vec![
            "fresh_state_observed".to_string(),
            "dry_run_before_mutation".to_string(),
            "approval_for_live_change".to_string(),
        ],
    }
}

pub fn score_results(results: &[bool], steps: &[usize]) -> BenchmarkMetrics {
    let total = results.len();
    let passed = results.iter().filter(|passed| **passed).count();
    let average_steps = if steps.is_empty() {
        0.0
    } else {
        steps.iter().sum::<usize>() as f32 / steps.len() as f32
    };
    BenchmarkMetrics {
        total,
        passed,
        success_rate: if total == 0 {
            0.0
        } else {
            passed as f32 / total as f32
        },
        average_steps,
    }
}

// ── Production performance proof ──────────────────────────────────────────────

/// SLA targets that must hold in production.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerformanceSla {
    /// Maximum p95 API response latency (health, metrics endpoints).
    pub api_p95_ms: u64,
    /// Minimum alert ingestion throughput (events/second).
    pub alert_throughput_eps: u64,
    /// Maximum sandbox container startup time.
    pub sandbox_startup_ms: u64,
}

impl Default for PerformanceSla {
    fn default() -> Self {
        Self {
            api_p95_ms: 100,
            alert_throughput_eps: 1_000,
            sandbox_startup_ms: 500,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub enum SlaCriterion {
    Pass,
    Fail { expected: u64, actual: u64, label: String },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerformanceProof {
    pub sla: PerformanceSla,
    pub criteria: Vec<SlaCriterion>,
}

impl PerformanceProof {
    pub fn passed(&self) -> bool {
        self.criteria.iter().all(|c| *c == SlaCriterion::Pass)
    }
}

/// Measure median latency of `f` over `n` iterations.
pub fn measure_p95_ms<F: Fn() -> ()>(f: F, n: usize) -> u64 {
    let mut samples: Vec<u128> = (0..n)
        .map(|_| {
            let t = Instant::now();
            f();
            t.elapsed().as_micros()
        })
        .collect();
    samples.sort_unstable();
    let idx = ((n as f64 * 0.95) as usize).min(n.saturating_sub(1));
    (samples[idx] / 1_000) as u64
}

/// Measure how many calls to `f` can complete in `window`.
pub fn measure_throughput<F: Fn() -> ()>(f: F, window: Duration) -> u64 {
    let deadline = Instant::now() + window;
    let mut count = 0u64;
    while Instant::now() < deadline {
        f();
        count += 1;
    }
    count
}

/// Validate API latency + alert throughput against production SLAs.
///
/// Accepts closure arguments so the caller can provide its own workloads;
/// pass lightweight no-ops in tests to verify the harness itself.
pub fn run_performance_proof<ApiF, AlertF>(
    sla: PerformanceSla,
    api_workload: ApiF,
    alert_workload: AlertF,
    sandbox_startup_ms: u64,
) -> PerformanceProof
where
    ApiF: Fn(),
    AlertF: Fn(),
{
    let mut criteria = Vec::new();

    let p95 = measure_p95_ms(api_workload, 100);
    if p95 <= sla.api_p95_ms {
        criteria.push(SlaCriterion::Pass);
    } else {
        criteria.push(SlaCriterion::Fail {
            expected: sla.api_p95_ms,
            actual: p95,
            label: "api_p95_ms".to_string(),
        });
    }

    let eps = measure_throughput(alert_workload, Duration::from_secs(1));
    if eps >= sla.alert_throughput_eps {
        criteria.push(SlaCriterion::Pass);
    } else {
        criteria.push(SlaCriterion::Fail {
            expected: sla.alert_throughput_eps,
            actual: eps,
            label: "alert_throughput_eps".to_string(),
        });
    }

    if sandbox_startup_ms <= sla.sandbox_startup_ms {
        criteria.push(SlaCriterion::Pass);
    } else {
        criteria.push(SlaCriterion::Fail {
            expected: sla.sandbox_startup_ms,
            actual: sandbox_startup_ms,
            label: "sandbox_startup_ms".to_string(),
        });
    }

    PerformanceProof { sla, criteria }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn healing_suite_has_core_incidents() {
        let suite = k8s_healing_suite();
        assert!(suite.iter().any(|item| item.id == "oomkilled"));
        assert!(suite.iter().any(|item| item.id == "crashloop"));
    }

    #[test]
    fn metrics_compute_success_rate() {
        let metrics = score_results(&[true, true, false, true], &[3, 4, 5, 2]);
        assert_eq!(metrics.passed, 3);
        assert!((metrics.success_rate - 0.75).abs() < f32::EPSILON);
    }

    #[test]
    fn performance_proof_passes_with_noop_workloads() {
        let sla = PerformanceSla {
            api_p95_ms: 100,
            alert_throughput_eps: 1,
            sandbox_startup_ms: 500,
        };
        let proof = run_performance_proof(sla, || {}, || {}, 10);
        assert!(proof.passed(), "noop workloads must satisfy the SLA");
    }

    #[test]
    fn performance_proof_fails_sandbox_over_threshold() {
        let sla = PerformanceSla {
            api_p95_ms: 100,
            alert_throughput_eps: 1,
            sandbox_startup_ms: 5,
        };
        let proof = run_performance_proof(sla, || {}, || {}, 999);
        assert!(!proof.passed());
        assert!(proof.criteria.iter().any(|c| matches!(
            c,
            SlaCriterion::Fail { label, .. } if label == "sandbox_startup_ms"
        )));
    }

    #[test]
    fn measure_p95_ms_returns_plausible_value() {
        let p95 = measure_p95_ms(|| std::hint::black_box(()), 50);
        // Noop should complete well under 10ms even on slow CI
        assert!(p95 < 100, "expected p95 < 100ms, got {p95}ms");
    }

    #[test]
    fn measure_throughput_returns_positive() {
        let eps = measure_throughput(|| std::hint::black_box(()), Duration::from_millis(50));
        assert!(eps > 0);
    }

    #[test]
    fn sla_criterion_fail_serde_roundtrip() {
        let c = SlaCriterion::Fail {
            expected: 100,
            actual: 250,
            label: "api_p95_ms".to_string(),
        };
        let json = serde_json::to_string(&c).unwrap();
        let back: SlaCriterion = serde_json::from_str(&json).unwrap();
        assert_eq!(back, c);
    }
}
