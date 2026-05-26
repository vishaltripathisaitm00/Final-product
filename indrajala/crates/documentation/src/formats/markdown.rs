use crate::models::Document;

pub fn render_markdown(document: &Document) -> String {
    document.to_markdown()
}
