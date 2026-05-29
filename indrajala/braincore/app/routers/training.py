from __future__ import annotations

from fastapi import APIRouter, HTTPException
import os
import json
import re
import asyncio
from typing import Any, List, Dict, Optional
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Local Pydantic stubs — mirror the models in app.main to break circular
# import at module load time. Route functions use `import app.main as main`.
# ---------------------------------------------------------------------------

class TrainingExample(BaseModel):
    instruction: str
    input: str
    output: str
    score: float
    tags: List[str] = Field(default_factory=list)
    source_episode_id: str


class TrainingCurationRequest(BaseModel):
    min_confidence: float = 72.0
    max_examples: int = 128
    include_failed: bool = False
    require_user_approval: bool = True


class TrainingCurationResponse(BaseModel):
    examples: List[TrainingExample]
    rejected: int
    dataset_path: Optional[str] = None
    completed_at: str


class PromptOptimizationRequest(BaseModel):
    prompt_name: str
    baseline_prompt: str
    metric: str = "task_completion"
    max_examples: int = 128


class PromptOptimizationResponse(BaseModel):
    prompt_name: str
    optimized_prompt: str
    selected_examples: List[TrainingExample] = Field(default_factory=list)
    metric: str
    score: float
    artifact_path: Optional[str] = None


class FeedbackRequest(BaseModel):
    original_query: str
    ai_response: str
    correct_response: str
    cluster_id: Optional[str] = None

router = APIRouter()

@router.post("/api/v1/training/curate")
async def curate_training(req: TrainingCurationRequest) -> TrainingCurationResponse:
    import app.main as main
    records = main.memory_metadata_records(req.max_examples * 2)
    examples: List[main.TrainingExample] = []
    rejected = 0
    for meta in records:
        outcome = str(meta.get("outcome") or "failed").lower()
        if outcome not in {"success", "approval_required"} and not req.include_failed:
            rejected += 1
            continue
        example = main.training_example_from_meta(meta)
        if not example or example.score < req.min_confidence:
            rejected += 1
            continue
        examples.append(example)
        if len(examples) >= req.max_examples:
            break
    dataset_path = main.write_training_dataset(examples)
    main.audit_log(
        "training_curation.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "examples": len(examples),
            "rejected": rejected,
            "min_confidence": req.min_confidence,
            "require_user_approval": req.require_user_approval,
            "dataset_path": dataset_path,
        },
    )
    return main.TrainingCurationResponse(
        examples=examples,
        rejected=rejected,
        dataset_path=dataset_path,
        completed_at=main.utc_now_iso_z(),
    )

@router.post("/api/v1/training/prompt/optimize")
async def optimize_prompt(req: PromptOptimizationRequest) -> PromptOptimizationResponse:
    import app.main as main
    curated = await curate_training(
        main.TrainingCurationRequest(max_examples=req.max_examples, min_confidence=60.0)
    )
    selected = curated.examples[: min(len(curated.examples), 12)]
    optimized = main.optimized_prompt_from_examples(req, selected)
    score = 50.0 + min(45.0, len(selected) * 3.0)
    os.makedirs(main.TRAINING_PATH, exist_ok=True)
    artifact_path = os.path.join(main.TRAINING_PATH, f"optimized_prompt_{re.sub(r'[^a-zA-Z0-9_.-]', '_', req.prompt_name)}.json")
    with open(artifact_path, "w", encoding="utf-8") as handle:
        json.dump(
            {
                "prompt_name": req.prompt_name,
                "metric": req.metric,
                "score": score,
                "optimized_prompt": optimized,
                "selected_episode_ids": [item.source_episode_id for item in selected],
                "timestamp": main.utc_now_iso(),
            },
            handle,
            indent=2,
            sort_keys=True,
        )
    main.audit_log(
        "prompt_optimization.jsonl",
        {
            "timestamp": main.utc_now_iso(),
            "prompt_name": req.prompt_name,
            "metric": req.metric,
            "examples": len(selected),
            "score": score,
            "artifact_path": artifact_path,
        },
    )
    return main.PromptOptimizationResponse(
        prompt_name=req.prompt_name,
        optimized_prompt=optimized,
        selected_examples=selected,
        metric=req.metric,
        score=score,
        artifact_path=artifact_path,
    )

@router.post("/api/v1/optimize")
async def optimize(req: PromptOptimizationRequest) -> PromptOptimizationResponse:
    return await optimize_prompt(req)

@router.post("/api/v1/feedback")
async def submit_feedback(req: FeedbackRequest) -> Dict[str, Any]:
    import app.main as main
    os.makedirs(main.TRAINING_PATH, exist_ok=True)
    feedback_file = os.path.join(main.TRAINING_PATH, "feedback.jsonl")
    entry = {
        "timestamp": main.utc_now_iso(),
        "query": req.original_query,
        "ai_response": req.ai_response,
        "correct_response": req.correct_response,
        "cluster_id": req.cluster_id,
    }
    with open(feedback_file, "a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry) + "\n")
    with open(feedback_file, "r", encoding="utf-8") as handle:
        count = sum(1 for _ in handle)
    return {"status": "recorded", "feedback_count": count}

@router.post("/api/v1/finetune/trigger")
async def trigger_finetune() -> Dict[str, Any]:
    import app.main as main
    if main.predictor_model is None:
        raise HTTPException(503, "Predictor model not loaded")
    if main.fine_tune_status.get("running"):
        return {"status": "already_running", "started_at": main.fine_tune_status.get("started_at")}

    async def run() -> None:
        main.fine_tune_status = {
            "running": True,
            "started_at": main.utc_now_iso(),
            "result": None,
        }
        try:
            main.fine_tune_status = await main.run_lstm_finetune(
                main.predictor_model,
                os.path.join(main.LOG_PATH, "predictions.jsonl"),
                main.PREDICTOR_PATH,
                min_entries=main.PREDICTOR_MIN_ENTRIES,
                epochs=main.PREDICTOR_EPOCHS,
                batch_size=main.PREDICTOR_BATCH_SIZE,
                device_name=main.predictor_device_name(),
            )
        except Exception as error:
            main.fine_tune_status = {
                "running": False,
                "last_run": main.utc_now_iso(),
                "result": f"error: {error}",
            }

    asyncio.create_task(run())
    return {"status": "started"}

@router.get("/api/v1/finetune/status")
async def finetune_status() -> Dict[str, Any]:
    import app.main as main
    return main.fine_tune_status

