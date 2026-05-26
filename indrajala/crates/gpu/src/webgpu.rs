#![allow(dead_code)]
#![allow(unused_imports)]
#![allow(unused_variables)]

use anyhow::{Context, Result};
use std::sync::Arc;

pub struct WebGpuDevice {
    #[cfg(feature = "wgpu")]
    device: Arc<wgpu::Device>,
    #[cfg(feature = "wgpu")]
    queue: Arc<wgpu::Queue>,
}

impl WebGpuDevice {
    pub fn new() -> Result<Self> {
        #[cfg(feature = "wgpu")]
        {
            pollster::block_on(Self::new_async())
        }
        #[cfg(not(feature = "wgpu"))]
        {
            Ok(Self {})
        }
    }

    #[cfg(feature = "wgpu")]
    async fn new_async() -> Result<Self> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::all(),
            dx12_shader_compiler: Default::default(),
            flags: wgpu::InstanceFlags::default(),
            gles_minor_version: wgpu::Gles3MinorVersion::default(),
        });

        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: None,
                force_fallback_adapter: false,
            })
            .await
            .context("Failed to find WebGPU adapter")?;

        let (device, queue) = adapter
            .request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("INDRAJĀLA GPU Device"),
                    required_features: wgpu::Features::empty(),
                    required_limits: wgpu::Limits::default(),
                    memory_hints: wgpu::MemoryHints::Performance,
                },
                None,
            )
            .await
            .context("Failed to create WebGPU device")?;

        Ok(Self {
            device: Arc::new(device),
            queue: Arc::new(queue),
        })
    }

    pub fn is_available() -> bool {
        #[cfg(feature = "wgpu")]
        {
            pollster::block_on(Self::check_availability())
        }
        #[cfg(not(feature = "wgpu"))]
        {
            false
        }
    }

    #[cfg(feature = "wgpu")]
    async fn check_availability() -> bool {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor {
            backends: wgpu::Backends::all(),
            dx12_shader_compiler: Default::default(),
            flags: wgpu::InstanceFlags::default(),
            gles_minor_version: wgpu::Gles3MinorVersion::default(),
        });

        instance
            .request_adapter(&wgpu::RequestAdapterOptions::default())
            .await
            .is_ok()
    }
}

impl crate::ComputeDevice for WebGpuDevice {
    fn allocate_buffer(&self, size: usize) -> Result<crate::Buffer> {
        #[cfg(feature = "wgpu")]
        {
            let buffer = self.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("Compute Buffer"),
                size: (size * std::mem::size_of::<f32>()) as u64,
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            });

            Ok(crate::Buffer {
                handle: Arc::into_raw(Arc::new(buffer)) as usize,
                size,
                cpu_data: None,
            })
        }
        #[cfg(not(feature = "wgpu"))]
        {
            Ok(crate::Buffer {
                handle: 0,
                size,
                cpu_data: None,
            })
        }
    }

    fn copy_to_device(&self, buffer: &crate::Buffer, data: &[f32]) -> Result<()> {
        #[cfg(feature = "wgpu")]
        {
            let buffer_arc = unsafe { Arc::from_raw(buffer.handle as *const wgpu::Buffer) };

            let data_u8: &[u8] = bytemuck::cast_slice(data);
            self.queue.write_buffer(&buffer_arc, 0, data_u8);

            std::mem::forget(buffer_arc);
        }

        Ok(())
    }

    fn copy_from_device(&self, buffer: &crate::Buffer, data: &mut [f32]) -> Result<()> {
        #[cfg(feature = "wgpu")]
        {
            use wgpu::util::DeviceExt;

            let storage_buffer = unsafe { Arc::from_raw(buffer.handle as *const wgpu::Buffer) };

            let staging_buffer =
                self.device
                    .create_buffer_init(&wgpu::util::BufferInitDescriptor {
                        label: Some("Staging Buffer"),
                        contents: bytemuck::cast_slice(data),
                        usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
                    });

            let mut encoder = self
                .device
                .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                    label: Some("Copy Encoder"),
                });

            encoder.copy_buffer_to_buffer(
                &storage_buffer,
                0,
                &staging_buffer,
                0,
                (buffer.size * std::mem::size_of::<f32>()) as u64,
            );

            self.queue.submit(std::iter::once(encoder.finish()));

            let buffer_slice = staging_buffer.slice(..);
            let (tx, rx) = std::sync::mpsc::channel();

            buffer_slice.map_async(wgpu::MapMode::Read, move |result| {
                tx.send(result).unwrap();
            });

            self.device.poll(wgpu::Maintain::Wait);

            rx.recv().unwrap().context("Buffer mapping failed")?;

            let data_mapped = buffer_slice.get_mapped_range();
            let data_f32: &[f32] = bytemuck::cast_slice(&data_mapped);
            data.copy_from_slice(data_f32);

            std::mem::forget(storage_buffer);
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
        #[cfg(feature = "wgpu")]
        {
            let shader = self
                .device
                .create_shader_module(wgpu::ShaderModuleDescriptor {
                    label: Some("MatMul Shader"),
                    source: wgpu::ShaderSource::Wgsl(MATMUL_SHADER.into()),
                });

            let bind_group_layout =
                self.device
                    .create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
                        label: Some("MatMul Bind Group Layout"),
                        entries: &[
                            wgpu::BindGroupLayoutEntry {
                                binding: 0,
                                visibility: wgpu::ShaderStages::COMPUTE,
                                ty: wgpu::BindingType::Buffer {
                                    ty: wgpu::BufferBindingType::Storage { read_only: true },
                                    has_dynamic_offset: false,
                                    min_binding_size: None,
                                },
                                count: None,
                            },
                            wgpu::BindGroupLayoutEntry {
                                binding: 1,
                                visibility: wgpu::ShaderStages::COMPUTE,
                                ty: wgpu::BindingType::Buffer {
                                    ty: wgpu::BufferBindingType::Storage { read_only: true },
                                    has_dynamic_offset: false,
                                    min_binding_size: None,
                                },
                                count: None,
                            },
                            wgpu::BindGroupLayoutEntry {
                                binding: 2,
                                visibility: wgpu::ShaderStages::COMPUTE,
                                ty: wgpu::BindingType::Buffer {
                                    ty: wgpu::BufferBindingType::Storage { read_only: false },
                                    has_dynamic_offset: false,
                                    min_binding_size: None,
                                },
                                count: None,
                            },
                        ],
                    });

            let pipeline_layout =
                self.device
                    .create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
                        label: Some("MatMul Pipeline Layout"),
                        bind_group_layouts: &[&bind_group_layout],
                        push_constant_ranges: &[],
                    });

            let compute_pipeline =
                self.device
                    .create_compute_pipeline(&wgpu::ComputePipelineDescriptor {
                        label: Some("MatMul Pipeline"),
                        layout: Some(&pipeline_layout),
                        module: &shader,
                        entry_point: Some("matmul_main"),
                        compilation_options: wgpu::PipelineCompilationOptions::default(),
                    });

            let buffer_a = unsafe { Arc::from_raw(a.handle as *const wgpu::Buffer) };
            let buffer_b = unsafe { Arc::from_raw(b.handle as *const wgpu::Buffer) };
            let buffer_c = unsafe { Arc::from_raw(c.handle as *const wgpu::Buffer) };

            let bind_group = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: Some("MatMul Bind Group"),
                layout: &bind_group_layout,
                entries: &[
                    wgpu::BindGroupEntry {
                        binding: 0,
                        resource: buffer_a.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 1,
                        resource: buffer_b.as_entire_binding(),
                    },
                    wgpu::BindGroupEntry {
                        binding: 2,
                        resource: buffer_c.as_entire_binding(),
                    },
                ],
            });

            let mut encoder = self
                .device
                .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                    label: Some("Compute Encoder"),
                });

            {
                let mut compute_pass = encoder.begin_compute_pass(&wgpu::ComputePassDescriptor {
                    label: Some("MatMul Compute Pass"),
                    timestamp_writes: None,
                });

                compute_pass.set_pipeline(&compute_pipeline);
                compute_pass.set_bind_group(0, &bind_group, &[]);
                compute_pass.dispatch_workgroups(m as u32, n as u32, 1);
            }

            self.queue.submit(std::iter::once(encoder.finish()));

            std::mem::forget(buffer_a);
            std::mem::forget(buffer_b);
            std::mem::forget(buffer_c);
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

const MATMUL_SHADER: &str = r#"
@group(0) @binding(0)
var<storage, read> matrix_a: array<f32>;

@group(0) @binding(1)
var<storage, read> matrix_b: array<f32>;

@group(0) @binding(2)
var<storage, read_write> matrix_c: array<f32>;

@compute @workgroup_size(16, 16)
fn matmul_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let M = 256u;
    let N = 256u;
    let K = 256u;
    
    let row = global_id.x;
    let col = global_id.y;
    
    if (row >= M || col >= N) {
        return;
    }
    
    var sum: f32 = 0.0;
    for (var k: u32 = 0u; k < K; k = k + 1u) {
        let a_idx = row * K + k;
        let b_idx = k * N + col;
        sum = sum + matrix_a[a_idx] * matrix_b[b_idx];
    }
    
    let c_idx = row * N + col;
    matrix_c[c_idx] = sum;
}
"#;

const RELU_SHADER: &str = r#"
@group(0) @binding(0)
var<storage, read> input: array<f32>;

@group(0) @binding(1)
var<storage, read_write> output: array<f32>;

@compute @workgroup_size(256)
fn relu_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let idx = global_id.x;
    if (idx >= arrayLength(&input)) {
        return;
    }
    output[idx] = max(0.0, input[idx]);
}
"#;

const SIGMOID_SHADER: &str = r#"
@group(0) @binding(0)
var<storage, read> input: array<f32>;

@group(0) @binding(1)
var<storage, read_write> output: array<f32>;

@compute @workgroup_size(256)
fn sigmoid_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let idx = global_id.x;
    if (idx >= arrayLength(&input)) {
        return;
    }
    let x = input[idx];
    output[idx] = 1.0 / (1.0 + exp(-x));
}
"#;

const TANH_SHADER: &str = r#"
@group(0) @binding(0)
var<storage, read> input: array<f32>;

@group(0) @binding(1)
var<storage, read_write> output: array<f32>;

@compute @workgroup_size(256)
fn tanh_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let idx = global_id.x;
    if (idx >= arrayLength(&input)) {
        return;
    }
    output[idx] = tanh(input[idx]);
}
"#;

const SOFTMAX_SHADER: &str = r#"
@group(0) @binding(0)
var<storage, read> input: array<f32>;

@group(0) @binding(1)
var<storage, read_write> output: array<f32>;

@compute @workgroup_size(256)
fn softmax_main(@builtin(global_invocation_id) global_id: vec3<u32>) {
    let idx = global_id.x;
    let num_classes = 10u;
    
    if (idx >= arrayLength(&input) / num_classes) {
        return;
    }
    
    var max_val: f32 = input[idx * num_classes];
    for (var i: u32 = 1u; i < num_classes; i = i + 1u) {
        max_val = max(max_val, input[idx * num_classes + i]);
    }
    
    var sum: f32 = 0.0;
    for (var i: u32 = 0u; i < num_classes; i = i + 1u) {
        let exp_val = exp(input[idx * num_classes + i] - max_val);
        output[idx * num_classes + i] = exp_val;
        sum = sum + exp_val;
    }
    
    for (var i: u32 = 0u; i < num_classes; i = i + 1u) {
        output[idx * num_classes + i] = output[idx * num_classes + i] / sum;
    }
}
"#;

pub struct WebGpuBuffer {
    #[cfg(feature = "wgpu")]
    buffer: wgpu::Buffer,
    size: usize,
}

impl WebGpuBuffer {
    pub fn new(device: &WebGpuDevice, size: usize) -> Result<Self> {
        #[cfg(feature = "wgpu")]
        {
            let buffer = device.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("WebGPU Buffer"),
                size: (size * std::mem::size_of::<f32>()) as u64,
                usage: wgpu::BufferUsages::STORAGE
                    | wgpu::BufferUsages::COPY_DST
                    | wgpu::BufferUsages::COPY_SRC,
                mapped_at_creation: false,
            });

            Ok(Self { buffer, size })
        }
        #[cfg(not(feature = "wgpu"))]
        {
            Ok(Self { size })
        }
    }
}

pub async fn browser_webgpu_check() -> bool {
    #[cfg(all(feature = "webgpu", target_arch = "wasm32"))]
    {
        let window = web_sys::window().unwrap();
        let navigator = window.navigator();
        let gpu = navigator.gpu();

        js_sys::Reflect::has(&navigator, &"gpu".into()).unwrap_or(false)
    }
    #[cfg(not(all(feature = "webgpu", target_arch = "wasm32")))]
    {
        WebGpuDevice::is_available()
    }
}
