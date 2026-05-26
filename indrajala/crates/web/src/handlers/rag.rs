use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    response::IntoResponse,
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;
use uuid::Uuid;

use crate::models::{audit, persist_state_record, require_role, AppState, UserRole};

#[derive(Debug, Deserialize)]
pub struct DocumentUploadRequest {
    pub filename: String,
    pub content: String,
    pub tenant_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct SearchQueryParams {
    pub q: String,
    pub limit: Option<usize>,
}

#[derive(Debug, Deserialize)]
pub struct RunbookCreateRequest {
    pub title: String,
    pub description: String,
    pub trigger_symptoms: Vec<String>,
    pub resolution_steps: Vec<String>,
    pub rollback_steps: Vec<String>,
}

#[derive(Debug, Deserialize)]
pub struct RunbookUpdateRequest {
    pub title: Option<String>,
    pub description: Option<String>,
    pub trigger_symptoms: Option<Vec<String>>,
    pub resolution_steps: Option<Vec<String>>,
    pub rollback_steps: Option<Vec<String>>,
}

// 1. Document Upload
pub(crate) async fn post_document_upload_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<DocumentUploadRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let tenant_id = body.tenant_id.unwrap_or_else(|| "default".to_string());
    let doc = state
        .document_memory_store
        .upload(tenant_id, body.filename, body.content);
    persist_state_record(&state, "documents", &doc.id.to_string(), &doc);

    audit(
        &state,
        &session.username,
        &session.role,
        "DOCUMENT_UPLOAD_PHASE7",
        &format!("doc:{}", doc.id),
        true,
    );

    (StatusCode::CREATED, Json(doc)).into_response()
}

// 2. Re-trigger Vector Indexing
pub(crate) async fn post_documents_index_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    state.document_memory_store.index_all();

    audit(
        &state,
        &session.username,
        &session.role,
        "DOCUMENTS_INDEX_ALL_PHASE7",
        "system-docs",
        true,
    );

    (
        StatusCode::OK,
        Json(json!({ "status": "indexing complete" })),
    )
        .into_response()
}

// 3. Search Relevant Runbooks, Docs, and Past Incidents
pub(crate) async fn get_runbooks_search_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Query(params): Query<SearchQueryParams>,
) -> impl IntoResponse {
    let _session = match require_role(&state, &headers, UserRole::Viewer).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let limit = params.limit.unwrap_or(5);

    // Document Chunks Search (Vector Cosine Similarity)
    let chunks = state.document_memory_store.search(&params.q, limit);

    // Stale Docs Flagging & Citation tracing
    let doc_hits: Vec<serde_json::Value> = chunks
        .into_iter()
        .map(|c| {
            json!({
                "chunk_id": c.chunk_id,
                "document_id": c.document_id,
                "source": c.filename,
                "text": c.text,
                "stale": c.age_days > 30,
                "age_days": c.age_days,
            })
        })
        .collect();

    // Runbook search by symptoms
    let runbooks = state.runbook_memory_store.search(&params.q);

    // Past incidents matching
    let incidents = state.incident_memory_store.search_past_incidents(&params.q);

    (
        StatusCode::OK,
        Json(json!({
            "query": params.q,
            "relevant_runbooks": runbooks,
            "matched_past_incidents": incidents,
            "traceable_documents": doc_hits,
        })),
    )
        .into_response()
}

// 4. Create Runbook
pub(crate) async fn post_runbook_create_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(body): Json<RunbookCreateRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let runbook = indrajala_memory::Runbook {
        id: Uuid::new_v4(),
        title: body.title,
        description: body.description,
        trigger_symptoms: body.trigger_symptoms,
        resolution_steps: body.resolution_steps,
        rollback_steps: body.rollback_steps,
        created_at: Utc::now(),
    };

    state.runbook_memory_store.add(runbook.clone());
    persist_state_record(&state, "runbooks", &runbook.id.to_string(), &runbook);

    audit(
        &state,
        &session.username,
        &session.role,
        "RUNBOOK_CREATE_PHASE7",
        &format!("runbook:{}", runbook.id),
        true,
    );

    (StatusCode::CREATED, Json(runbook)).into_response()
}

// 5. Update Runbook
pub(crate) async fn patch_runbook_update_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Path(runbook_id): Path<Uuid>,
    Json(body): Json<RunbookUpdateRequest>,
) -> impl IntoResponse {
    let session = match require_role(&state, &headers, UserRole::Admin).await {
        Ok(session) => session,
        Err(error) => return error.into_response(),
    };

    let existing = match state.runbook_memory_store.get(runbook_id) {
        Some(rb) => rb,
        None => {
            return (
                StatusCode::NOT_FOUND,
                Json(json!({ "error": "Runbook not found" })),
            )
                .into_response()
        }
    };

    let updated = indrajala_memory::Runbook {
        id: existing.id,
        title: body.title.unwrap_or(existing.title),
        description: body.description.unwrap_or(existing.description),
        trigger_symptoms: body.trigger_symptoms.unwrap_or(existing.trigger_symptoms),
        resolution_steps: body.resolution_steps.unwrap_or(existing.resolution_steps),
        rollback_steps: body.rollback_steps.unwrap_or(existing.rollback_steps),
        created_at: existing.created_at,
    };

    state.runbook_memory_store.add(updated.clone());
    persist_state_record(&state, "runbooks", &updated.id.to_string(), &updated);

    audit(
        &state,
        &session.username,
        &session.role,
        "RUNBOOK_UPDATE_PHASE7",
        &format!("runbook:{}", runbook_id),
        true,
    );

    (StatusCode::OK, Json(updated)).into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::backend::BackendControlPlane;
    use crate::models::SecuritySettings;
    use crate::models::SessionInfo;
    use crate::terminal_subsystem::TerminalSubsystem;
    use indrajala_agents::indrajala::InferenceAppState;
    use indrajala_core::{
        AiMode, IdempotencyStore, IndrajalaConfig, PrerequisiteManager, RuntimeMetrics,
        VersionUpdateManager,
    };
    use indrajala_evidence::{EvidenceCollector, EvidenceStore};
    use indrajala_hardening::HardeningProfileRegistry;
    use indrajala_healing::HealingExecutor;
    use indrajala_narada::NaradaEngine;
    use indrajala_narada_local::NaradaLocalAdapter;
    use indrajala_oracle::OracleEngine;
    use indrajala_reporting::{ReportDispatcher, ReportStore, ReportTemplate};
    use indrajala_security::{AuthManager, MasterKey};
    use indrajala_storage::IndrajalaStorage;
    use indrajala_terminal::{InMemoryBackupStore, SessionManager, SshConnectionStore};
    use tokio::sync::{broadcast, RwLock};

    fn test_state() -> Arc<AppState> {
        let root =
            std::env::temp_dir().join(format!("indrajala-rag-tests-{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&root).unwrap();
        let storage = Arc::new(IndrajalaStorage::new_temp().expect("temp storage"));
        let mut config = IndrajalaConfig::default();
        config.storage.sqlite_path = root.join("state.sqlite3");
        config.storage.lmdb_path = root.join("lmdb");
        let config = Arc::new(config);
        let auth_manager = Arc::new(AuthManager::new(
            Arc::new(MasterKey::generate(1).expect("master key")),
            5,
            3600,
        ));
        let narada = Arc::new(NaradaEngine::new(storage.clone()));
        let oracle = OracleEngine::new(storage.clone());
        let (event_bus, _) = broadcast::channel(16);
        let evidence_store = Arc::new(EvidenceStore::new(storage.clone()));
        let report_store = Arc::new(
            ReportStore::new(storage.clone(), root.join("reports")).expect("report store"),
        );
        let terminal = Arc::new(TerminalSubsystem {
            ssh_store: Arc::new(SshConnectionStore::new(storage.clone())),
            session_manager: Arc::new(SessionManager::new()),
            backup_store: Arc::new(InMemoryBackupStore::new()),
            hardening_registry: Arc::new(HardeningProfileRegistry::new()),
            evidence_store: evidence_store.clone(),
            evidence_collector: Arc::new(EvidenceCollector::new(evidence_store)),
            report_store,
            report_dispatcher: Arc::new(ReportDispatcher::new()),
            report_template: Arc::new(ReportTemplate::default()),
            narada_local: Arc::new(NaradaLocalAdapter::from_env()),
            idempotency: Arc::new(IdempotencyStore::default()),
            ai_mode: AiMode::Local,
        });

        let mut sessions = std::collections::HashMap::new();
        sessions.insert(
            "test-token".to_string(),
            SessionInfo {
                user_id: "test-user-id".to_string(),
                username: "test-user".to_string(),
                role: UserRole::Admin,
                expires_at: chrono::Utc::now() + chrono::Duration::minutes(30),
            },
        );

        Arc::new(AppState {
            config,
            storage,
            auth_manager,
            narada,
            oracle,
            event_bus,
            platforms: Arc::new(RwLock::new(Default::default())),
            platform_sync_tasks: Arc::new(RwLock::new(Default::default())),
            users: Arc::new(RwLock::new(Default::default())),
            sessions: Arc::new(RwLock::new(sessions)),
            security: Arc::new(RwLock::new(SecuritySettings::default())),
            audit: Arc::new(RwLock::new(Vec::new())),
            runtime_events: Arc::new(RwLock::new(Vec::new())),
            healing_executor: Arc::new(HealingExecutor::default()),
            healing_plans: Arc::new(RwLock::new(Default::default())),
            healing_executions: Arc::new(RwLock::new(Vec::new())),
            backend: Arc::new(RwLock::new(BackendControlPlane::default())),
            prerequisites: Arc::new(PrerequisiteManager::new(root.join("prerequisites"))),
            version_updates: Arc::new(VersionUpdateManager::new()),
            metrics: Arc::new(RuntimeMetrics::new()),
            ai_engine: Arc::new(InferenceAppState::from_env()),
            terminal,
            conversations: Arc::new(RwLock::new(Default::default())),
            messages: Arc::new(RwLock::new(Default::default())),
            agent_runs: Arc::new(RwLock::new(Default::default())),
            user_memory_store: Arc::new(indrajala_memory::UserMemoryStore::new()),
            service_memory_store: Arc::new(indrajala_memory::ServiceMemoryStore::new()),
            decision_memory_store: Arc::new(indrajala_memory::DecisionMemoryStore::new()),
            learning_candidate_store: Arc::new(indrajala_memory::LearningCandidateStore::new()),
            feedback_memory_store: Arc::new(indrajala_memory::FeedbackMemoryStore::new()),
            document_memory_store: Arc::new(indrajala_memory::DocumentMemoryStore::new()),
            runbook_memory_store: Arc::new(indrajala_memory::RunbookMemoryStore::new()),
            incident_memory_store: Arc::new(indrajala_memory::IncidentMemoryStore::new()),
        })
    }

    #[tokio::test]
    async fn test_rag_and_runbooks_lifecycle() {
        let state = test_state();
        let mut headers = HeaderMap::new();
        headers.insert("authorization", "Bearer test-token".parse().unwrap());

        // 1. Upload a document
        let upload = DocumentUploadRequest {
            filename: "oom-guide.md".to_string(),
            content: "OutOfMemory container crash can be resolved by increasing resource limits."
                .to_string(),
            tenant_id: Some("default".to_string()),
        };
        let res1 =
            post_document_upload_handler(State(state.clone()), headers.clone(), Json(upload))
                .await
                .into_response();
        assert_eq!(res1.status(), StatusCode::CREATED);

        // 2. Index documents
        let res2 = post_documents_index_handler(State(state.clone()), headers.clone())
            .await
            .into_response();
        assert_eq!(res2.status(), StatusCode::OK);

        // 3. Create a Runbook
        let create = RunbookCreateRequest {
            title: "Fix OOMKilled Pod".to_string(),
            description: "Guide for SREs".to_string(),
            trigger_symptoms: vec!["OOMKilled".to_string()],
            resolution_steps: vec!["Scale up limits".to_string()],
            rollback_steps: vec![],
        };
        let res3 = post_runbook_create_handler(State(state.clone()), headers.clone(), Json(create))
            .await
            .into_response();
        assert_eq!(res3.status(), StatusCode::CREATED);

        // Parse runbook ID
        let body_bytes = axum::body::to_bytes(res3.into_body(), 10000).await.unwrap();
        let runbook: indrajala_memory::Runbook = serde_json::from_slice(&body_bytes).unwrap();

        // 4. Update the Runbook
        let update = RunbookUpdateRequest {
            title: Some("Fix OOMKilled Pod v2".to_string()),
            description: None,
            trigger_symptoms: None,
            resolution_steps: None,
            rollback_steps: None,
        };
        let res4 = patch_runbook_update_handler(
            State(state.clone()),
            headers.clone(),
            Path(runbook.id),
            Json(update),
        )
        .await
        .into_response();
        assert_eq!(res4.status(), StatusCode::OK);

        // 5. Search
        let query = SearchQueryParams {
            q: "OOMKilled".to_string(),
            limit: Some(5),
        };
        let res5 = get_runbooks_search_handler(State(state.clone()), headers.clone(), Query(query))
            .await
            .into_response();
        assert_eq!(res5.status(), StatusCode::OK);
    }
}
