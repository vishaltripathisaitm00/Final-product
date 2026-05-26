
use std::env;

fn main() -> Result<(), pkg_config::Error> {
    // Skip installing dependencies when generating documents.
    if env::var("CARGO_DOC").is_ok() {
        return Ok(());
    }

    #[cfg(feature = "gpu")]
    {
        pkg_config::Config::new().probe("epoxy")?;
        #[cfg(target_os = "linux")]
        pkg_config::Config::new().probe("libdrm")?;
        pkg_config::Config::new().probe("virglrenderer")?;
    }

    Ok(())
}
