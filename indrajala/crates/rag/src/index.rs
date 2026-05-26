//! Vector similarity index for offline local RAG.
//!
//! Provides cosine similarity based document matching over vector embeddings.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct VectorDocument {
    pub id: String,
    pub vector: Vec<f32>,
    pub text: String,
}

pub struct VectorIndex {
    pub documents: Vec<VectorDocument>,
}

impl VectorIndex {
    pub fn new() -> Self {
        Self {
            documents: Vec::new(),
        }
    }

    /// Inserts a document into the index.
    pub fn insert(&mut self, doc: VectorDocument) {
        self.documents.push(doc);
    }

    /// Performs exact nearest neighbor search based on cosine similarity.
    pub fn search(&self, query: &[f32], limit: usize) -> Vec<VectorDocument> {
        let mut scored: Vec<(f32, &VectorDocument)> = self
            .documents
            .iter()
            .map(|doc| {
                let score = cosine_similarity(&doc.vector, query);
                (score, doc)
            })
            .collect();
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored
            .into_iter()
            .take(limit)
            .map(|(_, doc)| doc.clone())
            .collect()
    }
}

impl Default for VectorIndex {
    fn default() -> Self {
        Self::new()
    }
}

fn cosine_similarity(a: &[f32], b: &[f32]) -> f32 {
    let dot: f32 = a.iter().zip(b.iter()).map(|(x, y)| x * y).sum();
    let norm_a: f32 = a.iter().map(|x| x * x).sum::<f32>().sqrt();
    let norm_b: f32 = b.iter().map(|x| x * x).sum::<f32>().sqrt();
    if norm_a == 0.0 || norm_b == 0.0 {
        0.0
    } else {
        dot / (norm_a * norm_b)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_cosine_similarity_search() {
        let mut index = VectorIndex::new();
        index.insert(VectorDocument {
            id: "1".into(),
            vector: vec![1.0, 0.0, 0.0],
            text: "Cluster diagnosis".into(),
        });
        index.insert(VectorDocument {
            id: "2".into(),
            vector: vec![0.0, 1.0, 0.0],
            text: "Billing report".into(),
        });

        let results = index.search(&[0.9, 0.1, 0.0], 1);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].id, "1");
    }
}
