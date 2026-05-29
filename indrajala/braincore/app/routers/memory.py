from __future__ import annotations

from fastapi import APIRouter, HTTPException
from typing import Any, List, Dict
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to break circular
# import at module load time. Route functions use `import app.main as main`.
# ---------------------------------------------------------------------------

class MemoryEpisodeRequest(BaseModel):
    episode_id: str
    session_id: str
    user_query: str
    namespace: str
    messages: List[Dict[str, Any]] = Field(default_factory=list)
    final_answer: str
    outcome: str
    state: str
    tool_calls: List[Dict[str, Any]] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    timestamp: str
    metadata: Dict[str, Any] = Field(default_factory=dict)


class MemoryStoreResponse(BaseModel):
    stored: bool
    episode_id: str
    collection_count: int


class MemorySearchRequest(BaseModel):
    query: str
    top_k: int = 3


class MemorySearchMatch(BaseModel):
    episode_id: str
    session_id: str
    user_query: str
    namespace: str
    outcome: str
    final_answer: str
    tags: List[str] = Field(default_factory=list)
    relevance: float
    timestamp: str


class MemorySearchResponse(BaseModel):
    matches: List[MemorySearchMatch]
    count: int


class GraphQueryRequest(BaseModel):
    query: str
    limit: int = 20


class GraphQueryResponse(BaseModel):
    records: List[Dict[str, Any]]
    count: int
    source: str

router = APIRouter()

@router.post("/api/v1/memory/store")
async def store_memory_episode(req: MemoryEpisodeRequest) -> MemoryStoreResponse:
    import app.main as main
    if main.memory_collection is None:
        raise HTTPException(503, "Memory store not ready")
    text = main.memory_episode_text(req)
    metadata = {
        "episode_id": req.episode_id,
        "session_id": req.session_id,
        "user_query": main.bounded_text(req.user_query, 1200),
        "namespace": main.bounded_text(req.namespace, 253),
        "outcome": main.bounded_text(req.outcome, 64),
        "state": main.bounded_text(req.state, 64),
        "final_answer": main.bounded_text(req.final_answer, 2400),
        "tags": main.json_dumps_compact(req.tags),
        "timestamp": main.bounded_text(req.timestamp, 64),
        "tool_count": len(req.tool_calls),
        "message_count": len(req.messages),
        "updated_at": main.utc_now_iso(),
    }
    main.memory_collection.upsert(
        ids=[req.episode_id],
        embeddings=[main.get_memory_embedding(text)],
        documents=[text],
        metadatas=[metadata],
    )
    main.audit_log(
        "memory_episodes.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "episode_id": req.episode_id,
            "session_id": req.session_id,
            "namespace": req.namespace,
            "outcome": req.outcome,
            "tags": req.tags,
            "metadata": req.metadata,
        },
    )
    main.append_episode_graph(req)
    return main.MemoryStoreResponse(
        stored=True,
        episode_id=req.episode_id,
        collection_count=main.memory_collection.count(),
    )

@router.post("/api/v1/memory/search")
async def search_memory(req: MemorySearchRequest) -> MemorySearchResponse:
    import app.main as main
    if main.memory_collection is None:
        raise HTTPException(503, "Memory store not ready")
    total = main.memory_collection.count()
    if total == 0:
        return main.MemorySearchResponse(matches=[], count=0)

    results = main.memory_collection.query(
        query_embeddings=[main.get_memory_embedding(req.query)],
        n_results=min(req.top_k, total),
        include=["documents", "metadatas", "distances"],
    )
    matches: List[main.MemorySearchMatch] = []
    for meta, dist in zip(
        results.get("metadatas", [[]])[0],
        results.get("distances", [[]])[0],
    ):
        distance = float(dist or 0.0)
        relevance = max(0.0, min(1.0, 1.0 - distance))
        matches.append(
            main.MemorySearchMatch(
                episode_id=str(meta.get("episode_id", "")),
                session_id=str(meta.get("session_id", "")),
                user_query=str(meta.get("user_query", "")),
                namespace=str(meta.get("namespace", "")),
                outcome=str(meta.get("outcome", "failed")),
                final_answer=str(meta.get("final_answer", "")),
                tags=main.parse_tags(meta.get("tags")),
                relevance=relevance,
                timestamp=str(meta.get("timestamp") or main.utc_now_iso_z()),
            )
        )

    return main.MemorySearchResponse(matches=matches, count=len(matches))

@router.get("/api/v1/memory/graph")
async def memory_graph() -> Dict[str, Any]:
    import app.main as main
    records = main.read_memory_graph()
    return {"records": records, "count": len(records)}

@router.post("/api/v1/graph/query")
async def query_graph(req: GraphQueryRequest) -> GraphQueryResponse:
    import app.main as main
    return main.graph_query(req)

