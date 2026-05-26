use crate::strategies::{RestartPolicy, RestartStrategy};
use crate::workers::ActorWorker;

pub struct SupervisionTree {
    pub name: String,
    pub strategy: RestartStrategy,
    pub workers: Vec<ActorWorker>,
}

impl SupervisionTree {
    pub fn new(name: &str, strategy: RestartStrategy) -> Self {
        Self {
            name: name.to_string(),
            strategy,
            workers: vec![],
        }
    }

    pub fn add_worker(&mut self, worker: ActorWorker) {
        self.workers.push(worker);
    }

    /// Processes actor failure by applying the restart strategy
    pub fn handle_actor_failure(&mut self, failed_id: &str) -> Vec<String> {
        let mut restarted_ids = vec![];
        let failed_idx = self.workers.iter().position(|w| w.id == failed_id);

        if let Some(idx) = failed_idx {
            let policy = self.workers[idx].policy;

            match self.strategy {
                RestartStrategy::OneForOne => {
                    if policy == RestartPolicy::Permanent || policy == RestartPolicy::Transient {
                        self.workers[idx].recover_from_checkpoint();
                        restarted_ids.push(self.workers[idx].id.clone());
                    }
                }
                RestartStrategy::OneForAll => {
                    for worker in &mut self.workers {
                        if worker.policy != RestartPolicy::Temporary {
                            worker.recover_from_checkpoint();
                            restarted_ids.push(worker.id.clone());
                        }
                    }
                }
                RestartStrategy::RestForOne => {
                    // Restart failed worker and all subsequent siblings
                    for i in idx..self.workers.len() {
                        if self.workers[i].policy != RestartPolicy::Temporary {
                            self.workers[i].recover_from_checkpoint();
                            restarted_ids.push(self.workers[i].id.clone());
                        }
                    }
                }
            }
        }

        restarted_ids
    }
}
