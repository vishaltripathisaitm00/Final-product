use axum::{
    extract::{Path, Query, State},
    http::{HeaderMap, StatusCode},
    Json,
};
use chrono::Utc;
use serde::Deserialize;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::sync::Arc;

use crate::models::{
    audit_with_details, push_runtime_event, require_role, AppState, RuntimeEvent, SessionInfo,
    UserRole,
};
use indrajala_storage::{V2Board, V2BoardColumn, V2Card, V2CardEvent, V2Signal};

// Source-first adaptation notes:
// - Alert fingerprint/correlation pattern: v2_repo/keep/keep/api/models/alert.py
//   and v2_repo/keep/keep/api/alert_deduplicator/alert_deduplicator.py.
// - Board/card abstraction pattern: v2_repo/plane/packages/types/src/issues.ts
//   and v2_repo/plane/packages/constants/src/state.ts. We do not embed Plane
//   AGPL code; we adapt the issue/state model to Indrajala's V2 schema.
// - Product contract: v2_engineering_pack/api-spec-openapi.yaml.

const DEFAULT_TENANT_ID: &str = "tenant-default";
const DEFAULT_TENANT_NAME: &str = "Default Tenant";
const DEFAULT_TENANT_SLUG: &str = "default";

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub(crate) enum SignalIngestEnvelope {
    Direct(SignalIngestRequest),
    Alertmanager(AlertmanagerWebhook),
}

#[derive(Debug, Deserialize)]
pub(crate) struct SignalIngestRequest {
    #[serde(default)]
    tenant_id: Option<String>,
    source: String,
    #[serde(default)]
    source_event_id: Option<String>,
    signal_type: String,
    #[serde(default)]
    severity: Option<String>,
    #[serde(default)]
    cluster_name: Option<String>,
    #[serde(default)]
    namespace: Option<String>,
    #[serde(default)]
    service_name: Option<String>,
    title: String,
    #[serde(default)]
    body: Option<String>,
    #[serde(default = "empty_object")]
    labels: Value,
    #[serde(default = "empty_object")]
    payload: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AlertmanagerWebhook {
    #[serde(default)]
    tenant_id: Option<String>,
    #[serde(rename = "externalURL", default)]
    external_url: Option<String>,
    #[serde(rename = "groupLabels", default = "empty_object")]
    group_labels: Value,
    #[serde(rename = "commonLabels", default = "empty_object")]
    common_labels: Value,
    #[serde(rename = "commonAnnotations", default = "empty_object")]
    common_annotations: Value,
    #[serde(default)]
    alerts: Vec<AlertmanagerAlert>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct AlertmanagerAlert {
    #[serde(default)]
    status: Option<String>,
    #[serde(default = "empty_object")]
    labels: Value,
    #[serde(default = "empty_object")]
    annotations: Value,
    #[serde(rename = "startsAt", default)]
    starts_at: Option<String>,
    #[serde(rename = "endsAt", default)]
    ends_at: Option<String>,
    #[serde(rename = "generatorURL", default)]
    generator_url: Option<String>,
    #[serde(default)]
    fingerprint: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateBoardRequest {
    #[serde(default)]
    tenant_id: Option<String>,
    name: String,
    #[serde(default)]
    board_type: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CardQuery {
    status: Option<String>,
    severity: Option<String>,
}

#[derive(Debug, Deserialize)]
pub(crate) struct CreateCardRequest {
    #[serde(default)]
    tenant_id: Option<String>,
    card_type: String,
    title: String,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    severity: Option<String>,
    #[serde(default = "empty_object")]
    evidence: Value,
}

#[derive(Debug, Deserialize)]
pub(crate) struct UpdateCardRequest {
    #[serde(default)]
    status: Option<String>,
    #[serde(default)]
    column_id: Option<String>,
    #[serde(default)]
    evidence: Option<Value>,
    #[serde(default)]
    suggested_fix: Option<String>,
    #[serde(default)]
    rollback_plan: Option<String>,
}

fn empty_object() -> Value {
    json!({})
}

fn json_error(status: StatusCode, message: impl Into<String>) -> (StatusCode, Json<Value>) {
    (
        status,
        Json(json!({
            "error": message.into()
        })),
    )
}

fn stable_id(prefix: &str, input: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(prefix.as_bytes());
    hasher.update(b":");
    hasher.update(input.as_bytes());
    let digest = hex::encode(hasher.finalize());
    format!("{prefix}-{}", &digest[..24])
}

fn json_str<'a>(value: &'a Value, key: &str) -> Option<&'a str> {
    value
        .get(key)
        .and_then(Value::as_str)
        .filter(|s| !s.is_empty())
}

fn merge_json_objects(base: &Value, overlay: &Value) -> Value {
    let mut merged = serde_json::Map::new();
    if let Some(object) = base.as_object() {
        for (key, value) in object {
            merged.insert(key.clone(), value.clone());
        }
    }
    if let Some(object) = overlay.as_object() {
        for (key, value) in object {
            merged.insert(key.clone(), value.clone());
        }
    }
    Value::Object(merged)
}

fn normalize_severity(value: Option<&str>) -> String {
    match value.unwrap_or("medium").to_ascii_lowercase().as_str() {
        "critical" | "high" | "medium" | "low" | "info" | "unknown" => {
            value.unwrap_or("medium").to_ascii_lowercase()
        }
        _ => "medium".to_string(),
    }
}

fn risk_score(severity: &str) -> i64 {
    match severity {
        "critical" => 90,
        "high" => 75,
        "medium" => 50,
        "low" => 25,
        "info" => 10,
        _ => 35,
    }
}

fn priority(severity: &str) -> String {
    match severity {
        "critical" => "p0",
        "high" => "p1",
        "medium" => "p2",
        "low" => "p3",
        _ => "p2",
    }
    .to_string()
}

fn correlation_key(signal: &SignalIngestRequest) -> String {
    // Keep computes/uses alert fingerprints for dedupe; Indrajala maps that
    // production pattern to stable source/service/title correlation fields.
    let alert_name = json_str(&signal.labels, "alertname").unwrap_or("");
    let seed = [
        signal.source.as_str(),
        signal.signal_type.as_str(),
        signal.cluster_name.as_deref().unwrap_or(""),
        signal.namespace.as_deref().unwrap_or(""),
        signal.service_name.as_deref().unwrap_or(""),
        alert_name,
        signal.title.as_str(),
    ]
    .join("|");
    stable_id("corr", &seed)
}

impl AlertmanagerWebhook {
    fn into_signals(self) -> Result<Vec<SignalIngestRequest>, String> {
        if self.alerts.is_empty() {
            return Err("Alertmanager webhook contained no alerts".to_string());
        }

        let tenant_id = self.tenant_id;
        let external_url = self.external_url;
        let group_labels = self.group_labels;
        let common_labels = self.common_labels;
        let common_annotations = self.common_annotations;

        Ok(self
            .alerts
            .into_iter()
            .map(|alert| {
                let labels = merge_json_objects(&common_labels, &alert.labels);
                let annotations = merge_json_objects(&common_annotations, &alert.annotations);
                let title = json_str(&annotations, "summary")
                    .or_else(|| json_str(&labels, "alertname"))
                    .unwrap_or("Alertmanager alert")
                    .to_string();
                let body = json_str(&annotations, "description")
                    .or(alert.generator_url.as_deref())
                    .map(ToString::to_string);
                let source_event_id = alert.fingerprint.clone().or_else(|| {
                    let seed = json!({
                        "labels": labels.clone(),
                        "startsAt": alert.starts_at.clone(),
                        "generatorURL": alert.generator_url.clone(),
                    });
                    Some(stable_id("am", &seed.to_string()))
                });

                SignalIngestRequest {
                    tenant_id: tenant_id.clone(),
                    source: "alertmanager".to_string(),
                    source_event_id,
                    signal_type: "alert".to_string(),
                    severity: json_str(&labels, "severity").map(ToString::to_string),
                    cluster_name: json_str(&labels, "cluster").map(ToString::to_string),
                    namespace: json_str(&labels, "namespace").map(ToString::to_string),
                    service_name: json_str(&labels, "service")
                        .or_else(|| json_str(&labels, "app"))
                        .or_else(|| json_str(&labels, "job"))
                        .map(ToString::to_string),
                    title,
                    body,
                    labels,
                    payload: json!({
                        "provider": "alertmanager",
                        "status": alert.status.clone(),
                        "startsAt": alert.starts_at.clone(),
                        "endsAt": alert.ends_at.clone(),
                        "generatorURL": alert.generator_url.clone(),
                        "externalURL": external_url.clone(),
                        "groupLabels": group_labels.clone(),
                        "annotations": annotations,
                    }),
                }
            })
            .collect())
    }
}

impl SignalIngestEnvelope {
    fn into_signals(self) -> Result<Vec<SignalIngestRequest>, String> {
        match self {
            SignalIngestEnvelope::Direct(signal) => Ok(vec![signal]),
            SignalIngestEnvelope::Alertmanager(webhook) => webhook.into_signals(),
        }
    }
}

fn default_acceptance_criteria(service: Option<&str>) -> Value {
    let service = service.unwrap_or("affected service");
    json!([
        format!("{service} workloads are Ready"),
        "No matching critical alert for 15 minutes",
        "p95 latency and 5xx rate return to baseline",
        "Rollback plan documented before mutation"
    ])
}

fn event(
    card_id: &str,
    event_type: &str,
    actor_id: &str,
    message: impl Into<String>,
    payload: Value,
) -> V2CardEvent {
    V2CardEvent {
        id: uuid::Uuid::new_v4().to_string(),
        card_id: card_id.to_string(),
        event_type: event_type.to_string(),
        actor_type: "system".to_string(),
        actor_id: Some(actor_id.to_string()),
        message: Some(message.into()),
        payload,
        created_at: Utc::now().to_rfc3339(),
    }
}

pub(crate) async fn ingest_signal_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<SignalIngestEnvelope>,
) -> Result<(StatusCode, Json<Value>), (StatusCode, Json<Value>)> {
    let session = require_role(&state, &headers, UserRole::Admin).await?;
    let signals = body
        .into_signals()
        .map_err(|err| json_error(StatusCode::BAD_REQUEST, err))?;

    let mut accepted = Vec::with_capacity(signals.len());
    for signal in signals {
        accepted.push(ingest_normalized_signal(&state, &session, signal)?);
    }

    if accepted.len() == 1 {
        Ok((StatusCode::ACCEPTED, Json(accepted.remove(0))))
    } else {
        Ok((
            StatusCode::ACCEPTED,
            Json(json!({
                "status": "accepted",
                "count": accepted.len(),
                "signals": accepted
            })),
        ))
    }
}

fn ingest_normalized_signal(
    state: &Arc<AppState>,
    session: &SessionInfo,
    body: SignalIngestRequest,
) -> Result<Value, (StatusCode, Json<Value>)> {
    let tenant_id = body.tenant_id.as_deref().unwrap_or(DEFAULT_TENANT_ID);
    let severity = normalize_severity(body.severity.as_deref());
    let now = Utc::now().to_rfc3339();
    let key = correlation_key(&body);
    let signal_id = stable_id(
        "signal",
        &body
            .source_event_id
            .clone()
            .unwrap_or_else(|| format!("{}:{key}", body.source)),
    );
    let card_id = stable_id("card", &key);

    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let (board_id, column_id) = store
        .ensure_v2_incident_board(tenant_id, DEFAULT_TENANT_NAME, DEFAULT_TENANT_SLUG)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;

    let signal = V2Signal {
        id: signal_id.clone(),
        tenant_id: tenant_id.to_string(),
        source: body.source.clone(),
        source_event_id: body.source_event_id.clone(),
        signal_type: body.signal_type.clone(),
        severity: severity.clone(),
        platform_connection_id: None,
        cluster_name: body.cluster_name.clone(),
        namespace: body.namespace.clone(),
        service_name: body.service_name.clone(),
        resource_kind: None,
        resource_name: None,
        title: Some(body.title.clone()),
        body: body.body.clone(),
        labels: body.labels.clone(),
        payload: body.payload.clone(),
        observed_at: now.clone(),
        created_at: now.clone(),
    };
    store
        .insert_v2_signal(&signal)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;

    let correlation_id = store
        .upsert_v2_signal_correlation(
            &stable_id("correlation", &key),
            tenant_id,
            &key,
            &body.title,
            &severity,
            std::slice::from_ref(&signal_id),
            &json!({
                "signal_ids": [signal_id.clone()],
                "labels": body.labels.clone(),
                "source": body.source.clone(),
                "source_event_id": body.source_event_id.clone(),
            }),
        )
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;

    let card = V2Card {
        id: card_id.clone(),
        tenant_id: tenant_id.to_string(),
        board_id: Some(board_id),
        column_id: Some(column_id),
        external_card_id: None,
        card_type: "incident".to_string(),
        title: format!("{}: {}", severity.to_ascii_uppercase(), body.title),
        description: body.body.clone(),
        severity: severity.clone(),
        priority: priority(&severity),
        status: "created".to_string(),
        autonomy_level: "L2".to_string(),
        risk_score: risk_score(&severity),
        affected_cluster: body.cluster_name.clone(),
        affected_namespace: body.namespace.clone(),
        affected_service: body.service_name.clone(),
        root_cause_hypothesis: None,
        suggested_fix: None,
        rollback_plan: Some(
            "Capture pre-state and prepare rollback before production mutation.".to_string(),
        ),
        acceptance_criteria: default_acceptance_criteria(body.service_name.as_deref()),
        evidence: json!({
            "signal_ids": [signal_id],
            "correlation_id": correlation_id,
            "source": "signals.ingest"
        }),
        metadata: json!({
            "correlation_key": key,
            "source_reference": "v2_repo/keep alert dedupe fingerprint pattern"
        }),
        created_by: "indrajala".to_string(),
        assigned_owner: Some(session.username.clone()),
        created_at: now.clone(),
        updated_at: now,
        resolved_at: None,
    };
    store
        .insert_v2_card(&card)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    store
        .insert_v2_card_event(&event(
            &card.id,
            "card.created",
            "signal-ingestion",
            "Created incident card from ingested signal",
            json!({
                "signal_id": signal.id,
                "correlation_id": correlation_id
            }),
        ))
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    drop(store);

    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "V2_SIGNAL_INGEST",
        &card.id,
        true,
        Some(format!("source={} severity={}", body.source, severity)),
    );
    push_runtime_event(
        &state,
        RuntimeEvent {
            level: severity.to_ascii_uppercase(),
            source: "v2_signal_ingestion".to_string(),
            message: format!("Created/updated incident card {}", card.id),
            timestamp: Utc::now().to_rfc3339(),
        },
    );

    Ok(json!({
        "id": signal.id,
        "status": "accepted",
        "card_id": card.id,
        "correlation_id": correlation_id
    }))
}

pub(crate) async fn list_boards_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    require_role(&state, &headers, UserRole::Viewer).await?;
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let boards = store
        .list_v2_boards()
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    let mut response = Vec::new();
    for board in boards {
        let columns = store
            .list_v2_board_columns(&board.id)
            .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
        response.push(json!({
            "id": board.id,
            "tenant_id": board.tenant_id,
            "name": board.name,
            "board_type": board.board_type,
            "created_at": board.created_at,
            "columns": columns,
        }));
    }
    Ok(Json(json!(response)))
}

pub(crate) async fn create_board_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<CreateBoardRequest>,
) -> Result<(StatusCode, Json<Value>), (StatusCode, Json<Value>)> {
    let session = require_role(&state, &headers, UserRole::Admin).await?;
    let tenant_id = body.tenant_id.as_deref().unwrap_or(DEFAULT_TENANT_ID);
    let board_type = body.board_type.unwrap_or_else(|| "operations".to_string());
    let board = V2Board {
        id: uuid::Uuid::new_v4().to_string(),
        tenant_id: tenant_id.to_string(),
        name: body.name,
        board_type,
        created_at: Utc::now().to_rfc3339(),
    };
    let columns = [
        "Backlog", "Ready", "Planning", "Testing", "Approval", "Done",
    ]
    .iter()
    .enumerate()
    .map(|(index, name)| V2BoardColumn {
        id: uuid::Uuid::new_v4().to_string(),
        board_id: board.id.clone(),
        name: (*name).to_string(),
        sort_order: index as i64,
    })
    .collect::<Vec<_>>();

    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    store
        .ensure_v2_incident_board(tenant_id, DEFAULT_TENANT_NAME, DEFAULT_TENANT_SLUG)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    store
        .create_v2_board(&board, &columns)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    drop(store);

    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "V2_BOARD_CREATE",
        &board.id,
        true,
        None,
    );

    Ok((StatusCode::CREATED, Json(json!(board))))
}

pub(crate) async fn list_cards_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Query(query): Query<CardQuery>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    require_role(&state, &headers, UserRole::Viewer).await?;
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let cards = store
        .list_v2_cards(query.status.as_deref(), query.severity.as_deref())
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    Ok(Json(json!(cards)))
}

pub(crate) async fn create_card_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Json(body): Json<CreateCardRequest>,
) -> Result<(StatusCode, Json<Value>), (StatusCode, Json<Value>)> {
    let session = require_role(&state, &headers, UserRole::Admin).await?;
    let tenant_id = body.tenant_id.as_deref().unwrap_or(DEFAULT_TENANT_ID);
    let severity = normalize_severity(body.severity.as_deref());
    let now = Utc::now().to_rfc3339();
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let (board_id, column_id) = store
        .ensure_v2_incident_board(tenant_id, DEFAULT_TENANT_NAME, DEFAULT_TENANT_SLUG)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    let card = V2Card {
        id: uuid::Uuid::new_v4().to_string(),
        tenant_id: tenant_id.to_string(),
        board_id: Some(board_id),
        column_id: Some(column_id),
        external_card_id: None,
        card_type: body.card_type,
        title: body.title,
        description: body.description,
        severity: severity.clone(),
        priority: priority(&severity),
        status: "created".to_string(),
        autonomy_level: "L2".to_string(),
        risk_score: risk_score(&severity),
        affected_cluster: None,
        affected_namespace: None,
        affected_service: None,
        root_cause_hypothesis: None,
        suggested_fix: None,
        rollback_plan: None,
        acceptance_criteria: default_acceptance_criteria(None),
        evidence: body.evidence,
        metadata: json!({"source": "manual"}),
        created_by: session.username.clone(),
        assigned_owner: Some(session.username.clone()),
        created_at: now.clone(),
        updated_at: now,
        resolved_at: None,
    };
    store
        .insert_v2_card(&card)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    store
        .insert_v2_card_event(&event(
            &card.id,
            "card.created",
            "manual",
            "Created manually",
            json!({}),
        ))
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    drop(store);

    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "V2_CARD_CREATE",
        &card.id,
        true,
        None,
    );
    Ok((StatusCode::CREATED, Json(json!(card))))
}

pub(crate) async fn get_card_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Path(card_id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    require_role(&state, &headers, UserRole::Viewer).await?;
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let card = store
        .get_v2_card(&card_id)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?
        .ok_or_else(|| json_error(StatusCode::NOT_FOUND, "Card not found"))?;
    Ok(Json(json!(card)))
}

pub(crate) async fn update_card_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Path(card_id): Path<String>,
    Json(body): Json<UpdateCardRequest>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    let session = require_role(&state, &headers, UserRole::Admin).await?;
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    let card = store
        .patch_v2_card(
            &card_id,
            body.status.as_deref(),
            body.column_id.as_deref(),
            body.evidence.as_ref(),
            body.suggested_fix.as_deref(),
            body.rollback_plan.as_deref(),
        )
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?
        .ok_or_else(|| json_error(StatusCode::NOT_FOUND, "Card not found"))?;
    store
        .insert_v2_card_event(&event(
            &card.id,
            "card.updated",
            "api",
            "Card updated via API",
            json!({"status": body.status, "column_id": body.column_id}),
        ))
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    drop(store);
    audit_with_details(
        &state,
        &session.username,
        &session.role,
        "V2_CARD_UPDATE",
        &card.id,
        true,
        None,
    );
    Ok(Json(json!(card)))
}

pub(crate) async fn card_timeline_handler(
    headers: HeaderMap,
    State(state): State<Arc<AppState>>,
    Path(card_id): Path<String>,
) -> Result<Json<Value>, (StatusCode, Json<Value>)> {
    require_role(&state, &headers, UserRole::Viewer).await?;
    let store = state.storage.sqlite.lock().map_err(|_| {
        json_error(
            StatusCode::INTERNAL_SERVER_ERROR,
            "SQLite store unavailable",
        )
    })?;
    if store
        .get_v2_card(&card_id)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?
        .is_none()
    {
        return Err(json_error(StatusCode::NOT_FOUND, "Card not found"));
    }
    let events = store
        .list_v2_card_events(&card_id)
        .map_err(|err| json_error(StatusCode::INTERNAL_SERVER_ERROR, err.to_string()))?;
    Ok(Json(json!({
        "card_id": card_id,
        "events": events,
    })))
}
