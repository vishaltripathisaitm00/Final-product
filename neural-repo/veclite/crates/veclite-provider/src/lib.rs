use anyhow::Result;
use veclite_db::VecLite;

pub trait VectorStore {
    fn insert(&mut self, id: &str, vector: Vec<f32>) -> Result<()>;
    fn search(&self, query: &[f32], k: usize) -> Result<Vec<(String, f32)>>;
    fn delete(&mut self, id: &str) -> Result<()>;
    fn update(&mut self, id: &str, vector: Vec<f32>) -> Result<()>;
}

pub struct VecLiteProvider {
    db: VecLite,
}

impl VecLiteProvider {
    pub fn new(db: VecLite) -> Self {
        Self { db }
    }
}

impl VectorStore for VecLiteProvider {
    fn insert(&mut self, id: &str, vector: Vec<f32>) -> Result<()> {
        self.db.insert(id, vector, None)?;
        Ok(())
    }

    fn search(&self, query: &[f32], k: usize) -> Result<Vec<(String, f32)>> {
        let results = self.db.search(query, k)?;
        Ok(results.into_iter().map(|r| (r.id, r.score)).collect())
    }

    fn delete(&mut self, _id: &str) -> Result<()> {
        // To be implemented fully in core
        Ok(())
    }

    fn update(&mut self, _id: &str, _vector: Vec<f32>) -> Result<()> {
        // To be implemented fully in core
        Ok(())
    }
}
