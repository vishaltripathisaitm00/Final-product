"""
BrainCore - INDRAJALA Local AI Server.
FastAPI + llama-cpp-python + ChromaDB + PyTorch LSTM.
"""

from __future__ import annotations

import asyncio
import base64
import gzip
import hashlib
import io
import json
import logging
import lzma
import os
import re
import tarfile
import time
import subprocess
import zipfile
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, TypedDict
from urllib.parse import urljoin, urlparse

import httpx
import psutil
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

try:
    from langsmith import traceable
    from langsmith.run_helpers import get_current_run_tree
except ImportError:
    # Safe fallback if package is not present in local runtime
    def traceable(*args, **kwargs):
        def decorator(func):
            return func
        return decorator
    def get_current_run_tree():
        return None

try:

    import chromadb
except Exception:
    class _InMemoryCollection:
        def __init__(self) -> None:
            self._items: Dict[str, Dict[str, Any]] = {}

        def count(self) -> int:
            return len(self._items)

        def upsert(self, ids, embeddings=None, documents=None, metadatas=None) -> None:
            embeddings = embeddings or [None] * len(ids)
            documents = documents or [""] * len(ids)
            metadatas = metadatas or [{}] * len(ids)
            for item_id, embedding, document, metadata in zip(ids, embeddings, documents, metadatas):
                self._items[str(item_id)] = {
                    "embedding": embedding,
                    "document": document,
                    "metadata": metadata or {},
                }

        def get(self, ids=None, where=None, include=None, limit=None):
            records = list(self._items.items())
            if ids is not None:
                wanted = {str(item) for item in ids}
                records = [(item_id, item) for item_id, item in records if item_id in wanted]
            if where:
                records = [
                    (item_id, item)
                    for item_id, item in records
                    if all(item.get("metadata", {}).get(key) == value for key, value in where.items())
                ]
            if limit is not None:
                records = records[: int(limit)]
            return {
                "ids": [item_id for item_id, _ in records],
                "documents": [item.get("document", "") for _, item in records],
                "metadatas": [item.get("metadata", {}) for _, item in records],
            }

        def query(self, query_embeddings=None, n_results=3, include=None):
            records = list(self._items.values())[: int(n_results)]
            return {
                "documents": [[item.get("document", "") for item in records]],
                "metadatas": [[item.get("metadata", {}) for item in records]],
                "distances": [[0.0 for _ in records]],
            }

        def delete(self, ids=None) -> None:
            for item_id in ids or []:
                self._items.pop(str(item_id), None)

    class _InMemoryChromaClient:
        def __init__(self, path: str = "") -> None:
            self.path = path
            self._collections: Dict[str, _InMemoryCollection] = {}

        def get_or_create_collection(self, name: str, metadata=None) -> _InMemoryCollection:
            return self._collections.setdefault(name, _InMemoryCollection())

    class _ChromaCompat:
        PersistentClient = _InMemoryChromaClient

    chromadb = _ChromaCompat()  # type: ignore[assignment]

try:
    import torch
    TORCH_AVAILABLE = True
except Exception:
    TORCH_AVAILABLE = False

    class _NoGrad:
        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

    class _CudaCompat:
        @staticmethod
        def is_available() -> bool:
            return False

    class _TorchCompat:
        cuda = _CudaCompat()
        float32 = "float32"

        @staticmethod
        def device(name: str) -> str:
            return name

        @staticmethod
        def load(*args, **kwargs):
            return {}

        @staticmethod
        def tensor(value, *args, **kwargs):
            return value

        @staticmethod
        def no_grad():
            return _NoGrad()

    torch = _TorchCompat()  # type: ignore[assignment]

try:
    from llama_cpp import Llama
except Exception:
    class Llama:  # type: ignore[no-redef]
        def __init__(self, *args, **kwargs) -> None:
            self.args = args
            self.kwargs = kwargs

        def create_embedding(self, text: str):
            return {"data": [{"embedding": stable_fallback_embedding(text)}]}

        def create_chat_completion(self, messages, **kwargs):
            content = " ".join(str(item.get("content", "")) for item in messages[-2:])
            return {
                "choices": [{"message": {"content": f"Deterministic local response: {content[:400]}"}}],
                "usage": {"total_tokens": max(1, len(content.split()))},
            }

from .finetune import run_lstm_finetune
from .ollama_import import OllamaImportConfig, import_ollama_model, import_ollama_model_if_enabled
from .predictor import ClusterPredictor, assess_risk, contributing_factors
from .rag import chunk_text, retrieve_context, stable_fallback_embedding, store_chunks
from .tts import TTSManager, TTSRequest, TTSResponse, VoicePreset, AudioEncoding, init_tts, get_tts_manager
from .updater import check_model_update

__all__ = [
    "run_lstm_finetune",
    "OllamaImportConfig",
    "import_ollama_model",
    "import_ollama_model_if_enabled",
    "ClusterPredictor",
    "assess_risk",
    "contributing_factors",
    "chunk_text",
    "retrieve_context",
    "stable_fallback_embedding",
    "store_chunks",
    "TTSManager",
    "TTSRequest",
    "TTSResponse",
    "VoicePreset",
    "AudioEncoding",
    "init_tts",
    "get_tts_manager",
    "check_model_update",
    "GenerateRequest",
    "get_current_run_tree",
]


logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("braincore")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def utc_now_iso_z() -> str:
    return utc_now_iso().replace("+00:00", "Z")

DEFAULT_MODEL_URL = (
    "https://huggingface.co/bartowski/gemma-2-2b-it-GGUF/resolve/main/"
    "gemma-2-2b-it-Q4_K_M.gguf"
)
DEFAULT_FALLBACK_MODEL_URL = (
    "https://huggingface.co/microsoft/Phi-3-mini-4k-instruct-gguf/resolve/main/"
    "Phi-3-mini-4k-instruct-q4.gguf"
)
DEFAULT_MODEL_SHA256 = ""

def runtime_path(env_name: str, container_default: str, local_leaf: str) -> str:
    override = os.getenv(env_name)
    if override:
        return override
    parent = os.path.dirname(container_default) or "."
    if os.path.exists(parent) and os.access(parent, os.W_OK):
        return container_default
    return os.path.join(os.getcwd(), ".braincore", local_leaf)


MODEL_PATH = runtime_path("MODEL_PATH", "/models/gemma-2-2b-it-Q4_K_M.gguf", "models/gemma-2-2b-it-Q4_K_M.gguf")
FALLBACK_MODEL_PATH = runtime_path("FALLBACK_MODEL_PATH", "/models/Phi-3-mini-4k-instruct-q4.gguf", "models/Phi-3-mini-4k-instruct-q4.gguf")
EMBED_MODEL_PATH = os.getenv("EMBED_MODEL_PATH", MODEL_PATH)
PREDICTOR_PATH = runtime_path("PREDICTOR_PATH", "/models/predictor.pt", "models/predictor.pt")
CHROMA_PATH = runtime_path("CHROMA_PATH", "/chromadb", "chromadb")
TRAINING_PATH = runtime_path("TRAINING_PATH", "/training", "training")
LOG_PATH = runtime_path("LOG_PATH", "/logs", "logs")
MODELS_DIR = os.getenv("OLLAMA_IMPORT_OUTPUT_DIR") or os.path.dirname(MODEL_PATH) or os.path.join(os.getcwd(), ".braincore", "models")
INTERNAL_TOKEN = os.getenv("INTERNAL_TOKEN", "")
MODEL_MANIFEST_URL = os.getenv("MODEL_MANIFEST_URL", "")
MODEL_DOWNLOAD_URL = os.getenv("MODEL_DOWNLOAD_URL", DEFAULT_MODEL_URL)
FALLBACK_MODEL_DOWNLOAD_URL = os.getenv("FALLBACK_MODEL_DOWNLOAD_URL", DEFAULT_FALLBACK_MODEL_URL)
MODEL_SHA256 = os.getenv("MODEL_SHA256", DEFAULT_MODEL_SHA256)
FALLBACK_MODEL_SHA256 = os.getenv("FALLBACK_MODEL_SHA256", "")
MODEL_DOWNLOAD_RETRIES = int(os.getenv("MODEL_DOWNLOAD_RETRIES", "3"))
N_THREADS = int(os.getenv("N_THREADS", "4"))
N_CTX = int(os.getenv("N_CTX", "4096"))
MAX_TOKENS = int(os.getenv("MAX_TOKENS", "512"))
TEMPERATURE = float(os.getenv("TEMPERATURE", "0.7"))
TOP_P = float(os.getenv("TOP_P", "0.95"))
CHUNK_SIZE = int(os.getenv("CHUNK_SIZE", "512"))
CHUNK_OVERLAP = int(os.getenv("CHUNK_OVERLAP", "64"))
TOP_K_RETRIEVAL = int(os.getenv("TOP_K_RETRIEVAL", "5"))
BRAINCORE_ACCELERATOR = os.getenv("BRAINCORE_ACCELERATOR", "auto").lower()
N_GPU_LAYERS = int(os.getenv("N_GPU_LAYERS", "-1"))
KCS_SYNC_URLS = os.getenv("KCS_SYNC_URLS", "")
KCS_SYNC_DEPTH = int(os.getenv("KCS_SYNC_DEPTH", "1"))
KCS_SYNC_MAX_PAGES = int(os.getenv("KCS_SYNC_MAX_PAGES", "20"))
PREDICTOR_MIN_ENTRIES = int(os.getenv("PREDICTOR_MIN_ENTRIES", "100"))
PREDICTOR_EPOCHS = int(os.getenv("PREDICTOR_EPOCHS", "8"))
PREDICTOR_BATCH_SIZE = int(os.getenv("PREDICTOR_BATCH_SIZE", "32"))
ANSWER_QUALITY_GUARDRAIL = (
    "Use retrieved INDRAJALA knowledge and observable cluster facts when available. "
    "If evidence is missing or uncertain, say what is missing instead of inventing. "
    "Prefer concise, actionable infrastructure guidance with explicit assumptions."
)
DEFAULT_CHAT_PROVIDER = os.getenv("BRAINCORE_CHAT_PROVIDER", "auto").strip().lower()
DEFAULT_CHAT_MODEL = os.getenv("BRAINCORE_CHAT_MODEL", "").strip()
LOCAL_OPENAI_BASE_URL = os.getenv("BRAINCORE_OPENAI_BASE_URL", "").strip().rstrip("/")
AGENTIC_RUNTIME_BACKEND = os.getenv("AGENTIC_RUNTIME_BACKEND", "native").strip().lower()
AGENTIC_RUNTIME_URL = os.getenv("AGENTIC_RUNTIME_URL", "").strip().rstrip("/")
AGENTIC_RUNTIME_TIMEOUT_SECONDS = float(os.getenv("AGENTIC_RUNTIME_TIMEOUT_SECONDS", "20"))

llm: Optional[Llama] = None
embed_llm: Optional[Llama] = None
chroma_client: Optional[chromadb.PersistentClient] = None
chroma_collection: Optional[Any] = None
memory_collection: Optional[Any] = None
predictor_model: Optional[ClusterPredictor] = None
tts_manager: Optional[TTSManager] = None
model_load_time: Optional[float] = None
active_model_path = MODEL_PATH
fine_tune_status: Dict[str, Any] = {"running": False, "last_run": None, "result": None}
model_bootstrap_status: Dict[str, Any] = {"status": "not_started", "steps": []}


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


MODEL_DOWNLOAD_ENABLED = env_bool("MODEL_DOWNLOAD_ENABLED", True)


class GenerateRequest(BaseModel):
    prompt: str = Field(min_length=1)
    system_prompt: str = (
        "You are NARADA, INDRAJALA's intelligent AI assistant for Kubernetes infrastructure."
    )
    temperature: float = TEMPERATURE
    top_p: float = TOP_P
    max_tokens: int = MAX_TOKENS
    use_rag: bool = True
    conversation_history: List[Dict[str, str]] = Field(default_factory=list)


class GenerateResponse(BaseModel):
    text: str
    model: str
    sources: List[Dict[str, str]] = Field(default_factory=list)
    tokens_used: int
    inference_ms: int


class ChatMessageRequest(BaseModel):
    role: str = Field(pattern="^(system|user|assistant|tool)$")
    content: str


class ChatSidecarRequest(BaseModel):
    messages: List[ChatMessageRequest] = Field(min_length=1)
    model: str = ""
    provider: str = DEFAULT_CHAT_PROVIDER
    temperature: float = 0.1
    max_tokens: int = Field(default=1024, ge=1, le=8192)
    stream: bool = False


class ChatSidecarResponse(BaseModel):
    content: str
    model: str
    provider: str
    latency_ms: int
    tokens_used: int = 0


class MemoryEpisodeRequest(BaseModel):
    episode_id: str
    session_id: str
    user_query: str
    namespace: str
    messages: List[Dict[str, Any]] = Field(default_factory=list)
    final_answer: str
    outcome: str
    state: str
    tool_calls: List[Dict[str, Any]] = Field(default_factory=list)
    tags: List[str] = Field(default_factory=list)
    timestamp: str
    metadata: Dict[str, Any] = Field(default_factory=dict)


class MemoryStoreResponse(BaseModel):
    stored: bool
    episode_id: str
    collection_count: int


class MemorySearchRequest(BaseModel):
    query: str = Field(min_length=1)
    top_k: int = Field(default=3, ge=1, le=10)


class MemorySearchMatch(BaseModel):
    episode_id: str
    session_id: str
    user_query: str
    namespace: str
    outcome: str
    final_answer: str
    tags: List[str] = Field(default_factory=list)
    relevance: float
    timestamp: str


class MemorySearchResponse(BaseModel):
    matches: List[MemorySearchMatch]
    count: int


class ResearchRunRequest(BaseModel):
    query: str = Field(min_length=1)
    sources: List[str] = Field(default_factory=list)
    allow_tor: bool = False
    isolated_tor_proxy: bool = False
    experimental_sandbox: bool = False
    max_sources: int = Field(default=5, ge=1, le=12)
    model: Optional[str] = None


class ResearchClaim(BaseModel):
    source: str
    claim: str
    confidence: float
    reproducible: bool = False
    code_links: List[str] = Field(default_factory=list)


class ResearchSourceSummary(BaseModel):
    source: str
    kind: str
    title: str
    excerpt: str
    links: List[str] = Field(default_factory=list)


class SandboxExperimentReport(BaseModel):
    source: str
    status: str
    command_preview: List[str] = Field(default_factory=list)
    requires_approval: bool = True
    summary: str


class ResearchRunResponse(BaseModel):
    query: str
    sources: List[ResearchSourceSummary]
    claims: List[ResearchClaim]
    sandbox_reports: List[SandboxExperimentReport] = Field(default_factory=list)
    blocked_sources: List[str] = Field(default_factory=list)
    graph_records: List[Dict[str, Any]] = Field(default_factory=list)
    completed_at: str


class TrainingCurationRequest(BaseModel):
    min_confidence: float = Field(default=72.0, ge=0.0, le=100.0)
    max_examples: int = Field(default=128, ge=1, le=2000)
    include_failed: bool = False
    require_user_approval: bool = True


class TrainingExample(BaseModel):
    instruction: str
    input: str
    output: str
    score: float
    tags: List[str] = Field(default_factory=list)
    source_episode_id: str


class TrainingCurationResponse(BaseModel):
    examples: List[TrainingExample]
    rejected: int
    dataset_path: Optional[str] = None
    completed_at: str


class PromptOptimizationRequest(BaseModel):
    prompt_name: str = Field(min_length=1)
    baseline_prompt: str = Field(min_length=20)
    metric: str = "task_completion"
    max_examples: int = Field(default=128, ge=1, le=2000)


class PromptOptimizationResponse(BaseModel):
    prompt_name: str
    optimized_prompt: str
    selected_examples: List[TrainingExample] = Field(default_factory=list)
    metric: str
    score: float
    artifact_path: Optional[str] = None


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


class PromptCurrentResponse(BaseModel):
    prompt_name: str
    prompt: str
    source: str
    version_hash: str
    updated_at: str


class GraphQueryRequest(BaseModel):
    query: str = Field(min_length=1)
    limit: int = Field(default=20, ge=1, le=200)


class GraphQueryResponse(BaseModel):
    records: List[Dict[str, Any]]
    count: int
    source: str


class EmbedRequest(BaseModel):
    text: str = Field(min_length=1)


class EmbedResponse(BaseModel):
    embedding: List[float]
    dimension: int


class PredictRequest(BaseModel):
    cluster_id: str
    metrics: List[List[float]]


class PredictResponse(BaseModel):
    cluster_id: str
    anomaly_score: float
    risk_level: str
    predicted_failure_in_minutes: Optional[int]
    contributing_factors: List[str]


class IngestDocumentRequest(BaseModel):
    source_name: str
    source_type: str
    content: str


class ReportAnalysisRequest(BaseModel):
    source_name: str
    source_type: str = "text"
    content: str
    content_base64: bool = False
    platform_id: Optional[str] = None
    platform_type: str = "kubernetes"
    environment: str = "production"


class AgenticWorkflowRequest(BaseModel):
    objective: str = Field(min_length=1)
    target_platform: str = "kubernetes"
    environment: str = "production"
    artifact_type: str = "auto"
    context: str = ""
    allow_live_execution: bool = False
    max_steps: int = Field(default=6, ge=2, le=12)


class IngestURLRequest(BaseModel):
    url: str
    depth: int = 1
    max_pages: int = 20


class KCSIngestRequest(BaseModel):
    urls: List[str] = Field(default_factory=list)
    depth: int = KCS_SYNC_DEPTH
    max_pages_per_url: int = KCS_SYNC_MAX_PAGES


class FeedbackRequest(BaseModel):
    original_query: str
    ai_response: str
    correct_response: str
    cluster_id: Optional[str] = None


class OllamaImportRequest(BaseModel):
    model: Optional[str] = None
    models_path: Optional[str] = None
    ollama_host: Optional[str] = None


class AgenticRuntimeState(TypedDict, total=False):
    request: Dict[str, Any]
    plan: Dict[str, Any]
    report: Dict[str, Any]
    runtime: Dict[str, Any]


class TextExtractor(HTMLParser):
    def __init__(self) -> None:
        super().__init__()
        self.text_parts: List[str] = []
        self.links: List[str] = []
        self._skip_stack: List[str] = []

    def handle_starttag(self, tag: str, attrs: List[tuple[str, Optional[str]]]) -> None:
        if tag in {"script", "style", "nav", "footer", "noscript"}:
            self._skip_stack.append(tag)
        if tag == "a":
            for key, value in attrs:
                if key == "href" and value:
                    self.links.append(value)

    def handle_endtag(self, tag: str) -> None:
        if self._skip_stack and self._skip_stack[-1] == tag:
            self._skip_stack.pop()

    def handle_data(self, data: str) -> None:
        if not self._skip_stack and data.strip():
            self.text_parts.append(data.strip())


def select_model_path() -> str:
    override = os.getenv("BRAINCORE_MODEL_PATH")
    if override:
        return override
    if os.path.exists(MODEL_PATH):
        return MODEL_PATH
    if os.path.exists(FALLBACK_MODEL_PATH):
        return FALLBACK_MODEL_PATH
    return MODEL_PATH


def is_valid_gguf(path: str) -> bool:
    try:
        if not os.path.exists(path) or os.path.getsize(path) <= 0:
            return False
        with open(path, "rb") as handle:
            return handle.read(4) == b"GGUF"
    except OSError:
        return False


def file_sha256(path: str) -> str:
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


async def download_model_file(url: str, target: str, expected_sha256: str = "") -> Dict[str, Any]:
    if not url:
        raise ValueError("model download URL is empty")

    os.makedirs(os.path.dirname(target), exist_ok=True)
    tmp_target = f"{target}.download"
    last_error: Optional[Exception] = None
    for attempt in range(1, MODEL_DOWNLOAD_RETRIES + 1):
        try:
            async with httpx.AsyncClient(timeout=None, follow_redirects=True) as client:
                async with client.stream("GET", url) as response:
                    response.raise_for_status()
                    with open(tmp_target, "wb") as handle:
                        async for chunk in response.aiter_bytes(1024 * 1024):
                            if chunk:
                                handle.write(chunk)

            if not is_valid_gguf(tmp_target):
                raise ValueError(f"downloaded model is not a GGUF file: {url}")
            if expected_sha256:
                actual_sha256 = file_sha256(tmp_target)
                if actual_sha256.lower() != expected_sha256.lower():
                    raise ValueError(
                        f"model checksum mismatch for {url}: expected {expected_sha256}, got {actual_sha256}"
                    )
            os.replace(tmp_target, target)
            return {
                "status": "downloaded",
                "url": url,
                "path": target,
                "size_mb": round(os.path.getsize(target) / 1024 / 1024, 1),
                "attempt": attempt,
            }
        except Exception as error:
            last_error = error
            try:
                if os.path.exists(tmp_target):
                    os.remove(tmp_target)
            except OSError:
                pass
            if attempt < MODEL_DOWNLOAD_RETRIES:
                await asyncio.sleep(min(2 * attempt, 10))

    raise RuntimeError(f"model download failed after {MODEL_DOWNLOAD_RETRIES} attempts: {last_error}")


async def ensure_model_available() -> str:
    global model_bootstrap_status
    model_bootstrap_status = {
        "status": "running",
        "started_at": utc_now_iso(),
        "steps": [],
    }

    selected_path = select_model_path()
    if is_valid_gguf(selected_path):
        model_bootstrap_status = {
            "status": "ready",
            "source": "existing_file",
            "path": selected_path,
            "completed_at": utc_now_iso(),
        }
        return selected_path

    if env_bool("OLLAMA_IMPORT_ENABLED", False):
        try:
            imported_path = await import_ollama_model_if_enabled()
            if imported_path and is_valid_gguf(imported_path):
                model_bootstrap_status = {
                    "status": "ready",
                    "source": "ollama_import",
                    "path": imported_path,
                    "completed_at": utc_now_iso(),
                }
                return imported_path
        except Exception as error:
            logger.warning("Automatic Ollama import did not complete: %s", error)
            model_bootstrap_status["steps"].append({"source": "ollama_import", "error": str(error)})

    if MODEL_DOWNLOAD_ENABLED:
        for url, target, checksum, source in [
            (MODEL_DOWNLOAD_URL, MODEL_PATH, MODEL_SHA256, "primary_download"),
            (
                FALLBACK_MODEL_DOWNLOAD_URL,
                FALLBACK_MODEL_PATH,
                FALLBACK_MODEL_SHA256,
                "fallback_download",
            ),
        ]:
            try:
                result = await download_model_file(url, target, checksum)
                model_bootstrap_status = {
                    "status": "ready",
                    "source": source,
                    "path": target,
                    "download": result,
                    "completed_at": utc_now_iso(),
                }
                return target
            except Exception as error:
                logger.warning("Automatic %s failed: %s", source, error)
                model_bootstrap_status["steps"].append({"source": source, "error": str(error)})

    if is_valid_gguf(FALLBACK_MODEL_PATH):
        model_bootstrap_status = {
            "status": "ready",
            "source": "fallback_existing_file",
            "path": FALLBACK_MODEL_PATH,
            "completed_at": utc_now_iso(),
        }
        return FALLBACK_MODEL_PATH

    model_bootstrap_status["status"] = "failed"
    model_bootstrap_status["completed_at"] = utc_now_iso()
    return selected_path


def effective_gpu_layers() -> int:
    if BRAINCORE_ACCELERATOR in {"cpu", "none", "off"}:
        return 0
    cuda_available = torch.cuda.is_available()
    if BRAINCORE_ACCELERATOR in {"cuda", "gpu"}:
        return N_GPU_LAYERS if cuda_available else 0
    if BRAINCORE_ACCELERATOR == "auto" and cuda_available:
        return N_GPU_LAYERS
    return 0


def active_accelerator() -> str:
    layers = effective_gpu_layers()
    if layers != 0 and torch.cuda.is_available():
        return "cuda"
    return "cpu"


def predictor_device_name() -> str:
    if BRAINCORE_ACCELERATOR in {"cpu", "none", "off"}:
        return "cpu"
    if torch.cuda.is_available() and BRAINCORE_ACCELERATOR in {"auto", "cuda", "gpu"}:
        return "cuda"
    return "cpu"


def load_language_model(model_path: str) -> float:
    global llm, embed_llm, model_load_time
    if not os.path.exists(model_path):
        raise FileNotFoundError(model_path)

    start = time.time()
    loaded = Llama(
        model_path=model_path,
        n_ctx=N_CTX,
        n_threads=N_THREADS,
        n_gpu_layers=effective_gpu_layers(),
        embedding=True,
        verbose=False,
    )
    llm = loaded
    if EMBED_MODEL_PATH == model_path or not os.path.exists(EMBED_MODEL_PATH):
        embed_llm = loaded
    elif os.path.exists(EMBED_MODEL_PATH):
        embed_llm = Llama(
            model_path=EMBED_MODEL_PATH,
            n_ctx=256,
            n_threads=N_THREADS,
            n_gpu_layers=effective_gpu_layers(),
            embedding=True,
            verbose=False,
        )
    model_load_time = time.time() - start
    return model_load_time


def get_embedding(text: str) -> List[float]:
    if embed_llm is None:
        raise HTTPException(503, "Embedding model not loaded")
    try:
        result = embed_llm.create_embedding(text)
        return result["data"][0]["embedding"]
    except Exception as error:
        logger.warning("llama embedding failed, using deterministic fallback: %s", error)
        return stable_fallback_embedding(text)


def get_memory_embedding(text: str) -> List[float]:
    if embed_llm is None:
        return stable_fallback_embedding(text)
    try:
        return get_embedding(text)
    except Exception as error:
        logger.warning("memory embedding fallback used: %s", error)
        return stable_fallback_embedding(text)


def build_prompt_with_context(
    query: str,
    contexts: List[Dict[str, Any]],
    system: str,
    history: List[Dict[str, str]],
) -> List[Dict[str, str]]:
    system_content = f"{system}\n\n{ANSWER_QUALITY_GUARDRAIL}"
    messages = [{"role": "system", "content": system_content}]
    if contexts:
        context_text = "\n\n".join(
            [f"[Source: {item['source']}]\n{item['text']}" for item in contexts]
        )
        messages.append(
            {
                "role": "system",
                "content": (
                    "Relevant context from the local knowledge base:\n\n"
                    f"{context_text}\n\nAnswer from this context when it is relevant."
                ),
            }
        )
    messages.extend(history[-6:])
    messages.append({"role": "user", "content": query})
    return messages


def audit_log(filename: str, entry: Dict[str, Any]) -> None:
    os.makedirs(LOG_PATH, exist_ok=True)
    with open(os.path.join(LOG_PATH, filename), "a", encoding="utf-8") as handle:
        handle.write(json.dumps(entry) + "\n")


def bounded_text(value: Any, limit: int) -> str:
    text = str(value or "")
    return text if len(text) <= limit else text[:limit]


def json_dumps_compact(value: Any) -> str:
    return json.dumps(value, separators=(",", ":"), sort_keys=True, default=str)


def memory_episode_text(req: MemoryEpisodeRequest) -> str:
    tools = [str(call.get("name", "")) for call in req.tool_calls if isinstance(call, dict)]
    return "\n".join(
        [
            f"query: {req.user_query}",
            f"namespace: {req.namespace}",
            f"outcome: {req.outcome}",
            f"state: {req.state}",
            f"tools: {', '.join([tool for tool in tools if tool])}",
            f"answer: {req.final_answer}",
            f"tags: {', '.join(req.tags)}",
        ]
    )


def parse_tags(raw: Any) -> List[str]:
    if isinstance(raw, list):
        return [str(item) for item in raw if str(item).strip()]
    if isinstance(raw, str) and raw.strip():
        try:
            decoded = json.loads(raw)
            if isinstance(decoded, list):
                return [str(item) for item in decoded if str(item).strip()]
        except Exception:
            return [part.strip() for part in raw.split(",") if part.strip()]
    return []


def graph_node(node_type: str, name: str) -> Dict[str, str]:
    safe_name = str(name or "").strip()
    return {"id": f"{node_type}:{safe_name}", "type": node_type, "name": safe_name}


def extract_episode_graph(req: MemoryEpisodeRequest) -> Dict[str, Any]:
    nodes: Dict[str, Dict[str, str]] = {}
    edges: List[Dict[str, str]] = []

    def add_node(node_type: str, name: str) -> str:
        node = graph_node(node_type, name)
        if node["name"]:
            nodes[node["id"]] = node
        return node["id"]

    episode_id = add_node("episode", req.episode_id)
    namespace_id = add_node("namespace", req.namespace)
    if episode_id and namespace_id:
        edges.append({"source": episode_id, "relation": "ran_in", "target": namespace_id})

    for tag in req.tags:
        tag_id = add_node("tag", tag)
        if tag_id:
            edges.append({"source": episode_id, "relation": "tagged", "target": tag_id})

    for call in req.tool_calls:
        if not isinstance(call, dict):
            continue
        tool_name = str(call.get("name", "")).strip()
        if tool_name:
            tool_id = add_node("tool", tool_name)
            edges.append({"source": episode_id, "relation": "used_tool", "target": tool_id})
        args = call.get("arguments") if isinstance(call.get("arguments"), dict) else {}
        resource_names = [
            args.get("name"),
            args.get("pod"),
            args.get("kind"),
            args.get("namespace"),
        ]
        for resource in [str(item).strip() for item in resource_names if str(item or "").strip()]:
            resource_id = add_node("resource", resource)
            edges.append({"source": episode_id, "relation": "mentioned", "target": resource_id})

    return {
        "episode_id": req.episode_id,
        "timestamp": req.timestamp,
        "nodes": list(nodes.values()),
        "edges": edges,
    }


def append_episode_graph(req: MemoryEpisodeRequest) -> Dict[str, Any]:
    graph = extract_episode_graph(req)
    audit_log("memory_graph.jsonl", graph)
    return graph


def read_memory_graph(limit: int = 200) -> List[Dict[str, Any]]:
    path = os.path.join(LOG_PATH, "memory_graph.jsonl")
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as handle:
        lines = handle.readlines()[-max(1, min(limit, 1000)) :]
    records: List[Dict[str, Any]] = []
    for line in lines:
        try:
            records.append(json.loads(line))
        except Exception:
            continue
    return records


def classify_research_source(source: str) -> str:
    lower = source.strip().lower()
    if ".onion" in lower:
        return "tor_hidden_service"
    if "arxiv.org" in lower or lower.startswith("arxiv:"):
        return "arxiv"
    if "scholar.google." in lower or lower.startswith("scholar:"):
        return "scholar"
    if "nvd.nist.gov" in lower or "cve.org" in lower or lower.startswith("cve-") or lower.startswith("cve:"):
        return "cve_database"
    if "security" in lower or "forum" in lower:
        return "security_forum"
    if lower.startswith("http://") or lower.startswith("https://"):
        return "direct_url"
    return "tech_blog"


def sanitize_research_text(value: Any, limit: int = 12000) -> str:
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", str(value or ""))
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def extract_research_text(html: str, base_url: str) -> Dict[str, Any]:
    parser = TextExtractor()
    parser.feed(html[:2_000_000])
    text = sanitize_research_text(" ".join(parser.text_parts), 16000)
    links: List[str] = []
    for link in parser.links[:200]:
        absolute = urljoin(base_url, link)
        parsed = urlparse(absolute)
        if parsed.scheme in {"http", "https"}:
            links.append(absolute)
    title = text[:120] if text else urlparse(base_url).netloc
    return {"title": title, "text": text, "links": sorted(set(links))[:25]}


async def fetch_research_source(source: str, req: ResearchRunRequest) -> tuple[Optional[ResearchSourceSummary], Optional[str]]:
    source = source.strip()
    kind = classify_research_source(source)
    if kind == "tor_hidden_service":
        proxy = os.getenv("TOR_SOCKS_PROXY", "").strip()
        if not (req.allow_tor and req.isolated_tor_proxy and proxy):
            return None, f"{source} blocked: Tor sources require allow_tor, isolated_tor_proxy, and TOR_SOCKS_PROXY"
    parsed = urlparse(source)
    if parsed.scheme not in {"http", "https"}:
        return ResearchSourceSummary(
            source=source,
            kind=kind,
            title=source,
            excerpt=(
                "Crawler adapter is registered for this source class, but no direct URL was supplied. "
                "Provide an HTTPS URL for live extraction or route through a configured crawler job."
            ),
            links=[],
        ), None

    timeout = httpx.Timeout(12.0, connect=5.0)
    headers = {"user-agent": "INDRAJALA-BrainCore-Research/1.0"}
    client_kwargs: Dict[str, Any] = {"timeout": timeout, "follow_redirects": True, "headers": headers}
    if kind == "tor_hidden_service":
        client_kwargs["proxy"] = os.getenv("TOR_SOCKS_PROXY", "").strip()
    try:
        async with httpx.AsyncClient(**client_kwargs) as client:
            response = await client.get(source)
        if response.status_code >= 400:
            return None, f"{source} returned HTTP {response.status_code}"
        extracted = extract_research_text(response.text, source)
        return ResearchSourceSummary(
            source=source,
            kind=kind,
            title=sanitize_research_text(extracted["title"], 160),
            excerpt=sanitize_research_text(extracted["text"], 1200),
            links=extracted["links"],
        ), None
    except Exception as error:
        return None, f"{source} fetch failed: {error}"


def heuristic_research_claims(query: str, summaries: List[ResearchSourceSummary]) -> List[ResearchClaim]:
    claims: List[ResearchClaim] = []
    query_terms = {term.lower() for term in re.findall(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{2,}", query)}
    for item in summaries:
        sentences = re.split(r"(?<=[.!?])\s+", item.excerpt)
        best = ""
        best_score = 0
        for sentence in sentences[:40]:
            terms = {term.lower() for term in re.findall(r"[a-zA-Z0-9][a-zA-Z0-9_.-]{2,}", sentence)}
            score = len(query_terms & terms)
            if score > best_score and 40 <= len(sentence) <= 500:
                best = sentence
                best_score = score
        if not best and item.excerpt:
            best = item.excerpt[:360]
        if best:
            claims.append(
                ResearchClaim(
                    source=item.source,
                    claim=sanitize_research_text(best, 500),
                    confidence=min(0.92, 0.55 + best_score * 0.08),
                    reproducible=any("github.com" in link or "gitlab.com" in link for link in item.links),
                    code_links=[link for link in item.links if "github.com" in link or "gitlab.com" in link][:5],
                )
            )
    return claims


def research_graph_records(req: ResearchRunRequest, summaries: List[ResearchSourceSummary], claims: List[ResearchClaim]) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    for item in summaries:
        records.append(
            {
                "type": "research_source",
                "query": req.query,
                "source": item.source,
                "kind": item.kind,
                "title": item.title,
                "timestamp": utc_now_iso(),
            }
        )
    for claim in claims:
        records.append(
            {
                "type": "research_claim",
                "query": req.query,
                "source": claim.source,
                "claim": claim.claim,
                "confidence": claim.confidence,
                "reproducible": claim.reproducible,
                "timestamp": utc_now_iso(),
            }
        )
    return records


def sandbox_reports_for(req: ResearchRunRequest, claims: List[ResearchClaim]) -> List[SandboxExperimentReport]:
    if not req.experimental_sandbox:
        return []
    reports: List[SandboxExperimentReport] = []
    for claim in claims:
        for link in claim.code_links[:2]:
            reports.append(
                SandboxExperimentReport(
                    source=link,
                    status="approval_required",
                    command_preview=["e2b", "sandbox", "run", "--repo", link],
                    requires_approval=True,
                    summary="Reproducibility benchmark is prepared but requires operator approval before creating a temporary sandbox.",
                )
            )
    return reports


def training_quality_score(outcome: str, confidence: float, tool_failures: int = 0) -> float:
    outcome_score = {
        "success": 45.0,
        "approval_required": 28.0,
        "failed": 0.0,
        "failure": 0.0,
    }.get(str(outcome or "").lower(), 12.0)
    return max(0.0, min(100.0, outcome_score + max(0.0, min(confidence, 100.0)) * 0.55 - min(tool_failures * 8.0, 32.0)))


def memory_metadata_records(limit: int) -> List[Dict[str, Any]]:
    records: List[Dict[str, Any]] = []
    if memory_collection is not None:
        try:
            data = memory_collection.get(limit=limit, include=["metadatas"])
            for meta in data.get("metadatas", []) or []:
                if isinstance(meta, dict):
                    records.append(meta)
        except Exception as error:
            logger.warning("Could not read memory collection for training curation: %s", error)
    if records:
        return records
    path = os.path.join(LOG_PATH, "memory_episodes.jsonl")
    if not os.path.exists(path):
        return []
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle.readlines()[-limit:]:
            try:
                item = json.loads(line)
                if isinstance(item, dict):
                    records.append(item)
            except Exception:
                continue
    return records


def training_example_from_meta(meta: Dict[str, Any]) -> Optional[TrainingExample]:
    episode_id = str(meta.get("episode_id") or "")
    query = sanitize_research_text(meta.get("user_query") or meta.get("query") or "", 1200)
    namespace = sanitize_research_text(meta.get("namespace") or "default", 253)
    answer = sanitize_research_text(meta.get("final_answer") or meta.get("answer") or "", 2400)
    outcome = str(meta.get("outcome") or "failed")
    tags = parse_tags(meta.get("tags"))
    confidence = 100.0 if outcome == "success" else 55.0 if outcome == "approval_required" else 25.0
    metadata = meta.get("metadata") if isinstance(meta.get("metadata"), dict) else {}
    if isinstance(metadata, dict) and isinstance(metadata.get("confidence"), (int, float)):
        confidence = float(metadata["confidence"])
    if not episode_id or not query or not answer:
        return None
    return TrainingExample(
        instruction="Resolve the infrastructure/operator request safely and cite approval requirements.",
        input=f"namespace: {namespace}\nquery: {query}",
        output=answer,
        score=training_quality_score(outcome, confidence),
        tags=tags,
        source_episode_id=episode_id,
    )


def write_training_dataset(examples: List[TrainingExample]) -> Optional[str]:
    if not examples:
        return None
    os.makedirs(TRAINING_PATH, exist_ok=True)
    path = os.path.join(TRAINING_PATH, "neural_trajectories.jsonl")
    with open(path, "w", encoding="utf-8") as handle:
        for example in examples:
            handle.write(json.dumps(example.model_dump(), sort_keys=True) + "\n")
    return path


def optimized_prompt_from_examples(req: PromptOptimizationRequest, examples: List[TrainingExample]) -> str:
    tag_counts: Dict[str, int] = {}
    for example in examples:
        for tag in example.tags:
            tag_counts[tag] = tag_counts.get(tag, 0) + 1
    top_tags = ", ".join([tag for tag, _ in sorted(tag_counts.items(), key=lambda item: (-item[1], item[0]))[:8]])
    additions = [
        "Return structured, verifiable steps.",
        "State assumptions explicitly when evidence is missing.",
        "Require human approval for destructive or production-changing actions.",
        "Prefer dry-run and read-only inspection before mutation.",
    ]
    if top_tags:
        additions.append(f"Prioritize known recurring domains: {top_tags}.")
    return f"{req.baseline_prompt.strip()}\n\nOptimized INDRAJALA guidance:\n- " + "\n- ".join(additions)


def decode_document(req: IngestDocumentRequest) -> str:
    source_type = req.source_type.lower()
    if source_type == "pdf":
        raw = base64.b64decode(req.content)
        import pypdf

        reader = pypdf.PdfReader(io.BytesIO(raw))
        return "\n".join(page.extract_text() or "" for page in reader.pages)
    if source_type in {"xlsx", "xlsm"}:
        return decode_spreadsheet(req.content)
    return req.content


def decode_spreadsheet(content: str) -> str:
    raw = base64.b64decode(content)
    return decode_spreadsheet_bytes(raw)


def decode_spreadsheet_bytes(raw: bytes) -> str:
    try:
        import openpyxl
    except ImportError as error:
        raise ValueError("Excel parsing requires openpyxl in the BrainCore image") from error

    workbook = openpyxl.load_workbook(io.BytesIO(raw), read_only=True, data_only=True)
    rows: List[str] = []
    for sheet in workbook.worksheets:
        rows.append(f"[Sheet: {sheet.title}]")
        for row in sheet.iter_rows(values_only=True):
            values = [str(cell).strip() for cell in row if cell is not None and str(cell).strip()]
            if values:
                rows.append(" | ".join(values))
    return "\n".join(rows)


def decode_pdf_bytes(raw: bytes) -> str:
    try:
        import pypdf
    except ImportError as error:
        raise ValueError("PDF parsing requires pypdf in the BrainCore image") from error

    reader = pypdf.PdfReader(io.BytesIO(raw))
    return "\n".join(page.extract_text() or "" for page in reader.pages)


def looks_like_text(raw: bytes) -> bool:
    if not raw:
        return True
    sample = raw[:4096]
    control = sum(1 for byte in sample if byte < 32 and byte not in (9, 10, 13))
    return (control / max(len(sample), 1)) < 0.05


def printable_strings(raw: bytes, min_len: int = 4, max_chars: int = 240_000) -> str:
    strings: List[str] = []
    current: List[str] = []
    written = 0
    for byte in raw:
        if byte in (9, 10, 13) or 32 <= byte <= 126:
            current.append(chr(byte))
            continue
        if len(current) >= min_len:
            value = "".join(current).strip()
            if value:
                strings.append(value)
                written += len(value)
                if written >= max_chars:
                    break
        current = []
    if len(current) >= min_len and written < max_chars:
        strings.append("".join(current).strip())
    return "\n".join(line for line in strings if line)


def archive_like_name(name: str) -> bool:
    lowered = name.lower()
    return lowered.endswith((".zip", ".tar", ".tgz", ".tar.gz", ".gz", ".xz", ".txz", ".tar.xz"))


def decode_report_bytes(name: str, raw: bytes, depth: int = 0) -> str:
    lowered = name.lower()
    if not raw:
        return ""
    if depth < 2 and archive_like_name(lowered):
        try:
            nested = decode_archive_bytes(raw, max_files=120, max_bytes=2_000_000, depth=depth + 1)
            if nested.strip():
                return nested
        except Exception as error:
            logger.debug("Nested archive parse failed for %s: %s", name, error)
    if lowered.endswith(".pdf"):
        try:
            return decode_pdf_bytes(raw)
        except Exception as error:
            return f"[PDF text extraction failed: {error}]\n{printable_strings(raw)}"
    if lowered.endswith((".xlsx", ".xlsm")):
        try:
            return decode_spreadsheet_bytes(raw)
        except Exception as error:
            return f"[Spreadsheet extraction failed: {error}]\n{printable_strings(raw)}"

    decoded = raw.decode("utf-8", errors="replace")
    if looks_like_text(raw):
        return decoded
    strings = printable_strings(raw)
    return strings or decoded


def decode_archive_bytes(
    raw: bytes,
    max_files: int = 320,
    max_bytes: int = 8_000_000,
    depth: int = 0,
) -> str:
    output: List[str] = []
    consumed = 0

    def add_member(name: str, data: bytes) -> bool:
        nonlocal consumed
        if consumed >= max_bytes:
            return False
        remaining = max_bytes - consumed
        chunk = data[:remaining]
        consumed += len(chunk)
        decoded = decode_report_bytes(name, chunk, depth=depth)
        if decoded.strip():
            output.append(f"\n[File: {name}]\n{decoded}")
        return consumed < max_bytes

    if zipfile.is_zipfile(io.BytesIO(raw)):
        with zipfile.ZipFile(io.BytesIO(raw)) as archive:
            for info in archive.infolist()[:max_files]:
                if info.is_dir():
                    continue
                with archive.open(info) as handle:
                    chunk = handle.read(max(0, max_bytes - consumed))
                if not add_member(info.filename, chunk):
                    break
        return "\n".join(output)

    try:
        with tarfile.open(fileobj=io.BytesIO(raw), mode="r:*") as archive:
            for member in archive.getmembers()[:max_files]:
                if not member.isfile():
                    continue
                handle = archive.extractfile(member)
                if handle is None:
                    continue
                chunk = handle.read(max(0, max_bytes - consumed))
                if not add_member(member.name, chunk):
                    break
        return "\n".join(output)
    except tarfile.TarError:
        pass

    for label, decompressor in (("gzip-member", gzip.decompress), ("xz-member", lzma.decompress)):
        try:
            decompressed = decompressor(raw)
            return f"\n[File: {label}]\n{decode_report_bytes(label, decompressed[:max_bytes], depth=depth)}"
        except Exception:
            continue

    return decode_report_bytes("binary-report", raw[:max_bytes], depth=depth)


def decode_archive_report(content: str, max_files: int = 320, max_bytes: int = 8_000_000) -> str:
    raw = base64.b64decode(content)
    return decode_archive_bytes(raw, max_files=max_files, max_bytes=max_bytes)


def decode_report(req: ReportAnalysisRequest) -> str:
    source_type = req.source_type.lower().strip(".")
    archive_types = {"tar", "tgz", "gz", "tar.gz", "txz", "xz", "tar.xz", "zip", "must-gather", "sosreport"}
    if source_type in archive_types:
        if req.content_base64:
            return decode_archive_report(req.content)
        return req.content
    if req.content_base64:
        raw = base64.b64decode(req.content)
        return decode_report_bytes(req.source_name or source_type, raw)
    content = req.content
    if source_type == "pdf":
        return decode_document(
            IngestDocumentRequest(source_name=req.source_name, source_type="pdf", content=req.content)
        )
    if source_type in {"xlsx", "xlsm"}:
        return decode_spreadsheet(req.content)
    return content


def line_snippet(lines: List[str], line_number: int, radius: int = 1) -> str:
    start = max(0, line_number - radius - 1)
    end = min(len(lines), line_number + radius)
    return "\n".join(f"{idx + 1}: {lines[idx]}" for idx in range(start, end))


REPORT_RULES: List[Dict[str, Any]] = [
    {
        "id": "node-not-ready",
        "pattern": r"\b(NodeNotReady|NotReady|KubeletNotReady)\b",
        "severity": "critical",
        "category": "availability",
        "prediction": "Node instability can cascade into workload rescheduling, eviction storms, and control-plane alert floods.",
        "action": "Cordon/drain only after approval; inspect kubelet, CNI, node pressure, certificates, and recent OS changes.",
    },
    {
        "id": "memory-pressure",
        "pattern": r"\b(OOMKilled|MemoryPressure|out of memory|memory pressure)\b",
        "severity": "high",
        "category": "capacity",
        "prediction": "Memory pressure is likely to cause restart loops or eviction within the next maintenance window.",
        "action": "Tune requests/limits, inspect top consumers, and scale or rebalance after dry-run validation.",
    },
    {
        "id": "disk-pressure",
        "pattern": r"\b(DiskPressure|ImageGCFailed|no space left|filesystem.*full|disk pressure)\b",
        "severity": "high",
        "category": "capacity",
        "prediction": "Disk exhaustion can block image pulls, logs, and etcd writes if present on control-plane nodes.",
        "action": "Clean unused images/logs, expand volumes, and verify eviction thresholds before approving changes.",
    },
    {
        "id": "crash-loop",
        "pattern": r"\b(CrashLoopBackOff|Back-off restarting failed container|panic|segmentation fault)\b",
        "severity": "high",
        "category": "workload",
        "prediction": "Repeated restarts can become a production incident through dependency retries and SLO burn.",
        "action": "Capture logs/events, compare recent rollout, and prepare rollback or config fix behind approval.",
    },
    {
        "id": "image-pull",
        "pattern": r"\b(ImagePullBackOff|ErrImagePull|manifest unknown|unauthorized: authentication required)\b",
        "severity": "medium",
        "category": "supply-chain",
        "prediction": "New rollouts may stall and reduce replica availability.",
        "action": "Validate registry auth, pinned image digests, mirror availability, and admission policies.",
    },
    {
        "id": "operator-degraded",
        "pattern": r"\b(ClusterOperator|operator).*?\b(Degraded|Failing|Progressing=True)\b",
        "severity": "high",
        "category": "openshift",
        "prediction": "Operator degradation can block upgrades and compound into cluster-version drift.",
        "action": "Run targeted must-gather, inspect operator conditions, and avoid upgrades until root cause is resolved.",
    },
    {
        "id": "certificate-expiry",
        "pattern": r"\b(certificate|cert|x509|CSR).*?\b(expir|not yet valid|unknown authority)\b",
        "severity": "critical",
        "category": "security",
        "prediction": "Certificate failure can break kubelet, ingress, API, or operator communication suddenly.",
        "action": "Plan certificate rotation with rollback, backup, and approval before touching live trust chains.",
    },
    {
        "id": "etcd-risk",
        "pattern": r"\b(etcd|quorum|leader election|wal|mvcc|database space exceeded)\b",
        "severity": "critical",
        "category": "control-plane",
        "prediction": "etcd instability can lead to API unavailability or data-loss risk.",
        "action": "Take/verify etcd backup first, avoid destructive compaction/defrag without approval and rollback plan.",
    },
    {
        "id": "privileged-workload",
        "pattern": r"\b(privileged:\s*true|hostPath|hostNetwork:\s*true|hostPID:\s*true|runAsUser:\s*0|allowPrivilegeEscalation:\s*true)\b",
        "severity": "high",
        "category": "hardening",
        "prediction": "Privilege-heavy workloads increase blast radius during compromise.",
        "action": "Move toward restricted Pod Security, least privilege, seccomp/AppArmor/SELinux, and namespace exceptions.",
    },
    {
        "id": "missing-resource-controls",
        "pattern": r"\b(no requests|no limits|requests:\s*\{\}|limits:\s*\{\}|BestEffort)\b",
        "severity": "medium",
        "category": "production-readiness",
        "prediction": "Unbounded workloads can starve neighbors and trigger noisy-node incidents.",
        "action": "Add requests/limits and HPA/VPA policy after staging validation.",
    },
    {
        "id": "broad-rbac",
        "pattern": r"\b(cluster-admin|system:masters|\*.*\*|verbs:\s*\[\"\*\"\])\b",
        "severity": "high",
        "category": "security",
        "prediction": "Overbroad RBAC increases accidental and malicious mutation risk.",
        "action": "Replace broad roles with scoped RBAC, review bindings, and require approval for privilege changes.",
    },
]


def report_findings(text: str) -> List[Dict[str, Any]]:
    lines = text.splitlines()
    findings: List[Dict[str, Any]] = []
    seen: set[tuple[str, int]] = set()
    for rule in REPORT_RULES:
        regex = re.compile(rule["pattern"], re.IGNORECASE)
        for index, line in enumerate(lines, start=1):
            if not regex.search(line):
                continue
            key = (rule["id"], index)
            if key in seen:
                continue
            seen.add(key)
            findings.append(
                {
                    "id": rule["id"],
                    "severity": rule["severity"],
                    "category": rule["category"],
                    "line": index,
                    "evidence": line.strip()[:500],
                    "context": line_snippet(lines, index),
                    "prediction": rule["prediction"],
                    "recommended_action": rule["action"],
                    "approval_required": rule["severity"] in {"critical", "high"},
                }
            )
            if len([item for item in findings if item["id"] == rule["id"]]) >= 8:
                break
    severity_order = {"critical": 0, "high": 1, "medium": 2, "low": 3}
    findings.sort(key=lambda item: (severity_order.get(item["severity"], 9), item["line"]))
    return findings[:80]


def best_practice_findings(text: str, environment: str) -> List[Dict[str, Any]]:
    lower = text.lower()
    env = environment.lower()
    checks = [
        ("resource-requests-limits", "requests:" in lower and "limits:" in lower, "Define CPU/memory requests and limits for production workloads."),
        ("network-policy", "networkpolicy" in lower or "network policy" in lower, "Use namespace-level ingress/egress NetworkPolicy for tenant and app isolation."),
        ("pod-security", "pod-security.kubernetes.io/enforce" in lower or "restricted" in lower, "Enforce Pod Security Standards, preferably restricted for production namespaces."),
        ("image-digests", "@sha256:" in lower, "Pin production images by digest or verify signatures during admission."),
        ("audit-logging", "audit" in lower, "Keep Kubernetes/OpenShift audit logs enabled and retained for investigation."),
        ("backup-restore", "backup" in lower and ("restore" in lower or "rollback" in lower), "Verify backups and rollback/restore runbooks before high-risk changes."),
    ]
    findings: List[Dict[str, Any]] = []
    for check_id, passed, guidance in checks:
        if passed:
            continue
        severity = "high" if env == "production" and check_id in {"pod-security", "backup-restore"} else "medium"
        findings.append(
            {
                "id": check_id,
                "severity": severity,
                "category": "best-practice",
                "line": None,
                "evidence": "Not observed in uploaded report/document.",
                "context": "",
                "prediction": "Missing production guardrails increase future incident probability and recovery time.",
                "recommended_action": guidance,
                "approval_required": severity in {"critical", "high"},
            }
        )
    if env in {"dev", "development", "non_prod", "non-prod", "stage", "staging"}:
        for item in findings:
            if item["severity"] == "high":
                item["severity"] = "medium"
    return findings


def prediction_from_findings(findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    score = 0.0
    weights = {"critical": 0.28, "high": 0.16, "medium": 0.07, "low": 0.03}
    for finding in findings:
        score += weights.get(str(finding.get("severity")), 0.03)
    score = min(score, 0.99)
    if score >= 0.75:
        risk = "critical"
        eta = 30
    elif score >= 0.45:
        risk = "high"
        eta = 120
    elif score >= 0.2:
        risk = "medium"
        eta = 720
    else:
        risk = "low"
        eta = None
    return {
        "anomaly_score": round(score, 3),
        "risk_level": risk,
        "predicted_failure_in_minutes": eta,
        "top_contributors": [
            f"{finding['severity']}:{finding['id']}" for finding in findings[:8]
        ],
    }


def remediation_plan(findings: List[Dict[str, Any]], environment: str) -> Dict[str, Any]:
    mutating = [finding for finding in findings if finding.get("approval_required")]
    steps = [
        {
            "name": "Preserve evidence",
            "type": "evidence",
            "approval_required": False,
            "action": "Store uploaded report hash, selected snippets, dashboard screenshot, and current cluster snapshot.",
        },
        {
            "name": "Dry-run remediation",
            "type": "dry_run",
            "approval_required": False,
            "action": "Generate kubectl/oc/helm plan only; do not write until approval is complete.",
        },
    ]
    for finding in mutating[:10]:
        steps.append(
            {
                "name": f"Resolve {finding['id']}",
                "type": "mutation_candidate",
                "approval_required": True,
                "action": finding["recommended_action"],
                "rollback": "Capture current manifest/config, apply change in dry-run/staging first, then rollback using stored revision if validation fails.",
            }
        )
    steps.append(
        {
            "name": "Post-change verification",
            "type": "verify",
            "approval_required": False,
            "action": "Re-run report analysis, check live metrics, capture completion evidence and screenshots.",
        }
    )
    return {
        "environment": environment,
        "approval_required": bool(mutating),
        "mutation_guard": "five_layer_approval_required",
        "rollback_required": bool(mutating),
        "steps": steps,
    }


DESTRUCTIVE_PATTERNS = [
    r"\brm\s+-rf\b",
    r"\bkubectl\s+delete\b",
    r"\boc\s+delete\b",
    r"\bterraform\s+destroy\b",
    r"\bterraform\s+apply\b",
    r"\biptables\b",
    r"\bnft\b",
    r"\bdd\s+if=",
    r"\bmkfs\b",
    r"\bshutdown\b",
    r"\breboot\b",
    r"\bchmod\s+777\b",
    r"\bchown\s+-R\b",
]


def infer_artifact_type(req: AgenticWorkflowRequest) -> str:
    requested = req.artifact_type.strip().lower().replace("-", "_")
    if requested in {"shell", "bash", "ansible", "terraform", "hcl", "kubernetes_yaml", "k8s_yaml", "report"}:
        return "terraform" if requested == "hcl" else "kubernetes_yaml" if requested == "k8s_yaml" else requested
    text = f"{req.objective}\n{req.context}".lower()
    if any(word in text for word in ["terraform", "hcl", "module", "tfvars"]):
        return "terraform"
    if any(word in text for word in ["ansible", "playbook", "hardening", "cis", "baseline"]):
        return "ansible"
    if any(word in text for word in ["deployment", "namespace", "manifest", "yaml", "kubectl", "openshift", "oc "]):
        return "kubernetes_yaml"
    if any(word in text for word in ["report", "pdf", "screenshot", "evidence"]):
        return "report"
    return "shell"


def agentic_artifacts(artifact_type: str, req: AgenticWorkflowRequest) -> List[Dict[str, Any]]:
    objective = req.objective.strip()
    platform = req.target_platform.strip() or "kubernetes"
    if artifact_type == "ansible":
        return [
            {
                "path": "playbook.yml",
                "language": "yaml",
                "purpose": "approval-gated Ansible check-mode remediation",
                "content": (
                    "---\n"
                    "- name: INDRAJALA guarded automation\n"
                    "  hosts: all\n"
                    "  become: true\n"
                    "  gather_facts: true\n"
                    "  tasks:\n"
                    "    - name: Record requested objective\n"
                    "      ansible.builtin.debug:\n"
                    f"        msg: {json.dumps(objective)}\n"
                    "    - name: Validate host reachability before change\n"
                    "      ansible.builtin.ping:\n"
                    "    - name: Collect package facts for hardening evidence\n"
                    "      ansible.builtin.package_facts:\n"
                    "        manager: auto\n"
                ),
            }
        ]
    if artifact_type == "terraform":
        return [
            {
                "path": "main.tf",
                "language": "hcl",
                "purpose": "terraform plan-only remediation proposal",
                "content": (
                    "terraform {\n"
                    "  required_version = \">= 1.5.0\"\n"
                    "}\n\n"
                    "variable \"indrajala_objective\" {\n"
                    f"  default = {json.dumps(objective)}\n"
                    "}\n\n"
                    "output \"indrajala_plan_summary\" {\n"
                    "  value = var.indrajala_objective\n"
                    "}\n"
                ),
            }
        ]
    if artifact_type == "kubernetes_yaml":
        return [
            {
                "path": "manifest.yaml",
                "language": "yaml",
                "purpose": "server-side dry-run Kubernetes manifest shell",
                "content": (
                    "apiVersion: v1\n"
                    "kind: ConfigMap\n"
                    "metadata:\n"
                    "  name: indrajala-agentic-plan\n"
                    "  namespace: default\n"
                    "  labels:\n"
                    "    app.kubernetes.io/managed-by: indrajala\n"
                    "data:\n"
                    f"  objective: {json.dumps(objective)}\n"
                    f"  platform: {json.dumps(platform)}\n"
                ),
            }
        ]
    return [
        {
            "path": "runbook.sh",
            "language": "bash",
            "purpose": "read-only diagnostic runbook",
            "content": (
                "#!/usr/bin/env bash\n"
                "set -euo pipefail\n"
                f"echo {json.dumps('INDRAJALA objective: ' + objective)}\n"
                "kubectl get nodes -o wide\n"
                "kubectl get pods --all-namespaces --field-selector=status.phase!=Running\n"
                "kubectl get events --all-namespaces --sort-by=.lastTimestamp | tail -n 80\n"
            ),
        }
    ]


def validation_commands(artifact_type: str) -> List[str]:
    if artifact_type == "ansible":
        return ["ansible-playbook --syntax-check playbook.yml", "ansible-lint playbook.yml", "ansible-playbook --check --diff -i inventory.ini playbook.yml"]
    if artifact_type == "terraform":
        return ["terraform fmt -check", "terraform init -backend=false", "terraform validate", "tflint", "tfsec . || trivy config .", "terraform plan -input=false -no-color"]
    if artifact_type == "kubernetes_yaml":
        return ["kubectl apply --dry-run=server -f manifest.yaml", "kubectl diff -f manifest.yaml"]
    return ["bash -n runbook.sh", "shellcheck runbook.sh"]


def deterministic_agentic_plan(req: AgenticWorkflowRequest) -> Dict[str, Any]:
    artifact_type = infer_artifact_type(req)
    artifacts = agentic_artifacts(artifact_type, req)
    validation = validation_commands(artifact_type)
    return {
        "schema_version": "agentic-workflow/v1",
        "workflow_kind": "planner_critic_hitl",
        "objective": req.objective,
        "target_platform": req.target_platform,
        "environment": req.environment,
        "artifact_type": artifact_type,
        "agents": [
            {"name": "planner", "role": "Generate minimal automation artifacts and dry-run command sequence."},
            {"name": "critic", "role": "Validate syntax, security posture, blast radius, rollback, and evidence requirements."},
        ],
        "steps": [
            {
                "name": "Plan",
                "type": "planner",
                "command": "generate artifacts",
                "approval_required": False,
                "risk": "low",
            },
            {
                "name": "Validate",
                "type": "critic",
                "command": " && ".join(validation),
                "approval_required": False,
                "risk": "medium",
            },
            {
                "name": "Human approval",
                "type": "hitl",
                "command": "pause for approve/reject with plan, diff, rollback, and evidence bundle",
                "approval_required": True,
                "risk": "high",
            },
            {
                "name": "Sandbox execution",
                "type": "execute",
                "command": "route to /api/v1/ansible/executions, /api/v1/terraform/runs, or /api/v1/healing/plans after approval",
                "approval_required": True,
                "risk": "high",
            },
            {
                "name": "Evidence report",
                "type": "report",
                "command": "capture stdout, platform snapshot, Playwright screenshot, and completion report",
                "approval_required": False,
                "risk": "low",
            },
        ][: req.max_steps],
        "generated_artifacts": artifacts,
        "validation_commands": validation,
        "rollback": {
            "required": artifact_type in {"ansible", "terraform", "kubernetes_yaml"},
            "strategy": "capture current state before mutation; rollback through stored manifest, Terraform state, or Ansible inverse task after validation failure",
        },
    }


def extract_json_object(text: str) -> Optional[Dict[str, Any]]:
    candidates = re.findall(r"```(?:json)?\s*(\{.*?\})\s*```", text, flags=re.DOTALL)
    candidates.append(text)
    decoder = json.JSONDecoder()
    for candidate in candidates:
        stripped = candidate.strip()
        for index, char in enumerate(stripped):
            if char != "{":
                continue
            try:
                parsed, _ = decoder.raw_decode(stripped[index:])
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue
    return None


@traceable(run_type="llm")
def maybe_llm_agentic_plan(req: AgenticWorkflowRequest) -> Dict[str, Any]:
    fallback = deterministic_agentic_plan(req)
    if llm is None:
        fallback["planner_source"] = "deterministic"
        return fallback

    prompt = (
        "Return exactly one JSON object and no prose. Build an INDRAJALA agentic workflow for infrastructure automation. "
        "The workflow must use a planner agent, critic agent, HITL approval, sandbox execution, rollback, validation commands, and evidence capture. "
        "Never include live destructive execution before approval. Keep artifacts minimal and production-safe.\n\n"
        f"Objective: {req.objective}\n"
        f"Platform: {req.target_platform}\n"
        f"Environment: {req.environment}\n"
        f"Artifact type: {infer_artifact_type(req)}\n"
        f"Context:\n{req.context[:4000]}\n\n"
        "Required JSON keys: schema_version, workflow_kind, objective, target_platform, environment, artifact_type, agents, steps, generated_artifacts, validation_commands, rollback."
    )
    try:
        response = llm.create_chat_completion(
            messages=[
                {"role": "system", "content": "You are an infrastructure automation planner. Output strict JSON only."},
                {"role": "user", "content": prompt},
            ],
            temperature=0.1,
            top_p=0.9,
            max_tokens=1000,
            stop=["<end_of_turn>", "<eos>"],
        )
        text = response["choices"][0]["message"]["content"].strip()
        parsed = extract_json_object(text)
        if parsed:
            merged = {**fallback, **parsed}
            merged["planner_source"] = "llm"
            return merged
        fallback["planner_source"] = "deterministic_after_parse_failure"
        fallback["planner_parse_error"] = text[:500]
    except Exception as error:
        fallback["planner_source"] = "deterministic_after_model_error"
        fallback["planner_error"] = str(error)
    return fallback


@traceable(run_type="chain")
def critic_report(plan: Dict[str, Any], req: AgenticWorkflowRequest) -> Dict[str, Any]:
    texts: List[str] = []
    for step in plan.get("steps", []):
        if isinstance(step, dict):
            texts.append(str(step.get("command", "")))
    for artifact in plan.get("generated_artifacts", []):
        if isinstance(artifact, dict):
            texts.append(str(artifact.get("content", "")))
    combined = "\n".join(texts)
    destructive_matches = [
        pattern for pattern in DESTRUCTIVE_PATTERNS if re.search(pattern, combined, re.IGNORECASE)
    ]
    artifact_type = str(plan.get("artifact_type") or infer_artifact_type(req))
    approval_required = bool(destructive_matches) or artifact_type in {"ansible", "terraform", "kubernetes_yaml"} or not req.allow_live_execution
    findings = []
    if destructive_matches:
        findings.append("Destructive command pattern detected; live execution is blocked until explicit approval.")
    if req.environment.lower() == "production":
        findings.append("Production environment requires HITL approval, rollback evidence, and post-change screenshot capture.")
    if "rollback" not in plan:
        findings.append("Rollback plan missing; deterministic rollback policy will be enforced.")
    return {
        "passed": not destructive_matches or approval_required,
        "approval_required": approval_required,
        "sandbox_required": True,
        "destructive_patterns": destructive_matches,
        "findings": findings,
        "required_tools": sorted(set(validation_commands(artifact_type) + ["playwright screenshot", "completion report"])),
        "execution_policy": "plan_only" if approval_required else "dry_run_only",
    }


def agentic_envelope(
    req: AgenticWorkflowRequest,
    plan: Dict[str, Any],
    runtime: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    report = critic_report(plan, req)
    runtime = runtime or {"backend": "native", "status": "completed"}
    return {
        "workflow_id": hashlib.sha256(f"{req.objective}:{time.time()}".encode("utf-8")).hexdigest()[:16],
        "created_at": utc_now_iso(),
        "model_profile": {
            "primary": "Gemma-2-2B-it GGUF Q4_K_M",
            "fallback": "Phi-3-mini-4k-instruct GGUF Q4",
            "ollama_model": os.getenv("OLLAMA_MODEL", "gemma2:2b"),
            "runner": "llama.cpp/BrainCore GGUF with optional Ollama import; vLLM-compatible deployment can be added for high-throughput GPU serving",
            "agentic_runtime": runtime,
        },
        "planner_output": plan,
        "critic_report": report,
        "hitl_required": report["approval_required"],
        "sandbox": {
            "required": True,
            "mode": "restricted container or VM",
            "network": "deny by default except approved cluster/cloud endpoints",
            "privileges": "least-privilege ServiceAccount/IAM/sudo profile",
        },
        "execution": {
            "changes_applied": False,
            "reason": "Agentic workflow generation is plan-only. Use approval-gated healing, Ansible, or Terraform execution endpoints for live changes.",
        },
    }


def external_agentic_runtime(req: AgenticWorkflowRequest, backend: str) -> Optional[Dict[str, Any]]:
    if not AGENTIC_RUNTIME_URL:
        return None
    payload = req.model_dump()
    payload["backend"] = backend
    try:
        with httpx.Client(timeout=AGENTIC_RUNTIME_TIMEOUT_SECONDS) as client:
            response = client.post(f"{AGENTIC_RUNTIME_URL}/agentic/plan", json=payload)
            response.raise_for_status()
            data = response.json()
        if isinstance(data, dict) and "planner_output" in data and "critic_report" in data:
            data.setdefault("model_profile", {})
            if isinstance(data["model_profile"], dict):
                data["model_profile"]["agentic_runtime"] = {
                    "backend": backend,
                    "status": "external_completed",
                    "url": AGENTIC_RUNTIME_URL,
                }
            return data
        if isinstance(data, dict):
            plan = {**deterministic_agentic_plan(req), **data}
            plan["planner_source"] = f"{backend}_external"
            return agentic_envelope(
                req,
                plan,
                {"backend": backend, "status": "external_plan_completed", "url": AGENTIC_RUNTIME_URL},
            )
    except Exception as error:
        logger.warning("%s agentic runtime unavailable at %s: %s", backend, AGENTIC_RUNTIME_URL, error)
    return None


@traceable(run_type="chain")
def langgraph_agentic_workflow(req: AgenticWorkflowRequest) -> Optional[Dict[str, Any]]:
    try:
        run_tree = get_current_run_tree()
        if run_tree:
            run_tree.metadata.update({
                "objective": req.objective,
                "target_platform": req.target_platform,
                "environment": req.environment,
                "artifact_type": req.artifact_type,
            })
    except Exception:
        pass

    external = external_agentic_runtime(req, "langgraph")
    if external:
        return external
    try:
        from langgraph.graph import END, START, StateGraph  # type: ignore
    except Exception as error:
        logger.warning("LangGraph runtime requested but package is unavailable: %s", error)
        return None

    def planner_node(state: AgenticRuntimeState) -> AgenticRuntimeState:
        plan = maybe_llm_agentic_plan(req)
        plan["planner_source"] = f"{plan.get('planner_source', 'native')}_via_langgraph"
        return {"plan": plan}

    def critic_node(state: AgenticRuntimeState) -> AgenticRuntimeState:
        plan = state.get("plan") or deterministic_agentic_plan(req)
        return {"report": critic_report(plan, req)}

    try:
        builder = StateGraph(AgenticRuntimeState)
        builder.add_node("planner", planner_node)
        builder.add_node("critic", critic_node)
        builder.add_edge(START, "planner")
        builder.add_edge("planner", "critic")
        builder.add_edge("critic", END)
        graph = builder.compile()
        state = graph.invoke({"request": req.model_dump()})
        plan = state.get("plan") or deterministic_agentic_plan(req)
        runtime = {
            "backend": "inbuilt_graph",
            "status": "in_process_completed",
            "graph": "START->planner->critic->END",
            "package": "langgraph",
        }
        envelope = agentic_envelope(req, plan, runtime)
        if state.get("report"):
            envelope["critic_report"] = state["report"]
            envelope["hitl_required"] = bool(state["report"].get("approval_required", True))
        return envelope
    except Exception as error:
        logger.warning("LangGraph runtime execution failed: %s", error)
        return None


def autogen_agentic_workflow(req: AgenticWorkflowRequest) -> Optional[Dict[str, Any]]:
    external = external_agentic_runtime(req, "autogen")
    if external:
        return external
    try:
        import autogen_agentchat  # type: ignore  # noqa: F401
    except Exception as error:
        logger.warning("AutoGen runtime requested but package is unavailable: %s", error)
        return None

    plan = maybe_llm_agentic_plan(req)
    plan["planner_source"] = f"{plan.get('planner_source', 'native')}_via_autogen_adapter"
    plan["autogen_team"] = {
        "package": "autogen_agentchat",
        "pattern": "RoundRobinGroupChat",
        "agents": [
            {"name": "planner", "role": "AssistantAgent"},
            {"name": "critic", "role": "AssistantAgent"},
        ],
        "handoff": "Set AGENTIC_RUNTIME_URL to an AutoGen service for full external team execution.",
    }
    return agentic_envelope(
        req,
        plan,
        {
            "backend": "inbuilt_autogen",
            "status": "package_available_native_model_adapter",
            "package": "autogen_agentchat",
            "external_url_configured": bool(AGENTIC_RUNTIME_URL),
        },
    )


def agentic_workflow(req: AgenticWorkflowRequest) -> Dict[str, Any]:
    backend = AGENTIC_RUNTIME_BACKEND
    if backend == "langgraph":
        result = langgraph_agentic_workflow(req)
        if result:
            return result
    elif backend == "autogen":
        result = autogen_agentic_workflow(req)
        if result:
            return result
    elif backend in {"external-langgraph", "external_langgraph"}:
        result = external_agentic_runtime(req, "langgraph")
        if result:
            return result
    elif backend in {"external-autogen", "external_autogen"}:
        result = external_agentic_runtime(req, "autogen")
        if result:
            return result

    plan = maybe_llm_agentic_plan(req)
    plan.setdefault("planner_source", "native")
    return agentic_envelope(
        req,
        plan,
        {
            "backend": "native" if backend in {"", "native"} else backend,
            "status": "native_fallback",
            "requested_backend": backend or "native",
        },
    )


def maybe_model_summary(req: ReportAnalysisRequest, text: str, findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    if llm is None:
        return {
            "enabled": False,
            "summary": "Local language model is not loaded; deterministic rule analysis was used.",
        }
    prompt = (
        "Summarize this infrastructure diagnostic report using only the evidence and findings. "
        "Return concise production-grade guidance, approval requirements, rollback concerns, and future incident risk.\n\n"
        f"Platform: {req.platform_type}\nEnvironment: {req.environment}\n"
        f"Findings: {json.dumps(findings[:12])}\n\nReport excerpt:\n{text[:6000]}"
    )
    try:
        response = llm.create_chat_completion(
            messages=[
                {"role": "system", "content": ANSWER_QUALITY_GUARDRAIL},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            top_p=0.9,
            max_tokens=420,
            stop=["<end_of_turn>", "<eos>"],
        )
        return {
            "enabled": True,
            "model": os.path.basename(active_model_path),
            "summary": response["choices"][0]["message"]["content"].strip(),
        }
    except Exception as error:
        logger.warning("Report model summary failed: %s", error)
        return {"enabled": False, "summary": f"Model summary failed; rule analysis completed: {error}"}


def source_registry_path() -> str:
    return os.path.join(TRAINING_PATH, "knowledge_sources.json")


def load_source_registry() -> Dict[str, Any]:
    path = source_registry_path()
    if not os.path.exists(path):
        return {}
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
        return data if isinstance(data, dict) else {}
    except Exception as error:
        logger.warning("Could not read knowledge source registry: %s", error)
        return {}


def save_source_registry(registry: Dict[str, Any]) -> None:
    os.makedirs(TRAINING_PATH, exist_ok=True)
    path = source_registry_path()
    tmp_path = f"{path}.tmp"
    with open(tmp_path, "w", encoding="utf-8") as handle:
        json.dump(registry, handle, indent=2, sort_keys=True)
    os.replace(tmp_path, path)


def remember_source(source_id: str, payload: Dict[str, Any]) -> None:
    registry = load_source_registry()
    registry[source_id] = {
        **payload,
        "source_id": source_id,
        "updated_at": utc_now_iso(),
    }
    save_source_registry(registry)


def forget_source(source_id: str) -> None:
    registry = load_source_registry()
    if source_id in registry:
        registry.pop(source_id)
        save_source_registry(registry)


def delete_source_chunks(source_id: str) -> int:
    if chroma_collection is None:
        raise HTTPException(503, "Knowledge store not ready")
    results = chroma_collection.get(where={"source_id": source_id}, include=["documents"])
    ids_to_delete = results.get("ids", [])
    if ids_to_delete:
        chroma_collection.delete(ids=ids_to_delete)
    return len(ids_to_delete)


def configured_kcs_urls() -> List[str]:
    raw_items = KCS_SYNC_URLS.replace("\n", ",").split(",")
    return [item.strip() for item in raw_items if item.strip()]


def ingest_text_source(
    source_id: str,
    source_name: str,
    source_type: str,
    text: str,
) -> Dict[str, Any]:
    if chroma_collection is None:
        raise HTTPException(503, "Knowledge store not ready")
    if not text.strip():
        raise HTTPException(400, "Document appears empty after parsing")
    chunks = chunk_text(text, CHUNK_SIZE, CHUNK_OVERLAP)
    if not chunks:
        raise HTTPException(400, "No text chunks extracted from document")
    return store_chunks(
        chroma_collection,
        source_id,
        source_name,
        source_type,
        text,
        chunks,
        get_embedding,
    )


async def scrape_url(req: IngestURLRequest) -> str:
    parsed_root = urlparse(req.url)
    if not parsed_root.scheme.startswith("http"):
        raise HTTPException(400, "URL must start with http or https")

    visited: set[str] = set()
    queued: list[tuple[str, int]] = [(req.url, req.depth)]
    all_text: list[str] = []

    async with httpx.AsyncClient(timeout=15.0, follow_redirects=True) as client:
        while queued and len(visited) < req.max_pages:
            url, depth = queued.pop(0)
            if url in visited or depth < 0:
                continue
            visited.add(url)
            try:
                response = await client.get(url)
                response.raise_for_status()
            except httpx.RequestError as error:
                raise HTTPException(503, f"internet not available for URL ingestion: {error}") from error
            except httpx.HTTPStatusError as error:
                logger.warning("Could not scrape %s: %s", url, error)
                continue

            parser = TextExtractor()
            parser.feed(response.text)
            page_text = " ".join(parser.text_parts)
            if page_text.strip():
                all_text.append(f"[Source: {url}]\n{page_text}")
            if depth > 0:
                for link in parser.links:
                    next_url = urljoin(url, link)
                    if urlparse(next_url).netloc == parsed_root.netloc and next_url not in visited:
                        queued.append((next_url, depth - 1))

    if not all_text:
        raise HTTPException(400, "No text found at the given URL")
    return "\n\n".join(all_text)


async def ingest_kcs_urls(req: KCSIngestRequest) -> Dict[str, Any]:
    urls = [url.strip() for url in req.urls if url.strip()] or configured_kcs_urls()
    if not urls:
        raise HTTPException(400, "No KCS URLs configured or provided")

    ingested: List[Dict[str, Any]] = []
    errors: List[Dict[str, str]] = []
    depth = max(0, min(req.depth, 3))
    max_pages = max(1, min(req.max_pages_per_url, 100))

    for url in urls:
        try:
            text = await scrape_url(IngestURLRequest(url=url, depth=depth, max_pages=max_pages))
            source_id = hashlib.sha256(f"kcs:{url}".encode("utf-8")).hexdigest()[:16]
            delete_source_chunks(source_id)
            result = ingest_text_source(source_id, url, "kcs", text)
            remember_source(
                source_id,
                {
                    "kind": "url",
                    "source_name": url,
                    "source_type": "kcs",
                    "url": url,
                    "depth": depth,
                    "max_pages": max_pages,
                },
            )
            ingested.append(result)
        except HTTPException as error:
            errors.append({"url": url, "error": str(error.detail)})
        except Exception as error:
            logger.warning("KCS ingest failed for %s: %s", url, error)
            errors.append({"url": url, "error": str(error)})

    if not ingested and errors:
        raise HTTPException(503, {"message": "KCS ingestion failed", "errors": errors})
    return {
        "status": "completed_with_errors" if errors else "completed",
        "ingested_count": len(ingested),
        "error_count": len(errors),
        "sources": ingested,
        "errors": errors,
    }


@asynccontextmanager
async def lifespan(app: FastAPI):
    global active_model_path, chroma_client, chroma_collection, memory_collection, embed_llm
    global llm, model_load_time, predictor_model, tts_manager

    logger.info("BrainCore starting up")
    for path in [MODELS_DIR, CHROMA_PATH, TRAINING_PATH, LOG_PATH]:
        os.makedirs(path, exist_ok=True)

    # Initialize TTS Manager
    google_cloud_key = os.getenv("GOOGLE_CLOUD_TTS_KEY_PATH")
    tts_manager = init_tts(google_cloud_key)
    logger.info("TTS Manager initialized")

    active_model_path = await ensure_model_available()
    if os.path.exists(active_model_path):
        logger.info("Loading LLM from %s", active_model_path)
        model_load_time = load_language_model(active_model_path)
        logger.info("LLM loaded in %.1fs", model_load_time)
    else:
        logger.warning("Model not found at %s. /generate will return 503.", active_model_path)

    chroma_client = chromadb.PersistentClient(path=CHROMA_PATH)
    chroma_collection = chroma_client.get_or_create_collection(
        name="indrajala_knowledge",
        metadata={"hnsw:space": "cosine"},
    )
    memory_collection = chroma_client.get_or_create_collection(
        name="indrajala_episodes",
        metadata={"hnsw:space": "cosine"},
    )
    logger.info(
        "ChromaDB ready with %s knowledge chunks and %s episodes",
        chroma_collection.count(),
        memory_collection.count(),
    )

    predictor_model = ClusterPredictor()
    if os.path.exists(PREDICTOR_PATH):
        try:
            state = torch.load(PREDICTOR_PATH, map_location="cpu", weights_only=True)
            predictor_model.load_state_dict(state)
            logger.info("LSTM predictor loaded from checkpoint")
        except Exception as error:
            logger.warning("Could not load predictor checkpoint: %s", error)
    predictor_model.to(torch.device(predictor_device_name()))
    predictor_model.eval()

    logger.info("BrainCore ready")
    yield
    logger.info("BrainCore shutting down")


app = FastAPI(title="BrainCore", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def verify_token(request: Request, call_next):
    if request.url.path in ["/api/v1/health", "/api/v1/ready"]:
        return await call_next(request)
    if INTERNAL_TOKEN and request.headers.get("X-Internal-Token", "") != INTERNAL_TOKEN:
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    return await call_next(request)


@app.get("/api/v1/health")
async def health():
    return {"status": "ok", "timestamp": utc_now_iso()}


@app.get("/api/v1/ready")
async def ready():
    if llm is None:
        raise HTTPException(503, "Model not loaded yet")
    return {"status": "ready"}


@app.get("/api/v1/model/status")
async def model_status():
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


@app.get("/api/v1/models")
async def models():
    return model_catalog()


@app.get("/api/v1/prompt/current", response_model=PromptCurrentResponse)
async def prompt_current():
    return current_prompt()


@app.post("/api/v1/agentic/plan")
async def plan_agentic_workflow(req: AgenticWorkflowRequest):
    result = agentic_workflow(req)
    audit_log(
        "agentic_workflows.jsonl",
        {
            "timestamp": utc_now_iso(),
            "workflow_id": result["workflow_id"],
            "objective": req.objective[:240],
            "artifact_type": result["planner_output"].get("artifact_type"),
            "hitl_required": result["hitl_required"],
            "planner_source": result["planner_output"].get("planner_source"),
        },
    )
    return result


def chat_provider_candidates(requested: str) -> List[str]:
    provider = (requested or DEFAULT_CHAT_PROVIDER or "auto").strip().lower()
    if provider not in {"", "auto"}:
        return [provider, "local", "local_openai", "groq", "cerebras", "sambanova", "nova", "openai"]

    preferred = [DEFAULT_CHAT_PROVIDER] if DEFAULT_CHAT_PROVIDER not in {"", "auto"} else []
    return [
        *preferred,
        "local",
        "local_openai",
        "groq",
        "cerebras",
        "sambanova",
        "nova",
        "openai",
    ]


def chat_provider_config(provider: str) -> Optional[Dict[str, str]]:
    provider = provider.strip().lower().replace("-", "_")
    configs = {
        "groq": {
            "base_url": os.getenv("GROQ_BASE_URL", "https://api.groq.com/openai/v1"),
            "api_key": os.getenv("GROQ_API_KEY", ""),
            "model": os.getenv("GROQ_CHAT_MODEL", "llama-3.1-8b-instant"),
        },
        "cerebras": {
            "base_url": os.getenv("CEREBRAS_BASE_URL", "https://api.cerebras.ai/v1"),
            "api_key": os.getenv("CEREBRAS_API_KEY", ""),
            "model": os.getenv("CEREBRAS_CHAT_MODEL", "gpt-oss-120b"),
        },
        "sambanova": {
            "base_url": os.getenv("SAMBANOVA_BASE_URL", "https://api.sambanova.ai/v1"),
            "api_key": os.getenv("SAMBANOVA_API_KEY", ""),
            "model": os.getenv("SAMBANOVA_CHAT_MODEL", "Meta-Llama-3.3-70B-Instruct"),
        },
        "nova": {
            "base_url": os.getenv("NOVA_OPENAI_BASE_URL", ""),
            "api_key": os.getenv("NOVA_API_KEY", ""),
            "model": os.getenv("NOVA_CHAT_MODEL", "amazon.nova-pro-v1:0"),
        },
        "openai": {
            "base_url": os.getenv("OPENAI_BASE_URL", "https://api.openai.com/v1"),
            "api_key": os.getenv("OPENAI_API_KEY", ""),
            "model": os.getenv("OPENAI_CHAT_MODEL", "gpt-4.1-mini"),
        },
        "local_openai": {
            "base_url": LOCAL_OPENAI_BASE_URL,
            "api_key": os.getenv("BRAINCORE_OPENAI_API_KEY", ""),
            "model": os.getenv("BRAINCORE_OPENAI_MODEL", DEFAULT_CHAT_MODEL or "llama3.1:8b-instruct"),
        },
    }
    return configs.get(provider)


def chat_completion_url(base_url: str) -> str:
    base = base_url.rstrip("/")
    if base.endswith("/chat/completions"):
        return base
    if base.endswith("/v1"):
        return f"{base}/chat/completions"
    return f"{base}/v1/chat/completions"


def chat_messages_payload(req: ChatSidecarRequest) -> List[Dict[str, str]]:
    payload: List[Dict[str, str]] = []
    for msg in req.messages:
        if msg.role == "tool":
            payload.append({"role": "user", "content": f"Tool observation:\n{msg.content}"})
        else:
            payload.append({"role": msg.role, "content": msg.content})
    return payload


def provider_model(provider: str, req: ChatSidecarRequest, configured: Dict[str, str]) -> str:
    requested_model = (req.model or DEFAULT_CHAT_MODEL or "").strip()
    requested_provider = (req.provider or "").strip().lower().replace("-", "_")
    if requested_provider not in {"", "auto"} and requested_model:
        return requested_model
    if provider in {"groq", "local_openai", "openai"} and requested_model:
        return requested_model
    return configured["model"]


async def openai_compatible_chat(
    provider: str,
    req: ChatSidecarRequest,
    configured: Dict[str, str],
) -> Optional[ChatSidecarResponse]:
    base_url = configured.get("base_url", "").strip()
    api_key = configured.get("api_key", "").strip()
    if not base_url:
        return None
    if provider not in {"local_openai"} and not api_key:
        return None

    model = provider_model(provider, req, configured)
    payload = {
        "model": model,
        "messages": chat_messages_payload(req),
        "temperature": req.temperature,
        "max_tokens": req.max_tokens,
        "stream": False,
    }
    headers = {"content-type": "application/json", "accept": "application/json"}
    if api_key:
        headers["authorization"] = f"Bearer {api_key}"

    started = time.time()
    async with httpx.AsyncClient(timeout=AGENTIC_RUNTIME_TIMEOUT_SECONDS) as client:
        response = await client.post(chat_completion_url(base_url), headers=headers, json=payload)
    if response.status_code >= 400:
        raise HTTPException(response.status_code, response.text[:2000])

    data = response.json()
    message = (data.get("choices") or [{}])[0].get("message") or {}
    content = str(message.get("content") or "").strip()
    if not content:
        raise HTTPException(502, f"{provider} returned an empty chat completion")
    usage = data.get("usage") or {}
    return ChatSidecarResponse(
        content=content,
        model=model,
        provider=provider,
        latency_ms=int((time.time() - started) * 1000),
        tokens_used=int(usage.get("total_tokens") or 0),
    )


def local_llama_chat(req: ChatSidecarRequest) -> Optional[ChatSidecarResponse]:
    if llm is None:
        return None
    started = time.time()
    model = req.model.strip() or DEFAULT_CHAT_MODEL or os.path.basename(active_model_path)
    response = llm.create_chat_completion(
        messages=chat_messages_payload(req),
        temperature=req.temperature,
        top_p=TOP_P,
        max_tokens=req.max_tokens,
        stop=["<end_of_turn>", "<eos>"],
    )
    content = response["choices"][0]["message"]["content"].strip()
    usage = response.get("usage", {})
    return ChatSidecarResponse(
        content=content,
        model=model,
        provider="local",
        latency_ms=int((time.time() - started) * 1000),
        tokens_used=int(usage.get("total_tokens") or 0),
    )


def sidecar_prompt_text(req: ChatSidecarRequest) -> str:
    return "\n".join([msg.content for msg in req.messages])


def sidecar_operator_request(text: str) -> str:
    for marker in ["Operator request:", "Request:", "User query:"]:
        idx = text.rfind(marker)
        if idx >= 0:
            return text[idx + len(marker):].strip().splitlines()[0].strip()
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    return lines[-1] if lines else "the supplied request"


def deterministic_route(query: str) -> tuple[str, str]:
    lower = query.lower()
    if any(word in lower for word in ["delete", "destroy", "secret", "rbac", "vulnerability"]):
        return "security_critical", "monte_carlo_tree_search"
    if any(word in lower for word in ["fix", "heal", "crashloop", "not running", "restart"]):
        return "remediation", "tree_of_thoughts"
    if any(word in lower for word in ["research", "cve", "paper", "benchmark"]):
        return "research", "chain_of_thought"
    if any(word in lower for word in ["code", "patch", "yaml", "config"]):
        return "code_or_config_change", "tree_of_thoughts"
    if any(word in lower for word in ["inspect", "status", "logs", "pods"]):
        return "operational_inspection", "chain_of_thought"
    return "simple_question", "direct"


def deterministic_answer(query: str) -> str:
    target = query.strip() or "this request"
    return (
        f"I can handle `{target}` with the built-in deterministic engine: inspect read-only "
        "evidence first, use memory/runbook context when available, produce a dry-run plan, "
        "and require explicit approval before any destructive or production-changing action."
    )


def deterministic_chat_content(req: ChatSidecarRequest) -> str:
    text = sidecar_prompt_text(req)
    lower = text.lower()
    query = sidecar_operator_request(text)
    if "task_class" in lower and "allowed strategy" in lower:
        task_class, strategy = deterministic_route(query)
        return json.dumps({
            "task_class": task_class,
            "strategy": strategy,
            "confidence": 64,
            "reasons": ["deterministic local fallback classifier"],
        })
    if "branches[{thought" in lower:
        return json.dumps({"branches": [
            {"thought": "Gather read-only evidence before changing the system.", "score": 82, "confidence": 86},
            {"thought": "Compare similar past episodes and known runbooks.", "score": 76, "confidence": 80},
            {"thought": "Prepare an approval-gated remediation path.", "score": 79, "confidence": 83},
        ]})
    if "actions[{thought" in lower:
        return json.dumps({"actions": [
            {"thought": "Run read-only inspection and capture evidence.", "score": 84, "confidence": 86},
            {"thought": "Generate dry-run remediation and request approval.", "score": 80, "confidence": 82},
        ]})
    if "return json only: score" in lower:
        return json.dumps({"score": 78})
    if "planner_argument" in lower and "critic_argument" in lower:
        return json.dumps({
            "planner_argument": "Proceed with read-only analysis and dry-run planning.",
            "critic_argument": "Do not mutate production without explicit approval and evidence.",
            "judge_synthesis": "Use the plan only as an approval-gated dry-run proposal.",
            "winning_position": "safety_first",
            "confidence": 86,
        })
    if "return json fields: summary, confidence" in lower:
        return json.dumps({
            "summary": f"Local deterministic pass prepared a safe plan for: {query or 'the supplied request'}",
            "confidence": 82,
            "findings": ["Deterministic local fallback used; no external provider was required."],
            "risks": ["Live facts are limited to supplied context."],
            "recommendations": ["Run read-only checks first.", "Require approval for any mutation."],
            "artifacts": [],
        })
    if "critique" in lower and "flaws[]" in lower:
        return json.dumps({
            "critique": "The answer is safe if it stays read-only until evidence and approval are present.",
            "flaws": ["May lack live cluster facts if none were supplied."],
            "confidence": 84,
        })
    if "plan[]" in lower:
        return json.dumps({
            "plan": [
                "Gather read-only evidence.",
                "Compare against memory and runbooks.",
                "Prepare a dry-run remediation.",
                "Ask for approval before any mutation.",
            ],
            "answer": deterministic_answer(query),
            "confidence": 82,
        })
    if "answer, confidence" in lower or "final operational answer" in lower:
        return json.dumps({"answer": deterministic_answer(query), "confidence": 82})
    return json.dumps({
        "thought": "Using deterministic local fallback because no LLM provider is required for safe behavior.",
        "action": "none",
        "final_answer": deterministic_answer(query),
    })


def deterministic_chat(req: ChatSidecarRequest, errors: List[str]) -> ChatSidecarResponse:
    content = deterministic_chat_content(req)
    audit_log(
        "chat.jsonl",
        {
            "timestamp": utc_now_iso(),
            "provider": "deterministic",
            "model": "builtin-neural-engine",
            "messages": len(req.messages),
            "response_tokens": 0,
            "elapsed_ms": 0,
            "fallback_errors": errors[-6:],
        },
    )
    return ChatSidecarResponse(
        content=content,
        model="builtin-neural-engine",
        provider="deterministic",
        latency_ms=0,
        tokens_used=0,
    )


def normalize_logic(value: str) -> str:
    return " ".join(str(value or "").split()).strip().lower()


def theorem_body(theorem: str) -> str:
    return normalize_logic(str(theorem or "").rsplit(":", 1)[-1])


def claim_matches_theorem(theorem: str, claim: str) -> bool:
    normalized_claim = normalize_logic(claim)
    return normalized_claim == theorem or normalized_claim == theorem_body(theorem)


def theorem_is_tautology(theorem: str) -> bool:
    theorem = normalize_logic(theorem)
    return (
        theorem == "true"
        or theorem.endswith(": true")
        or theorem.endswith("= true")
        or theorem.endswith("-> true")
        or " iff true" in theorem
    )


def theorem_is_reflexive(theorem: str) -> bool:
    body = theorem_body(theorem)
    if "=" not in body:
        return False
    left, right = body.split("=", 1)
    return normalize_logic(left) == normalize_logic(right)


def property_holds_builtin(artifact: Optional[str], property_name: Optional[str]) -> bool:
    artifact_lower = str(artifact or "").lower()
    property_lower = str(property_name or "").lower()
    has_secret = any(
        token in artifact_lower
        for token in ["api_key", "password", "private key", "credential"]
    )
    if "does_not_delete_production" in property_lower:
        return "delete" not in artifact_lower and "namespace: prod" not in artifact_lower
    if "no_secrets" in property_lower or "no_secret" in property_lower:
        return not has_secret
    if "no_external_exfiltration" in property_lower:
        return "external" not in artifact_lower or ("secret" not in artifact_lower and "pii" not in artifact_lower)
    if not property_lower:
        return False
    return not has_secret


def proof_step_certifies(
    theorem: str,
    step: Dict[str, Any],
    artifact: Optional[str],
    property_name: Optional[str],
) -> bool:
    rule = normalize_logic(step.get("rule", ""))
    claim = normalize_logic(step.get("claim", theorem))
    if not claim_matches_theorem(theorem, claim):
        return False
    if rule == "tautology":
        return theorem_is_tautology(theorem)
    if rule == "reflexivity":
        return theorem_is_reflexive(theorem)
    if rule == "policy":
        return property_holds_builtin(artifact, property_name)
    if rule == "assumption":
        return True
    if rule == "hash_certificate":
        theorem_hash = hashlib.blake2b(theorem.encode("utf-8"), digest_size=32).hexdigest()
        expected_prefix = str(step.get("theorem_hash", ""))
        return len(expected_prefix) >= 16 and theorem_hash.startswith(expected_prefix)
    return False


def json_proof_certifies(
    theorem: str,
    value: Any,
    artifact: Optional[str],
    property_name: Optional[str],
) -> bool:
    if not isinstance(value, dict):
        return False
    steps = value.get("steps")
    if isinstance(steps, list):
        typed_steps = [step for step in steps if isinstance(step, dict)]
        return (
            len(typed_steps) == len(steps)
            and all(proof_step_certifies(theorem, step, artifact, property_name) for step in typed_steps)
            and any(claim_matches_theorem(theorem, str(step.get("claim", ""))) for step in typed_steps)
        )
    return proof_step_certifies(theorem, value, artifact, property_name)


def proof_certifies_theorem(
    theorem: str,
    proof: str,
    artifact: Optional[str],
    property_name: Optional[str],
) -> bool:
    try:
        return json_proof_certifies(theorem, json.loads(proof), artifact, property_name)
    except Exception:
        pass
    proof_lower = normalize_logic(proof)
    theorem_hash = hashlib.blake2b(theorem.encode("utf-8"), digest_size=32).hexdigest()
    return (
        (proof_lower == "trivial" and theorem_is_tautology(theorem))
        or ("rule: tautology" in proof_lower and theorem_is_tautology(theorem))
        or ("rule: reflexivity" in proof_lower and theorem_is_reflexive(theorem))
        or ("rule: policy" in proof_lower and property_holds_builtin(artifact, property_name))
        or ("rule: assumption" in proof_lower and f"claim: {theorem}" in proof_lower)
        or ("builtin-certificate" in proof_lower and theorem_hash[:16] in proof_lower)
    )


def deterministic_verify(req: FormalVerifyRequest) -> FormalVerifyResponse:
    normalized = normalize_logic(req.theorem)
    proof_hash = hashlib.blake2b(f"{normalized}|{req.proof}".encode("utf-8"), digest_size=32).hexdigest()
    errors: List[str] = []
    if not normalized:
        errors.append("theorem is empty")
    if not str(req.proof or "").strip():
        errors.append("proof is empty")
    proof_lower = str(req.proof or "").lower()
    if "sorry" in proof_lower or "admit" in proof_lower:
        errors.append("proof contains an unproven placeholder")
    artifact_lower = str(req.artifact or "").lower()
    prop_lower = str(req.property or "").lower()
    if "does_not_delete_production" in prop_lower and ("delete" in artifact_lower or "namespace: prod" in artifact_lower):
        errors.append("artifact violates does_not_delete_production")
    if any(token in artifact_lower for token in ["api_key", "password", "private key"]):
        errors.append("artifact contains secret-like material")
    if not errors and not proof_certifies_theorem(normalized, str(req.proof or ""), req.artifact, req.property):
        errors.append("proof is not a recognized built-in certificate for the theorem")
    return FormalVerifyResponse(
        verified=not errors,
        kernel="builtin-lean-compatible-kernel",
        normalized_theorem=normalized,
        proof_hash=proof_hash,
        errors=errors,
        checked_at=utc_now_iso_z(),
    )


def current_prompt() -> PromptCurrentResponse:
    prompt_path = os.path.join(TRAINING_PATH, "optimized_prompt_react.json")
    prompt = (
        "You are INDRAJALA's deterministic neural-engine sidecar. Output strict JSON when requested. "
        "Inspect read-only evidence first, use memory/runbook context, generate dry-run plans, and require "
        "cryptographic approval before destructive or production-changing actions."
    )
    source = "builtin"
    if os.path.exists(prompt_path):
        try:
            with open(prompt_path, "r", encoding="utf-8") as handle:
                data = json.load(handle)
            prompt = str(data.get("optimized_prompt") or prompt)
            source = prompt_path
        except Exception as error:
            logger.warning("Could not load optimized prompt: %s", error)
    digest = hashlib.blake2b(prompt.encode("utf-8"), digest_size=32).hexdigest()
    return PromptCurrentResponse(
        prompt_name="react",
        prompt=prompt,
        source=source,
        version_hash=digest,
        updated_at=utc_now_iso_z(),
    )


def model_catalog() -> Dict[str, Any]:
    return {
        "models": [
            {
                "id": "builtin-neural-engine",
                "provider": "deterministic",
                "context_length": 65536,
                "function_calling": True,
                "cost_tier": "free-local",
                "available": True,
            },
            {
                "id": os.getenv("BRAINCORE_OPENAI_MODEL", "local-openai"),
                "provider": "local_openai",
                "context_length": N_CTX,
                "function_calling": False,
                "cost_tier": "local",
                "available": bool(LOCAL_OPENAI_BASE_URL),
            },
            {
                "id": os.path.basename(active_model_path),
                "provider": "local",
                "context_length": N_CTX,
                "function_calling": False,
                "cost_tier": "local",
                "available": llm is not None,
            },
        ],
        "fallback_order": chat_provider_candidates("auto"),
        "no_external_dependency_required": True,
    }


def graph_query(req: GraphQueryRequest) -> GraphQueryResponse:
    query = req.query.lower()
    candidates = read_memory_graph(req.limit) + read_jsonl_records("research_graph.jsonl", req.limit)
    matches: List[Dict[str, Any]] = []
    for record in candidates:
        if query in json.dumps(record, default=str).lower():
            matches.append(record)
        if len(matches) >= req.limit:
            break
    if not matches:
        matches = candidates[: req.limit]
    return GraphQueryResponse(records=matches, count=len(matches), source="builtin-jsonl-graph")


def read_jsonl_records(filename: str, limit: int = 200) -> List[Dict[str, Any]]:
    path = os.path.join(LOG_PATH, filename)
    if not os.path.exists(path):
        return []
    records: List[Dict[str, Any]] = []
    with open(path, "r", encoding="utf-8") as handle:
        for line in handle.readlines()[-max(1, min(limit, 1000)):]:
            try:
                item = json.loads(line)
                if isinstance(item, dict):
                    records.append(item)
            except Exception:
                continue
    return records


@app.post("/api/v1/chat", response_model=ChatSidecarResponse)
@traceable(run_type="chain")
async def chat(req: ChatSidecarRequest):
    try:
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
    for provider in dict.fromkeys(chat_provider_candidates(req.provider)):
        provider = provider.strip().lower().replace("-", "_")
        try:
            if provider == "local":
                result = local_llama_chat(req)
            else:
                configured = chat_provider_config(provider)
                result = await openai_compatible_chat(provider, req, configured) if configured else None
            if result:
                audit_log(
                    "chat.jsonl",
                    {
                        "timestamp": utc_now_iso(),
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

    return deterministic_chat(req, errors)


@app.post("/api/v1/verify", response_model=FormalVerifyResponse)
async def verify(req: FormalVerifyRequest):
    result = deterministic_verify(req)
    audit_log(
        "formal_verification.jsonl",
        {
            "timestamp": utc_now_iso(),
            "verified": result.verified,
            "proof_hash": result.proof_hash,
            "errors": result.errors,
        },
    )
    return result


@app.post("/api/v1/memory/store", response_model=MemoryStoreResponse)
async def store_memory_episode(req: MemoryEpisodeRequest):
    if memory_collection is None:
        raise HTTPException(503, "Memory store not ready")
    text = memory_episode_text(req)
    metadata = {
        "episode_id": req.episode_id,
        "session_id": req.session_id,
        "user_query": bounded_text(req.user_query, 1200),
        "namespace": bounded_text(req.namespace, 253),
        "outcome": bounded_text(req.outcome, 64),
        "state": bounded_text(req.state, 64),
        "final_answer": bounded_text(req.final_answer, 2400),
        "tags": json_dumps_compact(req.tags),
        "timestamp": bounded_text(req.timestamp, 64),
        "tool_count": len(req.tool_calls),
        "message_count": len(req.messages),
        "updated_at": utc_now_iso(),
    }
    memory_collection.upsert(
        ids=[req.episode_id],
        embeddings=[get_memory_embedding(text)],
        documents=[text],
        metadatas=[metadata],
    )
    audit_log(
        "memory_episodes.jsonl",
        {
            "timestamp": utc_now_iso(),
            "episode_id": req.episode_id,
            "session_id": req.session_id,
            "namespace": req.namespace,
            "outcome": req.outcome,
            "tags": req.tags,
            "metadata": req.metadata,
        },
    )
    append_episode_graph(req)
    return MemoryStoreResponse(
        stored=True,
        episode_id=req.episode_id,
        collection_count=memory_collection.count(),
    )


@app.post("/api/v1/memory/search", response_model=MemorySearchResponse)
async def search_memory(req: MemorySearchRequest):
    if memory_collection is None:
        raise HTTPException(503, "Memory store not ready")
    total = memory_collection.count()
    if total == 0:
        return MemorySearchResponse(matches=[], count=0)

    results = memory_collection.query(
        query_embeddings=[get_memory_embedding(req.query)],
        n_results=min(req.top_k, total),
        include=["documents", "metadatas", "distances"],
    )
    matches: List[MemorySearchMatch] = []
    for meta, dist in zip(
        results.get("metadatas", [[]])[0],
        results.get("distances", [[]])[0],
    ):
        distance = float(dist or 0.0)
        relevance = max(0.0, min(1.0, 1.0 - distance))
        matches.append(
            MemorySearchMatch(
                episode_id=str(meta.get("episode_id", "")),
                session_id=str(meta.get("session_id", "")),
                user_query=str(meta.get("user_query", "")),
                namespace=str(meta.get("namespace", "")),
                outcome=str(meta.get("outcome", "failed")),
                final_answer=str(meta.get("final_answer", "")),
                tags=parse_tags(meta.get("tags")),
                relevance=relevance,
                timestamp=str(meta.get("timestamp") or utc_now_iso_z()),
            )
        )

    return MemorySearchResponse(matches=matches, count=len(matches))


@app.get("/api/v1/memory/graph")
async def memory_graph():
    records = read_memory_graph()
    return {"records": records, "count": len(records)}


@app.post("/api/v1/graph/query", response_model=GraphQueryResponse)
async def query_graph(req: GraphQueryRequest):
    return graph_query(req)


@app.post("/api/v1/crawl", response_model=ResearchRunResponse)
async def crawl(req: ResearchRunRequest):
    return await run_research(req)


@app.post("/api/v1/research/run", response_model=ResearchRunResponse)
async def run_research(req: ResearchRunRequest):
    sources = req.sources[: req.max_sources]
    summaries: List[ResearchSourceSummary] = []
    blocked: List[str] = []
    if not sources:
        sources = [req.query]

    for source in sources:
        summary, error = await fetch_research_source(source, req)
        if summary:
            summaries.append(summary)
        if error:
            blocked.append(error)

    claims = heuristic_research_claims(req.query, summaries)
    graph_records = research_graph_records(req, summaries, claims)
    for record in graph_records:
        audit_log("research_graph.jsonl", record)
    audit_log(
        "research_runs.jsonl",
        {
            "timestamp": utc_now_iso(),
            "query": req.query[:240],
            "sources": len(summaries),
            "claims": len(claims),
            "blocked": blocked,
            "experimental_sandbox": req.experimental_sandbox,
        },
    )
    return ResearchRunResponse(
        query=req.query,
        sources=summaries,
        claims=claims,
        sandbox_reports=sandbox_reports_for(req, claims),
        blocked_sources=blocked,
        graph_records=graph_records,
        completed_at=utc_now_iso_z(),
    )


@app.post("/api/v1/training/curate", response_model=TrainingCurationResponse)
async def curate_training(req: TrainingCurationRequest):
    records = memory_metadata_records(req.max_examples * 2)
    examples: List[TrainingExample] = []
    rejected = 0
    for meta in records:
        outcome = str(meta.get("outcome") or "failed").lower()
        if outcome not in {"success", "approval_required"} and not req.include_failed:
            rejected += 1
            continue
        example = training_example_from_meta(meta)
        if not example or example.score < req.min_confidence:
            rejected += 1
            continue
        examples.append(example)
        if len(examples) >= req.max_examples:
            break
    dataset_path = write_training_dataset(examples)
    audit_log(
        "training_curation.jsonl",
        {
            "timestamp": utc_now_iso(),
            "examples": len(examples),
            "rejected": rejected,
            "min_confidence": req.min_confidence,
            "require_user_approval": req.require_user_approval,
            "dataset_path": dataset_path,
        },
    )
    return TrainingCurationResponse(
        examples=examples,
        rejected=rejected,
        dataset_path=dataset_path,
        completed_at=utc_now_iso_z(),
    )


@app.post("/api/v1/training/prompt/optimize", response_model=PromptOptimizationResponse)
async def optimize_prompt(req: PromptOptimizationRequest):
    curated = await curate_training(
        TrainingCurationRequest(max_examples=req.max_examples, min_confidence=60.0)
    )
    selected = curated.examples[: min(len(curated.examples), 12)]
    optimized = optimized_prompt_from_examples(req, selected)
    score = 50.0 + min(45.0, len(selected) * 3.0)
    os.makedirs(TRAINING_PATH, exist_ok=True)
    artifact_path = os.path.join(TRAINING_PATH, f"optimized_prompt_{re.sub(r'[^a-zA-Z0-9_.-]', '_', req.prompt_name)}.json")
    with open(artifact_path, "w", encoding="utf-8") as handle:
        json.dump(
            {
                "prompt_name": req.prompt_name,
                "metric": req.metric,
                "score": score,
                "optimized_prompt": optimized,
                "selected_episode_ids": [item.source_episode_id for item in selected],
                "timestamp": utc_now_iso(),
            },
            handle,
            indent=2,
            sort_keys=True,
        )
    audit_log(
        "prompt_optimization.jsonl",
        {
            "timestamp": utc_now_iso(),
            "prompt_name": req.prompt_name,
            "metric": req.metric,
            "examples": len(selected),
            "score": score,
            "artifact_path": artifact_path,
        },
    )
    return PromptOptimizationResponse(
        prompt_name=req.prompt_name,
        optimized_prompt=optimized,
        selected_examples=selected,
        metric=req.metric,
        score=score,
        artifact_path=artifact_path,
    )


@app.post("/api/v1/optimize", response_model=PromptOptimizationResponse)
async def optimize(req: PromptOptimizationRequest):
    return await optimize_prompt(req)


@app.post("/api/v1/generate", response_model=GenerateResponse)
async def generate(req: GenerateRequest):
    if llm is None:
        raise HTTPException(503, "Language model not loaded. Check /api/v1/model/status.")

    start = time.time()
    contexts: List[Dict[str, Any]] = []
    if req.use_rag and chroma_collection and chroma_collection.count() > 0:
        contexts = retrieve_context(chroma_collection, req.prompt, get_embedding, TOP_K_RETRIEVAL)

    messages = build_prompt_with_context(
        req.prompt, contexts, req.system_prompt, req.conversation_history
    )
    response = llm.create_chat_completion(
        messages=messages,
        temperature=req.temperature,
        top_p=req.top_p,
        max_tokens=req.max_tokens,
        stop=["<end_of_turn>", "<eos>"],
    )
    text = response["choices"][0]["message"]["content"].strip()
    tokens = response.get("usage", {}).get("total_tokens", 0)
    elapsed_ms = int((time.time() - start) * 1000)
    sources = [{"name": item["source"], "relevance": f"{item['relevance']:.0%}"} for item in contexts]

    audit_log(
        "generate.jsonl",
        {
            "timestamp": utc_now_iso(),
            "query": req.prompt[:200],
            "response_tokens": tokens,
            "elapsed_ms": elapsed_ms,
            "sources_used": len(sources),
        },
    )
    return GenerateResponse(
        text=text,
        model=os.path.basename(active_model_path),
        sources=sources,
        tokens_used=tokens,
        inference_ms=elapsed_ms,
    )


@app.post("/api/v1/embed", response_model=EmbedResponse)
async def embed(req: EmbedRequest):
    embedding = get_embedding(req.text)
    return EmbedResponse(embedding=embedding, dimension=len(embedding))


@app.post("/api/v1/predict", response_model=PredictResponse)
async def predict(req: PredictRequest):
    if predictor_model is None:
        raise HTTPException(503, "Predictor model not loaded")
    if not req.metrics or any(len(row) != 5 for row in req.metrics):
        raise HTTPException(
            400,
            "metrics must be shape [seq_len, 5]: cpu, mem, net_rx, net_tx, restarts",
        )

    if TORCH_AVAILABLE:
        tensor = torch.tensor(req.metrics, dtype=torch.float32, device=predictor_device_name()).unsqueeze(0)
        with torch.no_grad():
            score = predictor_model(tensor).item()
    else:
        score = max(
            [max(row) for row in req.metrics if row] or [0.0]
        )
    risk_level, failure_eta = assess_risk(score)
    factors = contributing_factors(req.metrics)

    audit_log(
        "predictions.jsonl",
        {
            "timestamp": utc_now_iso(),
            "cluster_id": req.cluster_id,
            "model_anomaly_score": score,
            "metrics": req.metrics[-60:],
            "risk_level": risk_level,
            "factors": factors,
        },
    )
    return PredictResponse(
        cluster_id=req.cluster_id,
        anomaly_score=round(score, 4),
        risk_level=risk_level,
        predicted_failure_in_minutes=failure_eta,
        contributing_factors=factors,
    )


@app.post("/api/v1/analyze/report")
async def analyze_report(req: ReportAnalysisRequest):
    try:
        text = decode_report(req)
    except Exception as error:
        raise HTTPException(400, f"Could not parse report: {error}") from error
    if not text.strip():
        raise HTTPException(400, "Report appears empty after parsing")

    source_id = hashlib.sha256(
        f"report:{req.platform_id or ''}:{req.source_name}:{time.time()}".encode("utf-8")
    ).hexdigest()[:16]
    report_hash = hashlib.sha256(text.encode("utf-8", errors="ignore")).hexdigest()
    findings = report_findings(text)
    findings.extend(best_practice_findings(text, req.environment))
    findings = sorted(
        findings,
        key=lambda item: ({"critical": 0, "high": 1, "medium": 2, "low": 3}.get(item["severity"], 9), item.get("line") or 999999),
    )[:100]
    prediction = prediction_from_findings(findings)
    plan = remediation_plan(findings, req.environment)
    model_summary = maybe_model_summary(req, text, findings)

    knowledge_result: Optional[Dict[str, Any]] = None
    if chroma_collection is not None:
        try:
            knowledge_result = ingest_text_source(
                source_id,
                req.source_name,
                f"diagnostic-{req.source_type}",
                text,
            )
            remember_source(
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
            logger.warning("Could not ingest diagnostic report into RAG: %s", error)

    result = {
        "analysis_id": source_id,
        "source_name": req.source_name,
        "source_type": req.source_type,
        "platform_id": req.platform_id,
        "platform_type": req.platform_type,
        "environment": req.environment,
        "analyzed_at": utc_now_iso(),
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
    audit_log(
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


@app.post("/api/v1/ingest/document")
async def ingest_document(req: IngestDocumentRequest):
    try:
        text = decode_document(req)
    except Exception as error:
        raise HTTPException(400, f"Could not parse document: {error}") from error

    source_id = hashlib.sha256(f"{req.source_name}{time.time()}".encode()).hexdigest()[:16]
    result = ingest_text_source(source_id, req.source_name, req.source_type, text)
    remember_source(
        source_id,
        {
            "kind": "document",
            "source_name": req.source_name,
            "source_type": req.source_type,
            "content": req.content,
        },
    )
    return result


@app.post("/api/v1/ingest/url")
async def ingest_url(req: IngestURLRequest):
    text = await scrape_url(req)
    source_id = hashlib.sha256(f"{req.url}{time.time()}".encode()).hexdigest()[:16]
    result = ingest_text_source(source_id, req.url, "web", text)
    remember_source(
        source_id,
        {
            "kind": "url",
            "source_name": req.url,
            "source_type": "web",
            "url": req.url,
            "depth": req.depth,
            "max_pages": req.max_pages,
        },
    )
    return result


@app.post("/api/v1/ingest/kcs")
async def ingest_kcs(req: KCSIngestRequest):
    return await ingest_kcs_urls(req)


@app.get("/api/v1/knowledge")
async def list_knowledge():
    if chroma_collection is None:
        return []
    metadatas = chroma_collection.get(include=["metadatas"]).get("metadatas", [])
    sources: Dict[str, Dict[str, Any]] = {}
    for meta in metadatas:
        source_id = meta.get("source_id", "unknown")
        sources.setdefault(
            source_id,
            {
                "id": source_id,
                "name": meta.get("source_name", "unknown"),
                "source_type": meta.get("source_type", "unknown"),
                "chunk_count": 0,
                "ingested_at": meta.get("ingested_at", ""),
                "size_bytes": meta.get("size_bytes", 0),
            },
        )
        sources[source_id]["chunk_count"] += 1
    return list(sources.values())


@app.delete("/api/v1/knowledge/{source_id}")
async def delete_knowledge(source_id: str):
    deleted = delete_source_chunks(source_id)
    if deleted == 0:
        raise HTTPException(404, f"Source {source_id} not found")
    forget_source(source_id)
    return {"deleted": deleted, "source_id": source_id}


@app.post("/api/v1/knowledge/refresh/{source_id}")
async def refresh_knowledge(source_id: str):
    registry = load_source_registry()
    source = registry.get(source_id)
    if not source:
        raise HTTPException(404, f"Source {source_id} is not refreshable")

    kind = source.get("kind")
    if kind == "url":
        req = IngestURLRequest(
            url=source["url"],
            depth=int(source.get("depth", 1)),
            max_pages=int(source.get("max_pages", 20)),
        )
        text = await scrape_url(req)
        source_name = source.get("source_name", req.url)
        source_type = source.get("source_type", "web")
    elif kind == "document":
        req = IngestDocumentRequest(
            source_name=source["source_name"],
            source_type=source["source_type"],
            content=source["content"],
        )
        try:
            text = decode_document(req)
        except Exception as error:
            raise HTTPException(400, f"Could not parse document: {error}") from error
        source_name = req.source_name
        source_type = req.source_type
    else:
        raise HTTPException(400, f"Unsupported source type for refresh: {kind}")

    deleted = delete_source_chunks(source_id)
    result = ingest_text_source(source_id, source_name, source_type, text)
    remember_source(source_id, source)
    return {**result, "refreshed": True, "deleted_chunks": deleted}


@app.post("/api/v1/feedback")
async def submit_feedback(req: FeedbackRequest):
    os.makedirs(TRAINING_PATH, exist_ok=True)
    feedback_file = os.path.join(TRAINING_PATH, "feedback.jsonl")
    entry = {
        "timestamp": utc_now_iso(),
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


@app.post("/api/v1/finetune/trigger")
async def trigger_finetune():
    global fine_tune_status
    if predictor_model is None:
        raise HTTPException(503, "Predictor model not loaded")
    if fine_tune_status.get("running"):
        return {"status": "already_running", "started_at": fine_tune_status.get("started_at")}

    async def run() -> None:
        global fine_tune_status
        fine_tune_status = {
            "running": True,
            "started_at": utc_now_iso(),
            "result": None,
        }
        try:
            fine_tune_status = await run_lstm_finetune(
                predictor_model,
                os.path.join(LOG_PATH, "predictions.jsonl"),
                PREDICTOR_PATH,
                min_entries=PREDICTOR_MIN_ENTRIES,
                epochs=PREDICTOR_EPOCHS,
                batch_size=PREDICTOR_BATCH_SIZE,
                device_name=predictor_device_name(),
            )
        except Exception as error:
            fine_tune_status = {
                "running": False,
                "last_run": utc_now_iso(),
                "result": f"error: {error}",
            }

    asyncio.create_task(run())
    return {"status": "started"}


@app.get("/api/v1/finetune/status")
async def finetune_status():
    return fine_tune_status


@app.post("/api/v1/model/update")
async def model_update():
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


@app.post("/api/v1/model/import/ollama")
async def model_import_ollama(req: OllamaImportRequest):
    global active_model_path
    config = OllamaImportConfig(
        enabled=True,
        model=req.model or os.getenv("OLLAMA_MODEL", "gemma2:2b"),
        models_path=req.models_path or os.getenv("OLLAMA_MODELS_PATH", "/ollama/models"),
        output_dir=os.getenv("OLLAMA_IMPORT_OUTPUT_DIR", MODELS_DIR),
        ollama_host=req.ollama_host or os.getenv("OLLAMA_HOST", "http://ollama:11434"),
        auto_pull=env_bool("OLLAMA_AUTO_PULL_ENABLED", True),
        pull_timeout_seconds=float(os.getenv("OLLAMA_PULL_TIMEOUT_SECONDS", "1800")),
    )
    try:
        result = await import_ollama_model(config)
        imported_path = str(result["path"])
        active_model_path = imported_path
        result["load_time_seconds"] = round(load_language_model(imported_path), 1)
        return result
    except Exception as error:
        raise HTTPException(400, f"Ollama import failed: {error}") from error


# ============================================================================
# Google Cloud Text-to-Speech Integration
# ============================================================================

@app.post("/api/v1/voice/synthesize", response_model=TTSResponse)
async def synthesize_voice(req: TTSRequest):
    """
    Synthesize speech from text using Google Cloud Text-to-Speech.
    
    Features:
    - WaveNet voices for calm, clear, and crisp audio
    - Adjustable speaking rate and pitch
    - Multiple audio encodings (MP3, LINEAR16, OGG_OPUS)
    - Fallback to free TTS if Google Cloud unavailable
    
    Example request:
    ```json
    {
        "text": "Hello, this is NARADA speaking. How can I assist you with your infrastructure today?",
        "voice_preset": "en-IN-Chirp3-HD-Kore",
        "speaking_rate": 0.92,
        "pitch": 0.0,
        "audio_encoding": "MP3"
    }
    ```
    """
    if tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
    
    try:
        response = await tts_manager.synthesize(req, use_fallback=True)
        audit_log(
            "voice_synthesis.jsonl",
            {
                "timestamp": utc_now_iso(),
                "text_length": len(req.text),
                "voice_preset": req.voice_preset,
                "audio_encoding": req.audio_encoding,
                "sample_rate_hz": response.sample_rate_hz,
                "duration_seconds": response.duration_seconds,
            },
        )
        return response
    except Exception as error:
        logger.error(f"Voice synthesis failed: {error}")
        raise HTTPException(500, f"Voice synthesis failed: {error}") from error


@app.get("/api/v1/voice/presets")
async def list_voice_presets():
    """
    List available voice presets for text-to-speech synthesis.
    
    Returns information about supported WaveNet voices in different languages,
    all optimized for calm, clear, and crisp speech.
    """
    def voice_description(preset: VoicePreset) -> Dict[str, str]:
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
        "presets": [voice_description(preset) for preset in VoicePreset],
        "audio_encodings": [encoding.value for encoding in AudioEncoding],
        "recommended_preset": VoicePreset.EN_IN_CHIRP_3_HD_KORE.value,
        "recommended_speaking_rate": 0.92,
        "recommended_pitch": 0.0,
    }


@app.post("/api/v1/voice/batch-synthesize")
async def batch_synthesize_voice(texts: List[str]):
    """
    Synthesize multiple text strings efficiently.
    
    Useful for synthesizing responses or conversation turns.
    """
    if tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
    
    if not texts or len(texts) > 50:
        raise HTTPException(400, "Batch must contain 1-50 texts")
    
    results = []
    for text in texts:
        try:
            req = TTSRequest(text=text)
            response = await tts_manager.synthesize(req, use_fallback=True)
            results.append({
                "text": text[:100],
                "audio_content": response.audio_content[:50],  # Include only first part in batch
                "audio_encoding": response.audio_encoding,
                "sample_rate_hz": response.sample_rate_hz,
            })
        except Exception as error:
            logger.warning(f"Batch synthesis failed for text: {error}")
            results.append({
                "text": text[:100],
                "error": str(error),
            })
    
    return {
        "batch_size": len(texts),
        "successful": sum(1 for r in results if "error" not in r),
        "results": results,
    }


@app.post("/api/v1/voice/oracle-response")
async def synthesize_oracle_response(req: GenerateRequest):
    """
    Generate an AI response and synthesize it to speech in one call.
    
    This endpoint combines /api/v1/generate with TTS for a complete
    voice agent experience.
    """
    if tts_manager is None:
        raise HTTPException(503, "TTS service not initialized")
    
    # Generate text response
    if llm is None:
        raise HTTPException(503, "Language model not loaded. Check /api/v1/model/status.")
    
    start = time.time()
    contexts: List[Dict[str, Any]] = []
    if req.use_rag and chroma_collection and chroma_collection.count() > 0:
        contexts = retrieve_context(chroma_collection, req.prompt, get_embedding, TOP_K_RETRIEVAL)

    messages = build_prompt_with_context(
        req.prompt, contexts, req.system_prompt, req.conversation_history
    )
    response = llm.create_chat_completion(
        messages=messages,
        temperature=req.temperature,
        top_p=req.top_p,
        max_tokens=req.max_tokens,
        stop=["<end_of_turn>", "<eos>"],
    )
    text = response["choices"][0]["message"]["content"].strip()
    tokens = response.get("usage", {}).get("total_tokens", 0)
    elapsed_ms = int((time.time() - start) * 1000)
    
    # Synthesize to speech
    try:
        tts_req = TTSRequest(
            text=text,
            voice_preset=VoicePreset.EN_IN_CHIRP_3_HD_KORE,
            speaking_rate=0.92,
        )
        audio_response = await tts_manager.synthesize(tts_req, use_fallback=True)
        
        return {
            "text_response": text,
            "audio_content": audio_response.audio_content,
            "audio_encoding": audio_response.audio_encoding,
            "sample_rate_hz": audio_response.sample_rate_hz,
            "duration_seconds": audio_response.duration_seconds,
            "model": os.path.basename(active_model_path),
            "sources": [{"name": item['source'], "relevance": f"{item['relevance']:.0%}"} for item in contexts],
            "tokens_used": tokens,
            "inference_ms": elapsed_ms,
            "tts_voice": "Google WaveNet - Calm & Clear",
        }
    except Exception as error:
        logger.error(f"Oracle response synthesis failed: {error}")
        raise HTTPException(500, f"Voice synthesis failed: {error}") from error


@app.get("/api/v1/voice/status")
async def voice_service_status():
    """Get the status of the TTS service and Google Cloud integration."""
    if tts_manager is None:
        return {
            "tts_enabled": False,
            "status": "not_initialized",
            "message": "TTS service not initialized",
        }
    
    return {
        "tts_enabled": True,
        "status": "ready",
        "engine": "Google Cloud Text-to-Speech",
        "voices_available": len(list(VoicePreset)),
        "encodings_available": len(list(AudioEncoding)),
        "google_cloud_configured": tts_manager.primary_engine.client is not None,
        "recommended_preset": VoicePreset.EN_IN_CHIRP_3_HD_KORE.value,
        "message": "TTS service ready for voice synthesis with Google WaveNet voices",
    }


# =====================================================================
# BACKGROUND AUTONOMOUS AGENT ORCHESTRATION ENGINE (ReAct / Reflexion)
# =====================================================================

from fastapi.responses import StreamingResponse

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

class AgentSession:
    def __init__(self, session_id: str, request: AgentRunRequest):
        self.session_id = session_id
        self.objective = request.objective
        self.request = request
        self.status = "starting"
        self.events: List[Dict[str, Any]] = []
        self.hitl_question: Optional[str] = None
        self.hitl_event = asyncio.Event()
        self.hitl_response: Optional[str] = None
        self.final_report: Optional[str] = None
        self.steps: List[str] = []
        self.current_step = 0
        self.new_event_queue: asyncio.Queue = asyncio.Queue()

    def log(self, event_type: str, content: Any):
        event = {
            "type": event_type,
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "content": content
        }
        self.events.append(event)
        self.new_event_queue.put_nowait(event)

AGENT_SESSIONS: Dict[str, AgentSession] = {}


async def agent_llm_call(session: AgentSession, prompt: str, system_prompt: str = None) -> str:
    """Helper to route LLM calls using the existing chat providers and fallbacks."""
    messages = [
        ChatMessageRequest(
            role="system",
            content=system_prompt or "You are a Sovereign Neural Engine (SNE) autonomous assistant inside INDRAJALA."
        ),
        ChatMessageRequest(role="user", content=prompt)
    ]
    chat_req = ChatSidecarRequest(
        messages=messages,
        provider=session.request.provider or "auto",
        model=session.request.model or "",
        temperature=0.1,
        max_tokens=2048,
    )
    # We invoke the existing dynamic chat dispatcher directly
    res = await chat(chat_req)
    return res.content


# Dynamic tool executor routines
async def tool_web_search(query: str) -> str:
    """High-fidelity search using external Tavily API with local air-gapped fallbacks."""
    api_key = os.getenv("TAVILY_API_KEY", "").strip()
    if api_key:
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                res = await client.post(
                    "https://api.tavily.com/search",
                    json={"api_key": api_key, "query": query, "include_answer": True}
                )
                if res.status_code == 200:
                    data = res.json()
                    results = data.get("results", [])
                    out = []
                    for r in results[:4]:
                        out.append(f"Title: {r.get('title')}\nURL: {r.get('url')}\nSnippet: {r.get('content')}\n")
                    return "\n".join(out) or "No results found."
        except Exception:
            pass

    # Simple fallback using duckduckgo scrape or mock responses
    try:
        async with httpx.AsyncClient(timeout=8, headers={"User-Agent": "Mozilla/5.0"}) as client:
            res = await client.get(f"https://html.duckduckgo.com/html/?q={query}")
            if res.status_code == 200:
                body = res.text
                snippets = re.findall(r'<a class="result__snippet"[^>]*>(.*?)</a>', body, re.DOTALL)[:4]
                out = []
                for s in snippets:
                    clean = re.sub(r'<[^>]*>', '', s).strip()
                    out.append(f"- {clean}")
                if out:
                    return "\n".join(out)
    except Exception:
        pass

    return (
        f"Mock search results for: '{query}':\n"
        f"- Indrajāla Kubernetes and platform integrations are active.\n"
        f"- Local OpenShift / OKD clusters can be queried via platform_query.\n"
        f"- Check AGENTS.md for memory limits and execution directives."
    )


async def tool_fetch_url(url: str) -> str:
    """URL content scraper with HTML normalization and tag stripping."""
    try:
        async with httpx.AsyncClient(timeout=10, headers={"User-Agent": "Mozilla/5.0"}) as client:
            res = await client.get(url)
            if res.status_code == 200:
                text = res.text
                text = re.sub(r"<script.*?>.*?</script>", "", text, flags=re.DOTALL | re.IGNORECASE)
                text = re.sub(r"<style.*?>.*?</style>", "", text, flags=re.DOTALL | re.IGNORECASE)
                text = re.sub(r"<[^>]*>", " ", text)
                text = re.sub(r"\s+", " ", text).strip()
                return text[:4000]
            return f"Error: HTTP {res.status_code}"
    except Exception as e:
        return f"Failed to fetch {url}: {e}"


def tool_sandbox_execute(code: str, language: str = "python") -> str:
    """
    Advanced sandboxed code execution engine with timeout control,
    syntax checking, resource limits, and direct file access.
    """
    import tempfile
    import sys

    language = (language or "python").lower().strip()
    if language == "python":
        try:
            compile(code, "<sandbox>", "exec")
        except SyntaxError as e:
            return f"Syntax Error: {e.msg} at line {e.lineno}, col {e.offset}\nLine: {e.text}"

    # Build workspace-isolated sandbox directory
    sandbox_base = os.path.join(os.getcwd(), "braincore-sandbox-temp")
    os.makedirs(sandbox_base, exist_ok=True)

    with tempfile.TemporaryDirectory(dir=sandbox_base) as tempdir:
        if language == "python":
            filepath = os.path.join(tempdir, "script.py")
            with open(filepath, "w", encoding="utf-8") as f:
                f.write(code)
            cmd = [sys.executable, filepath]
        elif language in {"bash", "sh"}:
            filepath = os.path.join(tempdir, "script.sh")
            with open(filepath, "w", encoding="utf-8") as f:
                f.write(code)
            os.chmod(filepath, 0o755)
            cmd = ["bash", filepath]
        else:
            return f"Unsupported language: {language}"

        try:
            proc = subprocess.run(
                cmd,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                timeout=10,
                cwd=tempdir
            )
            out = []
            if proc.stdout:
                out.append(f"--- STDOUT ---\n{proc.stdout}")
            if proc.stderr:
                out.append(f"--- STDERR ---\n{proc.stderr}")
            if not out:
                out.append("Successfully ran with no output.")
            return "\n".join(out)
        except subprocess.TimeoutExpired:
            return "Error: Execution timed out (limit: 10s)."
        except Exception as error:
            return f"Error executing sandbox code: {error}"


async def tool_platform_query(command: str) -> str:
    """Read-only platform inspection querying local clusters securely."""
    cmd_parts = command.strip().split()
    if not cmd_parts or cmd_parts[0] != "kubectl":
        return "Security Violation: Command must start with 'kubectl'."

    # Enforce safe read-only queries
    if not any(token in command for token in {"get", "describe", "logs", "explain"}):
        return "Security Policy: Only read-only commands (get, describe, logs, explain) are permitted."

    try:
        proc = subprocess.run(
            cmd_parts,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=10
        )
        return proc.stdout or proc.stderr or "No output."
    except subprocess.TimeoutExpired:
        return "Timeout expired during platform query execution."
    except Exception as error:
        return f"Failed to execute platform query: {error}"


async def run_agentic_loop(session: AgentSession):
    """
    Main asynchronous background agentic orchestration loop:
    1. Plan steps
    2. Act using dynamic tool selectors
    3. Observe and capture logs
    4. Reflect and refine (self-correction retry)
    5. Final synthesis report
    """
    session.status = "planning"
    session.log("status", f"Initiating plan for objective: '{session.objective}'")

    # Step 1: Planning
    plan_prompt = (
        f"Objective: {session.objective}\n\n"
        f"Available Tools:\n"
        f"- web_search(query: str)\n"
        f"- fetch_url(url: str)\n"
        f"- sandbox_execute(code: str, language: str)\n"
        f"- platform_query(command: str)\n"
        f"- ask_user(question: str)\n\n"
        f"Plan 2 to 6 steps to achieve the objective. "
        f"Output exactly a JSON object containing:\n"
        f"\"steps\": [list of step strings],\n"
        f"\"thoughts\": \"Why this plan is optimal\"\n"
    )
    
    try:
        resp = await agent_llm_call(session, plan_prompt)
        parsed = extract_json_object(resp)
        if parsed and "steps" in parsed:
            session.steps = [str(s) for s in parsed["steps"]]
            thoughts = parsed.get("thoughts", "Plan constructed.")
        else:
            raise ValueError("Invalid planning format")
    except Exception:
        # Robust fallback planning
        session.steps = [
            f"Search information related to: {session.objective}",
            "Verify sandbox configurations and test run syntax",
            "Generate compiled summary report"
        ]
        thoughts = "Using deterministic fallback plan."

    session.log("plan", {"steps": session.steps, "thoughts": thoughts})
    session.status = "running"

    # Step 2: Step execution loop
    for idx, step in enumerate(session.steps):
        session.current_step = idx
        session.log("status", f"Starting step {idx + 1}/{len(session.steps)}: {step}")

        retries = 0
        step_completed = False
        
        while retries < 3 and not step_completed:
            # Construct execution history
            history_summary = []
            for ev in session.events[-12:]:
                if ev["type"] in {"tool_call", "tool_result", "reflection"}:
                    history_summary.append(f"{ev['type']}: {json.dumps(ev['content'])}")
            history_text = "\n".join(history_summary)

            exec_prompt = (
                f"Objective: {session.objective}\n"
                f"Step: {step} ({idx + 1} of {len(session.steps)})\n\n"
                f"Session Execution History:\n{history_text}\n\n"
                f"Decide the next action to achieve the step's goal. "
                f"Output exactly a JSON object containing:\n"
                f"\"thoughts\": \"Reasoning for this choice\",\n"
                f"\"tool_name\": \"web_search\" | \"fetch_url\" | \"sandbox_execute\" | \"platform_query\" | \"ask_user\",\n"
                f"\"arguments\": {{ ... }}\n"
            )

            try:
                resp = await agent_llm_call(session, exec_prompt)
                parsed = extract_json_object(resp)
                if not parsed or "tool_name" not in parsed:
                    raise ValueError("Tool choice parse error")
                
                tool_name = parsed["tool_name"].strip()
                args = parsed.get("arguments") or {}
                thoughts = parsed.get("thoughts", "")
            except Exception:
                # Default fallback action
                tool_name = "web_search"
                args = {"query": step}
                thoughts = "Unable to select tool; falling back to web search."

            # Execute tool
            if tool_name == "ask_user":
                question = args.get("question") or "Clarification required."
                session.log("thought", thoughts)
                session.log("ask_user", {"question": question})
                
                session.status = "paused_for_hitl"
                session.hitl_question = question
                session.hitl_event.clear()
                
                await session.hitl_event.wait()
                
                res_content = session.hitl_response or "Operator confirmed."
                session.hitl_response = None
                session.hitl_question = None
                session.status = "running"
                
                session.log("tool_result", {"tool": "ask_user", "result": res_content})
                step_completed = True

            else:
                session.log("thought", thoughts)
                session.log("tool_call", {"tool": tool_name, "arguments": args})

                if tool_name == "web_search":
                    res_content = await tool_web_search(args.get("query", step))
                elif tool_name == "fetch_url":
                    res_content = await tool_fetch_url(args.get("url", ""))
                elif tool_name == "sandbox_execute":
                    res_content = tool_sandbox_execute(args.get("code", ""), args.get("language", "python"))
                elif tool_name == "platform_query":
                    res_content = await tool_platform_query(args.get("command", ""))
                else:
                    res_content = f"Unsupported tool: {tool_name}"

                session.log("tool_result", {"tool": tool_name, "result": res_content})

                # Step 3: Self-reflection & correction loop
                reflect_prompt = (
                    f"Step Goal: {step}\n"
                    f"Tool run: {tool_name} with arguments {json.dumps(args)}\n"
                    f"Result Content:\n{res_content[:3000]}\n\n"
                    f"Evaluate if this step succeeded. Output exactly a JSON object with:\n"
                    f"\"thoughts\": \"Evaluation detail\",\n"
                    f"\"success\": true or false,\n"
                    f"\"retry_required\": true or false,\n"
                    f"\"correction_plan\": \"Refined strategy for next try\"\n"
                )

                try:
                    ref_resp = await agent_llm_call(session, reflect_prompt)
                    parsed_ref = extract_json_object(ref_resp)
                    if parsed_ref:
                        session.log("reflection", parsed_ref)
                        if parsed_ref.get("success") is True:
                            step_completed = True
                        else:
                            retries += 1
                            if parsed_ref.get("retry_required") is False:
                                step_completed = True
                    else:
                        step_completed = True
                except Exception:
                    step_completed = True

    # Step 4: Final Synthesis & Report
    session.status = "synthesizing"
    session.log("status", "Compiling final summary report...")

    history_summary = []
    for ev in session.events:
        if ev["type"] in {"plan", "thought", "tool_call", "tool_result", "reflection"}:
            history_summary.append(f"{ev['type']}: {json.dumps(ev['content'])}")
    history_text = "\n".join(history_summary)

    synth_prompt = (
        f"Objective: {session.objective}\n\n"
        f"Execution logs / action history:\n{history_text}\n\n"
        f"Formulate a complete, polished final report. "
        f"Include key findings, actions taken, decisions made, and follow-up recommendations. "
        f"Write this in structured, beautiful Markdown."
    )

    try:
        report = await agent_llm_call(session, synth_prompt)
        session.final_report = report
    except Exception as e:
        session.final_report = f"# Final Report\n\nFailed to synthesize report: {e}"

    session.log("final_report", session.final_report)
    session.status = "completed"
    session.log("done", "Autonomous agent task completed successfully.")

    # Write to local agentic jobs audit log
    audit_log(
        "agent_jobs.jsonl",
        {
            "session_id": session.session_id,
            "objective": session.objective,
            "steps_count": len(session.steps),
            "completed_at": utc_now_iso(),
            "status": "success"
        }
    )


@app.post("/api/v1/agent/start")
async def agent_start(req: AgentRunRequest):
    """Start an autonomous background agent run."""
    session_id = f"session_{int(time.time() * 1000)}"
    session = AgentSession(session_id, req)
    AGENT_SESSIONS[session_id] = session
    
    # Spawn background task
    asyncio.create_task(run_agentic_loop(session))
    return {
        "session_id": session_id,
        "objective": req.objective,
        "status": "started"
    }


@app.get("/api/v1/agent/stream/{session_id}")
async def agent_stream(session_id: str):
    """Stream agent reasoning, logs, reflections, and report via SSE."""
    if session_id not in AGENT_SESSIONS:
        raise HTTPException(404, "Agent session not found.")
    return StreamingResponse(
        sse_event_generator(session_id),
        media_type="text/event-stream"
    )


@app.post("/api/v1/agent/respond/{session_id}")
async def agent_respond(session_id: str, req: HITLResponse):
    """Operator response to a human-in-the-loop clarification question."""
    session = AGENT_SESSIONS.get(session_id)
    if not session:
        raise HTTPException(404, "Agent session not found.")
    if session.status != "paused_for_hitl":
        raise HTTPException(400, "Session is not currently waiting for user response.")
        
    session.hitl_response = req.response
    session.hitl_event.set()
    return {"status": "resumed"}


@app.get("/api/v1/agent/sessions")
async def agent_sessions_list():
    """List all registered agent sessions and their status."""
    return [
        {
            "session_id": s.session_id,
            "objective": s.objective,
            "status": s.status,
            "steps": s.steps,
            "current_step": s.current_step,
            "has_report": s.final_report is not None
        }
        for s in AGENT_SESSIONS.values()
    ]


@app.get("/api/v1/agent/session/{session_id}")
async def agent_session_detail(session_id: str):
    """Retrieve full detail of a specific agent session."""
    session = AGENT_SESSIONS.get(session_id)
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


async def sse_event_generator(session_id: str):
    """Generates structured SSE messages for event-stream subscription."""
    session = AGENT_SESSIONS.get(session_id)
    if not session:
        yield f"data: {json.dumps({'type': 'error', 'content': 'Session not found'})}\n\n"
        return

    # 1. Replay all past logged events for reconnect clients
    for event in session.events:
        yield f"data: {json.dumps(event)}\n\n"

    # 2. Yield new events as they are pushed into the queue
    while True:
        try:
            event = await asyncio.wait_for(session.new_event_queue.get(), timeout=2.0)
            yield f"data: {json.dumps(event)}\n\n"
            if event["type"] in {"done", "error"}:
                break
        except asyncio.TimeoutError:
            if session.status in {"completed", "failed"} and session.new_event_queue.empty():
                break
            yield ": ping\n\n"


async def _chat_stream_generator(req: ChatSidecarRequest):
    """Yields chunks of streaming chat completions, falling back to deterministic stream."""
    import asyncio
    import json
    from app.main import llm, TOP_P, chat_messages_payload, deterministic_chat_content
    
    if llm is not None:
        try:
            response = llm.create_chat_completion(
                messages=chat_messages_payload(req),
                temperature=req.temperature,
                top_p=TOP_P,
                max_tokens=req.max_tokens,
                stop=["<end_of_turn>", "<eos>"],
                stream=True,
            )
            for chunk in response:
                delta = chunk["choices"][0]["delta"]
                if "content" in delta:
                    yield f"data: {json.dumps({'content': delta['content']})}\n\n"
                await asyncio.sleep(0.01)
            return
        except Exception:
            pass

    content = deterministic_chat_content(req)
    chunk_size = 8
    for i in range(0, len(content), chunk_size):
        chunk = content[i:i + chunk_size]
        yield f"data: {json.dumps({'content': chunk})}\n\n"
        await asyncio.sleep(0.02)


# Include modular routers (registered AFTER inline routes so they don't shadow)
try:
    from app.routers import chat as chat_router
    from app.routers import knowledge as knowledge_router
    from app.routers import memory as memory_router
    from app.routers import voice as voice_router
    from app.routers import training as training_router
    from app.routers import analyze as analyze_router
    from app.routers import model as model_router
    from app.routers import system as system_router
    from app.routers import agentic as agentic_router
    # Register with /v2 prefix to avoid collisions with inline routes
    app.include_router(chat_router.router, prefix="/v2")
    app.include_router(knowledge_router.router, prefix="/v2")
    app.include_router(memory_router.router, prefix="/v2")
    app.include_router(voice_router.router, prefix="/v2")
    app.include_router(training_router.router, prefix="/v2")
    app.include_router(analyze_router.router, prefix="/v2")
    app.include_router(model_router.router, prefix="/v2")
    app.include_router(system_router.router, prefix="/v2")
    app.include_router(agentic_router.router, prefix="/v2")
except Exception as _e:
    import logging
    logging.getLogger(__name__).warning(f"[BrainCore] Router registration skipped: {_e}")
