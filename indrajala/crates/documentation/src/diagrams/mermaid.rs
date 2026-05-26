use indrajala_core::IndrajalaError;
use mermaid_core::{OutputFormat, RenderConfig};

pub fn render_mermaid_svg(source: &str) -> Result<String, IndrajalaError> {
    mermaid_core::render(source, &RenderConfig::default())
        .and_then(|output| output.into_svg())
        .map_err(|error| IndrajalaError::Reporting {
            format: "mermaid_svg".to_string(),
            detail: error.to_string(),
        })
}

pub fn render_mermaid_png(source: &str) -> Result<Vec<u8>, IndrajalaError> {
    let config = RenderConfig {
        output_format: OutputFormat::Png,
        ..RenderConfig::default()
    };
    mermaid_core::render(source, &config)
        .and_then(|output| output.into_png())
        .map_err(|error| IndrajalaError::Reporting {
            format: "mermaid_png".to_string(),
            detail: error.to_string(),
        })
}
