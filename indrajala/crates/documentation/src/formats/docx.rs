use std::io::Cursor;

use indrajala_core::IndrajalaError;
use office_oxide::create::create_from_markdown_to_writer;
use office_oxide::DocumentFormat as OfficeDocumentFormat;

use crate::models::Document;

pub fn render_docx(document: &Document) -> Result<Vec<u8>, IndrajalaError> {
    render_office_markdown(document, OfficeDocumentFormat::Docx, "docx")
}

fn render_office_markdown(
    document: &Document,
    format: OfficeDocumentFormat,
    name: &str,
) -> Result<Vec<u8>, IndrajalaError> {
    let markdown = document.to_markdown();
    let mut cursor = Cursor::new(Vec::new());
    create_from_markdown_to_writer(&markdown, format, &mut cursor).map_err(|error| {
        IndrajalaError::Reporting {
            format: name.to_string(),
            detail: error.to_string(),
        }
    })?;
    Ok(cursor.into_inner())
}
