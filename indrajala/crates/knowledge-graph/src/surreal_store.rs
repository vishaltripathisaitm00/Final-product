//! SurrealDB persistence adapter for [`TemporalGraph`].
//!
//! [`SurrealGraphStore`] wraps the shared [`SurrealStore`] from
//! `indrajala-storage` and persists / rehydrates the three layers of the
//! temporal knowledge graph:
//!
//! | SurrealDB table | Rust type      |
//! |-----------------|----------------|
//! | `kg_nodes`      | [`EntityNode`] |
//! | `kg_edges`      | [`FactEdge`]   |
//! | `kg_episodes`   | [`Episode`]    |
//!
//! ## Usage
//!
//! ```rust,no_run
//! # use indrajala_knowledge_graph::{SurrealGraphStore, TemporalGraph, InfraEvent};
//! # use chrono::Utc;
//! # #[tokio::main]
//! # async fn main() -> anyhow::Result<()> {
//! let store = SurrealGraphStore::in_memory().await?;
//!
//! let mut graph = TemporalGraph::new();
//! let uuid = graph.ingest_event(&InfraEvent {
//!     entity: "pod/api-1".to_string(),
//!     entity_kind: "pod".to_string(),
//!     relation: "runs_on".to_string(),
//!     related_entity: "node/w1".to_string(),
//!     related_entity_kind: "node".to_string(),
//!     fact: "api-1 runs on w1".to_string(),
//!     observed_at: Utc::now(),
//!     source: "state-observer".to_string(),
//! });
//!
//! // Flush the in-memory graph to SurrealDB.
//! store.flush(&graph).await?;
//!
//! // Reload the graph from SurrealDB.
//! let reloaded = store.load().await?;
//! assert_eq!(reloaded.node_count(), graph.node_count());
//! # Ok(())
//! # }
//! ```

use anyhow::Result;
use indrajala_storage::SurrealStore;

use crate::{EntityNode, Episode, FactEdge, TemporalGraph};

const TABLE_NODES:    &str = "kg_nodes";
const TABLE_EDGES:    &str = "kg_edges";
const TABLE_EPISODES: &str = "kg_episodes";

/// Persistent / reloadable knowledge-graph store backed by SurrealDB.
#[derive(Clone)]
pub struct SurrealGraphStore {
    inner: SurrealStore,
}

impl SurrealGraphStore {
    /// Create an ephemeral in-memory store (ideal for tests).
    pub async fn in_memory() -> Result<Self> {
        let inner = SurrealStore::in_memory().await?;
        Ok(Self { inner })
    }

    /// Create a persistent on-disk store at `path`.
    ///
    /// Requires the `surrealkv` feature flag on `indrajala-storage`.
    pub async fn persistent(path: &str) -> Result<Self> {
        let inner = SurrealStore::persistent(path).await?;
        Ok(Self { inner })
    }

    // ── Write operations ──────────────────────────────────────────────────────

    /// Persist a single [`EntityNode`].
    pub async fn save_node(&self, node: &EntityNode) -> Result<()> {
        self.inner.put(TABLE_NODES, &node.uuid, node.clone()).await
    }

    /// Persist a single [`FactEdge`].
    pub async fn save_edge(&self, edge: &FactEdge) -> Result<()> {
        self.inner.put(TABLE_EDGES, &edge.uuid, edge.clone()).await
    }

    /// Persist a single [`Episode`].
    pub async fn save_episode(&self, episode: &Episode) -> Result<()> {
        self.inner.put(TABLE_EPISODES, &episode.uuid, episode.clone()).await
    }

    /// Flush every node, edge, and episode from `graph` to the store.
    ///
    /// This is an idempotent upsert — running it twice is safe.
    pub async fn flush(&self, graph: &TemporalGraph) -> Result<()> {
        for node in graph.nodes() {
            self.save_node(node).await?;
        }
        for edge in graph.edges() {
            self.save_edge(edge).await?;
        }
        for episode in graph.episodes() {
            self.save_episode(episode).await?;
        }
        Ok(())
    }

    // ── Read operations ───────────────────────────────────────────────────────

    /// Load all nodes, edges, and episodes from the store into a fresh
    /// [`TemporalGraph`].
    pub async fn load(&self) -> Result<TemporalGraph> {
        let nodes: Vec<EntityNode> = self.inner.list(TABLE_NODES).await?;
        let edges: Vec<FactEdge> = self.inner.list(TABLE_EDGES).await?;
        let episodes: Vec<Episode> = self.inner.list(TABLE_EPISODES).await?;
        Ok(TemporalGraph::from_parts(nodes, edges, episodes))
    }

    /// Fetch a single node by uuid, if present.
    pub async fn get_node(&self, uuid: &str) -> Result<Option<EntityNode>> {
        self.inner.get(TABLE_NODES, uuid).await
    }

    /// Fetch a single edge by uuid, if present.
    pub async fn get_edge(&self, uuid: &str) -> Result<Option<FactEdge>> {
        self.inner.get(TABLE_EDGES, uuid).await
    }

    // ── Delete operations ─────────────────────────────────────────────────────

    /// Remove a node by uuid.
    pub async fn delete_node(&self, uuid: &str) -> Result<()> {
        self.inner.delete(TABLE_NODES, uuid).await
    }

    /// Remove an edge by uuid (e.g. after supersession cleanup).
    pub async fn delete_edge(&self, uuid: &str) -> Result<()> {
        self.inner.delete(TABLE_EDGES, uuid).await
    }

    // ── Health ────────────────────────────────────────────────────────────────

    /// True if the underlying SurrealDB store is responsive.
    pub async fn health(&self) -> bool {
        self.inner.health().await
    }

    /// Record counts for observability.
    pub async fn counts(&self) -> Result<(usize, usize, usize)> {
        let nodes = self.inner.count(TABLE_NODES).await?;
        let edges = self.inner.count(TABLE_EDGES).await?;
        let episodes = self.inner.count(TABLE_EPISODES).await?;
        Ok((nodes, edges, episodes))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{InfraEvent, TemporalGraph};
    use chrono::Utc;

    fn api_event(target: &str, fact: &str) -> InfraEvent {
        InfraEvent {
            entity: "pod/api-1".to_string(),
            entity_kind: "pod".to_string(),
            relation: "runs_on".to_string(),
            related_entity: target.to_string(),
            related_entity_kind: "node".to_string(),
            fact: fact.to_string(),
            observed_at: Utc::now(),
            source: "test".to_string(),
        }
    }

    #[tokio::test]
    async fn flush_and_reload_preserves_all_data() {
        let store = SurrealGraphStore::in_memory().await.unwrap();

        let mut graph = TemporalGraph::new();
        graph.ingest_event(&api_event("node/w1", "api-1 runs on w1"));
        graph.ingest_event(&api_event("node/w2", "api-1 runs on w2"));

        store.flush(&graph).await.unwrap();

        let loaded = store.load().await.unwrap();
        assert_eq!(loaded.node_count(), graph.node_count());
        assert_eq!(loaded.edge_count(), graph.edge_count());
        assert_eq!(loaded.episode_count(), graph.episode_count());
    }

    #[tokio::test]
    async fn save_and_get_node() {
        let store = SurrealGraphStore::in_memory().await.unwrap();

        let mut graph = TemporalGraph::new();
        graph.ingest_event(&api_event("node/w1", "fact"));

        let original = graph.nodes().first().unwrap().clone();
        store.save_node(&original).await.unwrap();

        let fetched = store.get_node(&original.uuid).await.unwrap();
        assert!(fetched.is_some());
        let fetched = fetched.unwrap();
        assert_eq!(fetched.uuid, original.uuid);
        assert_eq!(fetched.name, original.name);
    }

    #[tokio::test]
    async fn health_check_returns_true_on_live_store() {
        let store = SurrealGraphStore::in_memory().await.unwrap();
        assert!(store.health().await);
    }

    #[tokio::test]
    async fn counts_reflect_flushed_data() {
        let store = SurrealGraphStore::in_memory().await.unwrap();

        let mut graph = TemporalGraph::new();
        graph.ingest_event(&api_event("node/w1", "api-1 on w1"));

        store.flush(&graph).await.unwrap();

        let (nodes, edges, episodes) = store.counts().await.unwrap();
        assert_eq!(nodes, graph.node_count());
        assert_eq!(edges, graph.edge_count());
        assert_eq!(episodes, graph.episode_count());
    }

    #[tokio::test]
    async fn flush_is_idempotent() {
        let store = SurrealGraphStore::in_memory().await.unwrap();

        let mut graph = TemporalGraph::new();
        graph.ingest_event(&api_event("node/w1", "api-1 on w1"));

        store.flush(&graph).await.unwrap();
        store.flush(&graph).await.unwrap(); // second flush is safe

        let (nodes, edges, episodes) = store.counts().await.unwrap();
        assert_eq!(nodes, graph.node_count());
        assert_eq!(edges, graph.edge_count());
        assert_eq!(episodes, graph.episode_count());
    }

    #[tokio::test]
    async fn delete_edge_removes_it_from_store() {
        let store = SurrealGraphStore::in_memory().await.unwrap();

        let mut graph = TemporalGraph::new();
        graph.ingest_event(&api_event("node/w1", "fact"));

        store.flush(&graph).await.unwrap();

        let edge_uuid = graph.edges().first().unwrap().uuid.clone();
        store.delete_edge(&edge_uuid).await.unwrap();

        let fetched = store.get_edge(&edge_uuid).await.unwrap();
        assert!(fetched.is_none());
    }
}
