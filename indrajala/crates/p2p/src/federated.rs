use crate::network::NodeId;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ClientUpdate {
    pub client_id: NodeId,
    pub gradients: Vec<Vec<f32>>,
    pub sample_count: usize,
    pub loss: f32,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GlobalModel {
    pub weights: Vec<Vec<f32>>,
    pub version: u64,
    pub aggregated_updates: usize,
}

#[derive(Debug, Clone)]
pub struct FederatedLearning;

impl FederatedLearning {
    pub fn new() -> Self {
        Self
    }

    pub fn aggregate(
        &self,
        local_updates: Vec<ClientUpdate>,
        peer_updates: Vec<ClientUpdate>,
    ) -> GlobalModel {
        let all_updates: Vec<_> = local_updates.into_iter().chain(peer_updates).collect();
        let total_samples: usize = all_updates.iter().map(|u| u.sample_count).sum();
        let layer_count = all_updates
            .iter()
            .map(|update| update.gradients.len())
            .max()
            .unwrap_or(0);
        let mut weights = Vec::with_capacity(layer_count);

        for layer_idx in 0..layer_count {
            let width = all_updates
                .iter()
                .filter_map(|update| update.gradients.get(layer_idx))
                .map(Vec::len)
                .max()
                .unwrap_or(0);
            let mut averaged = vec![0.0; width];
            let mut layer_samples = 0usize;

            for update in &all_updates {
                if let Some(gradient) = update.gradients.get(layer_idx) {
                    let sample_weight = update.sample_count as f32;
                    for (idx, value) in gradient.iter().enumerate() {
                        averaged[idx] += value * sample_weight;
                    }
                    layer_samples += update.sample_count;
                }
            }

            if layer_samples > 0 {
                let divisor = layer_samples as f32;
                for value in &mut averaged {
                    *value /= divisor;
                }
            }

            weights.push(averaged);
        }

        GlobalModel {
            weights,
            version: 1,
            aggregated_updates: total_samples,
        }
    }
}

impl Default for FederatedLearning {
    fn default() -> Self {
        Self::new()
    }
}

pub struct FedAvg;
pub struct FedProx;
pub struct FedOpt;
