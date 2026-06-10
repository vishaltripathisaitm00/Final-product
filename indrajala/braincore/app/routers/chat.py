from __future__ import annotations

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
import os
import time
import asyncio
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field

# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to avoid circular
# imports at module load time. The route functions use `import app.main as main`
# for all business logic so they always work with the real instances.
# ---------------------------------------------------------------------------

class _ChatMessageRequest(BaseModel):
    role: str
    content: str


class ChatSidecarRequest(BaseModel):
    messages: List[_ChatMessageRequest] = Field(default_factory=list)
    model: str = ""
    provider: str = "ollama"
    temperature: float = 0.1
    max_tokens: int = 1024
    stream: bool = False


class ChatSidecarResponse(BaseModel):
    content: str
    model: str
    provider: str
    latency_ms: int = 0
    tokens_used: int = 0


class GenerateRequest(BaseModel):
    prompt: str
    system_prompt: str = "You are NARADA, INDRAJALA's intelligent AI assistant for Kubernetes infrastructure."
    temperature: float = 0.7
    top_p: float = 0.9
    max_tokens: int = 2048
    use_rag: bool = True
    conversation_history: List[Dict[str, str]] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    text: str
    model: str
    sources: List[Dict[str, str]] = Field(default_factory=list)
    tokens_used: int
    inference_ms: int


class EmbedRequest(BaseModel):
    text: str


class EmbedResponse(BaseModel):
    embedding: List[float]
    dimension: int


router = APIRouter()


@router.post("/api/v1/chat")
async def chat(req: ChatSidecarRequest) -> ChatSidecarResponse:
    import app.main as main
    try:
        from app.main import get_current_run_tree
        run_tree = get_current_run_tree()
        if run_tree:
            run_tree.metadata.update({
                "provider": req.provider,
                "model": req.model,
                "messages_count": len(req.messages),
            })
    except Exception:
        pass
    errors: List[str] = []
    for provider in dict.fromkeys(main.chat_provider_candidates(req.provider)):
        provider = provider.strip().lower().replace("-", "_")
        try:
            if provider == "local":
                result = await asyncio.to_thread(main.local_llama_chat, req)
            else:
                configured = main.chat_provider_config(provider)
                result = await main.openai_compatible_chat(provider, req, configured) if configured else None
            if result:
                main.audit_log(
                    "chat.jsonl",
                    {
                        "timestamp": main.utc_now_iso(),
                        "provider": result.provider,
                        "model": result.model,
                        "messages": len(req.messages),
                        "response_tokens": result.tokens_used,
                        "elapsed_ms": result.latency_ms,
                    },
                )
                return result
        except HTTPException as error:
            errors.append(f"{provider}: {error.detail}")
        except Exception as error:
            errors.append(f"{provider}: {error}")

    return main.deterministic_chat(req, errors)


@router.post("/api/v1/chat/stream")
async def chat_stream(req: ChatSidecarRequest) -> StreamingResponse:
    import app.main as main
    return StreamingResponse(
        main._chat_stream_generator(req),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/api/v1/generate")
async def generate(req: GenerateRequest) -> GenerateResponse:
    import app.main as main
    if main.llm is None:
        raise HTTPException(503, "Language model not loaded. Check /api/v1/model/status.")

    start = time.time()
    contexts: List[Dict[str, Any]] = []
    if req.use_rag and main.chroma_collection and main.chroma_collection.count() > 0:
        contexts = main.retrieve_context(main.chroma_collection, req.prompt, main.get_embedding, main.TOP_K_RETRIEVAL)

    messages = main.build_prompt_with_context(
        req.prompt, contexts, req.system_prompt, req.conversation_history
    )
    response = main.llm.create_chat_completion(
        messages=messages,  # type: ignore[arg-type]
        temperature=req.temperature,
        top_p=req.top_p,
        max_tokens=req.max_tokens,
        stop=["<end_of_turn>", "<eos>"],
    )
    text = response["choices"][0]["message"]["content"].strip()  # type: ignore[index, union-attr]
    tokens = response.get("usage", {}).get("total_tokens", 0)  # type: ignore[union-attr]
    elapsed_ms = int((time.time() - start) * 1000)
    sources = [{"name": item["source"], "relevance": f"{item['relevance']:.0%}"} for item in contexts]

    main.audit_log(
        "generate.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "query": req.prompt[:200],
            "response_tokens": tokens,
            "elapsed_ms": elapsed_ms,
            "sources_used": len(sources),
        },
    )
    return main.GenerateResponse(
        text=text,
        model=os.path.basename(main.active_model_path),
        sources=sources,
        tokens_used=tokens,
        inference_ms=elapsed_ms,
    )


@router.post("/v1/chat/completions")
async def openai_chat_completions(req: Dict[str, Any]):
    """OpenAI-compatible shim over the local Gemma so the BFF's "local" provider
    (INDRAJALA_LOCAL_LLM_URL) gets REAL sovereign reasoning with zero cloud keys."""
    import app.main as main
    if main.llm is None:
        raise HTTPException(503, "Local model not loaded — see /api/v1/model/status")
    messages = req.get("messages") or []
    if not messages:
        raise HTTPException(400, "messages[] required")
    resp = main.llm.create_chat_completion(
        messages=messages,
        temperature=float(req.get("temperature", 0.7)),
        top_p=float(req.get("top_p", 0.9)),
        max_tokens=int(req.get("max_tokens", 1024)),
        stop=["<end_of_turn>", "<eos>"],
    )
    content = resp["choices"][0]["message"]["content"].strip()  # type: ignore[index,union-attr]
    usage = resp.get("usage", {}) if isinstance(resp, dict) else {}
    return {
        "id": f"bc-{int(time.time()*1000)}",
        "object": "chat.completion",
        "created": int(time.time()),
        "model": "indrajala-local",
        "choices": [{"index": 0, "message": {"role": "assistant", "content": content}, "finish_reason": "stop"}],
        "usage": {
            "prompt_tokens": usage.get("prompt_tokens", 0),
            "completion_tokens": usage.get("completion_tokens", 0),
            "total_tokens": usage.get("total_tokens", 0),
        },
    }


@router.post("/api/v1/embed")
async def embed(req: EmbedRequest) -> EmbedResponse:
    import app.main as main
    embedding = main.get_embedding(req.text)
    return main.EmbedResponse(embedding=embedding, dimension=len(embedding))
