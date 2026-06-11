"""
Neural Engine V2 — FastAPI router
Exposes HippoRAG2 + RAPTOR + MemCube + AGoT + LATS + Reflexion + CritiCal
through three clean HTTP endpoints.
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.neural_engine_v2 import get_neural_engine, NeuralEngineV2

logger = logging.getLogger("indrajala.router.neural_v2")

router = APIRouter(prefix="/api/v1/v2/neural", tags=["neural-v2"])

# ── Lazy singleton — wired up on first request ────────────────────────────────
_engine: Optional[NeuralEngineV2] = None


def _get_engine() -> NeuralEngineV2:
    global _engine
    if _engine is None:
        _engine = get_neural_engine(llm=None, tools={}, config={})
    return _engine


# ── Request / Response schemas ─────────────────────────────────────────────────

class ReasonRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=8_000)
    context: str = Field("", max_length=16_000)
    session_id: Optional[str] = None


class IngestRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=32_000)
    source: str = Field("api", max_length=256)
    importance: float = Field(1.0, ge=0.1, le=2.0)
    session_id: Optional[str] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)


class FactRequest(BaseModel):
    subject: str = Field(..., max_length=512)
    predicate: str = Field(..., max_length=256)
    object_: str = Field(..., max_length=512, alias="object")
    confidence: float = Field(1.0, ge=0.0, le=1.0)
    source: str = Field("api", max_length=256)


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.post("/reason")
async def neural_reason(req: ReasonRequest) -> JSONResponse:
    """
    Full agentic reasoning pipeline:
    memory recall → context enrichment → AGoT/LATS/Reflexion → CritiCal → Governor.
    """
    engine = _get_engine()
    try:
        result = await engine.reason(req.query, context=req.context)
        return JSONResponse({
            "answer":     result.answer,
            "confidence": result.confidence,
            "strategy":   result.strategy,
            "sources":    result.sources,
            "reflection": result.reflection,
            "latency_ms": result.latency_ms,
        })
    except Exception as exc:
        logger.exception("neural_reason failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/ingest")
async def neural_ingest(req: IngestRequest) -> JSONResponse:
    """
    Ingest a passage into all memory tiers simultaneously:
    HippoRAG2 graph + RAPTOR tree + MemCube plaintext + TiledCosineBank.
    """
    engine = _get_engine()
    try:
        result = await engine.ingest_document(text=req.text, source=req.source)
        return JSONResponse({"id": result.get("hipporag_id", ""), "status": "stored", "detail": result})
    except Exception as exc:
        logger.exception("neural_ingest failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.post("/facts")
async def neural_add_fact(req: FactRequest) -> JSONResponse:
    """
    Assert a temporal knowledge-graph fact (subject, predicate, object).
    Facts are queryable via TKG multi-hop traversal in subsequent /reason calls.
    """
    engine = _get_engine()
    try:
        fact_id = engine.add_temporal_fact(
            subject=req.subject,
            predicate=req.predicate,
            object_=req.object_,
            confidence=req.confidence,
            source=req.source,
        )
        return JSONResponse({"id": fact_id, "status": "asserted"})
    except Exception as exc:
        logger.exception("neural_add_fact failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/facts")
async def neural_query_facts(subject: str = "", depth: int = 2, limit: int = 12) -> JSONResponse:
    """Recall temporal-KG facts about a subject (direct + multi-hop). Lets the
    BFF inject the operator's living infra graph into chat context (graphiti recall)."""
    engine = _get_engine()
    try:
        tkg = getattr(engine, "tkg", None)
        if tkg is None or not subject:
            return JSONResponse({"subject": subject, "facts": [], "related": []})
        direct = [
            {"subject": f.subject, "predicate": f.predicate, "object": f.object_, "confidence": f.confidence}
            for f in tkg.query(subject=subject)[:limit]
        ]
        related = []
        for path, f in tkg.multi_hop(subject, depth=depth)[:limit]:
            related.append({"path": path, "predicate": f.predicate, "object": f.object_})
        return JSONResponse({"subject": subject, "facts": direct, "related": related})
    except Exception as exc:
        logger.exception("neural_query_facts failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc


@router.get("/status")
async def neural_status() -> JSONResponse:
    """Return diagnostic stats for all neural engine subsystems."""
    engine = _get_engine()
    try:
        stats = engine.status()   # sync method — intentional
        return JSONResponse(stats)
    except Exception as exc:
        logger.exception("neural_status failed: %s", exc)
        raise HTTPException(status_code=500, detail=str(exc)) from exc
