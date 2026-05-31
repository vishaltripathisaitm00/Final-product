use anyhow::Result;
use std::collections::HashMap;
use std::sync::Arc;

pub mod airgap;
pub mod consensus;
pub mod federated;
pub mod federation;
pub mod network;
pub mod privacy;

pub use airgap::{AirGapSyncManager, DeltaBundle};
pub use federated::{ClientUpdate, FedAvg, FedOpt, FedProx, FederatedLearning, GlobalModel};
pub use federation::{CapabilityAdvertisement, TaskRouter};
pub use network::{NodeId, P2PNetwork, PeerInfo};
pub use privacy::{DifferentialPrivacy, HomomorphicEncryption, SecureAggregation};

pub struct DistributedLearningNetwork {
    local_id: NodeId,
    network: Arc<P2PNetwork>,
    federated: FederatedLearning,
    privacy: PrivacyConfig,
}

#[derive(Debug, Clone)]
pub struct PrivacyConfig {
    pub differential_privacy: Option<DifferentialPrivacy>,
    pub secure_aggregation: bool,
    pub homomorphic_encryption: bool,
    pub epsilon: f64,
    pub delta: f64,
}

impl DistributedLearningNetwork {
    pub async fn new(bootstrap_peers: Vec<String>) -> Result<Self> {
        let network = Arc::new(P2PNetwork::new(bootstrap_peers).await?);
        let local_id = network.local_id().clone();

        Ok(Self {
            local_id,
            network,
            federated: FederatedLearning::new(),
            privacy: PrivacyConfig::default(),
        })
    }

    pub fn set_privacy(&mut self, config: PrivacyConfig) {
        self.privacy = config;
    }

    pub async fn train_federated(
        &self,
        model: &mut indrajala_gpu::NeuralNetwork,
        local_data: &[Vec<f32>],
        rounds: usize,
    ) -> Result<()> {
        for round in 0..rounds {
            tracing::info!("Federated round {}/{}", round + 1, rounds);

            let local_update = self.compute_local_update(model, local_data)?;

            self.broadcast_update(&local_update).await?;

            let peer_updates = self.collect_peer_updates(round).await?;
            let global_update = self.federated.aggregate(vec![local_update], peer_updates);
            tracing::debug!(
                aggregated_updates = global_update.aggregated_updates,
                gradient_layers = global_update.weights.len(),
                "Aggregated federated model update"
            );
        }

        Ok(())
    }

    fn compute_local_update(
        &self,
        model: &indrajala_gpu::NeuralNetwork,
        data: &[Vec<f32>],
    ) -> Result<ClientUpdate> {
        let mut gradients: Vec<Vec<f32>> = Vec::new();
        let loss = 0.0;

        for sample in data {
            let output = model.forward_cpu(sample)?;
            let grad = self.compute_gradient(&output, sample);
            gradients.push(grad);
        }

        Ok(ClientUpdate {
            client_id: self.local_id.clone(),
            gradients,
            sample_count: data.len(),
            loss,
            timestamp: std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_secs(),
        })
    }

    fn compute_gradient(&self, output: &[f32], target: &[f32]) -> Vec<f32> {
        output
            .iter()
            .zip(target.iter())
            .map(|(o, t)| o - t)
            .collect()
    }

    async fn broadcast_update(&self, update: &ClientUpdate) -> Result<()> {
        let data = serde_json::to_vec(update)?;
        self.network.broadcast(&data).await?;
        Ok(())
    }

    async fn collect_peer_updates(&self, _round: usize) -> Result<Vec<ClientUpdate>> {
        let timeout = tokio::time::Duration::from_secs(30);
        let mut updates = Vec::new();

        let messages = self.network.receive_messages(timeout).await?;

        for msg in messages {
            if let Ok(update) = serde_json::from_slice::<ClientUpdate>(&msg) {
                if self.verify_update(&update) {
                    updates.push(update);
                }
            }
        }

        Ok(updates)
    }

    fn verify_update(&self, update: &ClientUpdate) -> bool {
        update.sample_count > 0 && !update.gradients.is_empty() && update.timestamp > 0
    }

    pub async fn get_connected_peers(&self) -> Vec<PeerInfo> {
        self.network.peers().await
    }

    pub fn local_id(&self) -> &NodeId {
        &self.local_id
    }
}

impl Default for PrivacyConfig {
    fn default() -> Self {
        Self {
            differential_privacy: None,
            secure_aggregation: true,
            homomorphic_encryption: false,
            epsilon: 1.0,
            delta: 1e-5,
        }
    }
}

#[derive(Debug, Clone)]
pub struct TrainingMetrics {
    pub round: usize,
    pub loss: f64,
    pub accuracy: f64,
    pub peer_count: usize,
    pub avg_gradient_norm: f64,
    pub privacy_budget: f64,
}

pub struct SwarmCoordinator {
    nodes: HashMap<NodeId, PeerInfo>,
    global_model: Option<GlobalModel>,
    consensus_threshold: f64,
}

impl SwarmCoordinator {
    pub fn new(consensus_threshold: f64) -> Self {
        Self {
            nodes: HashMap::new(),
            global_model: None,
            consensus_threshold,
        }
    }

    pub fn register_node(&mut self, node: PeerInfo) {
        self.nodes.insert(node.id.clone(), node);
    }

    pub fn unregister_node(&mut self, node_id: &NodeId) {
        self.nodes.remove(node_id);
    }

    pub fn active_nodes(&self) -> usize {
        self.nodes.len()
    }

    pub fn consensus_reached(&self, updates: &[ClientUpdate]) -> bool {
        let total_samples: usize = updates.iter().map(|u| u.sample_count).sum();
        let threshold_samples = self.total_network_capacity() as f64 * self.consensus_threshold;

        total_samples as f64 >= threshold_samples
    }

    fn total_network_capacity(&self) -> usize {
        self.nodes
            .values()
            .map(|n| n.capacity.unwrap_or(1000))
            .sum()
    }

    pub fn update_global_model(&mut self, model: GlobalModel) {
        self.global_model = Some(model);
    }

    pub fn get_global_model(&self) -> Option<&GlobalModel> {
        self.global_model.as_ref()
    }
}

pub struct ModelCompression {
    pub quantization_bits: u8,
    pub sparsification_ratio: f64,
    pub top_k: Option<usize>,
}

impl ModelCompression {
    pub fn new(quantization_bits: u8, sparsification_ratio: f64) -> Self {
        Self {
            quantization_bits,
            sparsification_ratio,
            top_k: None,
        }
    }

    pub fn with_top_k(mut self, k: usize) -> Self {
        self.top_k = Some(k);
        self
    }

    pub fn compress(&self, gradients: &[Vec<f32>]) -> Vec<Vec<f32>> {
        gradients.iter().map(|g| self.compress_vector(g)).collect()
    }

    fn compress_vector(&self, v: &[f32]) -> Vec<f32> {
        let mut compressed: Vec<f32> = if let Some(k) = self.top_k {
            let mut indexed: Vec<(usize, f32)> = v.iter().copied().enumerate().collect();
            indexed.sort_by(|a, b| b.1.abs().partial_cmp(&a.1.abs()).unwrap());

            let mut result = vec![0.0; v.len()];
            for (idx, val) in indexed.iter().take(k) {
                result[*idx] = *val;
            }
            result
        } else {
            v.iter()
                .map(|x| {
                    if rand::random::<f64>() < self.sparsification_ratio {
                        *x
                    } else {
                        0.0
                    }
                })
                .collect()
        };

        if self.quantization_bits < 32 {
            compressed = compressed.iter().map(|x| self.quantize(*x)).collect();
        }

        compressed
    }

    fn quantize(&self, x: f32) -> f32 {
        let levels = (1 << self.quantization_bits) as f32;
        let max_val = x.abs().max(1.0);
        let normalized = (x / max_val + 1.0) / 2.0;
        let quantized = (normalized * levels).round().min(levels - 1.0) / levels;
        (quantized * 2.0 - 1.0) * max_val
    }
}

#[derive(Debug, Clone)]
pub struct GradientDefense {
    pub clipping_threshold: Option<f64>,
    pub anomaly_detection: bool,
    pub byzantine_robust: bool,
}

impl GradientDefense {
    pub fn new() -> Self {
        Self {
            clipping_threshold: None,
            anomaly_detection: true,
            byzantine_robust: false,
        }
    }

    pub fn with_clipping(mut self, threshold: f64) -> Self {
        self.clipping_threshold = Some(threshold);
        self
    }

    pub fn with_byzantine_robustness(mut self) -> Self {
        self.byzantine_robust = true;
        self
    }

    pub fn defend(&self, gradients: &mut Vec<Vec<f32>>) {
        if self.anomaly_detection {
            self.remove_outliers(gradients);
        }

        if let Some(threshold) = self.clipping_threshold {
            self.clip_gradients(gradients, threshold);
        }

        if self.byzantine_robust {
            self.apply_krum(gradients);
        }
    }

    fn remove_outliers(&self, gradients: &mut Vec<Vec<f32>>) {
        if gradients.len() < 3 {
            return;
        }

        let norms: Vec<f64> = gradients
            .iter()
            .map(|g| g.iter().map(|x| (*x as f64).powi(2)).sum::<f64>().sqrt())
            .collect();

        let mean = norms.iter().sum::<f64>() / norms.len() as f64;
        let variance = norms.iter().map(|n| (n - mean).powi(2)).sum::<f64>() / norms.len() as f64;
        let std_dev = variance.sqrt();

        gradients.retain(|g| {
            let norm = g.iter().map(|x| (*x as f64).powi(2)).sum::<f64>().sqrt();
            (norm - mean).abs() <= 3.0 * std_dev
        });
    }

    fn clip_gradients(&self, gradients: &mut Vec<Vec<f32>>, threshold: f64) {
        for g in gradients {
            let norm: f64 = g.iter().map(|x| (*x as f64).powi(2)).sum::<f64>().sqrt();
            if norm > threshold {
                let scale = threshold / norm;
                for x in g.iter_mut() {
                    *x = (*x as f64 * scale) as f32;
                }
            }
        }
    }

    fn apply_krum(&self, gradients: &mut Vec<Vec<f32>>) {
        if gradients.len() < 2 {
            return;
        }

        let n = gradients.len();
        let tolerated_byzantine = n.saturating_sub(2) / 2;
        let neighbor_count = n
            .saturating_sub(tolerated_byzantine)
            .saturating_sub(2)
            .max(1);

        let mut scores = Vec::with_capacity(n);

        for i in 0..n {
            let mut distances: Vec<f64> = gradients
                .iter()
                .enumerate()
                .filter(|(j, _)| *j != i)
                .map(|(_, other)| self.euclidean_distance(&gradients[i], other))
                .collect();

            distances.sort_by(|a, b| a.partial_cmp(b).unwrap());
            let score: f64 = distances
                .iter()
                .take(neighbor_count.min(distances.len()))
                .sum();
            scores.push((i, score));
        }

        scores.sort_by(|a, b| a.1.partial_cmp(&b.1).unwrap());
        let best_idx = scores[0].0;
        let best_gradient = gradients[best_idx].clone();

        gradients.clear();
        gradients.push(best_gradient);
    }

    fn euclidean_distance(&self, a: &[f32], b: &[f32]) -> f64 {
        a.iter()
            .zip(b.iter())
            .map(|(x, y)| (*x as f64 - *y as f64).powi(2))
            .sum::<f64>()
            .sqrt()
    }
}

impl Default for GradientDefense {
    fn default() -> Self {
        Self::new()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_model_compression() {
        let compression = ModelCompression::new(8, 0.5);
        let gradients = vec![vec![0.1, 0.2, 0.3, 0.4, 0.5]];

        let compressed = compression.compress(&gradients);
        assert_eq!(compressed.len(), 1);
    }

    #[test]
    fn test_gradient_defense() {
        let defense = GradientDefense::new()
            .with_clipping(1.0)
            .with_byzantine_robustness();

        let mut gradients = vec![
            vec![1.0, 2.0, 3.0],
            vec![1.1, 2.1, 3.1],
            vec![100.0, 200.0, 300.0],
        ];

        defense.defend(&mut gradients);

        assert!(gradients.len() < 3);
    }

    #[test]
    fn test_swarm_coordinator() {
        let mut coordinator = SwarmCoordinator::new(0.5);

        let node = PeerInfo {
            id: NodeId::new(),
            address: "127.0.0.1:8080".to_string(),
            capacity: Some(100),
            last_seen: std::time::Instant::now(),
        };

        coordinator.register_node(node.clone());
        assert_eq!(coordinator.active_nodes(), 1);
    }
}
