from fastapi import APIRouter, HTTPException
import os
import psutil  # type: ignore[import-untyped]
import torch
from typing import Any, Dict

router = APIRouter()

@router.get("/api/v1/health")
async def health() -> Dict[str, str]:
    from app.main import utc_now_iso
    return {"status": "ok", "timestamp": utc_now_iso()}

@router.get("/api/v1/ready")
async def ready() -> Dict[str, str]:
    from app.main import llm
    if llm is None:
        raise HTTPException(503, "Model not loaded yet")
    return {"status": "ready"}

@router.get("/api/v1/model/status")
async def model_status() -> Dict[str, Any]:
    from app.main import (
        llm, active_model_path, model_load_time, N_CTX, N_THREADS,
        chroma_collection, memory_collection, predictor_model,
        active_accelerator, effective_gpu_layers, predictor_device_name,
        MODEL_DOWNLOAD_ENABLED, model_bootstrap_status,
        AGENTIC_RUNTIME_BACKEND, AGENTIC_RUNTIME_URL
    )
    process = psutil.Process(os.getpid())
    mem_mb = process.memory_info().rss / 1024 / 1024
    return {
        "model_loaded": llm is not None,
        "model_path": active_model_path,
        "model_file": os.path.basename(active_model_path)
        if os.path.exists(active_model_path)
        else None,
        "model_size_mb": round(os.path.getsize(active_model_path) / 1024 / 1024, 1)
        if os.path.exists(active_model_path)
        else None,
        "load_time_seconds": round(model_load_time, 1) if model_load_time else None,
        "n_ctx": N_CTX,
        "n_threads": N_THREADS,
        "process_memory_mb": round(mem_mb, 1),
        "knowledge_chunks": chroma_collection.count() if chroma_collection else 0,
        "episodic_memory_count": memory_collection.count() if memory_collection else 0,
        "predictor_loaded": predictor_model is not None,
        "accelerator": active_accelerator(),
        "n_gpu_layers": effective_gpu_layers(),
        "cuda_available": torch.cuda.is_available(),
        "predictor_device": predictor_device_name(),
        "model_download_enabled": MODEL_DOWNLOAD_ENABLED,
        "model_bootstrap": model_bootstrap_status,
        "ollama_import_enabled": os.getenv("OLLAMA_IMPORT_ENABLED", "").lower()
        in {"1", "true", "yes", "on"},
        "ollama_model": os.getenv("OLLAMA_MODEL", "gemma2:2b"),
        "agentic_runtime_backend": AGENTIC_RUNTIME_BACKEND or "native",
        "agentic_runtime_url_configured": bool(AGENTIC_RUNTIME_URL),
    }

