from __future__ import annotations

from fastapi import APIRouter, HTTPException
import os
import httpx
from typing import Dict, Any, List, Optional
from pydantic import BaseModel


# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to break circular
# import at module load time. Route functions use `import app.main as main`.
# ---------------------------------------------------------------------------

class PromptCurrentResponse(BaseModel):
    prompt_name: str
    prompt: str
    source: str
    version_hash: str
    updated_at: str


class PredictRequest(BaseModel):
    cluster_id: str
    metrics: List[List[float]]


class PredictResponse(BaseModel):
    cluster_id: str
    anomaly_score: float
    risk_level: str
    predicted_failure_in_minutes: Optional[int] = None
    contributing_factors: List[str]


class OllamaImportRequest(BaseModel):
    model: Optional[str] = None
    models_path: Optional[str] = None
    ollama_host: Optional[str] = None

router = APIRouter()

@router.get("/api/v1/models")
async def models() -> Dict[str, Any]:
    from app.main import model_catalog
    return model_catalog()

@router.get("/api/v1/prompt/current")
async def prompt_current() -> PromptCurrentResponse:
    from app.main import current_prompt
    return current_prompt()

@router.post("/api/v1/predict")
async def predict(req: PredictRequest) -> PredictResponse:
    from app.main import predictor_model, PredictResponse, contributing_factors, assess_risk
    import torch
    if predictor_model is None:
        raise HTTPException(503, "LSTM predictor not loaded")
    if not req.metrics or not req.metrics[0]:
        raise HTTPException(400, "Metrics history cannot be empty")
    try:
        from app.main import predictor_device_name
        device = torch.device(predictor_device_name())
        tensor_data = torch.tensor([req.metrics], dtype=torch.float32).to(device)
        with torch.no_grad():
            output = predictor_model(tensor_data)
            score = float(output[0][0].item())
        risk, eta = assess_risk(score)
        factors = contributing_factors(req.metrics)
        return PredictResponse(
            cluster_id=req.cluster_id,
            anomaly_score=round(score, 3),
            risk_level=risk,
            predicted_failure_in_minutes=eta,
            contributing_factors=factors,
        )
    except Exception as error:
        raise HTTPException(500, f"LSTM prediction failed: {error}") from error

@router.post("/api/v1/model/update")
async def model_update() -> Dict[str, Any]:
    from app.main import check_model_update, MODEL_MANIFEST_URL, active_model_path, INTERNAL_TOKEN, utc_now_iso, MODELS_DIR
    try:
        return await check_model_update(
            MODEL_MANIFEST_URL,
            MODELS_DIR,
            active_model_path,
            INTERNAL_TOKEN or None,
        )
    except httpx.RequestError as error:
        return {
            "status": "skipped",
            "reason": f"no internet, skipping update check: {error}",
            "checked_at": utc_now_iso(),
        }
    except Exception as error:
        raise HTTPException(500, f"Model update failed: {error}") from error

@router.post("/api/v1/model/import/ollama")
async def model_import_ollama(req: OllamaImportRequest) -> Dict[str, Any]:
    import app.main as main
    config = main.OllamaImportConfig(
        enabled=True,
        model=str(req.model or os.getenv("OLLAMA_MODEL", "gemma2:2b")),
        models_path=str(req.models_path or os.getenv("OLLAMA_MODELS_PATH", "/ollama/models")),
        output_dir=os.getenv("OLLAMA_IMPORT_OUTPUT_DIR", main.MODELS_DIR),
        ollama_host=str(req.ollama_host or os.getenv("OLLAMA_HOST", "http://ollama:11434")),
        auto_pull=main.env_bool("OLLAMA_AUTO_PULL_ENABLED", True),
        pull_timeout_seconds=float(os.getenv("OLLAMA_PULL_TIMEOUT_SECONDS", "1800")),
    )
    try:
        result = await main.import_ollama_model(config)
        imported_path = str(result["path"])
        main.active_model_path = imported_path
        result["load_time_seconds"] = round(main.load_language_model(imported_path), 1)
        return result
    except Exception as error:
        raise HTTPException(400, f"Ollama import failed: {error}") from error

