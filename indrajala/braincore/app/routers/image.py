"""
Local sovereign image generation — BrainCore.
================================================================================
Runs a real diffusion model (FLUX.1-schnell or SDXL-Turbo) ON-DEVICE so the
product can create premium photorealistic images with NO API key, NO internet,
and NO per-image cost. This is the truly sovereign image path.

The model is lazy-loaded on first use and cached for the process lifetime.
If `diffusers`/`torch` are not installed, the endpoint returns HTTP 503 with a
one-line setup hint, and the BFF cleanly falls back to the next provider.

Setup (one-time):
    pip install "torch" "diffusers>=0.30" "transformers" "accelerate" "sentencepiece"
    # then set LOCAL_IMAGE_ENABLED=1 for the BFF

Model is chosen automatically by hardware:
    - GPU available  -> FLUX.1-schnell (highest quality, 4 steps)
    - CPU only       -> stabilityai/sdxl-turbo (1-2 steps, practical on CPU)
"""
from __future__ import annotations

import base64
import io
import os
import threading
import time
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

router = APIRouter()

# ── lazy, process-wide singletons ──────────────────────────────────────────────
_PIPE = None
_PIPE_LOCK = threading.Lock()
_MODEL_ID: Optional[str] = None
_DEVICE: Optional[str] = None
_LOAD_ERROR: Optional[str] = None


class ImageRequest(BaseModel):
    prompt: str
    steps: int = Field(default=4, ge=1, le=50)
    width: int = Field(default=1024, ge=256, le=1536)
    height: int = Field(default=1024, ge=256, le=1536)
    seed: Optional[int] = None


def _pick_model_and_device():
    """Choose the best model for the available hardware."""
    try:
        import torch  # type: ignore
    except Exception as e:  # diffusers/torch missing
        raise RuntimeError(
            "torch/diffusers not installed — run: pip install torch diffusers transformers accelerate sentencepiece"
        ) from e

    if torch.cuda.is_available():
        return "black-forest-labs/FLUX.1-schnell", "cuda"
    if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
        return "stabilityai/sdxl-turbo", "mps"
    return "stabilityai/sdxl-turbo", "cpu"


def _load_pipe():
    """Load the diffusion pipeline once. Raises RuntimeError with a hint on failure."""
    global _PIPE, _MODEL_ID, _DEVICE, _LOAD_ERROR
    if _PIPE is not None:
        return _PIPE
    with _PIPE_LOCK:
        if _PIPE is not None:
            return _PIPE
        try:
            import torch  # type: ignore
            from diffusers import AutoPipelineForText2Image  # type: ignore

            model_id, device = _pick_model_and_device()
            dtype = torch.float16 if device in ("cuda", "mps") else torch.float32
            pipe = AutoPipelineForText2Image.from_pretrained(model_id, torch_dtype=dtype)
            pipe = pipe.to(device)
            try:
                pipe.set_progress_bar_config(disable=True)
            except Exception:
                pass
            _PIPE, _MODEL_ID, _DEVICE, _LOAD_ERROR = pipe, model_id, device, None
            return _PIPE
        except Exception as e:
            _LOAD_ERROR = str(e)
            raise RuntimeError(_LOAD_ERROR) from e


@router.get("/image/status")
async def image_status():
    """Report whether the local image model is available/loaded."""
    available = False
    detail = ""
    try:
        import torch  # type: ignore  # noqa: F401
        import diffusers  # type: ignore  # noqa: F401
        available = True
    except Exception as e:
        detail = f"deps missing: {e}"
    return {
        "available": available,
        "loaded": _PIPE is not None,
        "model": _MODEL_ID,
        "device": _DEVICE,
        "last_error": _LOAD_ERROR,
        "detail": detail,
    }


@router.post("/image/generate")
async def image_generate(req: ImageRequest):
    """Generate an image locally and return it as a base64 data URL."""
    try:
        pipe = _load_pipe()
    except RuntimeError as e:
        # 503 → BFF treats as "not installed" and falls back to the next provider.
        raise HTTPException(status_code=503, detail=str(e))

    try:
        import torch  # type: ignore

        # SDXL-Turbo is tuned for very few steps + guidance_scale 0.0.
        is_turbo = (_MODEL_ID or "").endswith("turbo")
        steps = 2 if is_turbo and req.steps > 4 else req.steps
        kwargs = dict(
            prompt=req.prompt,
            num_inference_steps=steps,
            width=req.width,
            height=req.height,
        )
        if is_turbo:
            kwargs["guidance_scale"] = 0.0
        if req.seed is not None:
            kwargs["generator"] = torch.Generator(device=_DEVICE or "cpu").manual_seed(int(req.seed))

        t0 = time.time()
        result = pipe(**kwargs)
        image = result.images[0]

        buf = io.BytesIO()
        image.save(buf, format="PNG")
        b64 = base64.b64encode(buf.getvalue()).decode("ascii")
        return {
            "ok": True,
            "dataUrl": f"data:image/png;base64,{b64}",
            "model": _MODEL_ID,
            "device": _DEVICE,
            "elapsed_ms": int((time.time() - t0) * 1000),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"generation failed: {e}")
