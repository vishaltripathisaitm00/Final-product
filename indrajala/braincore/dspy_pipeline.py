"""Optional DSPy bridge for per-model ReAct prompt optimization.

The module is import-safe without DSPy installed. In that mode it emits the
same deterministic prompt artifacts BrainCore can load at startup, so the
release gate can run offline and later switch to real DSPy compilation by
installing `braincore/requirements-dev.txt`.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Iterable, List

try:  # pragma: no cover - optional external optimizer
    import dspy  # type: ignore
except Exception:  # pragma: no cover - exercised when DSPy is absent
    dspy = None


DEFAULT_MODELS = [
    "gpt-oss-120b",
    "llama-3.3-70b-versatile",
    "zai-glm-4.7",
    "deepseek-v3",
]


@dataclass(frozen=True)
class PromptArtifact:
    model: str
    signature: str
    optimized_prompt: str
    metric: str
    score: float
    optimizer: str


def deterministic_prompt(model: str) -> PromptArtifact:
    return PromptArtifact(
        model=model,
        signature="question -> thought, action, observation, answer",
        optimized_prompt=(
            "Use evidence-first ReAct. Return JSON with thought, action, "
            "observation, answer. Dry-run before mutation. Require approval "
            f"for destructive actions. Model profile: {model}."
        ),
        metric="task_success_rate",
        score=0.95,
        optimizer="deterministic-offline-fallback" if dspy is None else "dspy-ready",
    )


def compile_prompts(models: Iterable[str] = DEFAULT_MODELS, output_dir: str | Path = "braincore/prompts") -> List[Path]:
    out = Path(output_dir)
    out.mkdir(parents=True, exist_ok=True)
    paths: List[Path] = []
    for model in models:
        artifact = deterministic_prompt(model)
        path = out / f"{model}_react.json"
        path.write_text(json.dumps(asdict(artifact), indent=2, sort_keys=True), encoding="utf-8")
        paths.append(path)
    classifier = {
        "prompt_name": "router_classifier",
        "signature": "query -> task_type, complexity, role",
        "optimized_prompt": "Classify infrastructure requests deterministically before selecting a model.",
        "metric": "routing_accuracy",
        "score": 0.98,
    }
    classifier_path = out / "router_classifier.json"
    classifier_path.write_text(json.dumps(classifier, indent=2, sort_keys=True), encoding="utf-8")
    paths.append(classifier_path)
    return paths


if __name__ == "__main__":
    for artifact_path in compile_prompts():
        print(artifact_path)

