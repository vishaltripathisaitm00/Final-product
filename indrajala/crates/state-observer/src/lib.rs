use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

pub mod informer;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Observation {
    pub resource: String,
    pub state: String,
    pub observed_at: DateTime<Utc>,
    pub generation: u64,
}

#[derive(Debug, Clone, Default)]
pub struct StateObserver {
    generation: u64,
    last: Option<Observation>,
}

impl StateObserver {
    pub fn observe(
        &mut self,
        resource: impl Into<String>,
        state: impl Into<String>,
    ) -> Observation {
        self.generation = self.generation.saturating_add(1);
        let observation = Observation {
            resource: resource.into(),
            state: state.into(),
            observed_at: Utc::now(),
            generation: self.generation,
        };
        self.last = Some(observation.clone());
        observation
    }

    pub fn force_requery_before_claim(&mut self, resource: &str, fresh_state: &str) -> Observation {
        self.observe(resource, fresh_state)
    }

    pub fn last(&self) -> Option<&Observation> {
        self.last.as_ref()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn fresh_observation_supersedes_stale_state() {
        let mut observer = StateObserver::default();
        let first = observer.observe("pod/web", "Running");
        let second = observer.force_requery_before_claim("pod/web", "CrashLoopBackOff");
        assert!(second.generation > first.generation);
        assert_eq!(observer.last().unwrap().state, "CrashLoopBackOff");
    }

    #[test]
    fn initial_last_is_none() {
        let observer = StateObserver::default();
        assert!(observer.last().is_none());
    }

    #[test]
    fn generation_increments_on_each_observe() {
        let mut observer = StateObserver::default();
        let o1 = observer.observe("svc/api", "Running");
        let o2 = observer.observe("svc/api", "Running");
        let o3 = observer.observe("svc/api", "Running");
        assert_eq!(o1.generation, 1);
        assert_eq!(o2.generation, 2);
        assert_eq!(o3.generation, 3);
    }

    #[test]
    fn observe_stores_resource_and_state() {
        let mut observer = StateObserver::default();
        let o = observer.observe("deploy/web", "Scaled");
        assert_eq!(o.resource, "deploy/web");
        assert_eq!(o.state, "Scaled");
    }

    #[test]
    fn observation_is_serde_roundtrippable() {
        let mut observer = StateObserver::default();
        let o = observer.observe("node/worker-1", "Ready");
        let json = serde_json::to_string(&o).unwrap();
        let back: Observation = serde_json::from_str(&json).unwrap();
        assert_eq!(back.resource, o.resource);
        assert_eq!(back.state, o.state);
        assert_eq!(back.generation, o.generation);
    }
}
