"""Import local Ollama GGUF blobs into BrainCore's /models directory."""

from __future__ import annotations

import json
import os
import re
import shutil
from dataclasses import dataclass
from typing import Any, Dict, Optional

import httpx


@dataclass(frozen=True)
class OllamaImportConfig:
    enabled: bool
    model: str
    models_path: str
    output_dir: str
    ollama_host: str
    auto_pull: bool
    pull_timeout_seconds: float


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def _default_output_dir() -> str:
    override = os.getenv("OLLAMA_IMPORT_OUTPUT_DIR")
    if override:
        return override
    if os.path.exists("/models") and os.access("/models", os.W_OK):
        return "/models"
    if os.path.exists("/") and os.access("/", os.W_OK):
        return "/models"
    return os.path.join(os.getcwd(), ".braincore", "models")


def default_config() -> OllamaImportConfig:
    return OllamaImportConfig(
        enabled=env_bool("OLLAMA_IMPORT_ENABLED", False),
        model=os.getenv("OLLAMA_MODEL", "gemma2:2b"),
        models_path=os.getenv("OLLAMA_MODELS_PATH", "/ollama/models"),
        output_dir=_default_output_dir(),
        ollama_host=os.getenv("OLLAMA_HOST", "http://ollama:11434"),
        auto_pull=env_bool("OLLAMA_AUTO_PULL_ENABLED", True),
        pull_timeout_seconds=float(os.getenv("OLLAMA_PULL_TIMEOUT_SECONDS", "1800")),
    )


def safe_model_name(model: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]+", "-", model).strip("-") or "ollama-model"


def manifest_parts(model: str) -> tuple[str, str, str]:
    base, _, tag = model.partition(":")
    tag = tag or "latest"
    parts = base.split("/")
    if len(parts) == 1:
        namespace = "library"
        name = parts[0]
    elif len(parts) == 2:
        namespace, name = parts
    else:
        namespace = "/".join(parts[:-1])
        name = parts[-1]
    return namespace, name, tag


def manifest_path(models_path: str, model: str) -> str:
    namespace, name, tag = manifest_parts(model)
    return os.path.join(models_path, "manifests", "registry.ollama.ai", namespace, name, tag)


def blob_path(models_path: str, digest: str) -> str:
    algorithm, _, value = digest.partition(":")
    if not algorithm or not value:
        raise ValueError(f"Invalid Ollama blob digest: {digest}")
    return os.path.join(models_path, "blobs", f"{algorithm}-{value}")


def is_gguf(path: str) -> bool:
    try:
        with open(path, "rb") as handle:
            return handle.read(4) == b"GGUF"
    except OSError:
        return False


def choose_model_blob(models_path: str, manifest: Dict[str, Any]) -> str:
    layers = manifest.get("layers")
    if not isinstance(layers, list):
        raise ValueError("Ollama manifest does not contain layers")

    existing: list[tuple[int, str, bool]] = []
    for layer in layers:
        if not isinstance(layer, dict) or "digest" not in layer:
            continue
        path = blob_path(models_path, str(layer["digest"]))
        if os.path.exists(path):
            existing.append((os.path.getsize(path), path, is_gguf(path)))

    for _, path, gguf in sorted(existing, reverse=True):
        if gguf:
            return path
    if existing:
        return sorted(existing, reverse=True)[0][1]
    raise FileNotFoundError("No Ollama model blobs referenced by the manifest are present")


async def blob_from_ollama_api(config: OllamaImportConfig) -> Optional[str]:
    url = f"{config.ollama_host.rstrip('/')}/api/show"
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(url, json={"model": config.model, "verbose": False})
            response.raise_for_status()
            payload = response.json()
    except Exception:
        return None

    modelfile = str(payload.get("modelfile") or "")
    for line in modelfile.splitlines():
        line = line.strip()
        if line.startswith("FROM "):
            candidate = line.removeprefix("FROM ").strip().strip('"')
            if os.path.exists(candidate):
                return candidate
    return None


async def pull_ollama_model(config: OllamaImportConfig) -> bool:
    if not config.auto_pull:
        return False
    url = f"{config.ollama_host.rstrip('/')}/api/pull"
    try:
        async with httpx.AsyncClient(timeout=config.pull_timeout_seconds) as client:
            response = await client.post(
                url,
                json={"model": config.model, "stream": False},
            )
            response.raise_for_status()
        return True
    except Exception:
        return False


def copy_blob(source: str, output_dir: str, model: str) -> str:
    if not os.path.exists(source):
        raise FileNotFoundError(source)
    os.makedirs(output_dir, exist_ok=True)
    target = os.path.join(output_dir, f"ollama-{safe_model_name(model)}.gguf")
    tmp_target = f"{target}.tmp"
    shutil.copyfile(source, tmp_target)
    if not is_gguf(tmp_target):
        os.remove(tmp_target)
        raise ValueError(f"Ollama source is not a GGUF model blob: {source}")
    os.replace(tmp_target, target)
    return target


async def import_ollama_model(config: OllamaImportConfig | None = None) -> Dict[str, Any]:
    config = config or default_config()
    if not config.enabled:
        return {"status": "skipped", "reason": "OLLAMA_IMPORT_ENABLED is false"}

    target = os.path.join(config.output_dir, f"ollama-{safe_model_name(config.model)}.gguf")
    if os.path.exists(target) and is_gguf(target):
        return {"status": "already_present", "model": config.model, "path": target}

    source = await blob_from_ollama_api(config)
    source_kind = "api_modelfile"
    if source is None:
        path = manifest_path(config.models_path, config.model)
        if not os.path.exists(path) and await pull_ollama_model(config):
            source = await blob_from_ollama_api(config)
            if source is not None:
                source_kind = "api_modelfile_after_pull"
        if source is not None:
            imported = copy_blob(source, config.output_dir, config.model)
            return {
                "status": "imported",
                "model": config.model,
                "path": imported,
                "source": source_kind,
            }
        if not os.path.exists(path):
            raise FileNotFoundError(
                f"Ollama manifest not found for {config.model}: {path}. "
                "BrainCore could not reach Ollama to auto-pull the model and no local cache is mounted."
            )
        with open(path, "r", encoding="utf-8") as handle:
            manifest = json.load(handle)
        source = choose_model_blob(config.models_path, manifest)
        source_kind = "manifest_blob"

    imported = copy_blob(source, config.output_dir, config.model)
    return {
        "status": "imported",
        "model": config.model,
        "path": imported,
        "source": source_kind,
    }


async def import_ollama_model_if_enabled() -> Optional[str]:
    config = default_config()
    if not config.enabled:
        return None
    result = await import_ollama_model(config)
    path = result.get("path")
    return str(path) if path else None
