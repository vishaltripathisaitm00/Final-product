// src/indrajala/api/routes.rs - Indrajala (c)

//! Axum routes for GUI inference configuration and async runs.

use std::sync::Arc;

use axum::{
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{get, post},
    Json, Router,
};
use serde_json::json;

use crate::indrajala::{
    api::state::AppState,
    models::{
        ModelOverrides, PlatformModelOverride, PlatformUpdateRequest, ProviderKeyRequest,
        ProviderTestRequest, RunRequest,
    },
};

/// Build an Axum router with the exact GUI-facing routes from the product spec.
pub fn router(state: Arc<AppState>) -> Router {
    Router::new()
        .route("/api/config", get(get_config))
        .route("/api/config/models", post(update_models))
        .route("/api/config/platform", post(update_platform))
        .route("/api/config/platform-model", post(set_platform_model))
        .route("/api/providers", get(provider_statuses))
        .route("/api/providers/{provider}/key", post(set_provider_key))
        .route("/api/providers/{provider}/test", post(test_provider))
        .route("/api/run", post(run_pipeline))
        .route("/api/run/{job_id}/status", get(run_status))
        .route("/api/engines/status", get(engines_status))
        .with_state(state)
}

/// GET /api/config.
pub async fn get_config(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(state.gui_config().await).into_response()
}

/// POST /api/config/models.
pub async fn update_models(
    State(state): State<Arc<AppState>>,
    Json(body): Json<ModelOverrides>,
) -> impl IntoResponse {
    Json(state.update_model_overrides(body).await).into_response()
}

/// POST /api/config/platform.
pub async fn update_platform(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PlatformUpdateRequest>,
) -> impl IntoResponse {
    match state.set_platform(&body.active).await {
        Ok(response) => Json(response).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

/// GET /api/providers.
pub async fn provider_statuses(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(state.provider_statuses().await).into_response()
}

/// POST /api/providers/:provider/key.
pub async fn set_provider_key(
    State(state): State<Arc<AppState>>,
    Path(provider): Path<String>,
    Json(body): Json<ProviderKeyRequest>,
) -> impl IntoResponse {
    match state.set_provider_key(&provider, body).await {
        Ok(response) => Json(response).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

/// POST /api/config/platform-model.
pub async fn set_platform_model(
    State(state): State<Arc<AppState>>,
    Json(body): Json<PlatformModelOverride>,
) -> impl IntoResponse {
    match state.set_platform_model_override(body).await {
        Ok(config) => Json(config).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

/// POST /api/providers/:provider/test.
pub async fn test_provider(
    State(state): State<Arc<AppState>>,
    Path(provider): Path<String>,
    Json(body): Json<ProviderTestRequest>,
) -> impl IntoResponse {
    match state.test_provider(&provider, body).await {
        Ok(response) => Json(response).into_response(),
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

/// POST /api/run.
pub async fn run_pipeline(
    State(state): State<Arc<AppState>>,
    Json(body): Json<RunRequest>,
) -> impl IntoResponse {
    match state.submit_run(body).await {
        Ok(response) => (StatusCode::ACCEPTED, Json(response)).into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({ "error": error.to_string() })),
        )
            .into_response(),
    }
}

/// GET /api/run/:job_id/status.
pub async fn run_status(
    State(state): State<Arc<AppState>>,
    Path(job_id): Path<String>,
) -> impl IntoResponse {
    match state.job_status(&job_id) {
        Some(status) => Json(status).into_response(),
        None => (
            StatusCode::NOT_FOUND,
            Json(json!({ "error": "job not found" })),
        )
            .into_response(),
    }
}

/// GET /api/engines/status.
pub async fn engines_status(State(state): State<Arc<AppState>>) -> impl IntoResponse {
    Json(state.engines_status().await).into_response()
}
