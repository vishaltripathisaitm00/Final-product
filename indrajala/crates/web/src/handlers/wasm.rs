use axum::{
    body::Body,
    body::Bytes,
    http::{header, StatusCode},
    response::{IntoResponse, Response},
};

pub async fn wasm_handler() -> impl IntoResponse {
    let wasm = tokio::fs::read(
        "crates/wasm-analytics/target/wasm32-unknown-unknown/release/indrajala_wasm_analytics.wasm",
    )
    .await
    .unwrap_or_default();
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/wasm")
        .header(header::CACHE_CONTROL, "public, max-age=86400")
        .body(Body::from(Bytes::from(wasm)))
        .unwrap()
}

pub async fn wasm_js_handler() -> impl IntoResponse {
    let wasm_js = tokio::fs::read_to_string(
        "crates/wasm-analytics/target/wasm32-unknown-unknown/release/indrajala_wasm_analytics.js",
    )
    .await
    .unwrap_or_default();
    Response::builder()
        .status(StatusCode::OK)
        .header(header::CONTENT_TYPE, "application/javascript")
        .header(header::CACHE_CONTROL, "public, max-age=86400")
        .body(Body::from(wasm_js))
        .unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::StatusCode;

    // ── wasm_handler: when the WASM file is absent, returns 200 with empty body

    #[tokio::test]
    async fn wasm_handler_returns_200_even_when_file_missing() {
        // The file won't exist in CI/unit-test context; unwrap_or_default gives
        // an empty Vec, which is still a valid 200 response.
        let resp = wasm_handler().await.into_response();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn wasm_handler_content_type_is_application_wasm() {
        let resp = wasm_handler().await.into_response();
        let ct = resp
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert_eq!(ct, "application/wasm");
    }

    #[tokio::test]
    async fn wasm_handler_cache_control_header_is_set() {
        let resp = wasm_handler().await.into_response();
        let cc = resp
            .headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert_eq!(cc, "public, max-age=86400");
    }

    // ── wasm_js_handler: same pattern ────────────────────────────────────────

    #[tokio::test]
    async fn wasm_js_handler_returns_200_even_when_file_missing() {
        let resp = wasm_js_handler().await.into_response();
        assert_eq!(resp.status(), StatusCode::OK);
    }

    #[tokio::test]
    async fn wasm_js_handler_content_type_is_javascript() {
        let resp = wasm_js_handler().await.into_response();
        let ct = resp
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert_eq!(ct, "application/javascript");
    }

    #[tokio::test]
    async fn wasm_js_handler_cache_control_header_is_set() {
        let resp = wasm_js_handler().await.into_response();
        let cc = resp
            .headers()
            .get(header::CACHE_CONTROL)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert_eq!(cc, "public, max-age=86400");
    }
}
