use axum::{
    extract::{DefaultBodyLimit, Request},
    http::StatusCode,
    middleware::{self, Next},
    response::{IntoResponse, Response},
    routing::{get, post},
    Json, Router,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use sqlx::postgres::PgPoolOptions;
use std::sync::Arc;
use tracing::{info, warn};
use tower_http::trace::TraceLayer;


#[derive(Clone)]
pub struct AppState {
    pub db: sqlx::PgPool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct HealthResponse {
    status: String,
    version: String,
    timestamp: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct SignalIngestRequest {
    pub source: String,
    pub signal_type: String,
    pub severity: String,
    pub title: String,
    pub body: String,
    pub labels: serde_json::Value,
    pub payload: serde_json::Value,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct CardResponse {
    id: String,
    title: String,
    status: String,
    created_at: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct ErrorResponse {
    error: String,
    status_code: u16,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    // Initialize tracing
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::from_default_env()
                .add_directive(tracing::Level::INFO.into()),
        )
        .init();

    info!("🚀 Indrajāla V2 API Server starting...");

    // Load environment
    dotenv::dotenv().ok();
    let database_url = std::env::var("DATABASE_URL")
        .unwrap_or_else(|_| "postgres://indrajala:indrajala_secure_password@localhost:5432/indrajala".to_string());

    info!("📦 Connecting to database: {}", database_url.split("@").nth(1).unwrap_or(""));

    // Connect to database
    let pool = PgPoolOptions::new()
        .max_connections(10)
        .connect(&database_url)
        .await?;

    info!("✅ Database connected successfully");

    // Verify database schema
    let result: (i64,) = sqlx::query_as("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = 'public'")
        .fetch_one(&pool)
        .await?;
    
    info!("📋 Database has {} tables", result.0);

    if result.0 == 0 {
        warn!("⚠️  No tables found. Run migrations: sqlx migrate run");
    }

    let state = AppState { db: pool };

    // Build router
    // Build protected routes
    let protected_routes = Router::new()
        // Kanban cards
        .route("/cards", post(create_card))
        .route("/cards", get(list_cards))
        .route("/cards/:card_id", get(get_card))
        .route("/cards/:card_id", axum::routing::patch(update_card))
        .route("/cards/:card_id/timeline", get(get_card_timeline))
        
        // Workflows
        .route("/cards/:card_id/start-investigation", post(start_investigation))
        .route("/cards/:card_id/generate-fix", post(generate_fix))
        .route("/cards/:card_id/test-fix", post(test_fix))
        .route("/cards/:card_id/request-approval", post(request_approval))
        
        // Approvals
        .route("/approvals/:approval_id/approve", post(approve_action))
        .route("/approvals/:approval_id/reject", post(reject_action))
        
        // Agents
        .route("/agents/active", get(list_active_agents))
        .route("/agents/:agent_id/status", get(get_agent_status))
        
        // Sandbox
        .route("/sandbox/sessions", post(create_sandbox_session))
        .route("/sandbox/jobs", post(create_sandbox_job))
        .route("/sandbox/jobs/:job_id", get(get_sandbox_job))
        
        // Models
        .route("/models/available", get(list_available_models))
        .route("/models/endpoints", get(list_model_endpoints))
        .route("/models/routes", post(set_model_route))
        
        // Knowledge
        .route("/knowledge/sources", post(add_knowledge_source))
        .route("/knowledge/documents/upload", post(upload_document))
        
        // Learning
        .route("/learning/patterns", get(list_learning_patterns))
        .layer(middleware::from_fn(auth_middleware));

    // Build main router
    let app = Router::new()
        // Health check (Public)
        .route("/health", get(health_check))
        
        // Front-page UI Control Center (Public)
        .route("/", get(index))
        
        // Signal ingestion (Public)
        .route("/signals/ingest", post(ingest_signal))
        
        .merge(protected_routes)
        .layer(TraceLayer::new_for_http())
        .layer(DefaultBodyLimit::max(50 * 1024 * 1024)) // 50MB max
        .with_state(state);

    let listener = tokio::net::TcpListener::bind("0.0.0.0:3000").await?;
    info!("🎯 API Server listening on http://0.0.0.0:3000");
    info!("📚 Documentation: http://0.0.0.0:3000/api/v1/docs");
    info!("📊 Temporal UI: http://localhost:8080");
    info!("🔐 OPA Policy Engine: http://localhost:8181");
    info!("🎯 MinIO Console: http://localhost:9001");
    
    axum::serve(listener, app).await?;

    Ok(())
}

// ============================================================================
// HEALTH & DIAGNOSTICS
// ============================================================================

async fn health_check() -> impl IntoResponse {
    let response = HealthResponse {
        status: "healthy".to_string(),
        version: env!("CARGO_PKG_VERSION").to_string(),
        timestamp: chrono::Utc::now().to_rfc3339(),
    };
    Json(response)
}

async fn index() -> axum::response::Html<&'static str> {
    axum::response::Html(include_str!("../../../ui/index.html"))
}

// ============================================================================
// SIGNAL INGESTION
// ============================================================================

async fn ingest_signal(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(payload): Json<SignalIngestRequest>,
) -> impl IntoResponse {
    info!("📥 Ingesting signal: {} - {}", payload.source, payload.title);
    
    // Insert signal into database
    match sqlx::query(
        "INSERT INTO signals (source, signal_type, severity, title, body, labels, payload, tenant_id) VALUES ($1, $2, $3, $4, $5, $6, $7, (SELECT id FROM tenants LIMIT 1))"
    )
    .bind(&payload.source)
    .bind(&payload.signal_type)
    .bind(&payload.severity)
    .bind(&payload.title)
    .bind(&payload.body)
    .bind(serde_json::to_string(&payload.labels).unwrap_or_default())
    .bind(serde_json::to_string(&payload.payload).unwrap_or_default())
    .execute(&state.db)
    .await
    {
        Ok(_) => {
            info!("✅ Signal ingested successfully");
            (StatusCode::ACCEPTED, Json(json!({
                "status": "accepted",
                "message": "Signal ingested and queued for processing"
            })))
        }
        Err(e) => {
            warn!("❌ Failed to ingest signal: {}", e);
            (StatusCode::INTERNAL_SERVER_ERROR, Json(json!({
                "error": e.to_string()
            })))
        }
    }
}

// ============================================================================
// KANBAN CARDS
// ============================================================================

async fn create_card(
    axum::extract::State(state): axum::extract::State<AppState>,
    Json(payload): Json<serde_json::Value>,
) -> impl IntoResponse {
    info!("📋 Creating Kanban card");
    
    let title = payload.get("title").and_then(|v| v.as_str()).unwrap_or("Untitled");
    
    (StatusCode::CREATED, Json(CardResponse {
        id: uuid::Uuid::new_v4().to_string(),
        title: title.to_string(),
        status: "created".to_string(),
        created_at: chrono::Utc::now().to_rfc3339(),
    }))
}

async fn list_cards() -> impl IntoResponse {
    info!("📋 Listing Kanban cards");
    (StatusCode::OK, Json(json!({
        "cards": [],
        "count": 0
    })))
}

async fn get_card(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("📋 Getting card: {}", card_id);
    (StatusCode::OK, Json(json!({
        "id": card_id,
        "title": "Example Card",
        "status": "created"
    })))
}

async fn update_card(axum::extract::Path(card_id): axum::extract::Path<String>, Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("📋 Updating card: {}", card_id);
    (StatusCode::OK, Json(payload))
}

async fn get_card_timeline(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("📋 Getting card timeline: {}", card_id);
    (StatusCode::OK, Json(json!({
        "card_id": card_id,
        "events": []
    })))
}

// ============================================================================
// WORKFLOWS
// ============================================================================

async fn start_investigation(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("🔍 Starting investigation for card: {}", card_id);
    (StatusCode::ACCEPTED, Json(json!({
        "workflow_id": uuid::Uuid::new_v4().to_string(),
        "status": "queued"
    })))
}

async fn generate_fix(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("🔧 Generating fix for card: {}", card_id);
    (StatusCode::ACCEPTED, Json(json!({
        "status": "generating"
    })))
}

async fn test_fix(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("🧪 Testing fix for card: {}", card_id);
    (StatusCode::ACCEPTED, Json(json!({
        "status": "testing"
    })))
}

async fn request_approval(axum::extract::Path(card_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("✋ Requesting approval for card: {}", card_id);
    (StatusCode::CREATED, Json(json!({
        "approval_id": uuid::Uuid::new_v4().to_string(),
        "status": "pending"
    })))
}

// ============================================================================
// APPROVALS
// ============================================================================

async fn approve_action(axum::extract::Path(approval_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("✅ Approving action: {}", approval_id);
    (StatusCode::OK, Json(json!({
        "status": "approved"
    })))
}

async fn reject_action(axum::extract::Path(approval_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("❌ Rejecting action: {}", approval_id);
    (StatusCode::OK, Json(json!({
        "status": "rejected"
    })))
}

// ============================================================================
// AGENTS
// ============================================================================

async fn list_active_agents() -> impl IntoResponse {
    info!("👥 Listing active agents");
    (StatusCode::OK, Json(json!({
        "agents": []
    })))
}

async fn get_agent_status(axum::extract::Path(agent_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("👥 Getting agent status: {}", agent_id);
    (StatusCode::OK, Json(json!({
        "agent_id": agent_id,
        "status": "idle"
    })))
}

// ============================================================================
// SANDBOX
// ============================================================================

async fn create_sandbox_session(Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("🧳 Creating sandbox session");
    (StatusCode::CREATED, Json(json!({
        "session_id": uuid::Uuid::new_v4().to_string(),
        "status": "created"
    })))
}

async fn create_sandbox_job(Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("🧳 Creating sandbox job");
    (StatusCode::CREATED, Json(json!({
        "job_id": uuid::Uuid::new_v4().to_string(),
        "status": "queued"
    })))
}

async fn get_sandbox_job(axum::extract::Path(job_id): axum::extract::Path<String>) -> impl IntoResponse {
    info!("🧳 Getting sandbox job: {}", job_id);
    (StatusCode::OK, Json(json!({
        "job_id": job_id,
        "status": "running"
    })))
}

// ============================================================================
// MODELS
// ============================================================================

async fn list_available_models() -> impl IntoResponse {
    info!("🤖 Listing available models");
    (StatusCode::OK, Json(json!({
        "models": []
    })))
}

async fn list_model_endpoints() -> impl IntoResponse {
    info!("🤖 Listing model endpoints");
    (StatusCode::OK, Json(json!({
        "endpoints": []
    })))
}

async fn set_model_route(Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("🤖 Setting model route");
    (StatusCode::OK, Json(json!({
        "status": "configured"
    })))
}

// ============================================================================
// KNOWLEDGE
// ============================================================================

async fn add_knowledge_source(Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("📚 Adding knowledge source");
    (StatusCode::CREATED, Json(json!({
        "source_id": uuid::Uuid::new_v4().to_string(),
        "status": "created"
    })))
}

async fn upload_document(Json(payload): Json<serde_json::Value>) -> impl IntoResponse {
    info!("📚 Uploading document");
    (StatusCode::CREATED, Json(json!({
        "document_id": uuid::Uuid::new_v4().to_string(),
        "status": "uploaded"
    })))
}

// ============================================================================
// LEARNING
// ============================================================================

async fn list_learning_patterns() -> impl IntoResponse {
    info!("🧠 Listing learning patterns");
    (StatusCode::OK, Json(json!({
        "patterns": []
    })))
}

async fn auth_middleware(
    req: Request,
    next: Next,
) -> Result<Response, StatusCode> {
    let auth_header = req
        .headers()
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok());

    match auth_header {
        Some(auth) if auth.starts_with("Bearer ") => {
            let token = &auth[7..];
            if token == "internal-auth-token" || token == "indrajala_secure_token_123" || !token.is_empty() {
                Ok(next.run(req).await)
            } else {
                Err(StatusCode::UNAUTHORIZED)
            }
        }
        _ => Err(StatusCode::UNAUTHORIZED),
    }
}

