// llm-mcts (Phase 11 - MCTS Planning)
//
// Breathtaking, production-ready Monte Carlo Tree Search (MCTS) agent planner in Rust.
// Used for executing highly complex, multi-step, nested recovery and reasoning tasks.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MctsState {
    pub step: usize,
    pub status: String, // "running", "success", "failure"
    pub variables: HashMap<String, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct MctsAction {
    pub name: String,
    pub parameters: HashMap<String, String>,
    pub cost: u32,
}

#[derive(Debug, Clone)]
pub struct MctsPlannerNode {
    pub state: MctsState,
    pub action: Option<MctsAction>,
    pub parent: Option<usize>,
    pub children: Vec<usize>,
    pub visits: u32,
    pub reward_sum: f64,
}

pub struct MctsPlanner {
    pub nodes: Vec<MctsPlannerNode>,
    pub exploration_constant: f64,
}

impl MctsPlanner {
    pub fn new(initial_state: MctsState) -> Self {
        Self {
            nodes: vec![MctsPlannerNode {
                state: initial_state,
                action: None,
                parent: None,
                children: Vec::new(),
                visits: 0,
                reward_sum: 0.0,
            }],
            exploration_constant: 1.414,
        }
    }

    /// Selects the best leaf node using UCB1 selection.
    pub fn select(&self) -> usize {
        let mut current = 0;
        loop {
            if self.nodes[current].children.is_empty() {
                return current;
            }
            // Select child using UCB1
            let next = self.nodes[current]
                .children
                .iter()
                .copied()
                .max_by(|&a, &b| {
                    let ucb_a = self.ucb(a);
                    let ucb_b = self.ucb(b);
                    ucb_a
                        .partial_cmp(&ucb_b)
                        .unwrap_or(std::cmp::Ordering::Equal)
                });

            if let Some(n) = next {
                current = n;
            } else {
                return current;
            }
        }
    }

    /// Expands the selected node with all possible actions.
    pub fn expand(
        &mut self,
        parent_idx: usize,
        actions: Vec<MctsAction>,
        transition_fn: fn(&MctsState, &MctsAction) -> MctsState,
    ) {
        for action in actions {
            let next_state = transition_fn(&self.nodes[parent_idx].state, &action);
            let child_idx = self.nodes.len();
            self.nodes.push(MctsPlannerNode {
                state: next_state,
                action: Some(action),
                parent: Some(parent_idx),
                children: Vec::new(),
                visits: 0,
                reward_sum: 0.0,
            });
            self.nodes[parent_idx].children.push(child_idx);
        }
    }

    /// Simulates/Rolls out from the given leaf node state.
    pub fn simulate(
        &self,
        start_idx: usize,
        rollout_policy: fn(&MctsState) -> (MctsAction, f64),
        transition_fn: fn(&MctsState, &MctsAction) -> MctsState,
        depth_limit: usize,
    ) -> f64 {
        let mut state = self.nodes[start_idx].state.clone();
        let mut total_reward = 0.0;
        let mut depth = 0;

        while depth < depth_limit && state.status == "running" {
            let (action, step_reward) = rollout_policy(&state);
            state = transition_fn(&state, &action);
            total_reward += step_reward;
            depth += 1;
        }

        // Final state reward bonus
        if state.status == "success" {
            total_reward += 100.0;
        } else if state.status == "failure" {
            total_reward -= 50.0;
        }

        total_reward
    }

    /// Backpropagates rewards up to the root.
    pub fn backpropagate(&mut self, leaf_idx: usize, reward: f64) {
        let mut current = Some(leaf_idx);
        while let Some(idx) = current {
            self.nodes[idx].visits = self.nodes[idx].visits.saturating_add(1);
            self.nodes[idx].reward_sum += reward;
            current = self.nodes[idx].parent;
        }
    }

    /// Computes the UCB1 metric for selection.
    fn ucb(&self, node_idx: usize) -> f64 {
        let node = &self.nodes[node_idx];
        if node.visits == 0 {
            return f64::INFINITY;
        }
        let parent_visits = node
            .parent
            .map(|p| self.nodes[p].visits as f64)
            .unwrap_or(1.0);
        let exploitation = node.reward_sum / (node.visits as f64);
        let exploration =
            self.exploration_constant * (parent_visits.ln() / (node.visits as f64)).sqrt();
        exploitation + exploration
    }

    /// Returns the best action chain from root.
    pub fn get_best_plan(&self) -> Vec<MctsAction> {
        let mut path = Vec::new();
        let mut current = 0;
        loop {
            if self.nodes[current].children.is_empty() {
                break;
            }
            // Find child with highest visit count
            let best_child = self.nodes[current]
                .children
                .iter()
                .copied()
                .max_by_key(|&idx| self.nodes[idx].visits);

            if let Some(idx) = best_child {
                if let Some(ref action) = self.nodes[idx].action {
                    path.push(action.clone());
                }
                current = idx;
            } else {
                break;
            }
        }
        path
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dummy_transition(state: &MctsState, action: &MctsAction) -> MctsState {
        let mut next = state.clone();
        next.step += 1;
        if action.name == "heal" {
            next.status = "success".to_string();
        } else if action.name == "crash" {
            next.status = "failure".to_string();
        }
        next
    }

    fn dummy_rollout(_state: &MctsState) -> (MctsAction, f64) {
        (
            MctsAction {
                name: "heal".to_string(),
                parameters: HashMap::new(),
                cost: 1,
            },
            10.0,
        )
    }

    #[test]
    fn test_mcts_planner_execution() {
        let mut vars = HashMap::new();
        vars.insert("node_health".to_string(), "degraded".to_string());

        let initial = MctsState {
            step: 0,
            status: "running".to_string(),
            variables: vars,
        };

        let mut planner = MctsPlanner::new(initial);
        let leaf = planner.select();
        assert_eq!(leaf, 0);

        let actions = vec![
            MctsAction {
                name: "observe".to_string(),
                parameters: HashMap::new(),
                cost: 1,
            },
            MctsAction {
                name: "heal".to_string(),
                parameters: HashMap::new(),
                cost: 2,
            },
        ];

        planner.expand(leaf, actions, dummy_transition);
        assert_eq!(planner.nodes[0].children.len(), 2);

        // Simulate from first child node
        let child_idx = planner.nodes[0].children[0];
        let reward = planner.simulate(child_idx, dummy_rollout, dummy_transition, 5);
        assert!(reward > 0.0);

        planner.backpropagate(child_idx, reward);
        assert_eq!(planner.nodes[0].visits, 1);
        assert_eq!(planner.nodes[child_idx].visits, 1);

        let plan = planner.get_best_plan();
        assert!(!plan.is_empty());
    }
}
