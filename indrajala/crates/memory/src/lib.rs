// crates/memory/src/lib.rs — INDRAJĀLA
//! Persistent agent and domain memory for the Indrajala SRE Neural Engine.
//!
//! Based on Section 15 & Section 21 of `indrajala_master_implementation_prompt.md`.
//!
//! Provides the complete memory lifecycle across:
//! - User Memory (Preferences, roles, reply style, verbosity)
//! - Service Memory (Service-specific knowledge, known issues, SLOs, dependencies)
//! - Incident Memory (Root causes, applied fixes, rollbacks, timelines)
//! - Runbook Memory (Reusable SRE runbooks)
//! - Decision Memory (Action calibration and conforming outcomes)
//! - Feedback Memory (User ratings and stylistic corrections)

use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use uuid::Uuid;

pub use rig_memory as conversation;

/// Errors surfaced by the memory subsystem.
#[derive(Debug, thiserror::Error)]
pub enum MemoryError {
    #[error("memory not found: {0}")]
    NotFound(String),
    #[error("store error: {0}")]
    Store(String),
}

pub type Result<T> = std::result::Result<T, MemoryError>;

// ==========================================
// 1. User Memory & Preferences
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct UserMemory {
    pub user_id: String,
    pub tenant_id: String,
    pub role: Option<String>,
    pub reply_mode: String,
    pub verbosity: String,
    pub language_level: String,
    pub include_commands: bool,
    pub include_risk: bool,
    pub include_rollback: bool,
    pub prefer_step_by_step: bool,
    pub updated_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default)]
pub struct UserMemoryStore {
    store: Arc<RwLock<HashMap<String, UserMemory>>>,
}

impl UserMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn save(&self, memory: UserMemory) {
        let mut w = self.store.write().unwrap();
        w.insert(memory.user_id.clone(), memory);
    }

    pub fn get(&self, user_id: &str) -> Option<UserMemory> {
        let r = self.store.read().unwrap();
        r.get(user_id).cloned()
    }
}

// ==========================================
// 2. Service Memory
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ServiceMemory {
    pub id: Uuid,
    pub tenant_id: String,
    pub service_name: String,
    pub namespace: Option<String>,
    pub cluster_name: Option<String>,
    pub known_issue: String,
    pub fix_summary: String,
    pub source: String,
    pub confidence: f32,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default)]
pub struct ServiceMemoryStore {
    store: Arc<RwLock<HashMap<Uuid, ServiceMemory>>>,
}

impl ServiceMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&self, mem: ServiceMemory) {
        let mut w = self.store.write().unwrap();
        w.insert(mem.id, mem);
    }

    pub fn find_by_service(&self, service_name: &str) -> Vec<ServiceMemory> {
        let r = self.store.read().unwrap();
        r.values()
            .filter(|m| m.service_name.eq_ignore_ascii_case(service_name))
            .cloned()
            .collect()
    }

    pub fn find_by_service_for_tenant(&self, service_name: &str, tenant_id: &str) -> Vec<ServiceMemory> {
        let r = self.store.read().unwrap();
        r.values()
            .filter(|m| {
                m.tenant_id == tenant_id && m.service_name.eq_ignore_ascii_case(service_name)
            })
            .cloned()
            .collect()
    }
}

// ==========================================
// 3. Incident Memory
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IncidentMemory {
    pub id: Uuid,
    pub tenant_id: String,
    pub incident_id: String,
    pub summary: String,
    pub root_cause: String,
    pub fix_applied: String,
    pub rollback_used: Option<String>,
    pub prevention: String,
    pub timeline: serde_json::Value,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default)]
pub struct IncidentMemoryStore {
    store: Arc<RwLock<HashMap<Uuid, IncidentMemory>>>,
}

impl IncidentMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&self, mem: IncidentMemory) {
        let mut w = self.store.write().unwrap();
        w.insert(mem.id, mem);
    }

    pub fn upsert_by_incident_id(&self, mut mem: IncidentMemory) {
        let mut w = self.store.write().unwrap();
        let existing_id = w
            .values()
            .find(|existing| existing.incident_id == mem.incident_id)
            .map(|existing| existing.id);
        if let Some(id) = existing_id {
            mem.id = id;
        }
        w.insert(mem.id, mem);
    }

    pub fn get_by_incident_id(&self, incident_id: &str) -> Option<IncidentMemory> {
        let r = self.store.read().unwrap();
        r.values().find(|m| m.incident_id == incident_id).cloned()
    }

    pub fn search_past_incidents(&self, query: &str) -> Vec<IncidentMemory> {
        self.search_past_incidents_for_tenant(query, None)
    }

    pub fn search_past_incidents_for_tenant(&self, query: &str, tenant_id: Option<&str>) -> Vec<IncidentMemory> {
        let r = self.store.read().unwrap();
        let query_lower = query.to_ascii_lowercase();
        let mut matched: Vec<(f64, IncidentMemory)> = r.values()
            .filter(|inc| tenant_id.map(|tenant| inc.tenant_id == tenant).unwrap_or(true))
            .map(|inc| {
                let text = format!("{} {} {}", inc.summary, inc.root_cause, inc.fix_applied);
                let score = jaccard_similarity(&text.to_ascii_lowercase(), &query_lower);
                (score, inc.clone())
            })
            .filter(|(score, _)| *score > 0.05)
            .collect();
        matched.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        matched.into_iter().map(|(_, inc)| inc).collect()
    }
}

// ==========================================
// 4. Runbook Memory
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct Runbook {
    pub id: Uuid,
    pub title: String,
    pub description: String,
    pub trigger_symptoms: Vec<String>,
    pub resolution_steps: Vec<String>,
    pub rollback_steps: Vec<String>,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone, Default)]
pub struct RunbookMemoryStore {
    store: Arc<RwLock<HashMap<Uuid, Runbook>>>,
}

impl RunbookMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&self, rb: Runbook) {
        let mut w = self.store.write().unwrap();
        w.insert(rb.id, rb);
    }

    pub fn get(&self, id: Uuid) -> Option<Runbook> {
        let r = self.store.read().unwrap();
        r.get(&id).cloned()
    }

    pub fn search(&self, symptom: &str) -> Vec<Runbook> {
        let r = self.store.read().unwrap();
        let symptom_lower = symptom.to_ascii_lowercase();
        r.values()
            .filter(|rb| {
                rb.trigger_symptoms
                    .iter()
                    .any(|s| s.to_ascii_lowercase().contains(&symptom_lower))
            })
            .cloned()
            .collect()
    }
}

// ==========================================
// 5. Decision & Feedback Memory
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct ActionDecision {
    pub id: Uuid,
    pub command: String,
    pub environment: String,
    pub was_successful: bool,
    pub execution_latency_ms: u64,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct UserFeedback {
    pub id: Uuid,
    pub request_id: Uuid,
    pub score: u8, // 1 to 5
    pub comments: Option<String>,
    pub preferred_style_adjustment: Option<String>,
    pub timestamp: DateTime<Utc>,
}

#[derive(Debug, Clone, Default)]
pub struct FeedbackMemoryStore {
    store: Arc<RwLock<Vec<UserFeedback>>>,
}

impl FeedbackMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record(&self, feedback: UserFeedback) {
        let mut w = self.store.write().unwrap();
        w.push(feedback);
    }

    pub fn list(&self) -> Vec<UserFeedback> {
        let r = self.store.read().unwrap();
        r.clone()
    }
}

#[derive(Debug, Clone, Default)]
pub struct DecisionMemoryStore {
    store: Arc<RwLock<Vec<ActionDecision>>>,
}

impl DecisionMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn record(&self, decision: ActionDecision) {
        let mut w = self.store.write().unwrap();
        w.push(decision);
    }

    pub fn get_success_rate(&self, command_substr: &str) -> Option<f64> {
        let r = self.store.read().unwrap();
        let matches: Vec<&ActionDecision> = r
            .iter()
            .filter(|d| d.command.contains(command_substr))
            .collect();
        if matches.is_empty() {
            return None;
        }
        let success = matches.iter().filter(|d| d.was_successful).count();
        Some(success as f64 / matches.len() as f64)
    }
}

// ==========================================
// 6. Learning Candidates
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum LearningCandidateStatus {
    Pending,
    Approved,
    Rejected,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct LearningCandidate {
    pub id: Uuid,
    pub tenant_id: String,
    pub candidate_type: String,
    pub title: String,
    pub summary: String,
    pub service_name: Option<String>,
    pub incident_id: Option<String>,
    pub proposed_changes: Vec<String>,
    pub evidence: Vec<String>,
    pub created_at: DateTime<Utc>,
    pub status: LearningCandidateStatus,
    pub approved_at: Option<DateTime<Utc>>,
    pub approved_by: Option<String>,
}

#[derive(Debug, Clone, Default)]
pub struct LearningCandidateStore {
    store: Arc<RwLock<HashMap<Uuid, LearningCandidate>>>,
}

impl LearningCandidateStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn add(&self, candidate: LearningCandidate) {
        let mut w = self.store.write().unwrap();
        w.insert(candidate.id, candidate);
    }

    pub fn get(&self, id: Uuid) -> Option<LearningCandidate> {
        let r = self.store.read().unwrap();
        r.get(&id).cloned()
    }

    pub fn list(&self) -> Vec<LearningCandidate> {
        let r = self.store.read().unwrap();
        let mut values: Vec<_> = r.values().cloned().collect();
        values.sort_by_key(|candidate| candidate.created_at);
        values
    }

    pub fn list_pending(&self) -> Vec<LearningCandidate> {
        self.list()
            .into_iter()
            .filter(|candidate| candidate.status == LearningCandidateStatus::Pending)
            .collect()
    }

    pub fn approve(&self, id: Uuid, approved_by: impl Into<String>) -> Result<LearningCandidate> {
        let mut w = self.store.write().unwrap();
        let candidate = w
            .get_mut(&id)
            .ok_or_else(|| MemoryError::NotFound(id.to_string()))?;
        candidate.status = LearningCandidateStatus::Approved;
        candidate.approved_at = Some(Utc::now());
        candidate.approved_by = Some(approved_by.into());
        Ok(candidate.clone())
    }
}

// ==========================================
// 7. Semantic Episodic Memory
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct MemoryRecord {
    pub id: String,
    pub session_id: String,
    pub user_query: String,
    pub agent_response: String,
    pub fact: String,
    pub created_at: DateTime<Utc>,
}

#[derive(Debug, Clone)]
pub struct MemoryHit {
    pub record: MemoryRecord,
    pub score: f64,
}

#[derive(Debug, Clone, Default)]
pub struct IndrajalaMemory {
    session_id: String,
    records: Vec<MemoryRecord>,
}

impl IndrajalaMemory {
    pub fn new(session_id: impl Into<String>) -> Self {
        Self {
            session_id: session_id.into(),
            records: Vec::new(),
        }
    }

    pub fn add(&mut self, user_query: impl Into<String>, agent_response: impl Into<String>) -> String {
        let user_query = user_query.into();
        let agent_response = agent_response.into();
        let id = Uuid::new_v4().to_string();
        let fact = format!("{user_query} {agent_response}");
        self.records.push(MemoryRecord {
            id: id.clone(),
            session_id: self.session_id.clone(),
            user_query,
            agent_response,
            fact,
            created_at: Utc::now(),
        });
        id
    }

    pub fn search(&self, query: &str, limit: usize) -> Vec<MemoryHit> {
        let query_tokens = tokens(query);
        let mut hits: Vec<MemoryHit> = self
            .records
            .iter()
            .map(|record| MemoryHit {
                score: jaccard(&query_tokens, &tokens(&record.fact)),
                record: record.clone(),
            })
            .filter(|hit| hit.score > 0.0)
            .collect();
        hits.sort_by(|a, b| {
            b.score
                .partial_cmp(&a.score)
                .unwrap_or(std::cmp::Ordering::Equal)
        });
        hits.truncate(limit);
        hits
    }

    pub fn update(&mut self, memory_id: &str, new_fact: impl Into<String>) -> Result<()> {
        let record = self
            .records
            .iter_mut()
            .find(|r| r.id == memory_id)
            .ok_or_else(|| MemoryError::NotFound(memory_id.to_string()))?;
        record.fact = new_fact.into();
        Ok(())
    }

    pub fn get_session_memories(&self) -> &[MemoryRecord] {
        &self.records
    }

    pub fn len(&self) -> usize {
        self.records.len()
    }

    pub fn is_empty(&self) -> bool {
        self.records.is_empty()
    }
}

// Helpers for semantic Jaccard similarity

fn tokens(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect()
}

fn jaccard(a: &[String], b: &[String]) -> f64 {
    if a.is_empty() || b.is_empty() {
        return 0.0;
    }
    let mut intersection = 0usize;
    for token in a {
        if b.contains(token) {
            intersection += 1;
        }
    }
    let union = a.len() + b.len() - intersection;
    if union == 0 {
        0.0
    } else {
        intersection as f64 / union as f64
    }
}

pub fn jaccard_similarity(a: &str, b: &str) -> f64 {
    jaccard(&tokens(a), &tokens(b))
}

// ==========================================
// 8. RAG and Runbooks Subsystem
// ==========================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct IngestedDocument {
    pub id: Uuid,
    pub tenant_id: String,
    pub filename: String,
    pub content: String,
    pub created_at: DateTime<Utc>,
    pub stale_flag: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct DocumentChunk {
    pub chunk_id: Uuid,
    pub document_id: Uuid,
    pub tenant_id: String,
    pub filename: String,
    pub text: String,
    pub vector: Vec<f32>,
    pub age_days: i64,
}

#[derive(Debug, Clone, Default)]
pub struct DocumentMemoryStore {
    documents: Arc<RwLock<HashMap<Uuid, IngestedDocument>>>,
    chunks: Arc<RwLock<Vec<DocumentChunk>>>,
}

impl DocumentMemoryStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn upload(&self, tenant_id: String, filename: String, content: String) -> IngestedDocument {
        let doc_id = Uuid::new_v4();
        let doc = IngestedDocument {
            id: doc_id,
            tenant_id: tenant_id.clone(),
            filename: filename.clone(),
            content: content.clone(),
            created_at: Utc::now(),
            stale_flag: false,
        };
        self.documents.write().unwrap().insert(doc_id, doc.clone());

        self.chunk_and_embed(doc_id, &tenant_id, &filename, &content, doc.created_at);

        doc
    }

    pub fn restore_document(&self, doc: IngestedDocument) {
        let doc_id = doc.id;
        let tenant_id = doc.tenant_id.clone();
        let filename = doc.filename.clone();
        let content = doc.content.clone();
        let created_at = doc.created_at;
        self.documents.write().unwrap().insert(doc_id, doc);
        self.chunk_and_embed(doc_id, &tenant_id, &filename, &content, created_at);
    }

    fn chunk_and_embed(
        &self,
        doc_id: Uuid,
        tenant_id: &str,
        filename: &str,
        content: &str,
        created_at: DateTime<Utc>,
    ) {
        let mut chunks_write = self.chunks.write().unwrap();
        let words: Vec<&str> = content.split_whitespace().collect();
        let chunk_size = 50; // words per chunk
        let age_days = Utc::now().signed_duration_since(created_at).num_days();
        for chunk_words in words.chunks(chunk_size) {
            let chunk_text = chunk_words.join(" ");
            let vector = generate_mock_embedding(&chunk_text);

            chunks_write.push(DocumentChunk {
                chunk_id: Uuid::new_v4(),
                document_id: doc_id,
                tenant_id: tenant_id.to_string(),
                filename: filename.to_string(),
                text: chunk_text,
                vector,
                age_days,
            });
        }
    }

    /// Hybrid Search & Reranking Engine
    /// Combines Dense Mock Embeddings (50%) + Sparse Jaccard Token Overlap (50%)
    /// and applies a recency-decay penalty for older records.
    pub fn search(&self, query: &str, limit: usize) -> Vec<DocumentChunk> {
        self.search_with_tenant(query, None, limit)
    }

    pub fn search_with_tenant(&self, query: &str, tenant_id: Option<&str>, limit: usize) -> Vec<DocumentChunk> {
        let query_vec = generate_mock_embedding(query);
        let chunks_read = self.chunks.read().unwrap();
        let mut scored: Vec<(f32, &DocumentChunk)> = chunks_read
            .iter()
            .filter(|chunk| {
                if let Some(t_id) = tenant_id {
                    chunk.tenant_id == t_id
                } else {
                    true
                }
            })
            .map(|chunk| {
                // 1. Dense Score (Cosine similarity of embeddings)
                let dense_score = cosine_similarity_embed(&chunk.vector, &query_vec);

                // 2. Sparse Score (Jaccard similarity of text tokens)
                let sparse_score = jaccard_similarity(&chunk.text, query) as f32;

                // 3. Recency Decay Penalty: -0.005 penalty per day of age
                let recency_penalty = (chunk.age_days as f32) * 0.005;

                // 4. Unified Hybrid Score
                let score = 0.5 * dense_score + 0.5 * sparse_score - recency_penalty;

                (score, chunk)
            })
            .collect();
        
        scored.sort_by(|a, b| b.0.partial_cmp(&a.0).unwrap_or(std::cmp::Ordering::Equal));
        scored
            .into_iter()
            .take(limit)
            .map(|(_, chunk)| chunk.clone())
            .collect()
    }

    pub fn index_all(&self) {
        let docs = self.documents.read().unwrap().clone();
        let mut chunks_write = self.chunks.write().unwrap();
        chunks_write.clear();
        for doc in docs.values() {
            let words: Vec<&str> = doc.content.split_whitespace().collect();
            let chunk_size = 50;
            for chunk_words in words.chunks(chunk_size) {
                let chunk_text = chunk_words.join(" ");
                let vector = generate_mock_embedding(&chunk_text);
                let age = Utc::now().signed_duration_since(doc.created_at).num_days();

                chunks_write.push(DocumentChunk {
                    chunk_id: Uuid::new_v4(),
                    document_id: doc.id,
                    tenant_id: doc.tenant_id.clone(),
                    filename: doc.filename.clone(),
                    text: chunk_text,
                    vector,
                    age_days: age,
                });
            }
        }
    }

    pub fn mark_stale(&self, doc_id: Uuid) {
        if let Some(doc) = self.documents.write().unwrap().get_mut(&doc_id) {
            doc.stale_flag = true;
        }
    }
}

pub fn generate_mock_embedding(text: &str) -> Vec<f32> {
    let mut vec = vec![0.0; 384];
    
    let vocab = [
        "pod", "pods", "node", "nodes", "oom", "oomkilled", "crash", "crashloopbackoff",
        "restart", "rollout", "deployment", "deployments", "service", "services",
        "namespace", "namespaces", "cluster", "clusters", "status", "ready", "health",
        "unhealthy", "error", "failed", "warning", "critical", "info", "debug",
        "logs", "events", "ingress", "route", "routes", "pvc", "pv", "volume",
        "memory", "cpu", "disk", "storage", "latency", "traffic", "load", "budget",
        "prometheus", "grafana", "loki", "jaeger", "slo", "sli", "alert", "incident",
        "healing", "remediation", "rollback", "backup", "security", "drift", "audit",
        "policy", "port", "host", "ssh", "kubectl", "openshift", "kubernetes",
        "database", "postgres", "redis", "nginx", "loadbalancer", "configmap",
        "secret", "auth", "token", "role", "admin", "viewer", "permissions", "user"
    ];

    let words: Vec<String> = text.split(|c: char| !c.is_alphanumeric())
        .filter(|t| !t.is_empty())
        .map(|t| t.to_lowercase())
        .collect();

    for word in &words {
        if let Some(pos) = vocab.iter().position(|&x| x == word) {
            vec[pos] += 2.0;
        }
    }

    let mut hash = 5381u64;
    for byte in text.bytes() {
        hash = ((hash << 5).wrapping_add(hash)).wrapping_add(byte as u64);
    }
    let mut seed = hash;
    for (i, val) in vec.iter_mut().enumerate() {
        seed = seed.wrapping_mul(6364136223846793005).wrapping_add(1442695040888963407);
        let hash_val = ((seed & 0xFFFFFFFF) as f32) / 4294967295.0f32 - 0.5;
        if i < vocab.len() {
            *val = 0.75 * (*val) + 0.25 * hash_val;
        } else {
            *val = hash_val;
        }
    }

    let sum: f32 = vec.iter().map(|x| x * x).sum();
    let norm = sum.sqrt();
    if norm > 0.0 {
        for val in vec.iter_mut() {
            *val /= norm;
        }
    }
    vec
}

fn cosine_similarity_embed(a: &[f32], b: &[f32]) -> f32 {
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
    fn test_user_memory_store() {
        let store = UserMemoryStore::new();
        let memory = UserMemory {
            user_id: "user123".to_string(),
            tenant_id: "tenant-abc".to_string(),
            role: Some("SRE".to_string()),
            reply_mode: "Sre".to_string(),
            verbosity: "normal".to_string(),
            language_level: "expert".to_string(),
            include_commands: true,
            include_risk: true,
            include_rollback: true,
            prefer_step_by_step: true,
            updated_at: Utc::now(),
        };
        store.save(memory.clone());
        let retrieved = store.get("user123").unwrap();
        assert_eq!(retrieved.role, Some("SRE".to_string()));
    }

    #[test]
    fn test_runbook_memory_search() {
        let store = RunbookMemoryStore::new();
        let rb = Runbook {
            id: Uuid::new_v4(),
            title: "Remediate OOMKilled Pod".to_string(),
            description: "Steps to address OutOfMemory container crash".to_string(),
            trigger_symptoms: vec!["OOMKilled".to_string(), "OutOfMemory".to_string()],
            resolution_steps: vec!["kubectl set resources ...".to_string()],
            rollback_steps: vec![],
            created_at: Utc::now(),
        };
        store.add(rb);
        let results = store.search("OOMKilled");
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].title, "Remediate OOMKilled Pod");
    }

    #[test]
    fn test_decision_memory() {
        let store = DecisionMemoryStore::new();
        let decision = ActionDecision {
            id: Uuid::new_v4(),
            command: "kubectl rollout restart deploy/api".to_string(),
            environment: "Prod".to_string(),
            was_successful: true,
            execution_latency_ms: 1200,
            timestamp: Utc::now(),
        };
        store.record(decision);
        let rate = store.get_success_rate("rollout restart").unwrap();
        assert_eq!(rate, 1.0);
    }

    #[test]
    fn test_feedback_memory() {
        let store = FeedbackMemoryStore::new();
        let feedback = UserFeedback {
            id: Uuid::new_v4(),
            request_id: Uuid::new_v4(),
            score: 5,
            comments: Some("Excellent resolution plan".to_string()),
            preferred_style_adjustment: Some("Sre".to_string()),
            timestamp: Utc::now(),
        };
        store.record(feedback.clone());
        let list = store.list();
        assert_eq!(list.len(), 1);
        assert_eq!(list[0].score, 5);
    }

    #[test]
    fn test_learning_candidate_memory() {
        let store = LearningCandidateStore::new();
        let id = Uuid::new_v4();
        store.add(LearningCandidate {
            id,
            tenant_id: "tenant-a".to_string(),
            candidate_type: "runbook".to_string(),
            title: "Promote payment recovery runbook".to_string(),
            summary: "CrashLoop remediation should become a reviewed runbook".to_string(),
            service_name: Some("payment".to_string()),
            incident_id: Some("INC-42".to_string()),
            proposed_changes: vec!["Add rollback section".to_string()],
            evidence: vec!["incident=INC-42".to_string()],
            created_at: Utc::now(),
            status: LearningCandidateStatus::Pending,
            approved_at: None,
            approved_by: None,
        });

        assert_eq!(store.list_pending().len(), 1);
        let approved = store.approve(id, "operator").expect("candidate approved");
        assert_eq!(approved.status, LearningCandidateStatus::Approved);
        assert_eq!(approved.approved_by.as_deref(), Some("operator"));
    }

    #[test]
    fn test_document_memory_store() {
        let store = DocumentMemoryStore::new();
        let doc = store.upload("default".to_string(), "runbook-k8s.txt".to_string(), "Kubernetes cluster is failing with OOMKilled pods".to_string());
        assert_eq!(doc.filename, "runbook-k8s.txt");
        let results = store.search("Kubernetes", 1);
        assert_eq!(results.len(), 1);
        assert_eq!(results[0].filename, "runbook-k8s.txt");

        store.index_all();
        store.mark_stale(doc.id);
    }
}
