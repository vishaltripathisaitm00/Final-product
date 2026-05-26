use criterion::{criterion_group, criterion_main, BenchmarkId, Criterion};
use simd_json::prelude::ValueObjectAccess;
use std::collections::HashMap;
use std::hint::black_box;

fn generate_test_data(size: usize) -> String {
    let mut map = HashMap::<String, serde_json::Value>::new();
    for i in 0..size {
        map.insert(
            format!("key_{}", i),
            serde_json::json!({
                "id": i,
                "name": format!("item_{}", i),
                "value": i as f64 * 1.5,
                "active": i % 2 == 0,
                "nested": {
                    "a": i,
                    "b": format!("data_{}", i),
                    "c": [i, i+1, i+2]
                }
            }),
        );
    }
    serde_json::to_string(&map).unwrap()
}

fn simd_padded_buffer(input: &str) -> Vec<u8> {
    let mut buffer = input.as_bytes().to_vec();
    buffer.extend_from_slice(&[0u8; 64]);
    buffer
}

fn json_parsing_benchmark(c: &mut Criterion) {
    let sizes = vec![100, 1000, 10000];
    let mut group = c.benchmark_group("json_parse");

    for size in &sizes {
        let json_str = generate_test_data(*size);
        let json_bytes = simd_padded_buffer(&json_str);

        group.bench_with_input(BenchmarkId::new("serde_json", size), size, |b, _| {
            b.iter(|| {
                let _: serde_json::Value = serde_json::from_str(black_box(&json_str)).unwrap();
            });
        });

        group.bench_with_input(BenchmarkId::new("simd_json", size), size, |b, _| {
            b.iter(|| {
                let mut buffer = black_box(json_bytes.clone());
                let _ = simd_json::to_owned_value(&mut buffer).unwrap();
            });
        });
    }

    group.finish();
}

fn adapter_response_benchmark(c: &mut Criterion) {
    let response_json = r#"{
        "status": "success",
        "data": {
            "pods": [
                {"name": "app-1", "ready": true, "restarts": 0},
                {"name": "app-2", "ready": false, "restarts": 3}
            ],
            "metrics": {"cpu": 45.2, "memory": 78.9}
        },
        "timestamp": "2026-05-03T18:30:00Z"
    }"#;

    let mut buffer = response_json.as_bytes().to_vec();
    buffer.extend_from_slice(&[0u8; 64]);

    let mut group = c.benchmark_group("adapter_parse");

    group.bench_function("serde_json_parse", |b| {
        b.iter(|| {
            let _: serde_json::Value = serde_json::from_str(black_box(response_json)).unwrap();
        });
    });

    group.bench_function("simd_json_parse", |b| {
        b.iter(|| {
            let mut buf = buffer.clone();
            let _ = simd_json::to_owned_value(black_box(&mut buf)).unwrap();
        });
    });

    group.finish();
}

fn batch_processing_benchmark(c: &mut Criterion) {
    let batch: Vec<String> = (0..100)
        .map(|i| {
            format!(
                r#"{{"id":{},"data":"{}","timestamp":{}}}"#,
                i,
                "x".repeat(100),
                i * 1000
            )
        })
        .collect();

    let mut group = c.benchmark_group("batch_parse");

    group.bench_function("serde_json_batch", |b| {
        b.iter(|| {
            for item in &batch {
                let _: serde_json::Value = serde_json::from_str(black_box(item)).unwrap();
            }
        });
    });

    group.bench_function("simd_json_batch", |b| {
        b.iter(|| {
            for item in &batch {
                let mut buf = simd_padded_buffer(item);
                let _ = simd_json::to_owned_value(black_box(&mut buf)).unwrap();
            }
        });
    });

    group.finish();
}

fn nested_access_benchmark(c: &mut Criterion) {
    let nested = generate_test_data(1000);
    let nested_bytes = simd_padded_buffer(&nested);

    let mut group = c.benchmark_group("nested_access");

    group.bench_function("serde_json_nested", |b| {
        b.iter(|| {
            let val: serde_json::Value = serde_json::from_str(black_box(&nested)).unwrap();
            let _ = val
                .get("key_500")
                .and_then(|v| v.get("nested"))
                .and_then(|v| v.get("b"));
        });
    });

    group.bench_function("simd_json_nested", |b| {
        b.iter(|| {
            let mut buf = nested_bytes.clone();
            let val = simd_json::to_owned_value(&mut buf).unwrap();
            let _ = val
                .get("key_500")
                .and_then(|v| v.get("nested"))
                .and_then(|v| v.get("b"));
        });
    });

    group.finish();
}

criterion_group!(
    benches,
    json_parsing_benchmark,
    adapter_response_benchmark,
    batch_processing_benchmark,
    nested_access_benchmark
);
criterion_main!(benches);
