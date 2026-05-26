use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum DiagramDialect {
    Mermaid,
    Svg,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DiagramAsset {
    pub title: String,
    pub dialect: DiagramDialect,
    pub source: String,
    pub rendered_svg: Option<String>,
    pub alt_text: Option<String>,
}

impl DiagramAsset {
    pub fn mermaid(title: impl Into<String>, source: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            dialect: DiagramDialect::Mermaid,
            source: source.into(),
            rendered_svg: None,
            alt_text: None,
        }
    }

    pub fn svg(title: impl Into<String>, svg: impl Into<String>) -> Self {
        Self {
            title: title.into(),
            dialect: DiagramDialect::Svg,
            source: String::new(),
            rendered_svg: Some(svg.into()),
            alt_text: None,
        }
    }

    pub fn with_svg(mut self, rendered_svg: impl Into<String>) -> Self {
        self.rendered_svg = Some(rendered_svg.into());
        self
    }

    pub fn with_alt_text(mut self, alt_text: impl Into<String>) -> Self {
        self.alt_text = Some(alt_text.into());
        self
    }
}
