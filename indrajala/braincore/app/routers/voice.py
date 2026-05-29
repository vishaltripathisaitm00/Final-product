from __future__ import annotations

from fastapi import APIRouter, HTTPException
import os
import time
from typing import List, Dict, Any
from pydantic import BaseModel, Field

# TTSRequest / TTSResponse / VoicePreset / AudioEncoding live in app.tts which
# has no circular dependency with app.main, so it is safe to import directly.
from app.tts import TTSRequest, TTSResponse, VoicePreset, AudioEncoding  # noqa: F401


# ---------------------------------------------------------------------------
# Local Pydantic stub — mirrors GenerateRequest from app.main.
# ---------------------------------------------------------------------------

class GenerateRequest(BaseModel):
    prompt: str
    system_prompt: str = "You are NARADA, INDRAJALA's intelligent AI assistant for Kubernetes infrastructure."
    temperature: float = 0.7
    top_p: float = 0.9
    max_tokens: int = 2048
    use_rag: bool = True
    conversation_history: List[Dict[str, str]] = Field(default_factory=list)

router = APIRouter()

@router.post("/api/v1/voice/synthesize")
async def synthesize_voice(req: TTSRequest) -> TTSResponse:
    import app.main as main
    if main.tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
    try:
        response = await main.tts_manager.synthesize(req, use_fallback=True)
        main.audit_log(
            "voice_synthesis.jsonl",
            {
                "timestamp": main.utc_now_iso(),
                "text_length": len(req.text),
                "voice_preset": req.voice_preset,
                "audio_encoding": req.audio_encoding,
                "sample_rate_hz": response.sample_rate_hz,
                "duration_seconds": response.duration_seconds,
            },
        )
        return response
    except Exception as error:
        main.logger.error(f"Voice synthesis failed: {error}")
        raise HTTPException(500, f"Voice synthesis failed: {error}") from error

@router.get("/api/v1/voice/presets")
async def list_voice_presets() -> Dict[str, Any]:
    import app.main as main
    def voice_description(preset: main.VoicePreset) -> Dict[str, str]:
        value = preset.value
        language = "hi-IN" if value.startswith("hi-IN") else value[:5]
        gender = "female" if any(name in value for name in ["Kore", "Aoede", "Achernar", "Journey-F", "Neural2-A", "Neural2-D"]) else "male"
        style = "premium natural" if "Chirp3-HD" in value else "natural conversational" if "Journey" in value else "clear neural"
        return {
            "id": value,
            "name": preset.name,
            "language": language,
            "gender": gender,
            "description": f"{style} {language} {gender} voice profile",
        }

    return {
        "presets": [voice_description(preset) for preset in main.VoicePreset],
        "audio_encodings": [encoding.value for encoding in main.AudioEncoding],
        "recommended_preset": main.VoicePreset.EN_IN_CHIRP_3_HD_KORE.value,
        "recommended_speaking_rate": 0.92,
        "recommended_pitch": 0.0,
    }

@router.post("/api/v1/voice/batch-synthesize")
async def batch_synthesize_voice(texts: List[str]) -> Dict[str, Any]:
    import app.main as main
    if main.tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
    if not texts or len(texts) > 50:
        raise HTTPException(400, "Batch must contain 1-50 texts")
    results = []
    for text in texts:
        try:
            req = main.TTSRequest(text=text)
            response = await main.tts_manager.synthesize(req, use_fallback=True)
            results.append({
                "text": text[:100],
                "audio_content": response.audio_content[:50],
                "audio_encoding": response.audio_encoding,
                "sample_rate_hz": response.sample_rate_hz,
            })
        except Exception as error:
            main.logger.warning(f"Batch synthesis failed for text: {error}")
            results.append({
                "text": text[:100],
                "error": str(error),
            })
    return {
        "batch_size": len(texts),
        "successful": sum(1 for r in results if "error" not in r),
        "results": results,
    }

@router.post("/api/v1/voice/oracle-response")
async def synthesize_oracle_response(req: GenerateRequest) -> Dict[str, Any]:
    import app.main as main
    if main.tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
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

    try:
        tts_req = main.TTSRequest(
            text=text,
            voice_preset=main.VoicePreset.EN_IN_CHIRP_3_HD_KORE,
            speaking_rate=0.92,
        )
        audio_response = await main.tts_manager.synthesize(tts_req, use_fallback=True)
        return {
            "text_response": text,
            "audio_content": audio_response.audio_content,
            "audio_encoding": audio_response.audio_encoding,
            "sample_rate_hz": audio_response.sample_rate_hz,
            "duration_seconds": audio_response.duration_seconds,
            "model": os.path.basename(main.active_model_path),
            "sources": [{"name": item['source'], "relevance": f"{item['relevance']:.0%}"} for item in contexts],
            "tokens_used": tokens,
            "inference_ms": elapsed_ms,
            "tts_voice": "Google WaveNet - Calm & Clear",
        }
    except Exception as error:
        main.logger.error(f"Oracle response synthesis failed: {error}")
        raise HTTPException(500, f"Voice synthesis failed: {error}") from error

@router.get("/api/v1/voice/status")
async def voice_service_status() -> Dict[str, Any]:
    import app.main as main
    if main.tts_manager is None:
        return {
            "tts_enabled": False,
            "status": "not_initialized",
            "message": "TTS service not initialized",
        }
    return {
        "tts_enabled": True,
        "status": "ready",
        "engine": "Google Cloud Text-to-Speech",
        "voices_available": len(list(main.VoicePreset)),
        "encodings_available": len(list(main.AudioEncoding)),
        "google_cloud_configured": main.tts_manager.primary_engine.client is not None,
        "recommended_preset": main.VoicePreset.EN_IN_CHIRP_3_HD_KORE.value,
        "message": "TTS service ready for voice synthesis with Google WaveNet voices",
    }

