use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum PageKind {
    Markdown,
    Frontmatter,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Page {
    pub id: String,
    pub source_id: String,
    pub slug: String,
    pub page_kind: PageKind,
    pub title: String,
    pub compiled_truth: String,
    pub timeline: Vec<String>,
    pub frontmatter: String,
    pub emotional_weight: f32,
    pub effective_date: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ContentChunk {
    pub page_id: String,
    pub chunk_index: usize,
    pub chunk_text: String,
    pub chunk_source: String,
    pub embedding: Option<Vec<f32>>,
    pub search_vector: Option<Vec<f32>>,
    pub symbol_name: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, Hash)]
pub enum LinkType {
    Founded,
    InvestedIn,
    Advises,
    WorksAt,
    Attended,
    PageRole,
    Mentions,
    DeployedOn,
    DependsOn,
    Exposes,
    ConfiguredBy,
    MonitoredBy,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum LinkSource {
    Markdown,
    Frontmatter,
    Manual,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Link {
    pub from_page_id: String,
    pub to_page_id: String,
    pub link_type: LinkType,
    pub context: String,
    pub link_source: LinkSource,
    pub origin_page_id: String,
    pub origin_field: Option<String>,
    pub valid_from: DateTime<Utc>,
    pub valid_until: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct TimelineEntry {
    pub page_id: String,
    pub entry_date: DateTime<Utc>,
    pub entry_text: String,
    pub entry_source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Fact {
    pub fact_text: String,
    pub source: String,
    pub confidence: f32,
    pub created_at: DateTime<Utc>,
    pub expires_at: Option<DateTime<Utc>>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CodeEdge {
    pub from_chunk_id: String,
    pub to_chunk_id: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ConceptNode {
    pub concept_id: String,
    pub name: String,
    pub description: String,
    pub linked_pages: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct EpisodicBufferEntry {
    pub event_text: String,
    pub utility_score: f32,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SurfacedIntent {
    pub intent_id: String,
    pub title: String,
    pub description: String,
    pub density: usize,
    pub acknowledged: bool,
}
