use std::path::{Path, PathBuf};
use std::sync::Arc;

use axum::extract::{Multipart, Path as AxumPath, State};
use axum::http::{header, HeaderMap, StatusCode};
use axum::response::IntoResponse;
use axum::Json;
use indrajala_documentation::ai_pipeline::RegenerationContext;
use indrajala_documentation::diagrams::c4::{render_platform_overview, PlatformNode};
use indrajala_documentation::diagrams::mermaid::{render_mermaid_png, render_mermaid_svg};
use indrajala_documentation::{
    ArtifactFormat, CalloutTone, Document, DocumentEngine, DocumentTemplate, GeneratedArtifact,
    MetricCard, PdfBackend, RenderOptions, Section, SectionBlock,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use uuid::Uuid;

use crate::models::{require_role, AppState, UserRole};

#[derive(Debug, Deserialize)]
pub struct GenerateDocumentRequest {
    pub document: Document,
    pub format: ArtifactFormat,
    #[serde(default)]
    pub pdf_backend: Option<PdfBackendRequest>,
    #[serde(default)]
    pub store: bool,
}

#[derive(Debug, Deserialize)]
pub struct ExportDocumentRequest {
    pub document: Document,
    pub format: ArtifactFormat,
    #[serde(default)]
    pub pdf_backend: Option<PdfBackendRequest>,
}

#[derive(Debug, Deserialize)]
pub struct ImportDocumentRequest {
    pub path: String,
}

#[derive(Debug, Deserialize)]
pub struct RegenerateDocumentRequest {
    pub path: String,
    pub instruction: String,
    pub output_format: ArtifactFormat,
    #[serde(default)]
    pub live_context: Option<Value>,
    #[serde(default)]
    pub pdf_backend: Option<PdfBackendRequest>,
}

#[derive(Debug, Deserialize)]
pub struct GenerateFromChatRequest {
    pub goal: String,
    #[serde(default)]
    pub chat_context: Value,
    #[serde(default = "default_pdf_format")]
    pub format: ArtifactFormat,
    #[serde(default)]
    pub pdf_backend: Option<PdfBackendRequest>,
}

#[derive(Debug, Deserialize)]
pub struct RenderDiagramRequest {
    pub source: String,
    #[serde(default = "default_mermaid_type")]
    pub diagram_type: String,
    #[serde(default = "default_svg_format")]
    pub format: String,
}

#[derive(Debug, Clone, Copy, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PdfBackendRequest {
    Ironpress,
    RenderReport,
}

impl From<PdfBackendRequest> for PdfBackend {
    fn from(value: PdfBackendRequest) -> Self {
        match value {
            PdfBackendRequest::Ironpress => Self::Ironpress,
            PdfBackendRequest::RenderReport => Self::RenderReport,
        }
    }
}

#[derive(Debug, Serialize)]
pub struct GeneratedDocumentRef {
    pub id: Option<Uuid>,
    pub title: String,
    pub filename: String,
    pub format: ArtifactFormat,
    pub mime: &'static str,
    pub size_bytes: u64,
    pub download_url: Option<String>,
}

#[derive(Debug, Serialize)]
pub struct GenerateDocumentResponse {
    pub document: GeneratedDocumentRef,
}

#[derive(Debug, Serialize)]
pub struct ImportDocumentResponse {
    pub title: String,
    pub source_format: String,
    pub plain_text: String,
    pub markdown: Option<String>,
    pub html: Option<String>,
    pub metadata: std::collections::BTreeMap<String, String>,
}

pub async fn generate_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<GenerateDocumentRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }

    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let options = render_options(req.pdf_backend);
    let artifact = match engine.render(&req.document, req.format, &options) {
        Ok(artifact) => artifact,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_render_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };

    let response = if req.store {
        match store_artifact(&engine, artifact, &req.document, None) {
            Ok(reference) => reference,
            Err(response) => return response.into_response(),
        }
    } else {
        artifact_ref(None, &req.document.title, &artifact)
    };

    Json(GenerateDocumentResponse { document: response }).into_response()
}

pub async fn generate_from_chat_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<GenerateFromChatRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }

    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let document = build_chat_document(&state, &req.goal, &req.chat_context).await;
    let options = render_options(req.pdf_backend);
    let artifact = match engine.render(&document, req.format, &options) {
        Ok(artifact) => artifact,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_render_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };
    let response = match store_artifact(&engine, artifact, &document, Some(req.goal)) {
        Ok(reference) => reference,
        Err(response) => return response.into_response(),
    };

    Json(GenerateDocumentResponse { document: response }).into_response()
}

pub async fn import_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<ImportDocumentRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let path = PathBuf::from(&req.path);
    if let Err(response) = validate_import_path(&path) {
        return response.into_response();
    }

    match engine.import_path(&path) {
        Ok(imported) => Json(ImportDocumentResponse {
            title: imported.title,
            source_format: imported.source_format,
            plain_text: imported.plain_text,
            markdown: imported.markdown,
            html: imported.html,
            metadata: imported.metadata,
        })
        .into_response(),
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "document_import_failed", "detail": error.to_string()})),
        )
            .into_response(),
    }
}

pub async fn regenerate_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<RegenerateDocumentRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let path = PathBuf::from(&req.path);
    if let Err(response) = validate_import_path(&path) {
        return response.into_response();
    }

    let imported = match engine.import_path(&path) {
        Ok(imported) => imported,
        Err(error) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": "document_import_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };
    let mut context = RegenerationContext::new(&req.instruction);
    if let Some(live_context) = req.live_context {
        context = context.with_live_context(live_context);
    }
    let document = engine.regenerate(&imported, &context);
    let options = render_options(req.pdf_backend);
    let artifact = match engine.render(&document, req.output_format, &options) {
        Ok(artifact) => artifact,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_render_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };
    let response = match store_artifact(&engine, artifact, &document, Some(req.instruction)) {
        Ok(reference) => reference,
        Err(response) => return response.into_response(),
    };

    Json(GenerateDocumentResponse { document: response }).into_response()
}

/// True browser upload + regenerate. Accepts a `multipart/form-data` body with
/// a `file` part plus `instruction`, `output_format`, and optional `pdf_backend`
/// text parts — the real-world counterpart of the JSON path-based handler.
pub async fn upload_and_regenerate_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    mut multipart: Multipart,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };

    let mut file_bytes: Option<Vec<u8>> = None;
    let mut file_name = String::from("upload");
    let mut instruction = String::new();
    let mut output_format = ArtifactFormat::Pdf;
    let mut pdf_backend: Option<PdfBackendRequest> = None;

    loop {
        let field = match multipart.next_field().await {
            Ok(Some(field)) => field,
            Ok(None) => break,
            Err(error) => {
                return (
                    StatusCode::BAD_REQUEST,
                    Json(json!({"error": "multipart_error", "detail": error.to_string()})),
                )
                    .into_response()
            }
        };
        // Borrow the field's metadata as owned strings before `bytes()`/`text()`
        // consume the field.
        let name = field.name().unwrap_or_default().to_string();
        let part_filename = field.file_name().map(|value| value.to_string());
        match name.as_str() {
            "file" => {
                if let Some(value) = part_filename {
                    if !value.trim().is_empty() {
                        file_name = value;
                    }
                }
                match field.bytes().await {
                    Ok(bytes) => file_bytes = Some(bytes.to_vec()),
                    Err(error) => {
                        return (
                            StatusCode::BAD_REQUEST,
                            Json(json!({"error": "file_read_failed", "detail": error.to_string()})),
                        )
                            .into_response()
                    }
                }
            }
            "instruction" => instruction = field.text().await.unwrap_or_default(),
            "output_format" => {
                let raw = field.text().await.unwrap_or_default().to_ascii_lowercase();
                if let Ok(format) = serde_json::from_value::<ArtifactFormat>(Value::String(raw)) {
                    output_format = format;
                }
            }
            "pdf_backend" => {
                let raw = field.text().await.unwrap_or_default().to_ascii_lowercase();
                pdf_backend = serde_json::from_value::<PdfBackendRequest>(Value::String(raw)).ok();
            }
            _ => {
                let _ = field.bytes().await;
            }
        }
    }

    let Some(bytes) = file_bytes else {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "missing_file", "detail": "multipart field 'file' is required"})),
        )
            .into_response();
    };
    if instruction.trim().is_empty() {
        return (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "missing_instruction", "detail": "field 'instruction' is required"})),
        )
            .into_response();
    }

    // Persist the upload so the extension-based importer can dispatch on it,
    // then clean up regardless of outcome.
    let extension = Path::new(&file_name)
        .extension()
        .and_then(|ext| ext.to_str())
        .unwrap_or("bin");
    let tmp_path =
        std::env::temp_dir().join(format!("indrajala-upload-{}.{extension}", Uuid::new_v4()));
    if let Err(error) = tokio::fs::write(&tmp_path, &bytes).await {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "upload_persist_failed", "detail": error.to_string()})),
        )
            .into_response();
    }
    let import_result = engine.import_path(&tmp_path);
    let _ = tokio::fs::remove_file(&tmp_path).await;

    let imported = match import_result {
        Ok(imported) => imported,
        Err(error) => {
            return (
                StatusCode::BAD_REQUEST,
                Json(json!({"error": "document_import_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };

    let context = RegenerationContext::new(&instruction);
    let document = engine.regenerate(&imported, &context);
    let options = render_options(pdf_backend);
    let artifact = match engine.render(&document, output_format, &options) {
        Ok(artifact) => artifact,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_render_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };
    let response = match store_artifact(&engine, artifact, &document, Some(instruction)) {
        Ok(reference) => reference,
        Err(response) => return response.into_response(),
    };

    Json(GenerateDocumentResponse { document: response }).into_response()
}

pub async fn export_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<ExportDocumentRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let options = render_options(req.pdf_backend);
    let artifact = match engine.render(&req.document, req.format, &options) {
        Ok(artifact) => artifact,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_render_failed", "detail": error.to_string()})),
            )
                .into_response()
        }
    };
    let response = match store_artifact(&engine, artifact, &req.document, None) {
        Ok(reference) => reference,
        Err(response) => return response.into_response(),
    };

    Json(GenerateDocumentResponse { document: response }).into_response()
}

pub async fn list_templates_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    Json(json!({
        "templates": [
            DocumentTemplate::default(),
            DocumentTemplate {
                id: "hld".to_string(),
                name: "High Level Design".to_string(),
                description: "Architecture overview with C4-style platform topology".to_string(),
                preferred_pdf_backend: "ironpress".to_string(),
            },
            DocumentTemplate {
                id: "audit".to_string(),
                name: "Compliance Audit".to_string(),
                description: "Evidence-backed audit report with findings and recommendations".to_string(),
                preferred_pdf_backend: "renderreport".to_string(),
            }
        ]
    }))
    .into_response()
}

pub async fn history_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let Some(store) = engine.store() else {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_store_unavailable"})),
        )
            .into_response();
    };
    Json(store.list()).into_response()
}

pub async fn download_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<Uuid>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let Some(store) = engine.store() else {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_store_unavailable"})),
        )
            .into_response();
    };
    match store.read(id) {
        Ok((record, bytes)) => (
            StatusCode::OK,
            [
                (header::CONTENT_TYPE, record.format.mime().to_string()),
                (
                    header::CONTENT_DISPOSITION,
                    format!(
                        "attachment; filename=\"{}.{}\"",
                        slug(&record.title),
                        record.format.extension()
                    ),
                ),
            ],
            bytes,
        )
            .into_response(),
        Err(error) => (
            StatusCode::NOT_FOUND,
            Json(json!({"error": "document_not_found", "detail": error.to_string()})),
        )
            .into_response(),
    }
}

pub async fn delete_document_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    AxumPath(id): AxumPath<Uuid>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Admin).await {
        return response.into_response();
    }
    let engine = match engine(&state) {
        Ok(engine) => engine,
        Err(response) => return response.into_response(),
    };
    let Some(store) = engine.store() else {
        return (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_store_unavailable"})),
        )
            .into_response();
    };
    match store.delete(id) {
        Ok(()) => StatusCode::NO_CONTENT.into_response(),
        Err(error) => (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_delete_failed", "detail": error.to_string()})),
        )
            .into_response(),
    }
}

pub async fn render_diagram_handler(
    State(state): State<Arc<AppState>>,
    headers: HeaderMap,
    Json(req): Json<RenderDiagramRequest>,
) -> impl IntoResponse {
    if let Err(response) = require_role(&state, &headers, UserRole::Viewer).await {
        return response.into_response();
    }

    let format = req.format.to_ascii_lowercase();
    let result = match (
        req.diagram_type.to_ascii_lowercase().as_str(),
        format.as_str(),
    ) {
        ("mermaid", "svg") => render_mermaid_svg(&req.source).map(|svg| {
            Json(json!({
                "format": "svg",
                "mime": "image/svg+xml",
                "svg": svg,
            }))
            .into_response()
        }),
        ("mermaid", "png") => render_mermaid_png(&req.source).map(|png| {
            (
                StatusCode::OK,
                [(header::CONTENT_TYPE, "image/png".to_string())],
                png,
            )
                .into_response()
        }),
        _ => Err(indrajala_core::IndrajalaError::NotSupported {
            platform: "documentation".to_string(),
            feature: format!(
                "{} diagrams as {}",
                req.diagram_type.to_ascii_lowercase(),
                format
            ),
        }),
    };

    match result {
        Ok(response) => response,
        Err(error) => (
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "diagram_render_failed", "detail": error.to_string()})),
        )
            .into_response(),
    }
}

fn engine(state: &Arc<AppState>) -> Result<DocumentEngine, (StatusCode, Json<Value>)> {
    DocumentEngine::with_store(state.storage.clone(), docs_root()).map_err(|error| {
        (
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_engine_unavailable", "detail": error.to_string()})),
        )
    })
}

fn docs_root() -> PathBuf {
    std::env::var("INDRAJALA_DATA_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| PathBuf::from("./var/indrajala"))
        .join("documents")
}

fn render_options(pdf_backend: Option<PdfBackendRequest>) -> RenderOptions {
    RenderOptions::default()
        .with_pdf_backend(pdf_backend.unwrap_or(PdfBackendRequest::Ironpress).into())
}

fn default_pdf_format() -> ArtifactFormat {
    ArtifactFormat::Pdf
}

fn default_mermaid_type() -> String {
    "mermaid".to_string()
}

fn default_svg_format() -> String {
    "svg".to_string()
}

fn artifact_ref(
    id: Option<Uuid>,
    title: &str,
    artifact: &GeneratedArtifact,
) -> GeneratedDocumentRef {
    GeneratedDocumentRef {
        id,
        title: title.to_string(),
        filename: artifact.filename.clone(),
        format: artifact.format,
        mime: artifact.format.mime(),
        size_bytes: artifact.bytes.len() as u64,
        download_url: id.map(|id| format!("/api/v1/docs/{id}/download")),
    }
}

fn store_artifact(
    engine: &DocumentEngine,
    artifact: GeneratedArtifact,
    document: &Document,
    source_instruction: Option<String>,
) -> Result<GeneratedDocumentRef, (StatusCode, Json<Value>)> {
    let Some(store) = engine.store() else {
        return Err((
            StatusCode::INTERNAL_SERVER_ERROR,
            Json(json!({"error": "document_store_unavailable"})),
        ));
    };
    let reference = artifact_ref(None, &document.title, &artifact);
    let record = store
        .save(
            artifact,
            &document.title,
            &document.classification,
            source_instruction,
        )
        .map_err(|error| {
            (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(json!({"error": "document_store_failed", "detail": error.to_string()})),
            )
        })?;
    Ok(GeneratedDocumentRef {
        id: Some(record.id),
        size_bytes: record.size_bytes,
        download_url: Some(format!("/api/v1/docs/{}/download", record.id)),
        ..reference
    })
}

async fn build_chat_document(state: &Arc<AppState>, goal: &str, chat_context: &Value) -> Document {
    let goal_lower = goal.to_ascii_lowercase();
    let title = infer_title(goal);
    let mut document = Document::new(title)
        .with_summary(format!("Generated from Oracle request: {goal}"))
        .with_metadata("source", "oracle_chat")
        .with_metadata("goal", goal);

    if goal_lower.contains("audit") || goal_lower.contains("compliance") {
        document = document.with_classification("CONFIDENTIAL").add_section(
            Section::new("Audit Scope")
                .add_block(SectionBlock::paragraph(
                    "This report is prepared from available INDRAJALA runtime context and evidence records.",
                ))
                .add_block(SectionBlock::callout(
                    CalloutTone::Info,
                    Some("Evidence posture"),
                    "Attach terminal evidence or platform scans to enrich this report in the next regeneration pass.",
                )),
        );
    } else {
        document = document.add_section(Section::new("Overview").add_block(
            SectionBlock::paragraph(
                "INDRAJALA assembled this document from the current platform inventory and request context.",
            ),
        ));
    }

    let platforms = state.platforms.read().await;
    let platform_nodes = platforms
        .values()
        .map(|platform| PlatformNode::new(&platform.id, &platform.name, &platform.platform_type))
        .collect::<Vec<_>>();
    if !platform_nodes.is_empty()
        && (goal_lower.contains("hld")
            || goal_lower.contains("diagram")
            || goal_lower.contains("architecture"))
    {
        if let Ok(diagram) = render_platform_overview("Connected Platform Overview", platform_nodes)
        {
            document = document.add_section(
                Section::new("Architecture")
                    .add_block(SectionBlock::Diagram(diagram))
                    .add_block(SectionBlock::metrics(vec![
                        MetricCard::new("Connected platforms", platforms.len().to_string())
                            .with_score(90),
                        MetricCard::new(
                            "Synchronized platforms",
                            platforms
                                .values()
                                .filter(|platform| platform.status == "connected")
                                .count()
                                .to_string(),
                        )
                        .with_score(80),
                    ])),
            );
        }
    }
    drop(platforms);

    if !chat_context.is_null() {
        document = document.add_section(
            Section::new("Request Context").add_block(SectionBlock::code(
                Some("json"),
                serde_json::to_string_pretty(chat_context)
                    .unwrap_or_else(|_| chat_context.to_string()),
            )),
        );
    }

    document
}

fn infer_title(goal: &str) -> String {
    let lower = goal.to_ascii_lowercase();
    if lower.contains("hld") || lower.contains("high level") {
        "High Level Design".to_string()
    } else if lower.contains("post-mortem") || lower.contains("postmortem") {
        "Incident Post-mortem".to_string()
    } else if lower.contains("capacity") {
        "Capacity Planning Report".to_string()
    } else if lower.contains("audit") || lower.contains("compliance") {
        "Compliance Audit Report".to_string()
    } else if lower.contains("diagram") {
        "Architecture Diagram".to_string()
    } else {
        "Generated Document".to_string()
    }
}

fn validate_import_path(path: &Path) -> Result<(), (StatusCode, Json<Value>)> {
    if !path.exists() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "path_not_found", "path": path.display().to_string()})),
        ));
    }
    if !path.is_file() {
        return Err((
            StatusCode::BAD_REQUEST,
            Json(json!({"error": "path_is_not_file", "path": path.display().to_string()})),
        ));
    }
    Ok(())
}

fn slug(value: &str) -> String {
    let slug = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() {
                ch.to_ascii_lowercase()
            } else {
                '-'
            }
        })
        .collect::<String>()
        .split('-')
        .filter(|part| !part.is_empty())
        .collect::<Vec<_>>()
        .join("-");
    if slug.is_empty() {
        "document".to_string()
    } else {
        slug
    }
}
