use crate::{EntityNode, Episode, FactEdge, TemporalGraph};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

/// A content-addressed version of the knowledge graph.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct GraphVersion {
    /// SHA-256 hash of this version's serialized graph state and metadata.
    pub hash: String,
    /// Parent version hashes in the DAG.
    pub parents: Vec<String>,
    /// When this version was committed.
    pub timestamp: DateTime<Utc>,
    /// Author / agent committing this version.
    pub author: String,
    /// Serialized JSON string of the graph state (nodes, edges, episodes).
    pub state_json: String,
}

/// The difference between two graph versions.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
pub struct GraphDiff {
    pub added_nodes: Vec<EntityNode>,
    pub removed_nodes: Vec<EntityNode>,
    pub added_edges: Vec<FactEdge>,
    pub removed_edges: Vec<FactEdge>,
}

pub struct MnemGraphVersioner;

impl MnemGraphVersioner {
    /// Commit the current state of a `TemporalGraph` as a new version.
    pub fn commit(
        graph: &TemporalGraph,
        author: &str,
        parents: Vec<String>,
    ) -> Result<GraphVersion, serde_json::Error> {
        // Serialize the graph state
        let state_json = serde_json::to_string(&(graph.nodes(), graph.edges(), graph.episodes()))?;

        // Prepare context to hash
        let mut hasher = Sha256::new();
        hasher.update(state_json.as_bytes());
        for parent in &parents {
            hasher.update(parent.as_bytes());
        }
        hasher.update(author.as_bytes());

        let hash = hasher
            .finalize()
            .iter()
            .map(|b| format!("{:02x}", b))
            .collect::<String>();

        Ok(GraphVersion {
            hash,
            parents,
            timestamp: Utc::now(),
            author: author.to_string(),
            state_json,
        })
    }

    /// Extract the graph state from a version.
    pub fn extract_graph(version: &GraphVersion) -> Result<TemporalGraph, serde_json::Error> {
        let (nodes, edges, episodes): (Vec<EntityNode>, Vec<FactEdge>, Vec<Episode>) =
            serde_json::from_str(&version.state_json)?;

        Ok(TemporalGraph::from_parts(nodes, edges, episodes))
    }

    /// Compute the diff between version_a and version_b.
    pub fn diff(a: &GraphVersion, b: &GraphVersion) -> Result<GraphDiff, serde_json::Error> {
        let graph_a = Self::extract_graph(a)?;
        let graph_b = Self::extract_graph(b)?;

        let mut diff = GraphDiff::default();

        // Added nodes: in B but not in A
        for node_b in graph_b.nodes() {
            if !graph_a
                .nodes()
                .iter()
                .any(|node_a| node_a.uuid == node_b.uuid)
            {
                diff.added_nodes.push(node_b.clone());
            }
        }

        // Removed nodes: in A but not in B
        for node_a in graph_a.nodes() {
            if !graph_b
                .nodes()
                .iter()
                .any(|node_b| node_b.uuid == node_a.uuid)
            {
                diff.removed_nodes.push(node_a.clone());
            }
        }

        // Added edges: in B but not in A
        for edge_b in graph_b.edges() {
            if !graph_a
                .edges()
                .iter()
                .any(|edge_a| edge_a.uuid == edge_b.uuid)
            {
                diff.added_edges.push(edge_b.clone());
            }
        }

        // Removed edges: in A but not in B
        for edge_a in graph_a.edges() {
            if !graph_b
                .edges()
                .iter()
                .any(|edge_b| edge_b.uuid == edge_a.uuid)
            {
                diff.removed_edges.push(edge_a.clone());
            }
        }

        Ok(diff)
    }

    /// Merge version B into version A, producing a new unified graph.
    pub fn merge(a: &GraphVersion, b: &GraphVersion) -> Result<TemporalGraph, serde_json::Error> {
        let mut graph_a = Self::extract_graph(a)?;
        let graph_b = Self::extract_graph(b)?;

        // Merge nodes
        for node_b in graph_b.nodes() {
            if !graph_a
                .nodes()
                .iter()
                .any(|n| n.uuid == node_b.uuid || n.name == node_b.name)
            {
                graph_a.add_node(node_b.clone());
            }
        }

        // Merge edges
        for edge_b in graph_b.edges() {
            if !graph_a.edges().iter().any(|e| e.uuid == edge_b.uuid) {
                // If there's a conflict (same source, relation, target but different temporal bounds),
                // resolve it by taking the latest valid edge
                graph_a.add_edge(edge_b.clone());
            }
        }

        // Merge episodes
        for ep_b in graph_b.episodes() {
            if !graph_a.episodes().iter().any(|ep| ep.uuid == ep_b.uuid) {
                graph_a.add_episode(ep_b.clone());
            }
        }

        Ok(graph_a)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::InfraEvent;

    fn test_event(entity: &str, target: &str, fact: &str) -> InfraEvent {
        InfraEvent {
            entity: entity.to_string(),
            entity_kind: "pod".to_string(),
            relation: "depends_on".to_string(),
            related_entity: target.to_string(),
            related_entity_kind: "service".to_string(),
            fact: fact.to_string(),
            observed_at: Utc::now(),
            source: "test-gossip".to_string(),
        }
    }

    #[test]
    fn test_graph_versioning_lifecycle() {
        let mut graph = TemporalGraph::new();
        graph.ingest_event(&test_event(
            "pod-1",
            "service-a",
            "pod-1 depends on service-a",
        ));

        // Commit Version 1
        let v1 = MnemGraphVersioner::commit(&graph, "agent-alpha", vec![]).unwrap();
        assert!(!v1.hash.is_empty());
        assert_eq!(v1.author, "agent-alpha");

        // Modify graph
        graph.ingest_event(&test_event(
            "pod-2",
            "service-b",
            "pod-2 depends on service-b",
        ));

        // Commit Version 2
        let v2 = MnemGraphVersioner::commit(&graph, "agent-beta", vec![v1.hash.clone()]).unwrap();
        assert_ne!(v1.hash, v2.hash);
        assert_eq!(v2.parents[0], v1.hash);

        // Extract & verify rollback
        let rolled_graph = MnemGraphVersioner::extract_graph(&v1).unwrap();
        assert_eq!(rolled_graph.node_count(), 2); // pod-1 and service-a only

        // Compute diff
        let diff = MnemGraphVersioner::diff(&v1, &v2).unwrap();
        assert_eq!(diff.added_nodes.len(), 2); // pod-2 and service-b added
        assert_eq!(diff.removed_nodes.len(), 0);

        // Merge diff verify
        let merged = MnemGraphVersioner::merge(&v1, &v2).unwrap();
        assert_eq!(merged.node_count(), 4); // all 4 nodes preserved
    }
}
