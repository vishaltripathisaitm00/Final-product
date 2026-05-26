use crate::models::Document;

pub fn render_text(document: &Document) -> String {
    document.to_plain_text()
}
