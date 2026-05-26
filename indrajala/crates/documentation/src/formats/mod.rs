pub mod docx;
pub mod html;
pub mod markdown;
pub mod pdf;
pub mod pptx;
pub mod txt;
pub mod xlsx;

use indrajala_core::IndrajalaError;
use serde::{Deserialize, Serialize};

use crate::models::Document;

pub use pdf::PdfBackend;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ArtifactFormat {
    Pdf,
    Docx,
    Xlsx,
    Pptx,
    Html,
    Markdown,
    Text,
}

impl ArtifactFormat {
    pub fn extension(&self) -> &'static str {
        match self {
            Self::Pdf => "pdf",
            Self::Docx => "docx",
            Self::Xlsx => "xlsx",
            Self::Pptx => "pptx",
            Self::Html => "html",
            Self::Markdown => "md",
            Self::Text => "txt",
        }
    }

    pub fn mime(&self) -> &'static str {
        match self {
            Self::Pdf => "application/pdf",
            Self::Docx => "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            Self::Xlsx => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            Self::Pptx => {
                "application/vnd.openxmlformats-officedocument.presentationml.presentation"
            }
            Self::Html => "text/html",
            Self::Markdown => "text/markdown",
            Self::Text => "text/plain",
        }
    }
}

#[derive(Debug, Clone)]
pub struct RenderOptions {
    pub pdf_backend: PdfBackend,
}

impl Default for RenderOptions {
    fn default() -> Self {
        Self {
            pdf_backend: PdfBackend::Ironpress,
        }
    }
}

impl RenderOptions {
    pub fn with_pdf_backend(mut self, pdf_backend: PdfBackend) -> Self {
        self.pdf_backend = pdf_backend;
        self
    }
}

pub fn render_document(
    document: &Document,
    format: ArtifactFormat,
    options: &RenderOptions,
) -> Result<Vec<u8>, IndrajalaError> {
    match format {
        ArtifactFormat::Pdf => pdf::render_pdf(document, options.pdf_backend),
        ArtifactFormat::Docx => docx::render_docx(document),
        ArtifactFormat::Xlsx => xlsx::render_xlsx(document),
        ArtifactFormat::Pptx => pptx::render_pptx(document),
        ArtifactFormat::Html => Ok(html::render_html(document).into_bytes()),
        ArtifactFormat::Markdown => Ok(markdown::render_markdown(document).into_bytes()),
        ArtifactFormat::Text => Ok(txt::render_text(document).into_bytes()),
    }
}
