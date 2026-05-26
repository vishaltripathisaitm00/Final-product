use axum::http::{HeaderName, HeaderValue};
use axum::Router;
use tower_http::cors::CorsLayer;
use tower_http::set_header::SetResponseHeaderLayer;
use tower_http::trace::TraceLayer;

pub fn apply_http_middleware(router: Router) -> Router {
    router
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http())
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("x-content-type-options"),
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("x-frame-options"),
            HeaderValue::from_static("DENY"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("x-xss-protection"),
            HeaderValue::from_static("1; mode=block"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("referrer-policy"),
            HeaderValue::from_static("strict-origin-when-cross-origin"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("permissions-policy"),
            HeaderValue::from_static("geolocation=(), microphone=(), camera=()"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("content-security-policy"),
            HeaderValue::from_static(
                "default-src 'self'; \
                 script-src 'self' 'unsafe-inline' 'unsafe-eval'; \
                 style-src 'self' 'unsafe-inline'; \
                 font-src 'self' data:; \
                 img-src 'self' data: blob:; \
                 connect-src 'self' ws: wss:; \
                 worker-src blob:; \
                 frame-ancestors 'none'",
            ),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            HeaderName::from_static("strict-transport-security"),
            HeaderValue::from_static("max-age=31536000; includeSubDomains"),
        ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::{body::Body, http::Request, routing::get, Router};
    use tower::ServiceExt; // for `.oneshot()`

    const HEADER_X_CONTENT_TYPE_OPTIONS: (&str, &str) = ("x-content-type-options", "nosniff");
    const HEADER_X_FRAME_OPTIONS: (&str, &str) = ("x-frame-options", "DENY");
    const HEADER_X_XSS_PROTECTION: (&str, &str) = ("x-xss-protection", "1; mode=block");
    const HEADER_REFERRER_POLICY: (&str, &str) =
        ("referrer-policy", "strict-origin-when-cross-origin");
    const HEADER_PERMISSIONS_POLICY: (&str, &str) = (
        "permissions-policy",
        "geolocation=(), microphone=(), camera=()",
    );
    const HEADER_HSTS: (&str, &str) = (
        "strict-transport-security",
        "max-age=31536000; includeSubDomains",
    );

    async fn plain_router() -> Router {
        let inner = Router::new().route("/ping", get(|| async { "pong" }));
        apply_http_middleware(inner)
    }

    #[tokio::test]
    async fn security_headers_are_injected_into_responses() {
        let app = plain_router().await;
        let response = app
            .oneshot(Request::builder().uri("/ping").body(Body::empty()).unwrap())
            .await
            .expect("request");

        let headers = response.headers();

        assert_eq!(
            headers
                .get(HEADER_X_CONTENT_TYPE_OPTIONS.0)
                .and_then(|v| v.to_str().ok()),
            Some(HEADER_X_CONTENT_TYPE_OPTIONS.1),
            "x-content-type-options header mismatch"
        );
        assert_eq!(
            headers
                .get(HEADER_X_FRAME_OPTIONS.0)
                .and_then(|v| v.to_str().ok()),
            Some(HEADER_X_FRAME_OPTIONS.1),
            "x-frame-options header mismatch"
        );
        assert_eq!(
            headers
                .get(HEADER_X_XSS_PROTECTION.0)
                .and_then(|v| v.to_str().ok()),
            Some(HEADER_X_XSS_PROTECTION.1),
            "x-xss-protection header mismatch"
        );
        assert_eq!(
            headers
                .get(HEADER_REFERRER_POLICY.0)
                .and_then(|v| v.to_str().ok()),
            Some(HEADER_REFERRER_POLICY.1),
            "referrer-policy header mismatch"
        );
        assert_eq!(
            headers
                .get(HEADER_PERMISSIONS_POLICY.0)
                .and_then(|v| v.to_str().ok()),
            Some(HEADER_PERMISSIONS_POLICY.1),
            "permissions-policy header mismatch"
        );
        assert_eq!(
            headers.get(HEADER_HSTS.0).and_then(|v| v.to_str().ok()),
            Some(HEADER_HSTS.1),
            "strict-transport-security header mismatch"
        );
    }

    #[tokio::test]
    async fn content_security_policy_header_is_present() {
        let app = plain_router().await;
        let response = app
            .oneshot(Request::builder().uri("/ping").body(Body::empty()).unwrap())
            .await
            .expect("request");

        let csp = response
            .headers()
            .get("content-security-policy")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");

        assert!(
            csp.contains("default-src 'self'"),
            "CSP must restrict default-src"
        );
        assert!(
            csp.contains("frame-ancestors 'none'"),
            "CSP must deny framing"
        );
        assert!(
            csp.contains("connect-src 'self' ws: wss:"),
            "CSP must permit WebSocket"
        );
    }

    #[tokio::test]
    async fn preexisting_header_is_not_overwritten_by_middleware() {
        // If the handler already sets x-frame-options, the middleware must NOT
        // overwrite it (SetResponseHeaderLayer::if_not_present semantics).
        let inner = Router::new().route(
            "/custom",
            get(|| async {
                let mut headers = axum::http::HeaderMap::new();
                headers.insert(
                    axum::http::HeaderName::from_static("x-frame-options"),
                    axum::http::HeaderValue::from_static("SAMEORIGIN"),
                );
                (headers, "ok")
            }),
        );
        let app = apply_http_middleware(inner);
        let response = app
            .oneshot(
                Request::builder()
                    .uri("/custom")
                    .body(Body::empty())
                    .unwrap(),
            )
            .await
            .expect("request");

        // The handler set SAMEORIGIN; middleware must leave it unchanged.
        let xfo = response
            .headers()
            .get("x-frame-options")
            .and_then(|v| v.to_str().ok())
            .unwrap_or("");
        assert_eq!(xfo, "SAMEORIGIN");
    }

    #[test]
    fn security_header_constants_are_ascii_lowercase() {
        // HTTP header names must be lowercase for HTTP/2 compatibility.
        for (name, _value) in &[
            HEADER_X_CONTENT_TYPE_OPTIONS,
            HEADER_X_FRAME_OPTIONS,
            HEADER_X_XSS_PROTECTION,
            HEADER_REFERRER_POLICY,
            HEADER_PERMISSIONS_POLICY,
            HEADER_HSTS,
        ] {
            assert_eq!(
                *name,
                name.to_ascii_lowercase(),
                "header name '{}' is not lowercase",
                name
            );
        }
    }
}
