from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
import time
import asyncio
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to break circular
# import at module load time. Route functions use `import app.main as main`.
# ---------------------------------------------------------------------------

class AgenticWorkflowRequest(BaseModel):
    objective: str
    target_platform: str = "kubernetes"
    environment: str = "production"
    artifact_type: str = "auto"
    context: str = ""
    allow_live_execution: bool = False
    max_steps: int = 6


class FormalVerifyRequest(BaseModel):
    theorem: str = ""
    proof: str = ""
    artifact: Optional[str] = None
    property: Optional[str] = None


class FormalVerifyResponse(BaseModel):
    verified: bool
    kernel: str
    normalized_theorem: str
    proof_hash: str
    errors: List[str] = Field(default_factory=list)
    checked_at: str


class AgentRunRequest(BaseModel):
    objective: str
    target_platform: Optional[str] = "kubernetes"
    environment: Optional[str] = "production"
    provider: Optional[str] = "auto"
    model: Optional[str] = None
    allow_live_execution: Optional[bool] = False
    context: Optional[str] = ""


class HITLResponse(BaseModel):
    response: str

router = APIRouter()

@router.post("/api/v1/agentic/plan")
async def plan_agentic_workflow(req: AgenticWorkflowRequest) -> Dict[str, Any]:
    import app.main as main
    result = main.agentic_workflow(req)
    main.audit_log(
        "agentic_workflows.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "workflow_id": result["workflow_id"],
            "objective": req.objective[:240],
            "artifact_type": result["planner_output"].get("artifact_type"),
            "hitl_required": result["hitl_required"],
            "planner_source": result["planner_output"].get("planner_source"),
        },
    )
    return result

@router.post("/api/v1/verify")
async def verify(req: FormalVerifyRequest) -> FormalVerifyResponse:
    import app.main as main
    result = main.deterministic_verify(req)
    main.audit_log(
        "formal_verification.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "verified": result.verified,
            "proof_hash": result.proof_hash,
            "errors": result.errors,
        },
    )
    return result

@router.post("/api/v1/agent/start")
async def agent_start(req: AgentRunRequest) -> Dict[str, Any]:
    import app.main as main
    session_id = f"session_{int(time.time() * 1000)}"
    session = main.AgentSession(session_id, req)
    main.AGENT_SESSIONS[session_id] = session
    
    asyncio.create_task(main.run_agentic_loop(session))
    return {
        "session_id": session_id,
        "objective": req.objective,
        "status": "started"
    }

@router.get("/api/v1/agent/stream/{session_id}")
async def agent_stream(session_id: str) -> StreamingResponse:
    import app.main as main
    if session_id not in main.AGENT_SESSIONS:
        raise HTTPException(404, "Agent session not found.")
    return StreamingResponse(
        main.sse_event_generator(session_id),
        media_type="text/event-stream"
    )

@router.post("/api/v1/agent/respond/{session_id}")
async def agent_respond(session_id: str, req: HITLResponse) -> Dict[str, str]:
    import app.main as main
    session = main.AGENT_SESSIONS.get(session_id)
    if not session:
        raise HTTPException(404, "Agent session not found.")
    if session.status != "paused_for_hitl":
        raise HTTPException(400, "Session is not currently waiting for user response.")
        
    session.hitl_response = req.response
    session.hitl_event.set()
    return {"status": "resumed"}

@router.get("/api/v1/agent/sessions")
async def agent_sessions_list() -> List[Dict[str, Any]]:
    import app.main as main
    return [
        {
            "session_id": s.session_id,
            "objective": s.objective,
            "status": s.status,
            "steps": s.steps,
            "current_step": s.current_step,
            "has_report": s.final_report is not None
        }
        for s in main.AGENT_SESSIONS.values()
    ]

@router.get("/api/v1/agent/session/{session_id}")
async def agent_session_detail(session_id: str) -> Dict[str, Any]:
    import app.main as main
    session = main.AGENT_SESSIONS.get(session_id)
    if not session:
        raise HTTPException(404, "Agent session not found.")
    return {
        "session_id": session.session_id,
        "objective": session.objective,
        "status": session.status,
        "steps": session.steps,
        "current_step": session.current_step,
        "events": session.events,
        "hitl_question": session.hitl_question,
        "final_report": session.final_report
    }

