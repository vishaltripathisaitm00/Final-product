#![no_main]

use axum::body::Body;
use axum::http::{Method, Request};
use futures::executor::block_on;
use indrajala_core::{IndrajalaConfig, IndrajalaEventLoop, RuntimeMetrics};
use indrajala_healing::{ApprovalPolicy, HealingExecutor};
use indrajala_narada::NaradaEngine;
use indrajala_oracle::OracleEngine;
use indrajala_security::{AuthManager, MasterKey};
use indrajala_storage::IndrajalaStorage;
use indrajala_web::{build_router, seed_users, AppState, SecuritySettings};
use libfuzzer_sys::fuzz_target;
use std::collections::HashMap;
use std::sync::{Arc, OnceLock};
use tokio::sync::RwLock;
use tower::util::ServiceExt;

fn router() -> &'static axum::Router {
    static ROUTER: OnceLock<axum::Router> = OnceLock::new();
    ROUTER.get_or_init(|| {
        let temp = tempfile::tempdir().expect("tempdir for router fuzz");
        let base = temp.keep();
        let lmdb_path = base.join("lmdb");
        let sqlite_path = base.join("router.db");
        let storage =
            IndrajalaStorage::open(&lmdb_path, &sqlite_path, 64).expect("router fuzz storage");
        let config = Arc::new(IndrajalaConfig::default());
        let master_key = Arc::new(MasterKey::generate(30).expect("fuzz master key"));
        let auth_manager = Arc::new(AuthManager::new(master_key, 3, 3600));
        let narada = Arc::new(NaradaEngine::new(storage.clone()));
        let oracle = OracleEngine::new(storage.clone());
        let (_, state_handle) = IndrajalaEventLoop::new(IndrajalaConfig::default());

        let app_state = Arc::new(AppState {
            config,
            storage,
            auth_manager,
            narada,
            oracle,
            event_bus: state_handle.event_bus.clone(),
            platforms: Arc::new(RwLock::new(HashMap::new())),
            users: Arc::new(RwLock::new(seed_users())),
            sessions: Arc::new(RwLock::new(HashMap::new())),
            security: Arc::new(RwLock::new(SecuritySettings::default())),
            audit: Arc::new(RwLock::new(Vec::new())),
            healing_executor: Arc::new(HealingExecutor::new(ApprovalPolicy::default())),
            healing_plans: Arc::new(RwLock::new(HashMap::new())),
            healing_executions: Arc::new(RwLock::new(Vec::new())),
            metrics: Arc::new(RuntimeMetrics::default()),
        });

        build_router(app_state)
    })
}

fuzz_target!(|data: &[u8]| {
    if let Ok(path) = std::str::from_utf8(data) {
        let request = Request::builder()
            .method(Method::GET)
            .uri(if path.starts_with('/') { path } else { "/" })
            .body(Body::empty());

        if let Ok(request) = request {
            let _ = block_on(router().clone().oneshot(request));
        }
    }
});
