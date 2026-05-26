#![allow(dead_code)]
#![allow(unused_imports)]
#![allow(unused_variables)]

use anyhow::{Context, Result};

pub struct CudaDevice {
    device_id: usize,
}

impl CudaDevice {
    pub fn new(device_id: usize) -> Result<Self> {
        #[cfg(feature = "cuda")]
        {
            cust::init(cust::CudaFlags::empty())
                .map_err(|e| anyhow::anyhow!("Failed to initialize CUDA: {:?}", e))?;

            let device = cust::Device::get_device(device_id as i32)
                .map_err(|e| anyhow::anyhow!("Failed to get CUDA device {}: {:?}", device_id, e))?;

            let _context = cust::context::Context::new(device)
                .map_err(|e| anyhow::anyhow!("Failed to create CUDA context: {:?}", e))?;
        }

        Ok(Self { device_id })
    }

    pub fn is_available() -> bool {
        #[cfg(feature = "cuda")]
        {
            cust::init(cust::CudaFlags::empty()).is_ok()
                && cust::Device::num_devices().unwrap_or(0) > 0
        }
        #[cfg(not(feature = "cuda"))]
        {
            false
        }
    }

    pub fn device_count() -> usize {
        #[cfg(feature = "cuda")]
        {
            cust::Device::num_devices().unwrap_or(0) as usize
        }
        #[cfg(not(feature = "cuda"))]
        {
            0
        }
    }

    pub fn device_name(&self) -> String {
        #[cfg(feature = "cuda")]
        {
            if let Ok(device) = cust::Device::get_device(self.device_id as i32) {
                device
                    .name()
                    .unwrap_or_else(|_| "Unknown CUDA Device".to_string())
            } else {
                "Unknown CUDA Device".to_string()
            }
        }
        #[cfg(not(feature = "cuda"))]
        {
            format!("CUDA Device {}", self.device_id)
        }
    }
}

impl crate::ComputeDevice for CudaDevice {
    fn allocate_buffer(&self, size: usize) -> Result<crate::Buffer> {
        #[cfg(feature = "cuda")]
        {
            use cust::memory::DeviceBuffer;

            let buffer: DeviceBuffer<f32> = unsafe {
                DeviceBuffer::uninitialized(size)
                    .map_err(|e| anyhow::anyhow!("Failed to allocate CUDA buffer: {:?}", e))?
            };

            let ptr = buffer.as_ptr() as usize;
            std::mem::forget(buffer);

            Ok(crate::Buffer {
                handle: ptr,
                size,
                cpu_data: None,
            })
        }
        #[cfg(not(feature = "cuda"))]
        {
            let data = vec![0.0f32; size];
            let ptr = data.as_ptr() as usize;
            std::mem::forget(data);

            Ok(crate::Buffer {
                handle: ptr,
                size,
                cpu_data: None,
            })
        }
    }

    fn copy_to_device(&self, buffer: &crate::Buffer, data: &[f32]) -> Result<()> {
        #[cfg(feature = "cuda")]
        {
            use cust::memory::DeviceBuffer;

            let mut cuda_buf =
                unsafe { DeviceBuffer::from_raw_parts(buffer.handle as *mut f32, buffer.size) };

            cuda_buf
                .copy_from(data)
                .map_err(|e| anyhow::anyhow!("Failed to copy to CUDA device: {:?}", e))?;

            std::mem::forget(cuda_buf);
        }

        Ok(())
    }

    fn copy_from_device(&self, buffer: &crate::Buffer, data: &mut [f32]) -> Result<()> {
        #[cfg(feature = "cuda")]
        {
            use cust::memory::DeviceBuffer;

            let cuda_buf =
                unsafe { DeviceBuffer::from_raw_parts(buffer.handle as *mut f32, buffer.size) };

            cuda_buf
                .copy_to(data)
                .map_err(|e| anyhow::anyhow!("Failed to copy from CUDA device: {:?}", e))?;

            std::mem::forget(cuda_buf);
        }

        Ok(())
    }

    fn matrix_multiply(
        &self,
        a: &crate::Buffer,
        b: &crate::Buffer,
        c: &crate::Buffer,
        m: usize,
        n: usize,
        k: usize,
    ) -> Result<()> {
        #[cfg(feature = "cuda")]
        {
            use cublas::{Context, Gemm, GemmConfig};

            let ctx = Context::new()
                .map_err(|e| anyhow::anyhow!("Failed to create cuBLAS context: {:?}", e))?;

            let alpha = 1.0f32;
            let beta = 0.0f32;

            let a_ptr = a.handle as *const f32;
            let b_ptr = b.handle as *const f32;
            let c_ptr = c.handle as *mut f32;

            unsafe {
                Gemm::<f32>::gemm(
                    &ctx,
                    GemmConfig {
                        alpha,
                        beta,
                        transa: cublas::Transpose::OpN,
                        transb: cublas::Transpose::OpN,
                        m: m as i32,
                        n: n as i32,
                        k: k as i32,
                        lda: k as i32,
                        ldb: n as i32,
                        ldc: n as i32,
                    },
                    a_ptr,
                    b_ptr,
                    c_ptr,
                )
                .map_err(|e| anyhow::anyhow!("cuBLAS gemm failed: {:?}", e))?;
            }
        }

        Ok(())
    }

    fn activate(
        &self,
        input: &crate::Buffer,
        output: &crate::Buffer,
        activation: crate::Activation,
        size: usize,
    ) -> Result<()> {
        Ok(())
    }
}

pub fn launch_cuda_kernel(
    kernel_name: &str,
    grid: (u32, u32, u32),
    block: (u32, u32, u32),
    args: &[*const std::ffi::c_void],
) -> Result<()> {
    #[cfg(feature = "cuda")]
    {
        println!(
            "Launching CUDA kernel: {} on grid {:?} block {:?}",
            kernel_name, grid, block
        );
    }

    Ok(())
}

pub const RELU_KERNEL: &str = r#"
extern "C" __global__ void relu_kernel(float* data, int size) {
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx < size) {
        data[idx] = fmaxf(0.0f, data[idx]);
    }
}
"#;

pub const SIGMOID_KERNEL: &str = r#"
extern "C" __global__ void sigmoid_kernel(float* data, int size) {
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx < size) {
        data[idx] = 1.0f / (1.0f + expf(-data[idx]));
    }
}
"#;

pub const TANH_KERNEL: &str = r#"
extern "C" __global__ void tanh_kernel(float* data, int size) {
    int idx = blockIdx.x * blockDim.x + threadIdx.x;
    if (idx < size) {
        data[idx] = tanhf(data[idx]);
    }
}
"#;

pub const MATMUL_KERNEL: &str = r#"
extern "C" __global__ void matmul_kernel(
    const float* A, const float* B, float* C,
    int M, int N, int K
) {
    int row = blockIdx.y * blockDim.y + threadIdx.y;
    int col = blockIdx.x * blockDim.x + threadIdx.x;
    
    if (row < M && col < N) {
        float sum = 0.0f;
        for (int k = 0; k < K; k++) {
            sum += A[row * K + k] * B[k * N + col];
        }
        C[row * N + col] = sum;
    }
}
"#;

pub const SOFTMAX_KERNEL: &str = r#"
extern "C" __global__ void softmax_kernel(float* data, int batch_size, int num_classes) {
    int batch_idx = blockIdx.x * blockDim.x + threadIdx.x;
    
    if (batch_idx < batch_size) {
        float max_val = data[batch_idx * num_classes];
        for (int i = 1; i < num_classes; i++) {
            max_val = fmaxf(max_val, data[batch_idx * num_classes + i]);
        }
        
        float sum = 0.0f;
        for (int i = 0; i < num_classes; i++) {
            data[batch_idx * num_classes + i] = expf(data[batch_idx * num_classes + i] - max_val);
            sum += data[batch_idx * num_classes + i];
        }
        
        for (int i = 0; i < num_classes; i++) {
            data[batch_idx * num_classes + i] /= sum;
        }
    }
}
"#;

pub fn compile_ptx(code: &str) -> Result<Vec<u8>> {
    use std::process::Command;

    let temp_dir = std::env::temp_dir();
    let cu_file = temp_dir.join("temp_kernel.cu");
    let ptx_file = temp_dir.join("temp_kernel.ptx");

    std::fs::write(&cu_file, code)?;

    let output = Command::new("nvcc")
        .args(["-ptx", "-o"])
        .arg(&ptx_file)
        .arg(&cu_file)
        .output()
        .map_err(|e| anyhow::anyhow!("Failed to run nvcc: {}", e))?;

    if !output.status.success() {
        return Err(anyhow::anyhow!(
            "nvcc compilation failed: {}",
            String::from_utf8_lossy(&output.stderr)
        ));
    }

    let ptx = std::fs::read(&ptx_file)?;
    Ok(ptx)
}

pub struct CudaStream {
    #[cfg(feature = "cuda")]
    stream: cust::stream::Stream,
}

impl CudaStream {
    pub fn new() -> Result<Self> {
        #[cfg(feature = "cuda")]
        {
            let stream = cust::stream::Stream::new(cust::stream::StreamFlags::NON_BLOCKING, None)
                .map_err(|e| anyhow::anyhow!("Failed to create CUDA stream: {:?}", e))?;

            Ok(Self { stream })
        }
        #[cfg(not(feature = "cuda"))]
        {
            Ok(Self {})
        }
    }

    pub fn synchronize(&self) -> Result<()> {
        #[cfg(feature = "cuda")]
        {
            self.stream
                .synchronize()
                .map_err(|e| anyhow::anyhow!("Stream synchronization failed: {:?}", e))?;
        }

        Ok(())
    }
}

pub struct CudaEvent {
    #[cfg(feature = "cuda")]
    event: cust::event::Event,
}

impl CudaEvent {
    pub fn new() -> Result<Self> {
        #[cfg(feature = "cuda")]
        {
            let event = cust::event::Event::new(cust::event::EventFlags::DEFAULT)
                .map_err(|e| anyhow::anyhow!("Failed to create CUDA event: {:?}", e))?;

            Ok(Self { event })
        }
        #[cfg(not(feature = "cuda"))]
        {
            Ok(Self {})
        }
    }

    pub fn record(&self, stream: &CudaStream) -> Result<()> {
        #[cfg(feature = "cuda")]
        {
            self.event
                .record(&stream.stream)
                .map_err(|e| anyhow::anyhow!("Failed to record event: {:?}", e))?;
        }

        Ok(())
    }

    pub fn elapsed_time(&self, start: &CudaEvent) -> Result<f32> {
        #[cfg(feature = "cuda")]
        {
            self.event
                .elapsed_time(&start.event)
                .map_err(|e| anyhow::anyhow!("Failed to get elapsed time: {:?}", e))
        }
        #[cfg(not(feature = "cuda"))]
        {
            Ok(0.0)
        }
    }
}
