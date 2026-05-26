use crate::tree::SupervisionTree;

pub struct SupervisionHealth;

impl SupervisionHealth {
    pub fn check_heartbeats(tree: &mut SupervisionTree) -> Vec<String> {
        let mut failed_actors = vec![];

        for worker in &tree.workers {
            if !worker.running {
                failed_actors.push(worker.id.clone());
            }
        }

        failed_actors
    }
}
