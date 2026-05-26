use std::io::Cursor;

use indrajala_core::IndrajalaError;
use office_oxide::create::create_from_markdown_to_writer;
use office_oxide::DocumentFormat as OfficeDocumentFormat;

use crate::models::Document;

pub fn render_pptx(document: &Document) -> Result<Vec<u8>, IndrajalaError> {
    let markdown = document.to_markdown();
    let mut cursor = Cursor::new(Vec::new());
    create_from_markdown_to_writer(&markdown, OfficeDocumentFormat::Pptx, &mut cursor).map_err(
        |error| IndrajalaError::Reporting {
            format: "pptx".to_string(),
            detail: error.to_string(),
        },
    )?;
    Ok(cursor.into_inner())
}
