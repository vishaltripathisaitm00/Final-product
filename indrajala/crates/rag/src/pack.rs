//! Knowledge Packs for RAG.
//!
//! Handles packaging of vector indexed items into signed Knowledge Packs.

use crate::index::VectorDocument;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct KnowledgePack {
    pub pack_id: String,
    pub title: String,
    pub documents: Vec<VectorDocument>,
    pub signature: Vec<u8>,
}

impl KnowledgePack {
    pub fn new(
        pack_id: String,
        title: String,
        documents: Vec<VectorDocument>,
        signature: Vec<u8>,
    ) -> Self {
        Self {
            pack_id,
            title,
            documents,
            signature,
        }
    }
}
