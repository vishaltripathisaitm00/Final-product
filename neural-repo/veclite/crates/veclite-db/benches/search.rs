use criterion::{black_box, criterion_group, criterion_main, Criterion};
use std::fs;
use veclite_db::{Metric, VecLite};

fn bench_search(c: &mut Criterion) {
    let db_path = "bench.vec";
    let _ = fs::remove_file(db_path);

    let mut db = VecLite::open_with_metric(db_path, Metric::Cosine).unwrap();

    // Insert 10,000 vectors
    let mut records = Vec::new();
    for i in 0..10_000 {
        records.push((
            Box::leak(format!("id_{}", i).into_boxed_str()) as &str,
            vec![1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0],
            None,
        ));
    }
    db.insert_batch(records).unwrap();

    let query = vec![1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0];

    c.bench_function("search_10k", |b| {
        b.iter(|| {
            let res = db.search(black_box(&query), black_box(10)).unwrap();
            black_box(res);
        })
    });

    let _ = fs::remove_file(db_path);
}

criterion_group!(benches, bench_search);
criterion_main!(benches);
