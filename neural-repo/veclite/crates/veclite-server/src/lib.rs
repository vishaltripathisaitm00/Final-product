use axum::{
    extract::State,
    routing::{get, post},
    Json, Router,
};
use std::sync::{Arc, RwLock};
use veclite_db::VecLite;
use veclite_protocol::{
    DeleteRequest, InsertRequest, SearchRequest, SearchResponse, SearchResultDto, UpdateRequest,
};

pub struct AppState {
    pub db: RwLock<VecLite>,
}

pub async fn run_server(port: u16, db_path: &str) -> anyhow::Result<()> {
    let db = VecLite::open(db_path)?;
    let state = Arc::new(AppState {
        db: RwLock::new(db),
    });

    let app = Router::new()
        .route("/insert", post(insert_handler))
        .route("/search", post(search_handler))
        .route("/delete", post(delete_handler))
        .route("/update", post(update_handler))
        .route("/stats", get(stats_handler))
        .with_state(state);

    let addr = format!("0.0.0.0:{}", port);
    let listener = tokio::net::TcpListener::bind(&addr).await?;
    println!("VecLite server listening on {}", addr);
    axum::serve(listener, app).await?;
    Ok(())
}

async fn insert_handler(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<InsertRequest>,
) -> Json<&'static str> {
    let mut db = state.db.write().unwrap();
    let _ = db.insert(&payload.id, payload.vector, payload.metadata);
    Json("ok")
}

async fn search_handler(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<SearchRequest>,
) -> Json<SearchResponse> {
    let db = state.db.read().unwrap();

    let res = if let (Some(k), Some(v)) = (&payload.filter_key, &payload.filter_value) {
        db.build_search(&payload.query)
            .top_k(payload.k)
            .filter(k.as_str(), v.clone())
            .execute()
            .unwrap_or_default()
    } else {
        db.build_search(&payload.query)
            .top_k(payload.k)
            .execute()
            .unwrap_or_default()
    };

    let dtos = res
        .into_iter()
        .map(|r| SearchResultDto {
            id: r.id,
            score: r.score,
            metadata: r.metadata,
        })
        .collect();

    Json(SearchResponse { results: dtos })
}

async fn delete_handler(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<DeleteRequest>,
) -> Json<&'static str> {
    let mut db = state.db.write().unwrap();
    let _ = db.delete(&payload.id);
    Json("ok")
}

async fn update_handler(
    State(state): State<Arc<AppState>>,
    Json(payload): Json<UpdateRequest>,
) -> Json<&'static str> {
    let mut db = state.db.write().unwrap();
    let _ = db.update(&payload.id, payload.vector, payload.metadata);
    Json("ok")
}

async fn stats_handler(State(state): State<Arc<AppState>>) -> Json<(usize, usize)> {
    let db = state.db.read().unwrap();
    let stats = db.stats().unwrap_or((0, 0));
    Json(stats)
}
