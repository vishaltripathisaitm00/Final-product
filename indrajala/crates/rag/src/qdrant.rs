// qdrant-rust-client (Phase 13 - High-Scale Vector Search)
//
// High-performance Qdrant REST client implementation in Rust.
// Connects to external high-scale Qdrant instances to offload vector similarity search.

use crate::index::VectorDocument;
use serde::Deserialize;
use serde_json::json;

#[derive(Debug, Clone)]
pub struct QdrantClient {
    pub base_url: String,
    pub client: reqwest::Client,
}

#[derive(Debug, Deserialize)]
struct QdrantResponse<T> {
    result: T,
    #[allow(dead_code)]
    status: String,
}

impl QdrantClient {
    pub fn new(base_url: impl Into<String>) -> Self {
        Self {
            base_url: base_url.into(),
            client: reqwest::Client::new(),
        }
    }

    /// Creates a new Qdrant vector collection.
    pub async fn create_collection(
        &self,
        collection_name: &str,
        vector_size: usize,
    ) -> Result<(), anyhow::Error> {
        let url = format!("{}/collections/{}", self.base_url, collection_name);
        let body = json!({
            "vectors": {
                "size": vector_size,
                "distance": "Cosine"
            }
        });

        let res = self.client.put(&url).json(&body).send().await?;

        if !res.status().is_success() {
            let err_text = res.text().await?;
            return Err(anyhow::anyhow!("Failed to create collection: {}", err_text));
        }

        Ok(())
    }

    /// Upserts vector documents into the collection.
    pub async fn upsert_points(
        &self,
        collection_name: &str,
        docs: Vec<VectorDocument>,
    ) -> Result<(), anyhow::Error> {
        let url = format!(
            "{}/collections/{}/points?wait=true",
            self.base_url, collection_name
        );

        let points: Vec<serde_json::Value> = docs.iter().map(|doc| {
            json!({
                "id": uuid::Uuid::new_v5(&uuid::Uuid::NAMESPACE_DNS, doc.id.as_bytes()).to_string(),
                "vector": doc.vector,
                "payload": {
                    "text": doc.text,
                    "doc_id": doc.id
                }
            })
        }).collect();

        let body = json!({ "points": points });

        let res = self.client.put(&url).json(&body).send().await?;

        if !res.status().is_success() {
            let err_text = res.text().await?;
            return Err(anyhow::anyhow!("Failed to upsert points: {}", err_text));
        }

        Ok(())
    }

    /// Performs a high-scale vector search in the collection.
    pub async fn search_points(
        &self,
        collection_name: &str,
        query_vector: &[f32],
        limit: usize,
    ) -> Result<Vec<VectorDocument>, anyhow::Error> {
        let url = format!(
            "{}/collections/{}/points/search",
            self.base_url, collection_name
        );
        let body = json!({
            "vector": query_vector,
            "limit": limit,
            "with_payload": true
        });

        let res = self.client.post(&url).json(&body).send().await?;

        if !res.status().is_success() {
            let err_text = res.text().await?;
            return Err(anyhow::anyhow!("Failed to search points: {}", err_text));
        }

        #[derive(Deserialize)]
        struct SearchResult {
            id: String,
            payload: serde_json::Value,
        }

        let resp: QdrantResponse<Vec<SearchResult>> = res.json().await?;

        let docs = resp
            .result
            .into_iter()
            .map(|item| {
                let doc_id = item
                    .payload
                    .get("doc_id")
                    .and_then(|v| v.as_str())
                    .unwrap_or(&item.id)
                    .to_string();
                let text = item
                    .payload
                    .get("text")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .to_string();

                VectorDocument {
                    id: doc_id,
                    vector: query_vector.to_vec(), // Search returns vector optionally; standard is query vector dimensions
                    text,
                }
            })
            .collect();

        Ok(docs)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_qdrant_client_instantiation() {
        let client = QdrantClient::new("http://localhost:6333");
        assert_eq!(client.base_url, "http://localhost:6333");
    }
}
