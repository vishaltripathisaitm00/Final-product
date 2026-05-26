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
}
