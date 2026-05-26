use criterion::{criterion_group, criterion_main, Criterion};
use indrajala_core::{IndrajalaConfig, IndrajalaEventLoop, IndrajalaMessage, TaskCommand};

fn bench_event_loop_channels(c: &mut Criterion) {
    let config = IndrajalaConfig::default();
    let (event_loop, _) = IndrajalaEventLoop::new(config);
    let (event_bus, task_tx) = event_loop.state_handle();

    c.bench_function("event_loop_channel_dispatch", |b| {
        b.iter(|| {
            let _ = event_bus.send(IndrajalaMessage::SystemHealthChanged {
                component: "bench".to_string(),
                healthy: true,
                message: "ok".to_string(),
            });
            let _ = task_tx.try_send(TaskCommand::ReloadConfig);
        });
    });
}

criterion_group!(benches, bench_event_loop_channels);
criterion_main!(benches);
