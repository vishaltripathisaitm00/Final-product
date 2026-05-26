use crate::scenario::{Consequence, Counterfactual};

#[derive(Debug, Clone)]
pub struct HealingPlan {
    pub name: String,
    pub steps: Vec<String>,
    pub risk_level: u8,
}

#[derive(Debug, Clone)]
pub struct PlatformContext {
    pub platform_id: String,
    pub health_status: String,
}

pub struct CounterfactualEngine;

impl CounterfactualEngine {
    pub fn generate_alternatives(
        plan: &HealingPlan,
        _context: &PlatformContext,
    ) -> Vec<Counterfactual> {
        let mut scenarios = vec![];

        // Scenario 1: Wrong diagnosis
        scenarios.push(Counterfactual::new(
            format!(
                "What if the underlying issue is a cascading network partition instead of {}",
                plan.name
            ),
            0.6,
            vec![Consequence {
                component: "network-ingress".to_string(),
                impact:
                    "All inbound traffic stays blocked; healing action does not restore access."
                        .to_string(),
                severity: 4,
            }],
            Some("Execute parallel ping-tests to downstream database clusters first.".to_string()),
        ));

        // Scenario 2: Action makes things worse
        scenarios.push(Counterfactual::new(
            "What if restarting the target node spikes the CPU of adjacent sibling nodes?".to_string(),
            0.4,
            vec![Consequence {
                component: "sibling-nodes".to_string(),
                impact: "Collateral load spike triggers automatic scaling or node failures."
                    .to_string(),
                severity: 5,
            }],
            Some(
                "Implement pre-emptive scale-out of adjacent pods before drain/restart."
                    .to_string(),
            ),
        ));

        // Scenario 3: External dependency failure during action
        scenarios.push(Counterfactual::new(
            "What if the local registry or container download server goes offline during pod spin-up?".to_string(),
            0.2,
            vec![Consequence {
                component: "kubelet-image-pull".to_string(),
                impact: "Pods enter ImagePullBackOff, keeping the replica count depleted.".to_string(),
                severity: 4,
            }],
            Some("Ensure images are cached locally on target kubelet daemon first.".to_string()),
        ));

        scenarios
    }
}
