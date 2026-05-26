use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use indrajala_core::IndrajalaError;
use office_oxide::Document as OfficeDocument;
use regex::Regex;

use crate::models::Document;

#[derive(Debug, Clone)]
pub struct IngestedDocument {
    pub title: String,
    pub source_format: String,
    pub source_path: Option<PathBuf>,
    pub plain_text: String,
    pub markdown: Option<String>,
    pub html: Option<String>,
    pub metadata: BTreeMap<String, String>,
}

pub fn ingest_path(path: &Path) -> Result<IngestedDocument, IndrajalaError> {
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    let title = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("Imported Document")
        .to_string();

    match ext.as_str() {
        "md" | "markdown" => ingest_markdown(path, title),
        "txt" => ingest_text(path, title),
        "html" | "htm" => ingest_html(path, title),
        "pdf" => ingest_pdf(path, title),
        "docx" | "xlsx" | "pptx" | "doc" | "xls" | "ppt" => ingest_office(path, title),
        "png" | "jpg" | "jpeg" | "webp" => super::ocr::ingest_image(path),
        _ => Err(IndrajalaError::NotSupported {
            platform: "local".to_string(),
            feature: format!("unsupported import format: {}", ext),
        }),
    }
}

fn ingest_markdown(path: &Path, title: String) -> Result<IngestedDocument, IndrajalaError> {
    let markdown = fs::read_to_string(path).map_err(IndrajalaError::Io)?;
    let plain_text = Document::from_markdown(&title, &markdown).to_plain_text();
    Ok(IngestedDocument {
        title,
        source_format: "markdown".to_string(),
        source_path: Some(path.to_path_buf()),
        plain_text,
        markdown: Some(markdown),
        html: None,
        metadata: BTreeMap::new(),
    })
}

fn ingest_text(path: &Path, title: String) -> Result<IngestedDocument, IndrajalaError> {
    let plain_text = fs::read_to_string(path).map_err(IndrajalaError::Io)?;
    Ok(IngestedDocument {
        title,
        source_format: "text".to_string(),
        source_path: Some(path.to_path_buf()),
        markdown: Some(plain_text.clone()),
        plain_text,
        html: None,
        metadata: BTreeMap::new(),
    })
}

fn ingest_html(path: &Path, title: String) -> Result<IngestedDocument, IndrajalaError> {
    let html = fs::read_to_string(path).map_err(IndrajalaError::Io)?;
    let tag_re =
        Regex::new(r"<[^>]+>").map_err(|error| IndrajalaError::Generic(error.to_string()))?;
    let plain_text = tag_re.replace_all(&html, " ").to_string();
    Ok(IngestedDocument {
        title,
        source_format: "html".to_string(),
        source_path: Some(path.to_path_buf()),
        markdown: None,
        plain_text: normalize_whitespace(&plain_text),
        html: Some(html),
        metadata: BTreeMap::new(),
    })
}

fn ingest_pdf(path: &Path, title: String) -> Result<IngestedDocument, IndrajalaError> {
    let document = lopdf::Document::load(path).map_err(|error| IndrajalaError::Reporting {
        format: "pdf_import".to_string(),
        detail: error.to_string(),
    })?;
    let pages = document.get_pages().keys().copied().collect::<Vec<_>>();
    let plain_text = document
        .extract_text(&pages)
        .map_err(|error| IndrajalaError::Reporting {
            format: "pdf_import".to_string(),
            detail: error.to_string(),
        })?;
    Ok(IngestedDocument {
        title,
        source_format: "pdf".to_string(),
        source_path: Some(path.to_path_buf()),
        markdown: Some(plain_text.clone()),
        plain_text,
        html: None,
        metadata: BTreeMap::new(),
    })
}

fn ingest_office(path: &Path, title: String) -> Result<IngestedDocument, IndrajalaError> {
    let document = OfficeDocument::open(path).map_err(|error| IndrajalaError::Reporting {
        format: "office_import".to_string(),
        detail: error.to_string(),
    })?;
    let mut metadata = BTreeMap::new();
    metadata.insert(
        "office_format".to_string(),
        format!("{:?}", document.format()),
    );
    Ok(IngestedDocument {
        title,
        source_format: metadata
            .get("office_format")
            .cloned()
            .unwrap_or_else(|| "office".to_string()),
        source_path: Some(path.to_path_buf()),
        plain_text: document.plain_text(),
        markdown: Some(document.to_markdown()),
        html: Some(document.to_html()),
        metadata,
    })
}

fn normalize_whitespace(value: &str) -> String {
    value.split_whitespace().collect::<Vec<_>>().join(" ")
}
