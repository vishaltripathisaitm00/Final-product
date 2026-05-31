pub mod circuit_breaker;
pub mod consciousness;
pub mod council;
pub mod indrajala;
pub mod k8s_event_importer;
pub mod megatron;
pub mod memory;
pub mod plan_verifier;
pub mod planner;
pub mod prompts;
pub mod protocol;
pub mod react;
pub mod reasoning;
pub mod regulator;
pub mod research;
pub mod rig_provider;
pub mod self_healing;
pub mod society;
pub mod stepwise_loop;
pub mod tool_executor;
pub mod tools;
pub mod training;
pub mod unified_agent;

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use std::collections::{BinaryHeap, HashMap, HashSet};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum AgentCapability {
    Observe,
    Diagnose,
    Heal,
    Secure,
    Optimize,
    Report,
    Custom(String),
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentNode {
    pub id: Uuid,
    pub name: String,
    pub capabilities: HashSet<AgentCapability>,
    pub load: u32,
    pub max_load: u32,
    pub health: f64,
    pub last_seen: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AgentTask {
    pub id: Uuid,
    pub target: String,
    pub required: HashSet<AgentCapability>,
    pub priority: u8,
    pub cost: u32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Assignment {
    pub task_id: Uuid,
    pub agent_id: Uuid,
    pub score_millis: u64,
}

#[derive(Debug, thiserror::Error)]
pub enum AgentError {
    #[error("no agent can satisfy task {0}")]
    NoEligibleAgent(Uuid),
    #[error("agent {0} not found")]
    AgentNotFound(Uuid),
}

#[derive(Default)]
pub struct AgentRegistry {
    agents: HashMap<Uuid, AgentNode>,
    queue: BinaryHeap<QueuedTask>,
}

#[derive(Debug, Clone)]
struct QueuedTask(AgentTask);

impl PartialEq for QueuedTask {
    fn eq(&self, other: &Self) -> bool {
        self.0.id == other.0.id
    }
}

impl Eq for QueuedTask {}

impl PartialOrd for QueuedTask {
    fn partial_cmp(&self, other: &Self) -> Option<Ordering> {
        Some(self.cmp(other))
    }
}

impl Ord for QueuedTask {
    fn cmp(&self, other: &Self) -> Ordering {
        self.0
            .priority
            .cmp(&other.0.priority)
            .then_with(|| other.0.created_at.cmp(&self.0.created_at))
            .then_with(|| self.0.id.cmp(&other.0.id))
    }
}

impl AgentNode {
    pub fn new(
        name: impl Into<String>,
        capabilities: impl IntoIterator<Item = AgentCapability>,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            name: name.into(),
            capabilities: capabilities.into_iter().collect(),
            load: 0,
            max_load: 8,
            health: 1.0,
            last_seen: Utc::now(),
        }
    }

    pub fn can_run(&self, task: &AgentTask) -> bool {
        self.health > 0.0
            && self.load.saturating_add(task.cost) <= self.max_load
            && task.required.is_subset(&self.capabilities)
    }
}

impl AgentTask {
    pub fn new(
        target: impl Into<String>,
        required: impl IntoIterator<Item = AgentCapability>,
        priority: u8,
        cost: u32,
    ) -> Self {
        Self {
            id: Uuid::new_v4(),
            target: target.into(),
            required: required.into_iter().collect(),
            priority,
            cost: cost.max(1),
            created_at: Utc::now(),
        }
    }
}

impl AgentRegistry {
    pub fn register(&mut self, agent: AgentNode) {
        self.agents.insert(agent.id, agent);
    }

    pub fn enqueue(&mut self, task: AgentTask) {
        self.queue.push(QueuedTask(task));
    }

    pub fn assign_next(&mut self) -> Result<Option<Assignment>, AgentError> {
        let Some(QueuedTask(task)) = self.queue.pop() else {
            return Ok(None);
        };
        let Some((agent_id, score)) = self.best_agent(&task) else {
            self.queue.push(QueuedTask(task.clone()));
            return Err(AgentError::NoEligibleAgent(task.id));
        };
        let agent = self
            .agents
            .get_mut(&agent_id)
            .ok_or(AgentError::AgentNotFound(agent_id))?;
        agent.load = agent.load.saturating_add(task.cost);
        Ok(Some(Assignment {
            task_id: task.id,
            agent_id,
            score_millis: (score * 1000.0) as u64,
        }))
    }

    pub fn complete(&mut self, agent_id: Uuid, cost: u32) -> Result<(), AgentError> {
        let agent = self
            .agents
            .get_mut(&agent_id)
            .ok_or(AgentError::AgentNotFound(agent_id))?;
        agent.load = agent.load.saturating_sub(cost.max(1));
        agent.last_seen = Utc::now();
        Ok(())
    }

    pub fn pending_len(&self) -> usize {
        self.queue.len()
    }

    fn best_agent(&self, task: &AgentTask) -> Option<(Uuid, f64)> {
        self.agents
            .iter()
            .filter(|(_, agent)| agent.can_run(task))
            .map(|(id, agent)| {
                let load_ratio = agent.load as f64 / agent.max_load.max(1) as f64;
                let spare = 1.0 - load_ratio;
                let capability_bonus =
                    agent.capabilities.len().saturating_sub(task.required.len()) as f64 * 0.01;
                (*id, agent.health * 0.7 + spare * 0.29 + capability_bonus)
            })
            .max_by(|a, b| a.1.partial_cmp(&b.1).unwrap_or(Ordering::Equal))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn assigns_highest_priority_to_eligible_agent() {
        let mut registry = AgentRegistry::default();
        let agent = AgentNode::new("healer", [AgentCapability::Observe, AgentCapability::Heal]);
        let id = agent.id;
        registry.register(agent);
        registry.enqueue(AgentTask::new("pod/a", [AgentCapability::Heal], 20, 2));
        let assignment = registry.assign_next().unwrap().unwrap();
        assert_eq!(assignment.agent_id, id);
        assert_eq!(registry.pending_len(), 0);
    }
}
