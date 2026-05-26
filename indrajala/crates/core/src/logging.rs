use anyhow::Result;
use std::path::Path;
use tracing_subscriber::{fmt, layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

pub fn init_logging(level: &str, json_format: bool, log_dir: Option<&Path>) -> Result<()> {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new(level));

    if json_format {
        let subscriber = tracing_subscriber::registry().with(filter).with(
            fmt::layer()
                .json()
                .with_current_span(true)
                .with_span_list(true),
        );

        if let Some(dir) = log_dir {
            std::fs::create_dir_all(dir)?;
            let file_appender = tracing_appender::rolling::daily(dir, "indrajala.log");
            let (non_blocking, _guard) = tracing_appender::non_blocking(file_appender);
            let _ = tracing_subscriber::registry()
                .with(EnvFilter::new(level))
                .with(fmt::layer().json().with_writer(non_blocking))
                .with(fmt::layer().json())
                .try_init();
            return Ok(());
        }

        subscriber
            .try_init()
            .map_err(|e| anyhow::anyhow!("Logger init: {e}"))?;
    } else {
        let subscriber = tracing_subscriber::registry()
            .with(filter)
            .with(fmt::layer().with_target(true).with_thread_ids(true));
        subscriber
            .try_init()
            .map_err(|e| anyhow::anyhow!("Logger init: {e}"))?;
    }

    Ok(())
}

#[macro_export]
macro_rules! audit {
    ($action:expr, $resource:expr, $user:expr, $outcome:expr) => {
        tracing::info!(
            audit = true,
            action = $action,
            resource = $resource,
            user = $user,
            outcome = $outcome,
            "AUDIT"
        );
    };
}
