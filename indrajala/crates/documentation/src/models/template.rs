use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DocumentTemplate {
    pub id: String,
    pub name: String,
    pub description: String,
    pub preferred_pdf_backend: String,
}

impl Default for DocumentTemplate {
    fn default() -> Self {
        Self {
            id: "default".to_string(),
            name: "INDRAJALA Default".to_string(),
            description: "General purpose technical and operational document".to_string(),
            preferred_pdf_backend: "ironpress".to_string(),
        }
    }
}
