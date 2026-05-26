#![allow(dead_code)]
#![allow(unused_imports)]
#![allow(unused_variables)]

use anyhow::{Context, Result};
use std::sync::{Arc, Mutex};

pub mod cuda;
pub mod matrix;
pub mod neural;
pub mod webgpu;

pub use matrix::{Matrix, MatrixOps, SparseMatrix};
pub use neural::{Activation, LayerConfig, NeuralNetwork};

#[derive(Debug, Clone)]
pub enum Backend {
    Cpu,
    Cuda(usize),
    Hip(usize),
    WebGpu,
}

pub struct GpuEngine {
    backend: Backend,
    device: Arc<dyn ComputeDevice>,
}

pub trait ComputeDevice: Send + Sync {
    fn allocate_buffer(&self, size: usize) -> Result<Buffer>;
    fn copy_to_device(&self, buffer: &Buffer, data: &[f32]) -> Result<()>;
    fn copy_from_device(&self, buffer: &Buffer, data: &mut [f32]) -> Result<()>;
    fn matrix_multiply(
        &self,
        a: &Buffer,
        b: &Buffer,
        c: &Buffer,
        m: usize,
        n: usize,
        k: usize,
    ) -> Result<()>;
    fn activate(
        &self,
        input: &Buffer,
        output: &Buffer,
        activation: Activation,
        size: usize,
    ) -> Result<()>;
}

pub struct Buffer {
    handle: usize,
    size: usize,
    cpu_data: Option<Arc<Mutex<Vec<f32>>>>,
}

impl GpuEngine {
    pub fn new(backend: Backend) -> Result<Self> {
        let device: Arc<dyn ComputeDevice> = match backend {
            Backend::Cpu => Arc::new(CpuDevice::new()),
            Backend::Cuda(device_id) => Arc::new(cuda::CudaDevice::new(device_id)?),
            Backend::Hip(device_id) => Arc::new(cuda::CudaDevice::new(device_id)?),
            Backend::WebGpu => Arc::new(webgpu::WebGpuDevice::new()?),
        };

        Ok(Self { backend, device })
    }

    pub fn backend(&self) -> &Backend {
        &self.backend
    }

    pub fn matmul(&self, a: &Matrix, b: &Matrix) -> Result<Matrix> {
        let m = a.rows();
        let k = a.cols();
        let n = b.cols();

        anyhow::ensure!(k == b.rows(), "Matrix dimensions mismatch");

        let buf_a = self.device.allocate_buffer(m * k)?;
        let buf_b = self.device.allocate_buffer(k * n)?;
        let buf_c = self.device.allocate_buffer(m * n)?;

        self.device.copy_to_device(&buf_a, a.data())?;
        self.device.copy_to_device(&buf_b, b.data())?;
        self.device
            .matrix_multiply(&buf_a, &buf_b, &buf_c, m, n, k)?;

        let mut result = vec![0.0; m * n];
        self.device.copy_from_device(&buf_c, &mut result)?;

        Ok(Matrix::from_vec(result, m, n))
    }

    pub fn inference(&self, network: &NeuralNetwork, input: &[f32]) -> Result<Vec<f32>> {
        network.forward(self.device.clone(), input)
    }
}

struct CpuDevice;

impl CpuDevice {
    fn new() -> Self {
        Self
    }
}

impl ComputeDevice for CpuDevice {
    fn allocate_buffer(&self, size: usize) -> Result<Buffer> {
        Ok(Buffer {
            handle: 0,
            size,
            cpu_data: Some(Arc::new(Mutex::new(vec![0.0; size]))),
        })
    }

    fn copy_to_device(&self, buffer: &Buffer, data: &[f32]) -> Result<()> {
        anyhow::ensure!(
            data.len() <= buffer.size,
            "input data length {} exceeds buffer length {}",
            data.len(),
            buffer.size
        );
        let cpu_data = buffer
            .cpu_data
            .as_ref()
            .context("CPU buffer storage is unavailable")?;
        let mut storage = cpu_data
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU buffer storage lock poisoned"))?;
        storage[..data.len()].copy_from_slice(data);
        Ok(())
    }

    fn copy_from_device(&self, buffer: &Buffer, data: &mut [f32]) -> Result<()> {
        anyhow::ensure!(
            data.len() <= buffer.size,
            "output data length {} exceeds buffer length {}",
            data.len(),
            buffer.size
        );
        let cpu_data = buffer
            .cpu_data
            .as_ref()
            .context("CPU buffer storage is unavailable")?;
        let storage = cpu_data
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU buffer storage lock poisoned"))?;
        data.copy_from_slice(&storage[..data.len()]);
        Ok(())
    }

    fn matrix_multiply(
        &self,
        a: &Buffer,
        b: &Buffer,
        c: &Buffer,
        m: usize,
        n: usize,
        k: usize,
    ) -> Result<()> {
        anyhow::ensure!(a.size >= m * k, "matrix A buffer is too small");
        anyhow::ensure!(b.size >= k * n, "matrix B buffer is too small");
        anyhow::ensure!(c.size >= m * n, "matrix C buffer is too small");

        let a_storage = a
            .cpu_data
            .as_ref()
            .context("CPU matrix A storage is unavailable")?
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU matrix A storage lock poisoned"))?
            .clone();
        let b_storage = b
            .cpu_data
            .as_ref()
            .context("CPU matrix B storage is unavailable")?
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU matrix B storage lock poisoned"))?
            .clone();
        let mut c_storage = c
            .cpu_data
            .as_ref()
            .context("CPU matrix C storage is unavailable")?
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU matrix C storage lock poisoned"))?;

        for row in 0..m {
            for col in 0..n {
                let mut sum = 0.0;
                for inner in 0..k {
                    sum += a_storage[row * k + inner] * b_storage[inner * n + col];
                }
                c_storage[row * n + col] = sum;
            }
        }

        Ok(())
    }

    fn activate(
        &self,
        input: &Buffer,
        output: &Buffer,
        activation: Activation,
        size: usize,
    ) -> Result<()> {
        anyhow::ensure!(input.size >= size, "activation input buffer is too small");
        anyhow::ensure!(output.size >= size, "activation output buffer is too small");

        let input_storage = input
            .cpu_data
            .as_ref()
            .context("CPU activation input storage is unavailable")?
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU activation input storage lock poisoned"))?
            .clone();
        let mut output_storage = output
            .cpu_data
            .as_ref()
            .context("CPU activation output storage is unavailable")?
            .lock()
            .map_err(|_| anyhow::anyhow!("CPU activation output storage lock poisoned"))?;

        for i in 0..size {
            output_storage[i] = activation.apply(input_storage[i]);
        }

        Ok(())
    }
}

#[derive(Debug)]
pub enum GpuError {
    NoDeviceAvailable,
    OutOfMemory,
    KernelLaunchFailed,
    InvalidDimensions,
}

impl std::fmt::Display for GpuError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            GpuError::NoDeviceAvailable => write!(f, "No GPU device available"),
            GpuError::OutOfMemory => write!(f, "GPU out of memory"),
            GpuError::KernelLaunchFailed => write!(f, "GPU kernel launch failed"),
            GpuError::InvalidDimensions => write!(f, "Invalid matrix dimensions"),
        }
    }
}

impl std::error::Error for GpuError {}

pub fn detect_best_backend() -> Backend {
    if webgpu::WebGpuDevice::is_available() {
        return Backend::WebGpu;
    }

    if cuda::CudaDevice::is_available() {
        return Backend::Cuda(0);
    }

    Backend::Cpu
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cpu_matmul() {
        let engine = GpuEngine::new(Backend::Cpu).unwrap();

        let a = Matrix::from_vec(vec![1.0, 2.0, 3.0, 4.0], 2, 2);
        let b = Matrix::from_vec(vec![5.0, 6.0, 7.0, 8.0], 2, 2);

        let c = engine.matmul(&a, &b).unwrap();

        assert_eq!(c.get(0, 0), 19.0);
        assert_eq!(c.get(0, 1), 22.0);
        assert_eq!(c.get(1, 0), 43.0);
        assert_eq!(c.get(1, 1), 50.0);
    }
}
