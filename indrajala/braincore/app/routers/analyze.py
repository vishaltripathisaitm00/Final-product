from __future__ import annotations

from fastapi import APIRouter, HTTPException
import hashlib
import time
from typing import Dict, Any, Optional
from pydantic import BaseModel


# ---------------------------------------------------------------------------
# Local Pydantic stub — mirrors ReportAnalysisRequest from app.main.
# ---------------------------------------------------------------------------

class ReportAnalysisRequest(BaseModel):
    source_name: str
    source_type: str = "text"
    content: str
    content_base64: bool = False
    platform_id: Optional[str] = None
    platform_type: str = "kubernetes"
    environment: str = "production"

router = APIRouter()

@router.post("/api/v1/analyze/report")
async def analyze_report(req: ReportAnalysisRequest) -> Dict[str, Any]:
    import app.main as main
    try:
        text = main.decode_report(req)
    except Exception as error:
        raise HTTPException(400, f"Could not parse report: {error}") from error
    if not text.strip():
        raise HTTPException(400, "Report appears empty after parsing")

    source_id = hashlib.sha256(
        f"report:{req.platform_id or ''}:{req.source_name}:{time.time()}".encode("utf-8")
    ).hexdigest()[:16]
    report_hash = hashlib.sha256(text.encode("utf-8", errors="ignore")).hexdigest()
    findings = main.report_findings(text)
    findings.extend(main.best_practice_findings(text, req.environment))
    findings = sorted(
        findings,
        key=lambda item: ({"critical": 0, "high": 1, "medium": 2, "low": 3}.get(item["severity"], 9), item.get("line") or 999999),
    )[:100]
    prediction = main.prediction_from_findings(findings)
    plan = main.remediation_plan(findings, req.environment)
    model_summary = main.maybe_model_summary(req, text, findings)

    knowledge_result: Optional[Dict[str, Any]] = None
    if main.chroma_collection is not None:
        try:
            knowledge_result = main.ingest_text_source(
                source_id,
                req.source_name,
                f"diagnostic-{req.source_type}",
                text,
            )
            main.remember_source(
                source_id,
                {
                    "kind": "document",
                    "source_name": req.source_name,
                    "source_type": f"diagnostic-{req.source_type}",
                    "content": req.content,
                    "platform_id": req.platform_id,
                    "platform_type": req.platform_type,
                    "environment": req.environment,
                },
            )
        except Exception as error:
            main.logger.warning("Could not ingest diagnostic report into RAG: %s", error)

    result = {
        "analysis_id": source_id,
        "source_name": req.source_name,
        "source_type": req.source_type,
        "platform_id": req.platform_id,
        "platform_type": req.platform_type,
        "environment": req.environment,
        "analyzed_at": main.utc_now_iso(),
        "report_sha256": report_hash,
        "line_count": len(text.splitlines()),
        "finding_count": len(findings),
        "findings": findings,
        "prediction": prediction,
        "remediation_plan": plan,
        "ai_summary": model_summary,
        "evidence": {
            "report_sha256": report_hash,
            "stored_knowledge_source_id": knowledge_result.get("source_id") if knowledge_result else None,
            "completion_report_required": True,
            "screenshots_required": True,
            "rollback_evidence_required_before_mutation": True,
        },
        "execution": {
            "changes_applied": False,
            "reason": "Analysis is read-only. Fixes must be created as healing plans and approved before execution.",
        },
    }
    main.audit_log(
        "report_analyses.jsonl",
        {
            "timestamp": result["analyzed_at"],
            "analysis_id": source_id,
            "source_name": req.source_name,
            "platform_id": req.platform_id,
            "risk_level": prediction["risk_level"],
            "finding_count": len(findings),
            "report_sha256": report_hash,
        },
    )
    return result

