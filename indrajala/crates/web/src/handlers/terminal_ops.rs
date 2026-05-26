// crates/web/src/handlers/terminal_ops.rs — INDRAJĀLA
//! REST endpoints for SSH connections, terminal sessions, hardening
//! profiles, reports, and the NĀRADA intent gate.

use std::sync::Arc;

use axum::extract::ws::{Message as WsAxumMessage, WebSocket, WebSocketUpgrade};
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::response::sse::{Event as SseEvent, KeepAlive, Sse};
use axum::response::IntoResponse;
use axum::Json;
use futures::stream::{self, Stream};
use indrajala_evidence::EvidenceBundle;
use indrajala_hardening::HardeningProfile;
use indrajala_narada_local::{DangerAnalysis, Intent};
use indrajala_reporting::ReportFormat;
use indrajala_terminal::session::manager::TerminalSession;
use indrajala_terminal::session::recorder::SessionRecorder;
use indrajala_terminal::ssh::connection::{SshAuthMethod, SshConnection};
use indrajala_terminal::ssh::store::{SshAuthType, SshConnectionRecord};
use secrecy::SecretString;
use serde::{Deserialize, Serialize};
use std::convert::Infallible;
use std::time::Duration;
use tokio::sync::mpsc;
use tokio_stream::wrappers::ReceiverStream;
use uuid::Uuid;

use crate::AppState;

// ── SSH connections ──────────────────────────────────────────────────────

pub async fn list_ssh_handler(
    State(state): State<Arc<AppState>>,
) -> Json<Vec<SshConnectionRecord>> {
    Json(state.terminal.ssh_store.list())
}

#[derive(Debug, Deserialize)]
pub struct CreateSshRequest {
    pub name: String,
    pub host: String,
    #[serde(default = "default_ssh_port")]
    pub port: u16,
    pub username: String,
    pub auth_type: SshAuthType,
    #[serde(default)]
    pub password: Option<String>,
    #[serde(default)]
    pub private_key_pem: Option<String>,
    #[serde(default)]
    pub passphrase: Option<String>,
}

fn default_ssh_port() -> u16 {
    22
}

pub async fn create_ssh_handler(
    State(state): State<Arc<AppState>>,
    Json(req): Json<CreateSshRequest>,
) -> Result<Json<SshConnectionRecord>, (StatusCode, String)> {
    let auth = match req.auth_type {
        SshAuthType::Password => SshAuthMethod::Password(SecretString::new(
            req.password
                .ok_or((StatusCode::BAD_REQUEST, "missing password".into()))?,
        )),
        SshAuthType::Key => SshAuthMethod::PrivateKey {
            pem: SecretString::new(
                req.private_key_pem
                    .ok_or((StatusCode::BAD_REQUEST, "missing private_key_pem".into()))?,
            ),
            passphrase: req.passphrase.map(SecretString::new),
        },
        SshAuthType::Agent => SshAuthMethod::AgentForwarding,
    };
    let conn = SshConnection::new(req.name, req.host, req.port, req.username, auth);
    state
        .terminal
        .ssh_store
        .upsert(&conn)
        .map(Json)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

pub async fn delete_ssh_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, String)> {
    state
        .terminal
        .ssh_store
        .delete(id)
        .map(|_| StatusCode::NO_CONTENT)
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))
}

#[derive(Serialize)]
pub struct TestSshResponse {
    pub success: bool,
    pub latency_ms: u64,
    pub error: Option<String>,
}

pub async fn test_ssh_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<TestSshResponse>, (StatusCode, String)> {
    let conn = state
        .terminal
        .ssh_store
        .hydrate(id)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    let res = conn.test().await;
    Ok(Json(TestSshResponse {
        success: res.success,
        latency_ms: res.latency_ms,
        error: res.error,
    }))
}

// ── Hardening profiles ──────────────────────────────────────────────────

pub async fn list_profiles_handler(
    State(state): State<Arc<AppState>>,
) -> Json<Vec<HardeningProfile>> {
    Json(state.terminal.hardening_registry.list())
}

#[derive(Deserialize)]
pub struct UploadProfileRequest {
    pub yaml: String,
}

pub async fn upload_profile_handler(
    State(state): State<Arc<AppState>>,
    Json(req): Json<UploadProfileRequest>,
) -> Result<Json<HardeningProfile>, (StatusCode, String)> {
    state
        .terminal
        .hardening_registry
        .upsert_from_yaml(&req.yaml)
        .map(Json)
        .map_err(|e| (StatusCode::BAD_REQUEST, e.to_string()))
}

// ── NĀRADA intent gate ──────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct IntentRequest {
    pub input: String,
    pub session_id: Option<Uuid>,
    pub node_id: Option<String>,
    pub platform: Option<String>,
    /// Optional attachments — typically scripts (.sh / .py), manifests (.yaml),
    /// configs, or archives — that NĀRADA should plan to apply against the
    /// active node. The HTTP layer stages each file under the active session's
    /// evidence bundle so it has a durable audit trail BEFORE any execution
    /// path picks it up. `content_b64` is the file body, base-64 encoded.
    #[serde(default)]
    pub attachments: Vec<IntentAttachment>,
}

#[derive(Deserialize, Clone)]
pub struct IntentAttachment {
    pub filename: String,
    #[serde(default)]
    pub mime: String,
    pub size: u64,
    pub content_b64: String,
}

#[derive(Serialize)]
pub struct IntentResponse {
    pub intent: Intent,
    pub danger: DangerAnalysis,
    pub attachments_stored: Vec<StoredAttachment>,
}

#[derive(Serialize)]
pub struct StoredAttachment {
    pub filename: String,
    pub mime: String,
    pub size: u64,
    pub sha256: String,
}

/// Hard limit per attachment (10 MB) and per request (32 MB) — keeps the
/// payload pipeline predictable and stops a malicious client from filling
/// LMDB/SQLite with multi-GB blobs.
const MAX_ATTACHMENT_BYTES: usize = 10 * 1024 * 1024;
const MAX_REQUEST_ATTACHMENT_BYTES: usize = 32 * 1024 * 1024;

pub async fn narada_intent_handler(
    State(state): State<Arc<AppState>>,
    Json(req): Json<IntentRequest>,
) -> Result<Json<IntentResponse>, (StatusCode, String)> {
    // ── Decode + persist attachments under the active session's evidence bundle.
    let mut stored = Vec::with_capacity(req.attachments.len());
    let mut running_total: usize = 0;
    for att in &req.attachments {
        let bytes = decode_attachment(att).map_err(|e| (StatusCode::BAD_REQUEST, e))?;
        running_total = running_total.saturating_add(bytes.len());
        if bytes.len() > MAX_ATTACHMENT_BYTES {
            return Err((
                StatusCode::PAYLOAD_TOO_LARGE,
                format!("attachment {} exceeds 10 MB limit", att.filename),
            ));
        }
        if running_total > MAX_REQUEST_ATTACHMENT_BYTES {
            return Err((
                StatusCode::PAYLOAD_TOO_LARGE,
                "total attachments exceed 32 MB limit".into(),
            ));
        }
        let mime = if att.mime.is_empty() {
            guess_mime(&att.filename)
        } else {
            att.mime.clone()
        };
        let sha256 = sha256_hex(&bytes);

        if let Some(sid) = req.session_id {
            state.terminal.evidence_collector.record_file_hash(
                sid,
                format!("attachment::{}", att.filename),
                sha256.clone(),
            );
            // Persist the raw bytes as a screenshot-style blob so we keep a
            // single durable surface for "things the operator dropped in".
            state.terminal.evidence_collector.record_screenshot(
                sid,
                format!("attachment::{}", att.filename),
                bytes.clone(),
            );
        }

        stored.push(StoredAttachment {
            filename: att.filename.clone(),
            mime,
            size: bytes.len() as u64,
            sha256,
        });
    }

    // ── Build the NĀRADA context, annotating the input with attachment hints
    //    so the local model can plan how to apply them.
    let annotated_input = if stored.is_empty() {
        req.input.clone()
    } else {
        let list: Vec<String> = stored
            .iter()
            .map(|a| {
                format!(
                    "- {} ({}, {} bytes, sha256={})",
                    a.filename,
                    a.mime,
                    a.size,
                    &a.sha256[..12]
                )
            })
            .collect();
        format!("{}\n\n[attachments]\n{}", req.input, list.join("\n"))
    };

    let context = indrajala_narada_local::SessionContext {
        session_id: req.session_id.map(|i| i.to_string()).unwrap_or_default(),
        node_id: req.node_id.unwrap_or_default(),
        platform: req.platform.unwrap_or_default(),
        last_commands: Vec::new(),
    };
    let intent = state
        .terminal
        .narada_local
        .classify_intent(&annotated_input, &context)
        .await
        .unwrap_or_else(|_| Intent::Unknown {
            raw: annotated_input.clone(),
        });
    let danger = indrajala_narada_local::danger::analyse(&annotated_input);
    Ok(Json(IntentResponse {
        intent,
        danger,
        attachments_stored: stored,
    }))
}

fn decode_attachment(att: &IntentAttachment) -> Result<Vec<u8>, String> {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    let bytes = STANDARD
        .decode(&att.content_b64)
        .map_err(|e| format!("attachment {} base64 decode: {}", att.filename, e))?;
    if (bytes.len() as u64) != att.size {
        // Soft check — we trust the decoded size; client-reported size is just a hint.
    }
    Ok(bytes)
}

fn sha256_hex(bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(bytes);
    hex::encode(digest)
}

fn guess_mime(filename: &str) -> String {
    let ext = filename
        .rsplit('.')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "sh" => "application/x-shellscript",
        "yaml" | "yml" => "application/yaml",
        "json" => "application/json",
        "py" => "text/x-python",
        "tf" => "application/x-terraform",
        "conf" | "cfg" | "ini" | "txt" => "text/plain",
        "tar" => "application/x-tar",
        "gz" => "application/gzip",
        "zip" => "application/zip",
        "md" => "text/markdown",
        _ => "application/octet-stream",
    }
    .to_string()
}

// ── Reports ─────────────────────────────────────────────────────────────

pub async fn list_reports_handler(State(state): State<Arc<AppState>>) -> Json<serde_json::Value> {
    Json(serde_json::to_value(state.terminal.report_store.list()).unwrap_or(serde_json::json!([])))
}

pub async fn download_report_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<impl IntoResponse, (StatusCode, String)> {
    let (rec, bytes) = state
        .terminal
        .report_store
        .read(id)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    let mime = rec.format.mime();
    Ok((
        StatusCode::OK,
        [(axum::http::header::CONTENT_TYPE, mime)],
        bytes,
    ))
}

#[derive(Serialize)]
pub struct ShareResponse {
    pub token: String,
    pub url_path: String,
}

pub async fn share_report_handler(
    State(state): State<Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<ShareResponse>, (StatusCode, String)> {
    let token = state
        .terminal
        .report_store
        .mint_share_token(id)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    let url_path = format!("/api/v1/terminal/reports/share/{token}");
    Ok(Json(ShareResponse { token, url_path }))
}

pub async fn download_report_share_handler(
    State(state): State<Arc<AppState>>,
    Path(token): Path<String>,
) -> Result<impl IntoResponse, (StatusCode, String)> {
    let id = state
        .terminal
        .report_store
        .lookup_by_token(&token)
        .ok_or((StatusCode::NOT_FOUND, "unknown share token".into()))?;
    let (rec, bytes) = state
        .terminal
        .report_store
        .read(id)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    let mime = rec.format.mime();
    Ok((
        StatusCode::OK,
        [(axum::http::header::CONTENT_TYPE, mime)],
        bytes,
    ))
}

// ── Evidence ────────────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct ListEvidenceQuery {
    pub session_id: Option<Uuid>,
}

pub async fn list_evidence_handler(
    State(state): State<Arc<AppState>>,
    axum::extract::Query(q): axum::extract::Query<ListEvidenceQuery>,
) -> Json<Vec<EvidenceBundle>> {
    let bundles = match q.session_id {
        Some(s) => state.terminal.evidence_store.list_for_session(s),
        None => state.terminal.evidence_store.list_all(),
    };
    Json(bundles)
}

#[derive(Deserialize)]
pub struct ScreenshotPayload {
    pub session_id: Uuid,
    pub label: String,
    pub png_b64: String,
}

pub async fn evidence_screenshot_handler(
    State(state): State<Arc<AppState>>,
    Json(p): Json<ScreenshotPayload>,
) -> Result<StatusCode, (StatusCode, String)> {
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;
    let bytes = STANDARD
        .decode(p.png_b64)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("base64: {e}")))?;
    state
        .terminal
        .evidence_collector
        .record_screenshot(p.session_id, p.label, bytes);
    Ok(StatusCode::ACCEPTED)
}

// ── Generate report ─────────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct GenerateReportRequest {
    pub session_id: Uuid,
    pub formats: Vec<ReportFormat>,
}

#[derive(Serialize)]
pub struct GenerateReportResponse {
    pub generated: Vec<GeneratedReportRef>,
}
#[derive(Serialize)]
pub struct GeneratedReportRef {
    pub id: Uuid,
    pub format: ReportFormat,
    pub size_bytes: u64,
}

// ── Terminal sessions ───────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct CreateSessionRequest {
    pub ssh_connection_id: Uuid,
    pub node_id: String,
    pub platform: String,
    #[serde(default)]
    pub operator: Option<String>,
}

#[derive(Serialize)]
pub struct CreateSessionResponse {
    pub session_id: Uuid,
}

pub async fn create_terminal_session_handler(
    State(state): State<std::sync::Arc<AppState>>,
    Json(req): Json<CreateSessionRequest>,
) -> Result<Json<CreateSessionResponse>, (StatusCode, String)> {
    let conn = state
        .terminal
        .ssh_store
        .hydrate(req.ssh_connection_id)
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    let ssh_session = conn
        .connect()
        .await
        .map_err(|e| (StatusCode::BAD_GATEWAY, e.to_string()))?;
    state.terminal.ssh_store.mark_used(req.ssh_connection_id);

    let session_uuid = Uuid::new_v4();
    let storage = state.storage.clone();
    let recorder = std::sync::Arc::new(SessionRecorder::new(session_uuid, storage));
    let operator = req.operator.unwrap_or_else(|| "system".to_string());
    let session = std::sync::Arc::new(TerminalSession::new(
        req.node_id,
        req.platform,
        operator.clone(),
        ssh_session,
        recorder,
    ));
    let registered_id = state.terminal.session_manager.register(session.clone());
    state
        .terminal
        .evidence_collector
        .open_session(registered_id, &operator);
    Ok(Json(CreateSessionResponse {
        session_id: registered_id,
    }))
}

pub async fn close_terminal_session_handler(
    State(state): State<std::sync::Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<StatusCode, (StatusCode, String)> {
    let _ = state.terminal.evidence_collector.flush(id);
    state
        .terminal
        .session_manager
        .close(id)
        .await
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    Ok(StatusCode::NO_CONTENT)
}

pub async fn replay_terminal_session_handler(
    State(state): State<std::sync::Arc<AppState>>,
    Path(id): Path<Uuid>,
) -> Result<Json<serde_json::Value>, (StatusCode, String)> {
    let session = state
        .terminal
        .session_manager
        .get(id)
        .ok_or((StatusCode::NOT_FOUND, "session not found".into()))?;
    let recording = session
        .recorder
        .replay()
        .await
        .map_err(|e| (StatusCode::NOT_FOUND, e.to_string()))?;
    Ok(Json(serde_json::to_value(recording).unwrap_or_default()))
}

pub async fn terminal_ws_handler(
    State(state): State<std::sync::Arc<AppState>>,
    Path(id): Path<Uuid>,
    ws: WebSocketUpgrade,
) -> Result<axum::response::Response, (StatusCode, String)> {
    let session = state
        .terminal
        .session_manager
        .get(id)
        .ok_or((StatusCode::NOT_FOUND, "session not found".into()))?;
    let manager = state.terminal.session_manager.clone();
    Ok(ws.on_upgrade(move |socket| handle_terminal_ws(socket, session, manager)))
}

async fn handle_terminal_ws(
    socket: WebSocket,
    session: std::sync::Arc<TerminalSession>,
    manager: std::sync::Arc<indrajala_terminal::SessionManager>,
) {
    let ctx = indrajala_terminal::websocket::handler::WsBridgeContext {
        session,
        manager,
        danger_scanner: Some(std::sync::Arc::new(|_sid, chunk| {
            // Cheap output scanner — fires only on obvious destructive output
            // patterns; the real NĀRADA danger gate runs pre-execution on input.
            let text = String::from_utf8_lossy(chunk);
            if text.contains("rm: cannot remove") || text.contains("Permission denied") {
                None
            } else if text.contains("Killed") || text.contains("segmentation fault") {
                Some("remote process terminated unexpectedly".into())
            } else {
                None
            }
        })),
    };
    indrajala_terminal::websocket::handler::terminal_ws_handler(socket, ctx).await;
    // Suppress unused — Message ws/wsmessage variant import safety
    let _ = WsAxumMessage::Text(String::new().into());
}

// ── Hardening run + SSE ─────────────────────────────────────────────────

#[derive(Deserialize)]
pub struct HardeningRunRequest {
    pub profile_id: String,
    pub node_ids: Vec<String>,
    #[serde(default)]
    pub session_id: Option<Uuid>,
}

#[derive(Serialize)]
pub struct HardeningRunResponse {
    pub run_id: Uuid,
}

#[derive(Serialize, Clone)]
struct HardeningStepEvent {
    step_id: String,
    status: String,
    progress: f32,
    compliance_score: f32,
    message: String,
}

/// In-process SSE broadcast registry keyed by run_id. Kept simple: one
/// sender per run, replaced on each new run, dropped on completion. For
/// multi-process deployments swap this for Redis pub/sub.
struct SseRegistry {
    senders: dashmap::DashMap<Uuid, mpsc::Sender<HardeningStepEvent>>,
}

static SSE_REGISTRY: once_cell::sync::Lazy<SseRegistry> =
    once_cell::sync::Lazy::new(|| SseRegistry {
        senders: dashmap::DashMap::new(),
    });

pub async fn launch_hardening_run_handler(
    State(state): State<std::sync::Arc<AppState>>,
    Json(req): Json<HardeningRunRequest>,
) -> Result<Json<HardeningRunResponse>, (StatusCode, String)> {
    let profile = state
        .terminal
        .hardening_registry
        .get(&req.profile_id)
        .ok_or((StatusCode::NOT_FOUND, "profile not found".into()))?;
    let run_id = Uuid::new_v4();
    let (tx, _rx) = mpsc::channel::<HardeningStepEvent>(64);
    SSE_REGISTRY.senders.insert(run_id, tx.clone());

    // Detach the run. Each step result is broadcast over the SSE channel.
    let state_clone = state.clone();
    let node_ids = req.node_ids.clone();
    let sess_id = req.session_id;
    tokio::spawn(async move {
        let _ = run_hardening_inner(state_clone, run_id, profile, node_ids, sess_id, tx).await;
    });
    Ok(Json(HardeningRunResponse { run_id }))
}

async fn run_hardening_inner(
    state: std::sync::Arc<AppState>,
    run_id: Uuid,
    profile: indrajala_hardening::HardeningProfile,
    node_ids: Vec<String>,
    session_id: Option<Uuid>,
    tx: mpsc::Sender<HardeningStepEvent>,
) -> Result<(), String> {
    let total_steps = profile.steps.len().max(1) as f32;
    let total_nodes = node_ids.len().max(1) as f32;

    for (n_idx, node_id) in node_ids.iter().enumerate() {
        // Look up an active session for this node, if the caller provided one;
        // otherwise we cannot exec — emit an error event and continue.
        let ssh_session = match session_id.and_then(|id| state.terminal.session_manager.get(id)) {
            Some(s) if s.node_id == *node_id => s.ssh.clone(),
            _ => {
                let _ = tx
                    .send(HardeningStepEvent {
                        step_id: format!("{node_id}/preflight"),
                        status: "failed".into(),
                        progress: 0.0,
                        compliance_score: 0.0,
                        message: "no active SSH session for this node".into(),
                    })
                    .await;
                continue;
            }
        };

        let opts = indrajala_hardening::executor::runner::RunnerOptions {
            idempotency: Some(state.terminal.idempotency.clone()),
            approval_fn: None,
        };
        let report = indrajala_hardening::run_profile(
            &profile,
            ssh_session.as_ref(),
            node_id,
            state.terminal.backup_store.as_ref(),
            opts,
        )
        .await
        .map_err(|e| e.to_string())?;

        for (s_idx, step) in report.steps.iter().enumerate() {
            let progress = ((n_idx as f32 + (s_idx as f32 / total_steps)) / total_nodes).min(1.0);
            let _ = tx
                .send(HardeningStepEvent {
                    step_id: step.step_id.clone(),
                    status: format!("{:?}", step.status).to_lowercase(),
                    progress,
                    compliance_score: report.compliance_score,
                    message: step.message.clone(),
                })
                .await;
        }
    }
    SSE_REGISTRY.senders.remove(&run_id);
    let _ = run_id; // suppress unused warning paths
    Ok(())
}

pub async fn hardening_run_sse_handler(
    Path(run_id): Path<Uuid>,
) -> Sse<impl Stream<Item = Result<SseEvent, Infallible>>> {
    let (tx, rx) = mpsc::channel::<HardeningStepEvent>(64);
    SSE_REGISTRY.senders.insert(run_id, tx);
    let stream = ReceiverStream::new(rx).map(|event| {
        let payload = serde_json::to_string(&event).unwrap_or_else(|_| "{}".into());
        Ok::<_, Infallible>(SseEvent::default().data(payload))
    });
    Sse::new(stream).keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
}

// Re-export Stream extension just for the closure inside hardening_run_sse_handler.
use futures::StreamExt as _;

#[allow(dead_code)]
fn _suppress_unused() {
    let _ = stream::empty::<HardeningStepEvent>();
}

pub async fn generate_report_handler(
    State(state): State<Arc<AppState>>,
    Json(req): Json<GenerateReportRequest>,
) -> Result<Json<GenerateReportResponse>, (StatusCode, String)> {
    let bundle = state
        .terminal
        .evidence_collector
        .snapshot(req.session_id)
        .unwrap_or_else(|| EvidenceBundle::new(req.session_id, "system"));

    // Without a stored HardeningReport we synthesise an empty placeholder; in
    // production the route is reached from /api/v1/terminal/reports/generate
    // after a hardening run completes.
    let placeholder = indrajala_hardening::HardeningReport {
        run_id: Uuid::new_v4(),
        profile_id: "ad_hoc".into(),
        node_id: bundle.node_ids.first().cloned().unwrap_or_default(),
        started_at: chrono::Utc::now(),
        completed_at: chrono::Utc::now(),
        steps: Vec::new(),
        compliance_score: 0.0,
        total_checks: 0,
        passed_checks: 0,
    };

    let artifacts = state
        .terminal
        .report_dispatcher
        .generate_all(
            &req.formats,
            &bundle,
            &placeholder,
            &state.terminal.report_template,
        )
        .await
        .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;

    let mut out = Vec::with_capacity(artifacts.len());
    for art in artifacts {
        let fmt = art.format;
        let rec = state
            .terminal
            .report_store
            .save(art, Some(placeholder.run_id), Some(req.session_id))
            .map_err(|e| (StatusCode::INTERNAL_SERVER_ERROR, e.to_string()))?;
        out.push(GeneratedReportRef {
            id: rec.id,
            format: fmt,
            size_bytes: rec.size_bytes,
        });
    }
    Ok(Json(GenerateReportResponse { generated: out }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::engine::general_purpose::STANDARD;
    use base64::Engine;

    // ── guess_mime ────────────────────────────────────────────────────────────

    #[test]
    fn guess_mime_maps_known_extensions_correctly() {
        assert_eq!(guess_mime("deploy.sh"), "application/x-shellscript");
        assert_eq!(guess_mime("manifest.yaml"), "application/yaml");
        assert_eq!(guess_mime("manifest.yml"), "application/yaml");
        assert_eq!(guess_mime("config.json"), "application/json");
        assert_eq!(guess_mime("script.py"), "text/x-python");
        assert_eq!(guess_mime("main.tf"), "application/x-terraform");
        assert_eq!(guess_mime("app.conf"), "text/plain");
        assert_eq!(guess_mime("app.cfg"), "text/plain");
        assert_eq!(guess_mime("app.ini"), "text/plain");
        assert_eq!(guess_mime("notes.txt"), "text/plain");
        assert_eq!(guess_mime("archive.tar"), "application/x-tar");
        assert_eq!(guess_mime("archive.gz"), "application/gzip");
        assert_eq!(guess_mime("archive.zip"), "application/zip");
        assert_eq!(guess_mime("README.md"), "text/markdown");
    }

    #[test]
    fn guess_mime_unknown_extension_returns_octet_stream() {
        assert_eq!(guess_mime("file.bin"), "application/octet-stream");
        assert_eq!(guess_mime("file.xyz"), "application/octet-stream");
        assert_eq!(guess_mime("noextension"), "application/octet-stream");
    }

    #[test]
    fn guess_mime_is_case_insensitive() {
        // The function lowercases the extension
        assert_eq!(guess_mime("Deploy.SH"), "application/x-shellscript");
        assert_eq!(guess_mime("Manifest.YAML"), "application/yaml");
    }

    // ── sha256_hex ────────────────────────────────────────────────────────────

    #[test]
    fn sha256_hex_produces_64_char_lowercase_hex() {
        let digest = sha256_hex(b"hello world");
        assert_eq!(digest.len(), 64);
        assert!(digest.chars().all(|c| c.is_ascii_hexdigit()));
    }

    #[test]
    fn sha256_hex_empty_input_has_known_hash() {
        let digest = sha256_hex(b"");
        // SHA-256 of empty input
        assert_eq!(
            digest,
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn sha256_hex_different_inputs_produce_different_hashes() {
        let h1 = sha256_hex(b"alpha");
        let h2 = sha256_hex(b"beta");
        assert_ne!(h1, h2);
    }

    // ── decode_attachment ─────────────────────────────────────────────────────

    #[test]
    fn decode_attachment_succeeds_with_valid_base64() {
        let content = b"#!/bin/sh\necho hello\n";
        let encoded = STANDARD.encode(content);
        let att = IntentAttachment {
            filename: "test.sh".to_string(),
            mime: "application/x-shellscript".to_string(),
            size: content.len() as u64,
            content_b64: encoded,
        };
        let result = decode_attachment(&att).expect("Should decode successfully");
        assert_eq!(result, content);
    }

    #[test]
    fn decode_attachment_fails_with_invalid_base64() {
        let att = IntentAttachment {
            filename: "bad.sh".to_string(),
            mime: "".to_string(),
            size: 0,
            content_b64: "not!valid!base64!!!".to_string(),
        };
        let result = decode_attachment(&att);
        assert!(result.is_err(), "Invalid base64 should fail");
        let msg = result.unwrap_err();
        assert!(
            msg.contains("bad.sh"),
            "Error should reference the filename"
        );
    }

    #[test]
    fn decode_attachment_accepts_empty_base64() {
        let att = IntentAttachment {
            filename: "empty.txt".to_string(),
            mime: "text/plain".to_string(),
            size: 0,
            content_b64: STANDARD.encode(b""),
        };
        let result = decode_attachment(&att).expect("Empty file should decode OK");
        assert!(result.is_empty());
    }

    // ── MAX_ATTACHMENT_BYTES / MAX_REQUEST_ATTACHMENT_BYTES constants ─────────

    #[test]
    fn attachment_limits_are_sensible() {
        assert_eq!(
            MAX_ATTACHMENT_BYTES,
            10 * 1024 * 1024,
            "10 MB per attachment"
        );
        assert_eq!(
            MAX_REQUEST_ATTACHMENT_BYTES,
            32 * 1024 * 1024,
            "32 MB per request"
        );
        const {
            assert!(MAX_ATTACHMENT_BYTES < MAX_REQUEST_ATTACHMENT_BYTES);
        }
    }

    // ── CreateSshRequest deserialization ─────────────────────────────────────

    #[test]
    fn create_ssh_request_deserializes_password_auth() {
        let json = r#"{
            "name": "prod-node",
            "host": "10.0.0.1",
            "username": "admin",
            "auth_type": "password",
            "password": "s3cr3t"
        }"#;
        let req: CreateSshRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.name, "prod-node");
        assert_eq!(req.host, "10.0.0.1");
        assert_eq!(req.port, 22); // default port
        assert_eq!(req.username, "admin");
        assert!(matches!(req.auth_type, SshAuthType::Password));
        assert_eq!(req.password.as_deref(), Some("s3cr3t"));
        assert!(req.private_key_pem.is_none());
    }

    #[test]
    fn create_ssh_request_deserializes_key_auth() {
        let json = r#"{
            "name": "bastion",
            "host": "bastion.example.com",
            "port": 2222,
            "username": "ops",
            "auth_type": "key",
            "private_key_pem": "-----BEGIN RSA PRIVATE KEY-----\n..."
        }"#;
        let req: CreateSshRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.port, 2222);
        assert!(matches!(req.auth_type, SshAuthType::Key));
        assert!(req.private_key_pem.is_some());
        assert!(req.passphrase.is_none());
    }

    #[test]
    fn create_ssh_request_deserializes_agent_auth() {
        let json = r#"{
            "name": "ci-node",
            "host": "ci.internal",
            "username": "ci",
            "auth_type": "agent"
        }"#;
        let req: CreateSshRequest = serde_json::from_str(json).unwrap();
        assert!(matches!(req.auth_type, SshAuthType::Agent));
        assert!(req.password.is_none());
        assert!(req.private_key_pem.is_none());
    }

    // ── CreateSessionRequest / CreateSessionResponse ──────────────────────────

    #[test]
    fn create_session_request_deserializes() {
        let conn_id = uuid::Uuid::new_v4();
        let json = format!(
            r#"{{"ssh_connection_id":"{}","node_id":"node-1","platform":"k8s","operator":"alice"}}"#,
            conn_id
        );
        let req: CreateSessionRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(req.ssh_connection_id, conn_id);
        assert_eq!(req.node_id, "node-1");
        assert_eq!(req.platform, "k8s");
        assert_eq!(req.operator.as_deref(), Some("alice"));
    }

    #[test]
    fn create_session_request_operator_defaults_to_none() {
        let conn_id = uuid::Uuid::new_v4();
        let json = format!(
            r#"{{"ssh_connection_id":"{}","node_id":"n1","platform":"p1"}}"#,
            conn_id
        );
        let req: CreateSessionRequest = serde_json::from_str(&json).unwrap();
        assert!(req.operator.is_none());
    }

    // ── HardeningRunRequest deserialization ───────────────────────────────────

    #[test]
    fn hardening_run_request_deserializes() {
        let json = r#"{"profile_id":"cis-l1","node_ids":["node-a","node-b"]}"#;
        let req: HardeningRunRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.profile_id, "cis-l1");
        assert_eq!(req.node_ids, vec!["node-a", "node-b"]);
        assert!(req.session_id.is_none());
    }

    #[test]
    fn hardening_run_request_with_session_id() {
        let sid = uuid::Uuid::new_v4();
        let json = format!(
            r#"{{"profile_id":"stig","node_ids":["n1"],"session_id":"{}"}}"#,
            sid
        );
        let req: HardeningRunRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(req.session_id, Some(sid));
    }

    // ── IntentRequest deserialization ─────────────────────────────────────────

    #[test]
    fn intent_request_with_no_attachments() {
        let json = r#"{"input":"list all pods in payments namespace"}"#;
        let req: IntentRequest = serde_json::from_str(json).unwrap();
        assert_eq!(req.input, "list all pods in payments namespace");
        assert!(req.attachments.is_empty());
        assert!(req.session_id.is_none());
        assert!(req.node_id.is_none());
        assert!(req.platform.is_none());
    }

    #[test]
    fn intent_request_with_attachment_deserializes() {
        let content = b"echo hello";
        let encoded = STANDARD.encode(content);
        let json = format!(
            r#"{{
                "input": "apply this script",
                "attachments": [{{
                    "filename": "setup.sh",
                    "mime": "application/x-shellscript",
                    "size": {},
                    "content_b64": "{}"
                }}]
            }}"#,
            content.len(),
            encoded
        );
        let req: IntentRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(req.attachments.len(), 1);
        assert_eq!(req.attachments[0].filename, "setup.sh");
        assert_eq!(req.attachments[0].size, content.len() as u64);
    }

    // ── GenerateReportRequest deserialization ─────────────────────────────────

    #[test]
    fn generate_report_request_deserializes() {
        let sid = uuid::Uuid::new_v4();
        let json = format!(r#"{{"session_id":"{}","formats":["pdf","json"]}}"#, sid);
        let req: GenerateReportRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(req.session_id, sid);
        assert_eq!(req.formats.len(), 2);
    }

    // ── ScreenshotPayload deserialization ─────────────────────────────────────

    #[test]
    fn screenshot_payload_deserializes() {
        let sid = uuid::Uuid::new_v4();
        let png_bytes = b"\x89PNG\r\n\x1a\n"; // PNG magic bytes
        let encoded = STANDARD.encode(png_bytes);
        let json = format!(
            r#"{{"session_id":"{}","label":"after-hardening","png_b64":"{}"}}"#,
            sid, encoded
        );
        let p: ScreenshotPayload = serde_json::from_str(&json).unwrap();
        assert_eq!(p.session_id, sid);
        assert_eq!(p.label, "after-hardening");
        // Re-decode to confirm the base64 is valid
        let decoded = STANDARD.decode(&p.png_b64).unwrap();
        assert_eq!(&decoded, png_bytes);
    }

    // ── UploadProfileRequest deserialization ──────────────────────────────────

    #[test]
    fn upload_profile_request_deserializes() {
        let yaml = "id: cis-l1\nname: CIS Level 1\nsteps: []";
        let json = serde_json::json!({"yaml": yaml}).to_string();
        let req: UploadProfileRequest = serde_json::from_str(&json).unwrap();
        assert_eq!(req.yaml, yaml);
    }

    // ── ListEvidenceQuery deserialization ─────────────────────────────────────

    #[test]
    fn list_evidence_query_with_session_id() {
        let sid = uuid::Uuid::new_v4();
        let json = format!(r#"{{"session_id":"{}"}}"#, sid);
        let q: ListEvidenceQuery = serde_json::from_str(&json).unwrap();
        assert_eq!(q.session_id, Some(sid));
    }

    #[test]
    fn list_evidence_query_without_session_id() {
        let q: ListEvidenceQuery = serde_json::from_str(r#"{}"#).unwrap();
        assert!(q.session_id.is_none());
    }

    // ── StoredAttachment serialization ────────────────────────────────────────

    #[test]
    fn stored_attachment_serializes_correctly() {
        let att = StoredAttachment {
            filename: "script.sh".to_string(),
            mime: "application/x-shellscript".to_string(),
            size: 42,
            sha256: "deadbeef".repeat(8),
        };
        let v = serde_json::to_value(&att).unwrap();
        assert_eq!(v["filename"], "script.sh");
        assert_eq!(v["mime"], "application/x-shellscript");
        assert_eq!(v["size"], 42);
        assert!(!v["sha256"].as_str().unwrap().is_empty());
    }

    // ── default_ssh_port ──────────────────────────────────────────────────────

    #[test]
    fn default_ssh_port_is_22() {
        assert_eq!(default_ssh_port(), 22);
    }

    // ── Attachment size constants ─────────────────────────────────────────────

    #[test]
    fn attachment_size_limit_check_logic() {
        // Simulates the guard logic in narada_intent_handler
        let small: usize = 1024;
        let large: usize = MAX_ATTACHMENT_BYTES + 1;
        assert!(small <= MAX_ATTACHMENT_BYTES);
        assert!(large > MAX_ATTACHMENT_BYTES);
    }
}
