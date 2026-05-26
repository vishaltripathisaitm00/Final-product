use axum::Router;
use std::net::SocketAddr;
use std::sync::Arc;
use tracing::info;

use crate::middleware::apply_http_middleware;
use crate::routes::build_routes;
use crate::AppState;

pub fn build_router(state: Arc<AppState>) -> Router {
    apply_http_middleware(build_routes(state))
}

pub async fn run_server(state: Arc<AppState>) -> anyhow::Result<()> {
    let addr: SocketAddr =
        format!("{}:{}", state.config.server.host, state.config.server.port).parse()?;

    let router = build_router(state);
    let listener = tokio::net::TcpListener::bind(addr).await?;
    info!("INDRAJĀLA web server listening on http://{}", addr);
    axum::serve(listener, router).await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::net::SocketAddr;

    // ── SocketAddr parsing (mirrors build_router's addr construction) ─────────

    #[test]
    fn socket_addr_format_parses_correctly() {
        let host = "127.0.0.1";
        let port: u16 = 8080;
        let addr: SocketAddr = format!("{}:{}", host, port)
            .parse()
            .expect("should parse a valid host:port");
        assert_eq!(addr.port(), 8080);
        assert!(addr.ip().is_loopback());
    }

    #[test]
    fn socket_addr_ipv6_loopback_parses() {
        let addr: SocketAddr = "[::1]:9090".parse().expect("IPv6 loopback");
        assert_eq!(addr.port(), 9090);
        assert!(addr.ip().is_loopback());
    }

    #[test]
    fn socket_addr_zero_port_is_valid() {
        let addr: SocketAddr = "0.0.0.0:0".parse().expect("wildcard");
        assert_eq!(addr.port(), 0);
    }

    #[test]
    fn invalid_socket_addr_returns_error() {
        let result: Result<SocketAddr, _> = "not_a_host:abc".parse();
        assert!(result.is_err(), "non-numeric port must fail to parse");
    }

    #[test]
    fn socket_addr_hostname_wildcard() {
        let addr: SocketAddr = "0.0.0.0:4000".parse().expect("wildcard ip");
        assert_eq!(addr.port(), 4000);
        assert!(addr.ip().is_unspecified());
    }
}
