use criterion::{criterion_group, criterion_main, Criterion};
use indrajala_narada::{NaradaEngine, NaradaQuery};
use indrajala_storage::IndrajalaStorage;
use std::sync::Arc;
use tempfile::tempdir;

fn bench_narada_answer(c: &mut Criterion) {
    let temp = tempdir().expect("tempdir for narada benchmark");
    let lmdb_path = temp.path().join("lmdb");
    let sqlite_path = temp.path().join("narada.db");
    let storage = IndrajalaStorage::open(&lmdb_path, &sqlite_path, 64)
        .expect("benchmark storage should open");
    let engine = Arc::new(NaradaEngine::new(storage));
    let runtime = tokio::runtime::Runtime::new().expect("tokio runtime for narada benchmark");

    c.bench_function("narada_answer_infrastructure_query", |b| {
        b.iter(|| {
            let query = NaradaQuery {
                id: uuid::Uuid::new_v4(),
                question: "why is my kubernetes node not ready".to_string(),
                context: None,
                asked_at: chrono::Utc::now(),
            };
            let _ = runtime.block_on(engine.answer(query));
        });
    });
}

criterion_group!(benches, bench_narada_answer);
criterion_main!(benches);
