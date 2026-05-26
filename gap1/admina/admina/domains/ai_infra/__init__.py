#
#
#
# Unless required by applicable law or agreed to in writing, software
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.

"""Admina — AI infrastructure domain.

Provides LLM engine, RAG pipeline, and Web UI integration modules.
"""

from __future__ import annotations

from admina.domains.ai_infra.llm_engine import (
    GPUInfo,
    GPUVendor,
    LLMBackend,
    LLMEngine,
    ModelStatus,
    OllamaConfig,
    VLLMConfig,
    detect_gpu,
)
from admina.domains.ai_infra.rag import (
    ChromaDBConfig,
    Chunk,
    ChunkingStrategy,
    Document,
    DocumentFormat,
    EmbeddingBackend,
    IngestResult,
    RAGPipeline,
    RetrievalResult,
)
from admina.domains.ai_infra.webui import (
    AuthConfig,
    AuthMode,
    LDAPConfig,
    OIDCConfig,
    OpenWebUIConfig,
    WebUIEngine,
)

__all__ = [
    # LLM engine
    "GPUInfo",
    "GPUVendor",
    "LLMBackend",
    "LLMEngine",
    "ModelStatus",
    "OllamaConfig",
    "VLLMConfig",
    "detect_gpu",
    # RAG pipeline
    "Chunk",
    "ChromaDBConfig",
    "ChunkingStrategy",
    "Document",
    "DocumentFormat",
    "EmbeddingBackend",
    "IngestResult",
    "RAGPipeline",
    "RetrievalResult",
    # Web UI
    "AuthConfig",
    "AuthMode",
    "LDAPConfig",
    "OIDCConfig",
    "OpenWebUIConfig",
    "WebUIEngine",
]
