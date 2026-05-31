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
}
