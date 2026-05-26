#![allow(dead_code)]
#![allow(unused_imports)]
#![allow(unused_variables)]

use anyhow::{Context, Result};
use nalgebra::DVector;
use std::sync::Arc;

#[derive(Debug, Clone, Copy)]
pub enum Activation {
    ReLU,
    Sigmoid,
    Tanh,
    Softmax,
    Linear,
    LeakyReLU(f32),
    ELU(f32),
    Swish,
    GELU,
}

impl Activation {
    pub fn apply(&self, x: f32) -> f32 {
        match self {
            Activation::ReLU => x.max(0.0),
            Activation::Sigmoid => 1.0 / (1.0 + (-x).exp()),
            Activation::Tanh => x.tanh(),
            Activation::Linear => x,
            Activation::LeakyReLU(alpha) => {
                if x > 0.0 {
                    x
                } else {
                    alpha * x
                }
            }
            Activation::ELU(alpha) => {
                if x > 0.0 {
                    x
                } else {
                    alpha * ((x.exp()) - 1.0)
                }
            }
            Activation::Swish => x * Activation::Sigmoid.apply(x),
            Activation::GELU => {
                let cdf = 0.5
                    * (1.0
                        + Activation::apply_tanh_approx(0.797_884_6 * (x + 0.044715 * x.powi(3))));
                x * cdf
            }
            Activation::Softmax => x.exp(),
        }
    }

    pub fn derivative(&self, x: f32) -> f32 {
        match self {
            Activation::ReLU => {
                if x > 0.0 {
                    1.0
                } else {
                    0.0
                }
            }
            Activation::Sigmoid => {
                let s = self.apply(x);
                s * (1.0 - s)
            }
            Activation::Tanh => 1.0 - x.tanh().powi(2),
            Activation::Linear => 1.0,
            Activation::LeakyReLU(alpha) => {
                if x > 0.0 {
                    1.0
                } else {
                    *alpha
                }
            }
            Activation::ELU(alpha) => {
                if x > 0.0 {
                    1.0
                } else {
                    self.apply(x) + alpha
                }
            }
            Activation::Swish => {
                let sigmoid = Activation::Sigmoid.apply(x);
                sigmoid + x * sigmoid * (1.0 - sigmoid)
            }
            Activation::GELU => {
                let cdf = 0.5
                    * (1.0
                        + Activation::apply_tanh_approx(0.797_884_6 * (x + 0.044715 * x.powi(3))));
                let pdf = (-0.5 * x.powi(2)).exp() / (2.0 * std::f32::consts::PI).sqrt();
                cdf + x * pdf
            }
            Activation::Softmax => 1.0,
        }
    }

    fn apply_tanh_approx(x: f32) -> f32 {
        let x2 = x * x;
        let a = x * (135135.0 + x2 * (17325.0 + x2 * (378.0 + x2)));
        let b = 135135.0 + x2 * (62370.0 + x2 * (3150.0 + x2 * 28.0));
        a / b
    }
}

#[derive(Debug, Clone)]
pub struct LayerConfig {
    pub input_size: usize,
    pub output_size: usize,
    pub activation: Activation,
    pub dropout_rate: Option<f32>,
    pub use_bias: bool,
}

pub struct Layer {
    weights: Vec<f32>,
    biases: Vec<f32>,
    config: LayerConfig,
}

pub struct NeuralNetwork {
    layers: Vec<Layer>,
    input_size: usize,
    output_size: usize,
}

impl NeuralNetwork {
    pub fn new(input_size: usize, output_size: usize) -> Self {
        Self {
            layers: Vec::new(),
            input_size,
            output_size,
        }
    }

    pub fn add_layer(&mut self, config: LayerConfig) -> &mut Self {
        let weight_count = config.input_size * config.output_size;
        let bias_count = if config.use_bias {
            config.output_size
        } else {
            0
        };

        let weights = Self::xavier_init(weight_count, config.input_size, config.output_size);
        let biases = if config.use_bias {
            Self::xavier_init(bias_count, config.input_size, config.output_size)
        } else {
            vec![0.0; bias_count]
        };

        self.layers.push(Layer {
            weights,
            biases,
            config,
        });
        self
    }

    fn xavier_init(count: usize, fan_in: usize, fan_out: usize) -> Vec<f32> {
        use rand::Rng;
        let scale = (6.0 / (fan_in + fan_out) as f32).sqrt();
        let mut rng = rand::thread_rng();
        (0..count)
            .map(|_| (rng.gen::<f32>() * 2.0 - 1.0) * scale)
            .collect()
    }

    fn he_init(count: usize, fan_in: usize) -> Vec<f32> {
        use rand::Rng;
        let scale = (2.0 / fan_in as f32).sqrt();
        let mut rng = rand::thread_rng();
        (0..count).map(|_| rng.gen::<f32>() * scale).collect()
    }

    pub fn forward(
        &self,
        device: Arc<dyn crate::ComputeDevice>,
        input: &[f32],
    ) -> Result<Vec<f32>> {
        let mut current = input.to_vec();

        for layer in &self.layers {
            let input_size = layer.config.input_size;
            let output_size = layer.config.output_size;

            let weight_buf = device.allocate_buffer(layer.weights.len())?;
            let input_buf = device.allocate_buffer(current.len())?;
            let output_buf = device.allocate_buffer(output_size)?;
            let bias_buf = if layer.config.use_bias {
                device.allocate_buffer(layer.biases.len())?
            } else {
                device.allocate_buffer(1)?
            };

            device.copy_to_device(&weight_buf, &layer.weights)?;
            device.copy_to_device(&input_buf, &current)?;
            if layer.config.use_bias {
                device.copy_to_device(&bias_buf, &layer.biases)?;
            }

            device.matrix_multiply(
                &input_buf,
                &weight_buf,
                &output_buf,
                1,
                output_size,
                input_size,
            )?;

            if layer.config.use_bias {
                let mut biased_output = vec![0.0; output_size];
                device.copy_from_device(&output_buf, &mut biased_output)?;
                for (value, bias) in biased_output
                    .iter_mut()
                    .zip(layer.biases.iter())
                    .take(output_size)
                {
                    *value += *bias;
                }
                device.activate(
                    &output_buf,
                    &output_buf,
                    layer.config.activation,
                    output_size,
                )?;
                current = biased_output;
            } else {
                current = vec![0.0; output_size];
                device.copy_from_device(&output_buf, &mut current)?;
            }
        }

        Ok(current)
    }

    pub fn forward_cpu(&self, input: &[f32]) -> Result<Vec<f32>> {
        let mut current = DVector::from_vec(input.to_vec());

        for layer in &self.layers {
            let weights = nalgebra::DMatrix::from_row_slice(
                layer.config.output_size,
                layer.config.input_size,
                &layer.weights,
            );

            let mut output = &weights * &current;

            if layer.config.use_bias {
                let biases = DVector::from_vec(layer.biases.clone());
                output += biases;
            }

            for i in 0..output.len() {
                output[i] = layer.config.activation.apply(output[i]);
            }

            current = output;
        }

        Ok(current.data.as_vec().clone())
    }

    pub fn predict(&self, input: &[f32]) -> Result<usize> {
        let output = self.forward_cpu(input)?;
        output
            .iter()
            .enumerate()
            .max_by(|(_, a), (_, b)| a.partial_cmp(b).unwrap())
            .map(|(i, _)| i)
            .context("Empty output")
    }

    pub fn predict_proba(&self, input: &[f32]) -> Result<Vec<f32>> {
        let mut output = self.forward_cpu(input)?;

        let sum: f32 = output.iter().map(|x| x.exp()).sum();
        for x in &mut output {
            *x = x.exp() / sum;
        }

        Ok(output)
    }

    pub fn train_sgd(
        &mut self,
        inputs: &[Vec<f32>],
        targets: &[Vec<f32>],
        epochs: usize,
        learning_rate: f32,
    ) -> Result<Vec<f32>> {
        anyhow::ensure!(
            inputs.len() == targets.len(),
            "Input and target count must match"
        );

        let mut losses = Vec::with_capacity(epochs);

        for epoch in 0..epochs {
            let mut total_loss = 0.0;

            for (input, target) in inputs.iter().zip(targets.iter()) {
                let (forward_results, layer_outputs) = self.forward_with_intermediates(input);

                let mut delta: DVector<f32> =
                    DVector::from_vec(forward_results.clone()) - DVector::from_vec(target.clone());
                total_loss += delta.norm_squared();

                for (layer_idx, layer) in self.layers.iter_mut().enumerate().rev() {
                    let layer_out = &layer_outputs[layer_idx];

                    let activation_deriv: Vec<f32> = layer_out
                        .iter()
                        .map(|&x| layer.config.activation.derivative(x))
                        .collect();

                    for j in 0..layer.config.output_size {
                        let grad = delta[j] * activation_deriv[j];

                        for k in 0..layer.config.input_size {
                            let prev_output = if layer_idx == 0 {
                                input[k]
                            } else {
                                layer_outputs[layer_idx - 1][k]
                            };

                            layer.weights[j * layer.config.input_size + k] -=
                                learning_rate * grad * prev_output;
                        }

                        if layer.config.use_bias {
                            layer.biases[j] -= learning_rate * grad;
                        }
                    }

                    if layer_idx > 0 {
                        let prev_weights = nalgebra::DMatrix::from_row_slice(
                            layer.config.output_size,
                            layer.config.input_size,
                            &layer.weights,
                        );
                        delta = prev_weights.transpose() * &delta;
                    }
                }
            }

            losses.push(total_loss / inputs.len() as f32);
        }

        Ok(losses)
    }

    fn forward_with_intermediates(&self, input: &[f32]) -> (Vec<f32>, Vec<Vec<f32>>) {
        let mut current = input.to_vec();
        let mut intermediates = Vec::new();

        for layer in &self.layers {
            let weights = nalgebra::DMatrix::from_row_slice(
                layer.config.output_size,
                layer.config.input_size,
                &layer.weights,
            );

            let current_vec = DVector::from_vec(current.clone());
            let mut output = &weights * &current_vec;

            if layer.config.use_bias {
                let biases = DVector::from_vec(layer.biases.clone());
                output += biases;
            }

            for i in 0..output.len() {
                output[i] = layer.config.activation.apply(output[i]);
            }

            intermediates.push(current.clone());
            current = output.data.as_vec().clone();
        }

        (current, intermediates)
    }

    pub fn save(&self, path: &std::path::Path) -> Result<()> {
        let serialized = serde_json::to_string(&self.layers)?;
        std::fs::write(path, serialized)?;
        Ok(())
    }

    pub fn load(path: &std::path::Path, input_size: usize, output_size: usize) -> Result<Self> {
        let data = std::fs::read_to_string(path)?;
        let layers: Vec<Layer> = serde_json::from_str(&data)?;

        Ok(Self {
            layers,
            input_size,
            output_size,
        })
    }
}

impl serde::Serialize for Layer {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("Layer", 3)?;
        state.serialize_field("weights", &self.weights)?;
        state.serialize_field("biases", &self.biases)?;
        state.serialize_field("config", &self.config)?;
        state.end()
    }
}

impl<'de> serde::Deserialize<'de> for Layer {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        #[derive(serde::Deserialize)]
        struct LayerData {
            weights: Vec<f32>,
            biases: Vec<f32>,
            config: LayerConfig,
        }

        let data = LayerData::deserialize(deserializer)?;
        Ok(Self {
            weights: data.weights,
            biases: data.biases,
            config: data.config,
        })
    }
}

impl serde::Serialize for LayerConfig {
    fn serialize<S>(&self, serializer: S) -> Result<S::Ok, S::Error>
    where
        S: serde::Serializer,
    {
        use serde::ser::SerializeStruct;
        let mut state = serializer.serialize_struct("LayerConfig", 5)?;
        state.serialize_field("input_size", &self.input_size)?;
        state.serialize_field("output_size", &self.output_size)?;
        state.serialize_field("activation", &format!("{:?}", self.activation))?;
        state.serialize_field("dropout_rate", &self.dropout_rate)?;
        state.serialize_field("use_bias", &self.use_bias)?;
        state.end()
    }
}

impl<'de> serde::Deserialize<'de> for LayerConfig {
    fn deserialize<D>(deserializer: D) -> Result<Self, D::Error>
    where
        D: serde::Deserializer<'de>,
    {
        use serde::Deserialize;

        #[derive(Deserialize)]
        struct ConfigData {
            input_size: usize,
            output_size: usize,
            activation: String,
            dropout_rate: Option<f32>,
            use_bias: bool,
        }

        let data = ConfigData::deserialize(deserializer)?;

        let activation = match data.activation.as_str() {
            "ReLU" => Activation::ReLU,
            "Sigmoid" => Activation::Sigmoid,
            "Tanh" => Activation::Tanh,
            "Linear" => Activation::Linear,
            "Softmax" => Activation::Softmax,
            "Swish" => Activation::Swish,
            "GELU" => Activation::GELU,
            _ => Activation::ReLU,
        };

        Ok(Self {
            input_size: data.input_size,
            output_size: data.output_size,
            activation,
            dropout_rate: data.dropout_rate,
            use_bias: data.use_bias,
        })
    }
}

pub struct LSTMCell {
    input_size: usize,
    hidden_size: usize,

    weights_ii: Vec<f32>,
    weights_if: Vec<f32>,
    weights_ig: Vec<f32>,
    weights_io: Vec<f32>,

    weights_hi: Vec<f32>,
    weights_hf: Vec<f32>,
    weights_hg: Vec<f32>,
    weights_ho: Vec<f32>,

    bias_i: Vec<f32>,
    bias_f: Vec<f32>,
    bias_g: Vec<f32>,
    bias_o: Vec<f32>,
}

impl LSTMCell {
    pub fn new(input_size: usize, hidden_size: usize) -> Self {
        let total = input_size + hidden_size;

        Self {
            input_size,
            hidden_size,
            weights_ii: NeuralNetwork::xavier_init(input_size * hidden_size, total, hidden_size),
            weights_if: NeuralNetwork::xavier_init(input_size * hidden_size, total, hidden_size),
            weights_ig: NeuralNetwork::xavier_init(input_size * hidden_size, total, hidden_size),
            weights_io: NeuralNetwork::xavier_init(input_size * hidden_size, total, hidden_size),
            weights_hi: NeuralNetwork::xavier_init(hidden_size * hidden_size, total, hidden_size),
            weights_hf: NeuralNetwork::xavier_init(hidden_size * hidden_size, total, hidden_size),
            weights_hg: NeuralNetwork::xavier_init(hidden_size * hidden_size, total, hidden_size),
            weights_ho: NeuralNetwork::xavier_init(hidden_size * hidden_size, total, hidden_size),
            bias_i: vec![0.0; hidden_size],
            bias_f: vec![1.0; hidden_size],
            bias_g: vec![0.0; hidden_size],
            bias_o: vec![0.0; hidden_size],
        }
    }

    pub fn forward(&self, input: &[f32], hidden: &[f32], cell: &[f32]) -> (Vec<f32>, Vec<f32>) {
        let mut new_hidden = vec![0.0; self.hidden_size];
        let mut new_cell = vec![0.0; self.hidden_size];

        for h in 0..self.hidden_size {
            let mut i_gate = self.bias_i[h];
            let mut f_gate = self.bias_f[h];
            let mut g_gate = self.bias_g[h];
            let mut o_gate = self.bias_o[h];

            for (i, input_value) in input.iter().enumerate().take(self.input_size) {
                let idx = i * self.hidden_size + h;
                i_gate += *input_value * self.weights_ii[idx];
                f_gate += *input_value * self.weights_if[idx];
                g_gate += *input_value * self.weights_ig[idx];
                o_gate += *input_value * self.weights_io[idx];
            }

            for (c, hidden_value) in hidden.iter().enumerate().take(self.hidden_size) {
                let idx = c * self.hidden_size + h;
                i_gate += *hidden_value * self.weights_hi[idx];
                f_gate += *hidden_value * self.weights_hf[idx];
                g_gate += *hidden_value * self.weights_hg[idx];
                o_gate += *hidden_value * self.weights_ho[idx];
            }

            i_gate = Activation::Sigmoid.apply(i_gate);
            f_gate = Activation::Sigmoid.apply(f_gate);
            g_gate = Activation::Tanh.apply(g_gate);
            o_gate = Activation::Sigmoid.apply(o_gate);

            new_cell[h] = f_gate * cell[h] + i_gate * g_gate;
            new_hidden[h] = o_gate * Activation::Tanh.apply(new_cell[h]);
        }

        (new_hidden, new_cell)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_neural_network_forward() {
        let mut nn = NeuralNetwork::new(2, 2);
        nn.add_layer(LayerConfig {
            input_size: 2,
            output_size: 3,
            activation: Activation::ReLU,
            dropout_rate: None,
            use_bias: true,
        })
        .add_layer(LayerConfig {
            input_size: 3,
            output_size: 2,
            activation: Activation::Sigmoid,
            dropout_rate: None,
            use_bias: true,
        });

        let input = vec![0.5, 0.3];
        let output = nn.forward_cpu(&input).unwrap();

        assert_eq!(output.len(), 2);
        assert!(output.iter().all(|&x| (0.0..=1.0).contains(&x)));
    }

    #[test]
    fn test_activation_functions() {
        let relu = Activation::ReLU;
        assert_eq!(relu.apply(5.0), 5.0);
        assert_eq!(relu.apply(-3.0), 0.0);

        let sigmoid = Activation::Sigmoid;
        let s = sigmoid.apply(0.0);
        assert!((s - 0.5).abs() < 0.001);

        let tanh = Activation::Tanh;
        assert!((tanh.apply(0.0) - 0.0).abs() < 0.001);
    }

    #[test]
    fn test_lstm_cell() {
        let lstm = LSTMCell::new(4, 8);
        let input = vec![0.1, 0.2, 0.3, 0.4];
        let hidden = vec![0.0; 8];
        let cell = vec![0.0; 8];

        let (new_hidden, new_cell) = lstm.forward(&input, &hidden, &cell);

        assert_eq!(new_hidden.len(), 8);
        assert_eq!(new_cell.len(), 8);
    }

    #[test]
    fn test_predict() {
        let mut nn = NeuralNetwork::new(2, 3);
        nn.add_layer(LayerConfig {
            input_size: 2,
            output_size: 3,
            activation: Activation::ReLU,
            dropout_rate: None,
            use_bias: true,
        });

        let input = vec![1.0, 0.5];
        let prediction = nn.predict(&input).unwrap();

        assert!(prediction < 3);
    }
}
