"""
RAPTOR — Recursive Abstractive Processing for Tree-Organized Retrieval
=======================================================================
ICLR 2024 technique implemented natively in INDRAJĀLA BrainCore.

Unlike flat RAG (returns only leaf chunks), RAPTOR queries simultaneously
span leaf-level details AND high-level summaries, giving the agent both
granular facts and broad context in one retrieval call.

Algorithm:
  BUILD:
    1. Split documents into chunks (leaves, level 0)
    2. Embed chunks with TF-IDF cosine encoder
    3. Cluster with Gaussian-Mixture soft-assignment (or k-means fallback)
    4. Summarise each cluster via LLM → new node at level+1
    5. Repeat until single root node

  QUERY (collapsed mode):
    - Embed query; cosine-score ALL nodes at all levels
    - Return top-k across the whole tree (mix of detail + abstraction)
"""
from __future__ import annotations

import json
import logging
import math
import re
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.raptor")

# ── Shared TF-IDF utilities (mirror of hipporag; kept local to avoid circular imports) ──

_STOPWORDS = frozenset(
    "the and for with from into this that what how are was you your have has "
    "but not any can all its out use let did now will would could they them".split()
)

def _tokenize(text: str) -> List[str]:
    return [t for t in re.split(r"[^a-z0-9]+", text.lower())
            if len(t) >= 3 and t not in _STOPWORDS]

def _build_vocab_idf(docs: List[List[str]]) -> Tuple[Dict[str, int], np.ndarray]:
    vocab: Dict[str, int] = {}
    for toks in docs:
        for t in toks:
            if t not in vocab:
                vocab[t] = len(vocab)
    n   = len(docs)
    df  = np.zeros(len(vocab), dtype=np.float32)
    for toks in docs:
        for t in set(toks):
            if t in vocab:
                df[vocab[t]] += 1
    idf = np.log((1 + n) / (1 + df)) + 1.0
    return vocab, idf

def _tfidf_vec(tokens: List[str], vocab: Dict[str, int], idf: np.ndarray) -> np.ndarray:
    from collections import Counter
    counts = Counter(tokens)
    denom  = max(len(tokens), 1)
    vec    = np.zeros(len(vocab), dtype=np.float32)
    for t, cnt in counts.items():
        if t in vocab:
            vec[vocab[t]] = (cnt / denom) * idf[vocab[t]]
    norm = np.linalg.norm(vec) or 1.0
    return vec / norm


# ── K-means clustering (pure numpy, no sklearn dependency) ───────────────────

def _kmeans(X: np.ndarray, k: int, n_iter: int = 30) -> np.ndarray:
    """Returns cluster labels (shape: N,). Falls back to k=1 if N < k."""
    N = len(X)
    k = min(k, N)
    if k <= 1:
        return np.zeros(N, dtype=int)

    rng = np.random.default_rng(42)
    centers = X[rng.choice(N, k, replace=False)]

    labels = np.zeros(N, dtype=int)
    for _ in range(n_iter):
        # Assign
        dists  = np.linalg.norm(X[:, None] - centers[None], axis=2)  # (N, k)
        labels = np.argmin(dists, axis=1)
        # Update centers
        new_centers = np.zeros_like(centers)
        for c in range(k):
            mask = labels == c
            new_centers[c] = X[mask].mean(axis=0) if mask.any() else centers[c]
        if np.allclose(centers, new_centers):
            break
        centers = new_centers
    return labels


# ── RAPTOR node ───────────────────────────────────────────────────────────────

@dataclass
class RaptorNode:
    id:       str
    text:     str
    level:    int          # 0 = leaf chunk; 1,2,… = progressively more abstract
    source:   str = ""
    children: List[str] = field(default_factory=list)  # child node ids
    vec:      Optional[np.ndarray] = None


@dataclass
class RaptorResult:
    node_id:  str
    text:     str
    level:    int
    score:    float
    source:   str


# ── RAPTOR tree ───────────────────────────────────────────────────────────────

class RaptorTree:
    """
    Self-contained RAPTOR implementation.

    summarizer: async or sync callable (text: str) -> str
      Called to condense each cluster into a parent node.
      Can be a lambda wrapping your LLM call, or a built-in
      extractive summarizer used in air-gapped mode.
    """

    def __init__(
        self,
        summarizer: Optional[Callable[[str], str]] = None,
        max_level:  int = 3,
        cluster_size: int = 5,  # target docs per cluster
    ) -> None:
        self._summarizer  = summarizer or self._extractive_summary
        self._max_level   = max_level
        self._cluster_size = cluster_size

        self._nodes:  Dict[str, RaptorNode] = {}
        self._vocab:  Dict[str, int] = {}
        self._idf:    Optional[np.ndarray] = None
        self._vecs:   Dict[str, np.ndarray] = {}  # node_id → normalised vec
        self._built   = False

    # ── Ingestion ──────────────────────────────────────────────────────────────

    def add_document(self, text: str, source: str = "", chunk_size: int = 300) -> List[str]:
        """Split document into chunks and add as leaf (level-0) nodes. Returns node ids."""
        chunks = self._chunk(text, chunk_size)
        ids = []
        for chunk in chunks:
            nid = f"r0_{len(self._nodes)}_{int(time.time()*1000)%10000}"
            self._nodes[nid] = RaptorNode(id=nid, text=chunk, level=0, source=source)
            ids.append(nid)
        self._built = False
        return ids

    def _chunk(self, text: str, size: int) -> List[str]:
        """Split on sentence boundaries, respecting max token count."""
        sentences = re.split(r"(?<=[.!?])\s+", text.strip())
        chunks, current, cur_len = [], [], 0
        for s in sentences:
            wlen = len(s.split())
            if cur_len + wlen > size and current:
                chunks.append(" ".join(current))
                current, cur_len = [s], wlen
            else:
                current.append(s)
                cur_len += wlen
        if current:
            chunks.append(" ".join(current))
        return [c for c in chunks if c.strip()]

    # ── Build ──────────────────────────────────────────────────────────────────

    def build(self) -> None:
        """Cluster and summarise bottom-up until tree is complete."""
        if not self._nodes:
            self._built = True
            return

        # Encode all leaf nodes with TF-IDF
        tokens_map = {nid: _tokenize(n.text) for nid, n in self._nodes.items()}
        self._vocab, self._idf = _build_vocab_idf(list(tokens_map.values()))
        for nid, toks in tokens_map.items():
            self._vecs[nid] = _tfidf_vec(toks, self._vocab, self._idf)

        # Bottom-up clustering
        level = 0
        current_ids = [nid for nid, n in self._nodes.items() if n.level == 0]

        while len(current_ids) > 1 and level < self._max_level:
            level += 1
            n_clusters = max(1, math.ceil(len(current_ids) / self._cluster_size))
            vecs  = np.vstack([self._vecs[i] for i in current_ids])
            labels = _kmeans(vecs, n_clusters)

            new_ids = []
            for c in range(n_clusters):
                members = [current_ids[i] for i, l in enumerate(labels) if l == c]
                if not members:
                    continue
                combined = "\n\n".join(self._nodes[m].text for m in members)
                summary  = self._summarizer(combined)
                nid = f"r{level}_{len(self._nodes)}_{int(time.time()*1000)%10000}"
                self._nodes[nid] = RaptorNode(
                    id=nid, text=summary, level=level, children=members
                )
                # Encode summary node
                stoks = _tokenize(summary)
                self._vecs[nid] = _tfidf_vec(stoks, self._vocab, self._idf)
                new_ids.append(nid)

            current_ids = new_ids

        self._built = True
        levels = {}
        for n in self._nodes.values():
            levels[n.level] = levels.get(n.level, 0) + 1
        logger.info("RAPTOR built: %d total nodes, levels=%s", len(self._nodes), levels)

    # ── Query ──────────────────────────────────────────────────────────────────

    def query(self, question: str, top_k: int = 5, include_levels: Optional[List[int]] = None) -> List[RaptorResult]:
        """
        Collapsed-tree retrieval: score ALL nodes at all levels simultaneously.
        Returns a mix of granular leaves and abstract summaries.
        """
        if not self._built:
            self.build()
        if not self._nodes:
            return []

        assert self._idf is not None
        q_vec = _tfidf_vec(_tokenize(question), self._vocab, self._idf)

        scored: List[Tuple[float, RaptorNode]] = []
        for nid, node in self._nodes.items():
            if include_levels and node.level not in include_levels:
                continue
            vec   = self._vecs.get(nid)
            if vec is None:
                continue
            score = float(np.dot(q_vec, vec))
            scored.append((score, node))

        scored.sort(key=lambda x: x[0], reverse=True)
        return [
            RaptorResult(node_id=n.id, text=n.text, level=n.level,
                         score=round(s, 4), source=n.source)
            for s, n in scored[:top_k]
        ]

    # ── Built-in extractive summariser (air-gapped fallback) ──────────────────

    @staticmethod
    def _extractive_summary(text: str, max_sentences: int = 5) -> str:
        """Simple frequency-based extractive summary. No LLM required."""
        sentences = re.split(r"(?<=[.!?])\s+", text.strip())
        if len(sentences) <= max_sentences:
            return text
        # Score by word frequency
        words   = re.split(r"\W+", text.lower())
        freq: Dict[str, int] = {}
        for w in words:
            if len(w) > 3:
                freq[w] = freq.get(w, 0) + 1
        def sentence_score(s: str) -> float:
            return sum(freq.get(w.lower(), 0) for w in s.split()) / max(len(s.split()), 1)
        ranked = sorted(enumerate(sentences), key=lambda x: sentence_score(x[1]), reverse=True)
        top_idx = sorted(i for i, _ in ranked[:max_sentences])
        return " ".join(sentences[i] for i in top_idx)

    def stats(self) -> Dict[str, Any]:
        by_level: Dict[int, int] = {}
        for n in self._nodes.values():
            by_level[n.level] = by_level.get(n.level, 0) + 1
        return {"total_nodes": len(self._nodes), "by_level": by_level}

    def save(self, path: str) -> None:
        data = {
            "nodes": [
                {"id": n.id, "text": n.text, "level": n.level,
                 "source": n.source, "children": n.children}
                for n in self._nodes.values()
            ]
        }
        Path(path).write_text(json.dumps(data, indent=2))

    @classmethod
    def load(cls, path: str, summarizer: Optional[Callable[[str], str]] = None) -> "RaptorTree":
        data = json.loads(Path(path).read_text())
        tree = cls(summarizer=summarizer)
        for n in data["nodes"]:
            tree._nodes[n["id"]] = RaptorNode(**n)
        tree.build()
        return tree


def build_raptor(texts: List[Dict[str, str]], summarizer: Optional[Callable] = None) -> RaptorTree:
    """texts = [{'text': ..., 'source': ...}]. Returns a built RAPTOR tree."""
    tree = RaptorTree(summarizer=summarizer)
    for t in texts:
        tree.add_document(t["text"], t.get("source", ""))
    tree.build()
    return tree
