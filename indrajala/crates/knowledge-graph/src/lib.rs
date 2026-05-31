//! `indrajala-knowledge-graph` — temporal knowledge graph (Neural.md Phase 4).
//!
//! A Rust port of `graphiti`'s three-layer temporal model:
//!
//! - [`EntityNode`] — a thing in the connected infrastructure (a pod, node,
//!   service, …).
//! - [`FactEdge`] — a relation between two entities, with *bitemporal*
//!   validity: `valid_at` when the fact became true and `invalid_at` when it
//!   was superseded (`None` while still current).
//! - [`Episode`] — the raw provenance event a fact was derived from.
//!
//! [`TemporalGraph`] ingests infrastructure events, supersedes stale facts,
//! and answers point-in-time and change-history queries — entirely in-process,
//! so it works air-gapped. Persisting it to SurrealDB (`crates/storage`) is
//! the next increment on this crate.

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

pub mod feedback;
pub use feedback::{ActionOutcome, FeedbackLoop, HealingFeedbackRecord, PrimitiveFeedbackStats};

pub mod versioning;
pub use versioning::{GraphDiff, GraphVersion, MnemGraphVersioner};

pub mod cron;
pub use cron::{AutonomousJob, KnowledgeGraphCronScheduler};

pub mod surreal_store;
pub use surreal_store::SurrealGraphStore;

/// Errors surfaced by the knowledge-graph subsystem.
#[derive(Debug, thiserror::Error)]
pub enum GraphError {
    /// The requested node or edge does not exist.
    #[error("graph entity not found: {0}")]
    NotFound(String),
    /// The backing store failed.
    #[error("store error: {0}")]
    Store(String),
}

/// Result alias for knowledge-graph operations.
pub type Result<T> = std::result::Result<T, GraphError>;

/// An entity in the infrastructure graph.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EntityNode {
    /// Stable unique id.
    pub uuid: String,
    /// Human/cluster name — unique within the graph.
    pub name: String,
    /// Entity kind (`pod`, `node`, `service`, `deployment`, …).
    pub kind: String,
    /// When the entity was first observed.
    pub created_at: DateTime<Utc>,
}

/// A temporally-bounded relation between two entities.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct FactEdge {
    /// Stable unique id.
    pub uuid: String,
    /// Source entity name.
    pub source: String,
    /// Target entity name.
    pub target: String,
    /// Relation name (`runs_on`, `depends_on`, `owns`, …).
    pub relation: String,
    /// Human-readable statement of the fact.
    pub fact: String,
    /// When the fact became true.
    pub valid_at: DateTime<Utc>,
    /// When the fact was superseded — `None` while still current.
    pub invalid_at: Option<DateTime<Utc>>,
    /// The [`Episode`] this fact was derived from.
    pub episode_uuid: String,
}

impl FactEdge {
    /// Whether this fact held at `timestamp`.
    pub fn held_at(&self, timestamp: DateTime<Utc>) -> bool {
        timestamp >= self.valid_at && self.invalid_at.map(|end| timestamp < end).unwrap_or(true)
    }

    /// Whether this fact is still current.
    pub fn is_current(&self) -> bool {
        self.invalid_at.is_none()
    }
}

/// The raw provenance event a fact was derived from.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Episode {
    /// Stable unique id.
    pub uuid: String,
    /// Raw event content.
    pub content: String,
    /// Where the event came from.
    pub source_description: String,
    /// When the event was observed.
    pub valid_at: DateTime<Utc>,
}

/// An infrastructure event fed into the graph.
#[derive(Debug, Clone)]
pub struct InfraEvent {
    /// The subject entity name.
    pub entity: String,
    /// The subject entity kind.
    pub entity_kind: String,
    /// Relation asserted by this event.
    pub relation: String,
    /// The object entity name.
    pub related_entity: String,
    /// The object entity kind.
    pub related_entity_kind: String,
    /// Human-readable statement of the fact.
    pub fact: String,
    /// When the event was observed.
    pub observed_at: DateTime<Utc>,
    /// Where the event came from.
    pub source: String,
}

/// A time-aware graph of how infrastructure entities relate over time.
#[derive(Debug, Clone, Default)]
pub struct TemporalGraph {
    nodes: Vec<EntityNode>,
    edges: Vec<FactEdge>,
    episodes: Vec<Episode>,
}

impl TemporalGraph {
    /// An empty graph.
    pub fn new() -> Self {
        Self::default()
    }

    /// Ensure an entity node exists; returns its uuid.
    fn upsert_node(&mut self, name: &str, kind: &str, at: DateTime<Utc>) -> String {
        if let Some(node) = self.nodes.iter().find(|n| n.name == name) {
            return node.uuid.clone();
        }
        let uuid = uuid::Uuid::new_v4().to_string();
        self.nodes.push(EntityNode {
            uuid: uuid.clone(),
            name: name.to_string(),
            kind: kind.to_string(),
            created_at: at,
        });
        uuid
    }

    /// Ingest an infrastructure event: upsert both entities, record an
    /// [`Episode`], supersede any prior open fact for the same
    /// `(source, relation)` pair, and add the new [`FactEdge`].
    ///
    /// Returns the new fact's uuid.
    pub fn ingest_event(&mut self, event: &InfraEvent) -> String {
        self.upsert_node(&event.entity, &event.entity_kind, event.observed_at);
        self.upsert_node(
            &event.related_entity,
            &event.related_entity_kind,
            event.observed_at,
        );

        let episode = Episode {
            uuid: uuid::Uuid::new_v4().to_string(),
            content: event.fact.clone(),
            source_description: event.source.clone(),
            valid_at: event.observed_at,
        };
        let episode_uuid = episode.uuid.clone();
        self.episodes.push(episode);

        // Supersede the prior open fact for this (source, relation) pair.
        for edge in self.edges.iter_mut() {
            if edge.source == event.entity && edge.relation == event.relation && edge.is_current() {
                edge.invalid_at = Some(event.observed_at);
            }
        }

        let uuid = uuid::Uuid::new_v4().to_string();
        self.edges.push(FactEdge {
            uuid: uuid.clone(),
            source: event.entity.clone(),
            target: event.related_entity.clone(),
            relation: event.relation.clone(),
            fact: event.fact.clone(),
            valid_at: event.observed_at,
            invalid_at: None,
            episode_uuid,
        });
        uuid
    }

    /// Facts touching `entity` (as source or target) that held at `timestamp`.
    pub fn query_at_time(&self, entity: &str, timestamp: DateTime<Utc>) -> Vec<&FactEdge> {
        self.edges
            .iter()
            .filter(|e| (e.source == entity || e.target == entity) && e.held_at(timestamp))
            .collect()
    }

    /// Every fact touching `entity`, ordered oldest-first by `valid_at` — the
    /// entity's full change timeline.
    pub fn query_changes(&self, entity: &str) -> Vec<&FactEdge> {
        let mut changes: Vec<&FactEdge> = self
            .edges
            .iter()
            .filter(|e| e.source == entity || e.target == entity)
            .collect();
        changes.sort_by_key(|e| e.valid_at);
        changes
    }

    /// Look up an entity node by name.
    pub fn node(&self, name: &str) -> Result<&EntityNode> {
        self.nodes
            .iter()
            .find(|n| n.name == name)
            .ok_or_else(|| GraphError::NotFound(name.to_string()))
    }

    /// Number of entity nodes.
    pub fn node_count(&self) -> usize {
        self.nodes.len()
    }

    /// Number of fact edges (current and superseded).
    pub fn edge_count(&self) -> usize {
        self.edges.len()
    }

    /// Number of recorded provenance episodes.
    pub fn episode_count(&self) -> usize {
        self.episodes.len()
    }

    /// Create a graph from parts.
    pub fn from_parts(
        nodes: Vec<EntityNode>,
        edges: Vec<FactEdge>,
        episodes: Vec<Episode>,
    ) -> Self {
        Self {
            nodes,
            edges,
            episodes,
        }
    }

    /// Public getter for nodes.
    pub fn nodes(&self) -> &[EntityNode] {
        &self.nodes
    }

    /// Public getter for edges.
    pub fn edges(&self) -> &[FactEdge] {
        &self.edges
    }

    /// Public getter for episodes.
    pub fn episodes(&self) -> &[Episode] {
        &self.episodes
    }

    /// Directly add a node.
    pub fn add_node(&mut self, node: EntityNode) {
        if !self.nodes.iter().any(|n| n.uuid == node.uuid) {
            self.nodes.push(node);
        }
    }

    /// Directly add an edge.
    pub fn add_edge(&mut self, edge: FactEdge) {
        if !self.edges.iter().any(|e| e.uuid == edge.uuid) {
            self.edges.push(edge);
        }
    }

    /// Directly add an episode.
    pub fn add_episode(&mut self, episode: Episode) {
        if !self.episodes.iter().any(|ep| ep.uuid == episode.uuid) {
            self.episodes.push(episode);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::TimeZone;

    fn at(year: i32, month: u32, day: u32) -> DateTime<Utc> {
        Utc.with_ymd_and_hms(year, month, day, 0, 0, 0).unwrap()
    }

    fn event(relation: &str, target: &str, fact: &str, when: DateTime<Utc>) -> InfraEvent {
        InfraEvent {
            entity: "pod/api-1".to_string(),
            entity_kind: "pod".to_string(),
            relation: relation.to_string(),
            related_entity: target.to_string(),
            related_entity_kind: "node".to_string(),
            fact: fact.to_string(),
            observed_at: when,
            source: "state-observer".to_string(),
        }
    }

    #[test]
    fn ingest_creates_nodes_edge_and_episode() {
        let mut graph = TemporalGraph::new();
        graph.ingest_event(&event(
            "runs_on",
            "node/w1",
            "api-1 runs on w1",
            at(2026, 1, 1),
        ));
        assert_eq!(graph.node_count(), 2);
        assert_eq!(graph.edge_count(), 1);
        assert_eq!(graph.episode_count(), 1);
        assert!(graph.node("pod/api-1").is_ok());
    }

    #[test]
    fn a_new_fact_supersedes_the_prior_one() {
        let mut graph = TemporalGraph::new();
        graph.ingest_event(&event(
            "runs_on",
            "node/w1",
            "api-1 runs on w1",
            at(2026, 1, 1),
        ));
        graph.ingest_event(&event(
            "runs_on",
            "node/w2",
            "api-1 runs on w2",
            at(2026, 3, 1),
        ));

        // In February only the w1 fact held.
        let feb = graph.query_at_time("pod/api-1", at(2026, 2, 1));
        assert_eq!(feb.len(), 1);
        assert_eq!(feb[0].target, "node/w1");

        // In April only the w2 fact holds.
        let apr = graph.query_at_time("pod/api-1", at(2026, 4, 1));
        assert_eq!(apr.len(), 1);
        assert_eq!(apr[0].target, "node/w2");
        assert!(apr[0].is_current());
    }

    #[test]
    fn query_changes_returns_the_full_timeline() {
        let mut graph = TemporalGraph::new();
        graph.ingest_event(&event("runs_on", "node/w2", "later", at(2026, 3, 1)));
        graph.ingest_event(&event("runs_on", "node/w1", "earlier", at(2026, 1, 1)));
        let timeline = graph.query_changes("pod/api-1");
        assert_eq!(timeline.len(), 2);
        assert!(timeline[0].valid_at < timeline[1].valid_at);
    }

    #[test]
    fn query_for_unknown_entity_is_empty_and_node_lookup_fails() {
        let graph = TemporalGraph::new();
        assert!(graph.query_at_time("pod/ghost", at(2026, 1, 1)).is_empty());
        assert!(matches!(
            graph.node("pod/ghost"),
            Err(GraphError::NotFound(_))
        ));
    }
}
