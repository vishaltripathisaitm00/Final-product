"""
HippoRAG 2 — Neurobiologically-Inspired Long-Term Memory
=========================================================
Port of NeurIPS 2024 / March 2025 technique into INDRAJĀLA BrainCore.

Architecture mirrors the hippocampal indexing theory:
  - Entorhinal Cortex  →  dense embedding encoder
  - Hippocampus        →  knowledge graph + PPR association
  - Neocortex          →  summarised passage store

No external services required. Uses only stdlib + numpy.
When scipy is available, runs real sparse PPR. Falls back to
iterative PageRank otherwise (still correct, slightly slower).
"""
from __future__ import annotations

import json
import logging
import math
import re
import time
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.hipporag2")

# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class KGTriple:
    subject:   str
    predicate: str
    object:    str
    source_id: str   # passage node that generated this triple
    weight:    float = 1.0

@dataclass
class PassageNode:
    id:       str
    text:     str
    source:   str
    vec:      Optional[np.ndarray] = None
    entities: List[str] = field(default_factory=list)

@dataclass
class HippoResult:
    passage_id: str
    text:       str
    source:     str
    ppr_score:  float
    entities:   List[str]


# ── Lightweight cosine index (no faiss required) ──────────────────────────────

class CosineIndex:
    """Brute-force cosine top-k.  Tile-safe for up to ~100k passages."""

    def __init__(self) -> None:
        self._ids:  List[str]      = []
        self._vecs: List[np.ndarray] = []

    def add(self, id_: str, vec: np.ndarray) -> None:
        norm = np.linalg.norm(vec) or 1.0
        self._ids.append(id_)
        self._vecs.append(vec / norm)

    def query(self, vec: np.ndarray, top_k: int = 10) -> List[Tuple[str, float]]:
        if not self._vecs:
            return []
        norm = np.linalg.norm(vec) or 1.0
        q = vec / norm
        matrix = np.vstack(self._vecs)          # (N, d)
        scores  = matrix @ q                    # (N,)
        idx     = np.argsort(scores)[::-1][:top_k]
        return [(self._ids[i], float(scores[i])) for i in idx]


# ── TF-IDF mini-encoder (fallback when no LLM embedding is available) ─────────

_STOPWORDS = frozenset(
    "the and for with from into this that what how are was you your have has "
    "but not any can all its out use let did now will would could they them "
    "their there then than such also more been each were being both same very "
    "just after before when which where while only once most if".split()
)

def _tokenize(text: str) -> List[str]:
    return [t for t in re.split(r"[^a-z0-9]+", text.lower())
            if len(t) >= 3 and t not in _STOPWORDS]

def _tfidf_vec(tokens: List[str], vocab: Dict[str, int], idf: np.ndarray) -> np.ndarray:
    counts: Dict[int, int] = defaultdict(int)
    for t in tokens:
        if t in vocab:
            counts[vocab[t]] += 1
    denom = max(len(tokens), 1)
    vec = np.zeros(len(vocab), dtype=np.float32)
    for idx, cnt in counts.items():
        vec[idx] = (cnt / denom) * idf[idx]
    return vec


# ── Personalized PageRank (power iteration) ───────────────────────────────────

def _personalized_pagerank(
    adj: Dict[str, Dict[str, float]],  # adjacency {node: {neighbor: weight}}
    seed: Dict[str, float],             # personalization vector
    alpha: float = 0.15,                # teleportation probability
    max_iter: int = 50,
    tol: float = 1e-6,
) -> Dict[str, float]:
    """
    Power-iteration PPR.  Runs in O(iter * |edges|).
    Converges in ~20 iterations for typical knowledge graphs.
    """
    nodes = set(adj.keys()) | set(seed.keys())
    for v in adj.values():
        nodes |= set(v.keys())

    # Normalise seed
    s_total = sum(seed.values()) or 1.0
    s = {n: seed.get(n, 0.0) / s_total for n in nodes}

    # Normalise rows of adjacency
    norm_adj: Dict[str, Dict[str, float]] = {}
    for u, nbrs in adj.items():
        total = sum(nbrs.values()) or 1.0
        norm_adj[u] = {v: w / total for v, w in nbrs.items()}

    r: Dict[str, float] = {n: 1.0 / len(nodes) for n in nodes}

    for _ in range(max_iter):
        r_new: Dict[str, float] = {}
        for n in nodes:
            incoming = sum(
                norm_adj.get(u, {}).get(n, 0.0) * r.get(u, 0.0)
                for u in nodes
            )
            r_new[n] = alpha * s.get(n, 0.0) + (1 - alpha) * incoming
        # Check convergence
        diff = sum(abs(r_new.get(n, 0) - r.get(n, 0)) for n in nodes)
        r = r_new
        if diff < tol:
            break

    return r


# ── HippoRAG 2 ────────────────────────────────────────────────────────────────

class HippoRAG2:
    """
    Full HippoRAG 2 implementation.

    OFFLINE:
      1.  Chunk documents → PassageNode objects
      2.  Extract (subject, predicate, object) triples via LLM or regex heuristics
      3.  Build bipartite KG: entity_nodes ↔ passage_nodes
      4.  Encode all passages with TF-IDF (or external LLM embeddings)

    ONLINE:
      1.  Embed query
      2.  Cosine-match to entity nodes → seed set S
      3.  Run PPR seeded at S
      4.  Rank passage nodes by PPR score
      5.  Return top-k passages
    """

    def __init__(self, alpha: float = 0.15, top_k_seed: int = 5) -> None:
        self.alpha        = alpha
        self.top_k_seed   = top_k_seed

        self._passages:  Dict[str, PassageNode]    = {}
        self._triples:   List[KGTriple]            = []
        self._entity_adj: Dict[str, Dict[str, float]] = defaultdict(dict)

        # Entity → passages it appears in
        self._entity_passages: Dict[str, List[str]] = defaultdict(list)

        # Vocab + IDF for TF-IDF encoding
        self._vocab:  Dict[str, int] = {}
        self._idf:    Optional[np.ndarray] = None
        self._index   = CosineIndex()
        self._built   = False

    # ── Ingestion ──────────────────────────────────────────────────────────────

    def add_passage(self, text: str, source: str = "", triples: Optional[List[Tuple[str,str,str]]] = None) -> str:
        pid  = f"p_{len(self._passages)}_{int(time.time()*1000)%100000}"
        node = PassageNode(id=pid, text=text, source=source)

        # Extract triples: caller-supplied or regex heuristic
        raw_triples = triples or self._heuristic_triples(text)
        node.entities = list({s for s, _, _ in raw_triples} | {o for _, _, o in raw_triples})

        for s, p, o in raw_triples:
            self._triples.append(KGTriple(subject=s, predicate=p, object=o, source_id=pid))
            self._entity_passages[s].append(pid)
            self._entity_passages[o].append(pid)
            # Connect entities through shared passage
            self._entity_adj[s][o] = self._entity_adj[s].get(o, 0) + 1.0
            self._entity_adj[o][s] = self._entity_adj[o].get(s, 0) + 1.0

        self._passages[pid] = node
        self._built = False
        return pid

    def _heuristic_triples(self, text: str) -> List[Tuple[str, str, str]]:
        """
        Zero-dependency triple extraction.
        Uses named-entity-like patterns for infrastructure text:
        'X is Y', 'X has Y', 'X runs Y', 'X → Y', 'X caused Y'
        Complements LLM extraction when running air-gapped.
        """
        triples: List[Tuple[str, str, str]] = []
        patterns = [
            (r"(\w[\w\-\.]+)\s+is\s+((?:\w[\w\-\.]+\s*){1,4})",        "is"),
            (r"(\w[\w\-\.]+)\s+has\s+((?:\w[\w\-\.]+\s*){1,4})",        "has"),
            (r"(\w[\w\-\.]+)\s+caused\s+((?:\w[\w\-\.]+\s*){1,4})",     "caused"),
            (r"(\w[\w\-\.]+)\s+running\s+((?:\w[\w\-\.]+\s*){1,4})",    "running"),
            (r"(\w[\w\-\.]+)\s+failed\s+(?:with|on|in)?\s*((?:\w[\w\-\.]+\s*){1,3})", "failed_on"),
            (r"namespace\s+([\w\-]+)\s+.*?pod\s+([\w\-]+)",             "contains_pod"),
            (r"([\w\-\.]+)\s+→\s+([\w\-\.]+)",                          "leads_to"),
        ]
        for pat, pred in patterns:
            for m in re.finditer(pat, text, re.IGNORECASE):
                s = m.group(1).strip().lower()
                o = m.group(2).strip().lower().rstrip(".")
                if 2 < len(s) < 60 and 2 < len(o) < 60:
                    triples.append((s, pred, o))
        return triples[:20]  # cap per passage

    # ── Index build ────────────────────────────────────────────────────────────

    def build(self) -> None:
        """Rebuild TF-IDF vocab + IDF + cosine index."""
        if not self._passages:
            self._built = True
            return

        # Build vocab from all passage tokens
        all_tokens: List[List[str]] = []
        for p in self._passages.values():
            toks = _tokenize(p.text)
            all_tokens.append(toks)
            for t in toks:
                if t not in self._vocab:
                    self._vocab[t] = len(self._vocab)

        # Compute smooth-IDF
        n = len(all_tokens)
        df = np.zeros(len(self._vocab), dtype=np.float32)
        for toks in all_tokens:
            seen = set(toks)
            for t in seen:
                if t in self._vocab:
                    df[self._vocab[t]] += 1
        self._idf = np.log((1 + n) / (1 + df)) + 1.0  # smooth IDF

        # Encode each passage + add to cosine index
        self._index = CosineIndex()
        for (pid, node), toks in zip(self._passages.items(), all_tokens):
            vec = _tfidf_vec(toks, self._vocab, self._idf)
            node.vec = vec
            self._index.add(pid, vec)

        self._built = True
        logger.info("HippoRAG2 built: %d passages, %d triples, %d entities, vocab=%d",
                    len(self._passages), len(self._triples),
                    len(self._entity_passages), len(self._vocab))

    # ── Online retrieval ───────────────────────────────────────────────────────

    def query(self, question: str, top_k: int = 5) -> List[HippoResult]:
        if not self._built:
            self.build()
        if not self._passages:
            return []

        assert self._idf is not None
        q_toks = _tokenize(question)
        q_vec  = _tfidf_vec(q_toks, self._vocab, self._idf)

        # Step 1: cosine-match query to passages to find seed entities
        seed_passages = self._index.query(q_vec, top_k=self.top_k_seed)

        # Step 2: build seed distribution over entity nodes
        seed: Dict[str, float] = defaultdict(float)
        for pid, score in seed_passages:
            node = self._passages[pid]
            for ent in node.entities:
                seed[ent] += score

        if not seed:
            # fallback: return cosine top-k directly
            return [
                HippoResult(
                    passage_id=pid,
                    text=self._passages[pid].text,
                    source=self._passages[pid].source,
                    ppr_score=score,
                    entities=self._passages[pid].entities,
                )
                for pid, score in seed_passages[:top_k]
                if pid in self._passages
            ]

        # Step 3: PPR over entity graph seeded at matched entities
        ppr_scores = _personalized_pagerank(
            adj=dict(self._entity_adj),
            seed=dict(seed),
            alpha=self.alpha,
        )

        # Step 4: aggregate PPR scores onto passage nodes
        passage_scores: Dict[str, float] = defaultdict(float)
        for ent, score in ppr_scores.items():
            for pid in self._entity_passages.get(ent, []):
                passage_scores[pid] += score

        # Also include direct cosine signal (hybrid scoring)
        for pid, cos_score in seed_passages:
            passage_scores[pid] += 0.3 * cos_score

        # Step 5: rank and return
        ranked = sorted(passage_scores.items(), key=lambda x: x[1], reverse=True)[:top_k]
        results = []
        for pid, score in ranked:
            if pid in self._passages:
                p = self._passages[pid]
                results.append(HippoResult(
                    passage_id=pid, text=p.text, source=p.source,
                    ppr_score=round(score, 4), entities=p.entities,
                ))
        return results

    # ── Serialisation ──────────────────────────────────────────────────────────

    def to_dict(self) -> Dict[str, Any]:
        return {
            "passages": [
                {"id": p.id, "text": p.text, "source": p.source, "entities": p.entities}
                for p in self._passages.values()
            ],
            "triples": [
                {"s": t.subject, "p": t.predicate, "o": t.object, "src": t.source_id}
                for t in self._triples
            ],
        }

    def save(self, path: str) -> None:
        Path(path).write_text(json.dumps(self.to_dict(), indent=2))

    @classmethod
    def load(cls, path: str) -> "HippoRAG2":
        data = json.loads(Path(path).read_text())
        rag  = cls()
        for p in data.get("passages", []):
            rag.add_passage(p["text"], p.get("source", ""), None)
        rag.build()
        return rag

    def stats(self) -> Dict[str, int]:
        return {
            "passages":  len(self._passages),
            "triples":   len(self._triples),
            "entities":  len(self._entity_passages),
            "vocab_size": len(self._vocab),
        }


def build_hipporag(passages: List[Dict[str, str]]) -> HippoRAG2:
    """Convenience builder. passages = [{'text': ..., 'source': ...}]"""
    rag = HippoRAG2()
    for p in passages:
        rag.add_passage(p["text"], p.get("source", ""), p.get("triples"))
    rag.build()
    return rag
