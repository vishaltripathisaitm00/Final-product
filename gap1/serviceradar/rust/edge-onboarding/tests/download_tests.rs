/*
 *
 *
 *
 * Unless required by applicable law or agreed to in writing, software
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 */

//! Tests for package download functionality.
//!
//! Note: The `ensure_scheme` function is internal to the download module.
//! These tests focus on the public API behavior.

use edge_onboarding::{download_package, Error, TokenPayload};

#[test]
fn test_download_package_requires_core_url() {
    let payload = TokenPayload {
        package_id: "pkg-123".to_string(),
        download_token: "dl-456".to_string(),
        core_url: None,
    };

    let result = download_package(&payload);
    assert!(matches!(result, Err(Error::CoreApiHostRequired)));
}

#[test]
fn test_download_package_with_empty_host() {
    let payload = TokenPayload {
        package_id: "pkg-123".to_string(),
        download_token: "dl-456".to_string(),
        core_url: Some("".to_string()),
    };

    let result = download_package(&payload);
    assert!(matches!(result, Err(Error::CoreApiHostRequired)));
}

#[test]
fn test_download_package_rejects_plaintext_http() {
    let payload = TokenPayload {
        package_id: "pkg-123".to_string(),
        download_token: "dl-456".to_string(),
        core_url: Some("http://core.example.com".to_string()),
    };

    let result = download_package(&payload);
    assert!(matches!(result, Err(Error::CoreApiUrlMustUseHttps)));
}

#[test]
fn test_download_package_rejects_scheme_less_host() {
    let payload = TokenPayload {
        package_id: "pkg-123".to_string(),
        download_token: "dl-456".to_string(),
        core_url: Some("core.example.com:8090".to_string()),
    };

    let result = download_package(&payload);
    assert!(matches!(result, Err(Error::CoreApiUrlMustUseHttps)));
}

// Note: Full download tests require a running Core API server
// and are better suited for integration/E2E tests.
