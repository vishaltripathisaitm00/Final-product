from __future__ import annotations

from fastapi import APIRouter, HTTPException
import hashlib
import time
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to break circular
# import at module load time. Route functions use `import app.main as main`.
# ---------------------------------------------------------------------------

class ResearchRunRequest(BaseModel):
    query: str
    sources: List[str] = Field(default_factory=list)
    allow_tor: bool = False
    isolated_tor_proxy: bool = False
    experimental_sandbox: bool = False
    max_sources: int = 5


class ResearchSourceSummary(BaseModel):
    source: str
    kind: str
    title: str
    excerpt: str
    links: List[str] = Field(default_factory=list)


class ResearchClaim(BaseModel):
    source: str
    claim: str
    confidence: float
    reproducible: bool = False
    code_links: List[str] = Field(default_factory=list)


class SandboxExperimentReport(BaseModel):
    source: str
    status: str
    command_preview: List[str] = Field(default_factory=list)
    requires_approval: bool = True
    summary: str


class ResearchRunResponse(BaseModel):
    query: str
    sources: List[ResearchSourceSummary]
    claims: List[ResearchClaim]
    sandbox_reports: List[SandboxExperimentReport] = Field(default_factory=list)
    blocked_sources: List[str] = Field(default_factory=list)
    graph_records: List[Dict[str, Any]] = Field(default_factory=list)
    completed_at: str


class IngestDocumentRequest(BaseModel):
    source_name: str
    source_type: str
    content: str


class IngestURLRequest(BaseModel):
    url: str
    depth: int = 1
    max_pages: int = 20


class KCSIngestRequest(BaseModel):
    urls: List[str] = Field(default_factory=list)
    depth: int = 1
    max_pages_per_url: int = 20

router = APIRouter()

@router.post("/api/v1/crawl")
async def crawl(req: ResearchRunRequest) -> ResearchRunResponse:
    return await run_research(req)

@router.post("/api/v1/research/run")
async def run_research(req: ResearchRunRequest) -> ResearchRunResponse:
    import app.main as main
    sources = req.sources[: req.max_sources]
    summaries: List[main.ResearchSourceSummary] = []
    blocked: List[str] = []
    if not sources:
        sources = [req.query]

    for source in sources:
        summary, error = await main.fetch_research_source(source, req)
        if summary:
            summaries.append(summary)
        if error:
            blocked.append(error)

    claims = main.heuristic_research_claims(req.query, summaries)
    graph_records = main.research_graph_records(req, summaries, claims)
    for record in graph_records:
        main.audit_log("research_graph.jsonl", record)
    main.audit_log(
        "research_runs.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "query": req.query[:240],
            "sources": len(summaries),
            "claims": len(claims),
            "blocked": blocked,
            "experimental_sandbox": req.experimental_sandbox,
        },
    )
    return main.ResearchRunResponse(
        query=req.query,
        sources=summaries,
        claims=claims,
        sandbox_reports=main.sandbox_reports_for(req, claims),
        blocked_sources=blocked,
        graph_records=graph_records,
        completed_at=main.utc_now_iso_z(),
    )

@router.post("/api/v1/ingest/document")
async def ingest_document(req: IngestDocumentRequest) -> Dict[str, Any]:
    import app.main as main
    try:
        text = main.decode_document(req)
    except Exception as error:
        raise HTTPException(400, f"Could not parse document: {error}") from error

    source_id = hashlib.sha256(f"{req.source_name}{time.time()}".encode()).hexdigest()[:16]
    result = main.ingest_text_source(source_id, req.source_name, req.source_type, text)
    main.remember_source(
        source_id,
        {
            "kind": "document",
            "source_name": req.source_name,
            "source_type": req.source_type,
            "content": req.content,
        },
    )
    return result

@router.post("/api/v1/ingest/url")
async def ingest_url(req: IngestURLRequest) -> Dict[str, Any]:
    import app.main as main
    text = await main.scrape_url(req)
    source_id = hashlib.sha256(f"{req.url}{time.time()}".encode()).hexdigest()[:16]
    result = main.ingest_text_source(source_id, req.url, "web", text)
    main.remember_source(
        source_id,
        {
            "kind": "url",
            "source_name": req.url,
            "source_type": "web",
            "url": req.url,
            "depth": req.depth,
            "max_pages": req.max_pages,
        },
    )
    return result

@router.post("/api/v1/ingest/kcs")
async def ingest_kcs(req: KCSIngestRequest) -> Dict[str, Any]:
    import app.main as main
    return await main.ingest_kcs_urls(req)

@router.get("/api/v1/knowledge")
async def list_knowledge() -> List[Dict[str, Any]]:
    import app.main as main
    if main.chroma_collection is None:
        return []
    metadatas = main.chroma_collection.get(include=["metadatas"]).get("metadatas", [])
    sources: Dict[str, Dict[str, Any]] = {}
    for meta in metadatas:
        source_id = meta.get("source_id", "unknown")
        sources.setdefault(
            source_id,
            {
                "id": source_id,
                "name": meta.get("source_name", "unknown"),
                "source_type": meta.get("source_type", "unknown"),
                "chunk_count": 0,
                "ingested_at": meta.get("ingested_at", ""),
                "size_bytes": meta.get("size_bytes", 0),
            },
        )
        sources[source_id]["chunk_count"] += 1
    return list(sources.values())

@router.delete("/api/v1/knowledge/{source_id}")
async def delete_knowledge(source_id: str) -> Dict[str, Any]:
    import app.main as main
    deleted = main.delete_source_chunks(source_id)
    if deleted == 0:
        raise HTTPException(404, f"Source {source_id} not found")
    main.forget_source(source_id)
    return {"deleted": deleted, "source_id": source_id}

@router.post("/api/v1/knowledge/refresh/{source_id}")
async def refresh_knowledge(source_id: str) -> Dict[str, Any]:
    import app.main as main
    registry = main.load_source_registry()
    source = registry.get(source_id)
    if not source:
        raise HTTPException(404, f"Source {source_id} is not refreshable")

    kind = source.get("kind")
    if kind == "url":
        url_req = main.IngestURLRequest(
            url=source["url"],
            depth=int(source.get("depth", 1)),
            max_pages=int(source.get("max_pages", 20)),
        )
        text = await main.scrape_url(url_req)
        source_name = source.get("source_name", url_req.url)
        source_type = source.get("source_type", "web")
    elif kind == "document":
        doc_req = main.IngestDocumentRequest(
            source_name=source["source_name"],
            source_type=source["source_type"],
            content=source["content"],
        )
        try:
            text = main.decode_document(doc_req)
        except Exception as error:
            raise HTTPException(400, f"Could not parse document: {error}") from error
        source_name = doc_req.source_name
        source_type = doc_req.source_type
    else:
        raise HTTPException(400, f"Unsupported source type for refresh: {kind}")

    deleted = main.delete_source_chunks(source_id)
    result = main.ingest_text_source(source_id, source_name, source_type, text)
    main.remember_source(source_id, source)
    return {**result, "refreshed": True, "deleted_chunks": deleted}

