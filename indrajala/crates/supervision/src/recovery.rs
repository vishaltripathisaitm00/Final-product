use crate::workers::ActorWorker;

pub struct ActorRecovery;

impl ActorRecovery {
    pub fn restore_checkpoint(worker: &mut ActorWorker, raw_checkpoint: &str) {
        worker.save_checkpoint(raw_checkpoint);
        let _ = worker.recover_from_checkpoint();
    }
}
