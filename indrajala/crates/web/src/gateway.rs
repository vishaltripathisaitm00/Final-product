use axum::{
    body::Bytes,
    extract::{Path, State},
    http::{HeaderMap, Method, StatusCode},
    response::{IntoResponse, Response},
    Json,
};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::sync::Arc;
use std::time::Duration;

use crate::models::AppState;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GatewayRouteView {
    pub id: String,
    pub target: String,
    pub status: String,
    pub route_type: String,
}

pub(crate) async fn list_routes_handler(
    State(state): State<Arc<AppState>>,
) -> Json<Vec<GatewayRouteView>> {
    let mut routes = vec![
        GatewayRouteView {
            id: "health".to_string(),
            target: "/health".to_string(),
            status: "ready".to_string(),
            route_type: "internal".to_string(),
        },
        GatewayRouteView {
            id: "graphql".to_string(),
            target: "/api/v1/graphql".to_string(),
            status: "ready".to_string(),
            route_type: "internal".to_string(),
        },
        GatewayRouteView {
            id: "grpc".to_string(),
            target: "indrajala.control.v1.ControlPlane".to_string(),
            status: "ready".to_string(),
            route_type: "grpc".to_string(),
        },
    ];

    routes.extend(
        state
            .platforms
            .read()
            .await
            .values()
            .filter_map(|platform| {
                platform.api_url.as_ref().map(|url| GatewayRouteView {
                    id: platform.id.clone(),
                    target: url.clone(),
                    status: platform.status.clone(),
                    route_type: platform.platform_type.clone(),
                })
            }),
    );
    Json(routes)
}

pub(crate) async fn proxy_root_handler(
    State(state): State<Arc<AppState>>,
    Path(route): Path<String>,
    method: Method,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    proxy_to_route(state, route, String::new(), method, headers, body).await
}

pub(crate) async fn proxy_path_handler(
    State(state): State<Arc<AppState>>,
    Path((route, path)): Path<(String, String)>,
    method: Method,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    proxy_to_route(state, route, path, method, headers, body).await
}

async fn proxy_to_route(
    state: Arc<AppState>,
    route: String,
    path: String,
    method: Method,
    headers: HeaderMap,
    body: Bytes,
) -> Response {
    if route == "health" {
        return (
            StatusCode::OK,
            Json(serde_json::json!({
                "status": "healthy",
                "proxied": false,
                "route": route
            })),
        )
            .into_response();
    }

    let target = {
        let platforms = state.platforms.read().await;
        platforms
            .get(&route)
            .and_then(|platform| platform.api_url.clone())
    };

    let Some(base_url) = target else {
        return (
            StatusCode::NOT_FOUND,
            Json(serde_json::json!({
                "error": "gateway_route_not_found",
                "route": route
            })),
        )
            .into_response();
    };

    if body.len() > 2 * 1024 * 1024 {
        return (
            StatusCode::PAYLOAD_TOO_LARGE,
            Json(serde_json::json!({
                "error": "gateway_payload_too_large",
                "limit_bytes": 2 * 1024 * 1024
            })),
        )
            .into_response();
    }

    let url = join_url(&base_url, &path);
    let client = match Client::builder().timeout(Duration::from_secs(30)).build() {
        Ok(client) => client,
        Err(error) => {
            return (
                StatusCode::INTERNAL_SERVER_ERROR,
                Json(serde_json::json!({
                    "error": "gateway_client_init_failed",
                    "message": error.to_string()
                })),
            )
                .into_response();
        }
    };
    let reqwest_method =
        reqwest::Method::from_bytes(method.as_str().as_bytes()).unwrap_or(reqwest::Method::GET);
    let mut request = client.request(reqwest_method, &url).body(body.to_vec());
    for (name, value) in headers.iter() {
        let header_name = name.as_str().to_ascii_lowercase();
        if !is_hop_by_hop_header(&header_name) {
            request = request.header(name.as_str(), value);
        }
    }

    match request.send().await {
        Ok(response) => {
            let status =
                StatusCode::from_u16(response.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
            let content_type = response
                .headers()
                .get(axum::http::header::CONTENT_TYPE)
                .and_then(|value| value.to_str().ok())
                .unwrap_or("application/octet-stream")
                .to_string();
            let bytes = response.bytes().await.unwrap_or_default();
            (
                status,
                [(axum::http::header::CONTENT_TYPE, content_type)],
                bytes,
            )
                .into_response()
        }
        Err(error) => (
            StatusCode::BAD_GATEWAY,
            Json(serde_json::json!({
                "error": "gateway_upstream_failed",
                "route": route,
                "target": url,
                "message": error.to_string()
            })),
        )
            .into_response(),
    }
}

fn join_url(base: &str, path: &str) -> String {
    if path.is_empty() {
        return base.trim_end_matches('/').to_string();
    }
    format!(
        "{}/{}",
        base.trim_end_matches('/'),
        path.trim_start_matches('/')
    )
}

fn is_hop_by_hop_header(name: &str) -> bool {
    matches!(
        name,
        "connection"
            | "keep-alive"
            | "proxy-authenticate"
            | "proxy-authorization"
            | "te"
            | "trailer"
            | "transfer-encoding"
            | "upgrade"
            | "host"
            | "content-length"
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    // ── join_url ──────────────────────────────────────────────────────────────

    #[test]
    fn joins_base_and_proxy_path() {
        assert_eq!(
            join_url("https://cluster.example/api/", "/v1/pods"),
            "https://cluster.example/api/v1/pods"
        );
    }

    #[test]
    fn join_url_strips_trailing_slash_from_base_when_path_empty() {
        assert_eq!(
            join_url("https://cluster.example/api/", ""),
            "https://cluster.example/api"
        );
    }

    #[test]
    fn join_url_no_trailing_slash_on_base_and_leading_slash_on_path() {
        assert_eq!(join_url("https://host", "/health"), "https://host/health");
    }

    #[test]
    fn join_url_no_slashes_at_boundary() {
        assert_eq!(join_url("https://host", "metrics"), "https://host/metrics");
    }

    #[test]
    fn join_url_empty_path_returns_base_without_trailing_slash() {
        assert_eq!(join_url("https://host/", ""), "https://host");
        assert_eq!(join_url("https://host", ""), "https://host");
    }

    #[test]
    fn join_url_both_slashes_deduplicates_separator() {
        assert_eq!(
            join_url("https://host/api/", "/v2/foo"),
            "https://host/api/v2/foo"
        );
    }

    // ── is_hop_by_hop_header ──────────────────────────────────────────────────

    #[test]
    fn hop_by_hop_headers_are_filtered() {
        for header in &[
            "connection",
            "keep-alive",
            "proxy-authenticate",
            "proxy-authorization",
            "te",
            "trailer",
            "transfer-encoding",
            "upgrade",
            "host",
            "content-length",
        ] {
            assert!(
                is_hop_by_hop_header(header),
                "expected '{}' to be hop-by-hop",
                header
            );
        }
    }

    #[test]
    fn non_hop_by_hop_headers_are_forwarded() {
        for header in &[
            "authorization",
            "accept",
            "content-type",
            "x-request-id",
            "x-forwarded-for",
            "user-agent",
        ] {
            assert!(
                !is_hop_by_hop_header(header),
                "expected '{}' to NOT be hop-by-hop",
                header
            );
        }
    }

    // ── GatewayRouteView serde ────────────────────────────────────────────────

    #[test]
    fn gateway_route_view_serializes_and_deserializes() {
        let view = GatewayRouteView {
            id: "health".to_string(),
            target: "/health".to_string(),
            status: "ready".to_string(),
            route_type: "internal".to_string(),
        };
        let json = serde_json::to_string(&view).expect("serialize");
        let restored: GatewayRouteView = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(restored.id, "health");
        assert_eq!(restored.target, "/health");
        assert_eq!(restored.status, "ready");
        assert_eq!(restored.route_type, "internal");
    }

    #[test]
    fn gateway_route_view_clone_is_independent() {
        let view = GatewayRouteView {
            id: "grpc".to_string(),
            target: "indrajala.control.v1".to_string(),
            status: "ready".to_string(),
            route_type: "grpc".to_string(),
        };
        let mut cloned = view.clone();
        cloned.status = "degraded".to_string();
        assert_eq!(view.status, "ready");
        assert_eq!(cloned.status, "degraded");
    }
}
