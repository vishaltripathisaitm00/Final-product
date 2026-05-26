use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiquidCell {
    pub state: f64,
    pub tau: f64,
    pub gain: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LiquidNetwork {
    pub cells: Vec<LiquidCell>,
}

impl LiquidCell {
    pub fn step(&mut self, input: f64, dt: f64) -> f64 {
        let tau = self.tau.max(1e-6);
        let target = (input * self.gain).tanh();
        self.state += dt.max(0.0) * (target - self.state) / tau;
        self.state
    }
}

impl LiquidNetwork {
    pub fn new(size: usize) -> Self {
        let cells = (0..size.max(1))
            .map(|idx| LiquidCell {
                state: 0.0,
                tau: 0.6 + idx as f64 * 0.07,
                gain: 1.0 / (idx as f64 + 1.0).sqrt(),
            })
            .collect();
        Self { cells }
    }

    pub fn forward(&mut self, inputs: &[f64], dt: f64) -> Vec<f64> {
        self.cells
            .iter_mut()
            .enumerate()
            .map(|(idx, cell)| cell.step(*inputs.get(idx).unwrap_or(&0.0), dt))
            .collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn liquid_cell_step_moves_toward_target() {
        let mut cell = LiquidCell {
            state: 0.0,
            tau: 1.0,
            gain: 1.0,
        };
        let out = cell.step(1.0, 0.1);
        assert!(out > 0.0, "state should increase toward tanh(1.0)");
    }

    #[test]
    fn liquid_cell_step_clamps_negative_dt() {
        let mut cell = LiquidCell {
            state: 0.5,
            tau: 1.0,
            gain: 1.0,
        };
        let before = cell.state;
        cell.step(1.0, -0.5);
        assert_eq!(cell.state, before, "negative dt should not change state");
    }

    #[test]
    fn liquid_cell_step_clamps_tiny_tau() {
        let mut cell = LiquidCell {
            state: 0.0,
            tau: 0.0,
            gain: 1.0,
        };
        let out = cell.step(1.0, 0.01);
        assert!(out.is_finite());
    }

    #[test]
    fn liquid_network_new_has_correct_size() {
        let net = LiquidNetwork::new(4);
        assert_eq!(net.cells.len(), 4);
    }

    #[test]
    fn liquid_network_new_zero_size_gets_minimum_one() {
        let net = LiquidNetwork::new(0);
        assert_eq!(net.cells.len(), 1);
    }

    #[test]
    fn liquid_network_forward_returns_one_output_per_cell() {
        let mut net = LiquidNetwork::new(3);
        let outputs = net.forward(&[0.1, 0.2, 0.3], 0.01);
        assert_eq!(outputs.len(), 3);
    }

    #[test]
    fn liquid_network_forward_with_fewer_inputs_uses_zero() {
        let mut net = LiquidNetwork::new(3);
        let outputs = net.forward(&[1.0], 0.1);
        assert_eq!(outputs.len(), 3);
        assert!(outputs.iter().all(|v| v.is_finite()));
    }

    #[test]
    fn liquid_network_serde_round_trip() {
        let net = LiquidNetwork::new(2);
        let json = serde_json::to_string(&net).unwrap();
        let decoded: LiquidNetwork = serde_json::from_str(&json).unwrap();
        assert_eq!(decoded.cells.len(), 2);
        assert!((decoded.cells[0].tau - net.cells[0].tau).abs() < 1e-10);
    }
}
