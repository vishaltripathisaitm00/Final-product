use std::sync::Arc;
use tokio::sync::RwLock;

#[derive(Debug, Clone)]
pub struct MutantVariant {
    pub id: String,
    pub react_strategy_code: String,
    pub score: f64,
}

pub struct PopulationPool {
    pool: Arc<RwLock<Vec<MutantVariant>>>,
}

impl Default for PopulationPool {
    fn default() -> Self {
        Self::new()
    }
}

impl PopulationPool {
    pub fn new() -> Self {
        Self {
            pool: Arc::new(RwLock::new(vec![MutantVariant {
                id: "default".to_string(),
                react_strategy_code: "Standard ReAct loop with sequential tool call validation"
                    .to_string(),
                score: 0.85,
            }])),
        }
    }

    pub async fn promote(&self, mutant: MutantVariant) -> anyhow::Result<()> {
        let mut p = self.pool.write().await;
        p.push(mutant);
        Ok(())
    }
}
