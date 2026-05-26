use anyhow::Result;
use veclite_db::VecLite;

pub trait Embedder {
    fn embed(&self, text: &str) -> Result<Vec<f32>>;
}

pub struct EmbeddingDb {
    pub db: VecLite,
    embedder: Box<dyn Embedder>,
}

impl EmbeddingDb {
    pub fn new(db: VecLite, embedder: Box<dyn Embedder>) -> Self {
        Self { db, embedder }
    }

    pub fn insert_text(&mut self, id: &str, text: &str) -> Result<()> {
        let vector = self.embedder.embed(text)?;
        self.db.insert(id, vector, None)?;
        Ok(())
    }
}
