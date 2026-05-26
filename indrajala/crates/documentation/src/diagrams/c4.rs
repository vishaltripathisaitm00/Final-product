use indrajala_core::IndrajalaError;
use indrajala_diagram::from_platforms;

use crate::diagrams::mermaid::render_mermaid_svg;
use crate::models::DiagramAsset;

#[derive(Debug, Clone)]
pub struct PlatformNode {
    pub id: String,
    pub name: String,
    pub kind: String,
}

impl PlatformNode {
    pub fn new(id: impl Into<String>, name: impl Into<String>, kind: impl Into<String>) -> Self {
        Self {
            id: id.into(),
            name: name.into(),
            kind: kind.into(),
        }
    }
}

pub fn render_platform_overview(
    title: impl Into<String>,
    platforms: Vec<PlatformNode>,
) -> Result<DiagramAsset, IndrajalaError> {
    let title = title.into();
    let diagram = from_platforms(
        title.clone(),
        platforms
            .into_iter()
            .map(|platform| (platform.id, platform.name, platform.kind)),
    );
    let mermaid = diagram.to_mermaid();
    let svg = render_mermaid_svg(&mermaid)?;
    Ok(DiagramAsset::mermaid(title, mermaid).with_svg(svg))
}
