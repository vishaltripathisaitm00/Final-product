use criterion::{criterion_group, criterion_main, Criterion};
use indrajala_predict::ensemble_forecast;

fn bench_prediction_ensemble(c: &mut Criterion) {
    let data: Vec<f64> = (0..512)
        .map(|i| 60.0 + ((i as f64) / 12.0).sin() * 8.0 + ((i % 7) as f64))
        .collect();

    c.bench_function("ensemble_forecast_512_points", |b| {
        b.iter(|| {
            let _ = ensemble_forecast(&data, 24, 12, 300);
        });
    });
}

criterion_group!(benches, bench_prediction_ensemble);
criterion_main!(benches);
