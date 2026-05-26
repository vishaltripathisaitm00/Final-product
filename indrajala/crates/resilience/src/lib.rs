use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct StabilizationReport {
    pub nodes: usize,
    pub steps: usize,
    pub bound: usize,
    pub stabilized: bool,
    pub state: Vec<u8>,
}

pub fn dijkstra_token_ring(initial: &[u8], max_value: u8) -> StabilizationReport {
    let n = initial.len().max(1);
    let modulus = max_value.max(n.saturating_add(1) as u8).max(2);
    let bound = n.saturating_mul(n).saturating_add(n);
    let mut state = if initial.is_empty() {
        vec![0]
    } else {
        initial
            .iter()
            .map(|value| value % modulus)
            .collect::<Vec<_>>()
    };
    let mut steps = 0usize;

    while !has_single_token(&state) && steps < bound {
        let index = steps % state.len();
        if index == 0 {
            if state[0] == state[state.len() - 1] {
                state[0] = (state[0] + 1) % modulus;
            }
        } else if state[index] != state[index - 1] {
            state[index] = state[index - 1];
        }
        steps += 1;
    }

    StabilizationReport {
        nodes: n,
        steps,
        bound,
        stabilized: has_single_token(&state),
        state,
    }
}

fn has_single_token(state: &[u8]) -> bool {
    if state.len() <= 1 {
        return true;
    }
    let mut tokens = 0usize;
    if state[0] == state[state.len() - 1] {
        tokens += 1;
    }
    for index in 1..state.len() {
        if state[index] != state[index - 1] {
            tokens += 1;
        }
    }
    tokens == 1
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct ChaosExperiment {
    pub name: String,
    pub scenario: String,
    pub slo: String,
    pub rollback: String,
}

pub fn default_chaos_experiments() -> Vec<ChaosExperiment> {
    vec![
        experiment(
            "pod-kill",
            "Kill one engine pod",
            "recover within O(n^2) token-ring bound",
        ),
        experiment(
            "sidecar-latency",
            "Inject latency between Rust core and BrainCore",
            "fallback activates before user-visible timeout",
        ),
        experiment(
            "llm-endpoint-failure",
            "Fail primary model provider",
            "fallback chain selects alternate provider",
        ),
        experiment(
            "vector-disk-pressure",
            "Apply disk pressure to vector store node",
            "read-only mode preserves availability",
        ),
    ]
}

fn experiment(name: &str, scenario: &str, slo: &str) -> ChaosExperiment {
    ChaosExperiment {
        name: name.to_string(),
        scenario: scenario.to_string(),
        slo: slo.to_string(),
        rollback: "restore baseline manifests and re-run health checks".to_string(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn token_ring_stabilizes_within_quadratic_bound() {
        let report = dijkstra_token_ring(&[0, 1, 1, 2, 0], 3);
        assert!(report.stabilized);
        assert!(report.steps <= report.bound);
    }

    #[test]
    fn chaos_suite_covers_required_scenarios() {
        let names = default_chaos_experiments()
            .into_iter()
            .map(|item| item.name)
            .collect::<Vec<_>>();
        assert!(names.contains(&"pod-kill".to_string()));
        assert!(names.contains(&"llm-endpoint-failure".to_string()));
    }
}
