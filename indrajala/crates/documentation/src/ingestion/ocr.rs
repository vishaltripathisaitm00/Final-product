use std::path::Path;

use indrajala_core::IndrajalaError;

use super::IngestedDocument;

pub fn ingest_image(_path: &Path) -> Result<IngestedDocument, IndrajalaError> {
    Err(IndrajalaError::NotSupported {
        platform: "local".to_string(),
        feature: "OCR ingestion requires a populated OCR backend".to_string(),
    })
}
