"""RAG helpers for BrainCore's embedded ChromaDB knowledge base."""

from __future__ import annotations

import hashlib
import math
from datetime import datetime, timezone
from typing import Any, Callable, Dict, List


EmbeddingFn = Callable[[str], List[float]]


def chunk_text(text: str, size: int, overlap: int) -> List[str]:
    words = text.split()
    if not words:
        return []
    step = max(1, size - overlap)
    chunks = []
    for index in range(0, len(words), step):
        chunk = " ".join(words[index : index + size])
        if chunk.strip():
            chunks.append(chunk)
    return chunks


def stable_fallback_embedding(text: str, dimension: int = 768) -> List[float]:
    """Deterministic local embedding fallback used only if llama embedding fails."""
    vector = [0.0] * dimension
    tokens = text.lower().split()
    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        slot = int.from_bytes(digest[:4], "big") % dimension
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[slot] += sign
    norm = math.sqrt(sum(value * value for value in vector)) or 1.0
    return [value / norm for value in vector]


def retrieve_context(
    collection: Any,
    query: str,
    get_embedding: EmbeddingFn,
    top_k: int,
    max_distance: float = 0.8,
) -> List[Dict[str, Any]]:
    if collection is None or collection.count() == 0:
        return []

    results = collection.query(
        query_embeddings=[get_embedding(query)],
        n_results=min(top_k, collection.count()),
        include=["documents", "metadatas", "distances"],
    )
    contexts: List[Dict[str, Any]] = []
    for doc, meta, dist in zip(
        results.get("documents", [[]])[0],
        results.get("metadatas", [[]])[0],
        results.get("distances", [[]])[0],
    ):
        if dist < max_distance:
            contexts.append(
                {
                    "text": doc,
                    "source": meta.get("source_name", "unknown"),
                    "source_id": meta.get("source_id", "unknown"),
                    "relevance": 1 - dist,
                }
            )
    return contexts


def store_chunks(
    collection: Any,
    source_id: str,
    source_name: str,
    source_type: str,
    text: str,
    chunks: List[str],
    get_embedding: EmbeddingFn,
) -> Dict[str, Any]:
    ids, embeddings, documents, metadatas = [], [], [], []
    ingested_at = datetime.now(timezone.utc).isoformat()
    for index, chunk in enumerate(chunks):
        ids.append(f"{source_id}_{index}")
        embeddings.append(get_embedding(chunk))
        documents.append(chunk)
        metadatas.append(
            {
                "source_id": source_id,
                "source_name": source_name,
                "source_type": source_type,
                "chunk_index": index,
                "ingested_at": ingested_at,
                "size_bytes": len(text.encode("utf-8")),
            }
        )

    for index in range(0, len(ids), 100):
        collection.upsert(
            ids=ids[index : index + 100],
            embeddings=embeddings[index : index + 100],
            documents=documents[index : index + 100],
            metadatas=metadatas[index : index + 100],
        )

    return {
        "source_id": source_id,
        "source_name": source_name,
        "chunks_ingested": len(chunks),
        "total_chars": len(text),
    }
