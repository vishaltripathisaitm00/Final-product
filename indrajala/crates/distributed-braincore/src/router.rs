use crate::health::BrainCoreInstance;
use std::sync::Mutex;

lazy_static::lazy_static! {
    static ref INSTANCES: Mutex<Vec<BrainCoreInstance>> = Mutex::new(Vec::new());
}

pub struct BrainCoreRouter;

impl BrainCoreRouter {
    pub fn register_instance(instance: BrainCoreInstance) {
        if let Ok(mut pool) = INSTANCES.lock() {
            pool.push(instance);
        }
    }

    pub fn select_best_instance() -> Result<String, String> {
        if let Ok(pool) = INSTANCES.lock() {
            let best = pool
                .iter()
                .filter(|inst| inst.is_healthy())
                .min_by_key(|inst| (inst.active_requests, inst.response_latency_ms));

            if let Some(instance) = best {
                Ok(instance.url.clone())
            } else {
                Err("No healthy BrainCore instances available in the routing pool.".to_string())
            }
        } else {
            Err("Failed to acquire BrainCore instances lock".to_string())
        }
    }

    pub fn clear() {
        if let Ok(mut pool) = INSTANCES.lock() {
            pool.clear();
        }
    }
}
