"""
Titans — Learning to Memorize at Test Time
===========================================
Behrouz et al. 2025 (Google Research / NeurIPS 2025)
arxiv: 2501.00663

Core innovation: Neural Long-Term Memory Module (LMM) that updates its
OWN weights during the forward pass via a mini-batch gradient step.
This is meta in-context learning — the memory IS the model, and the model
learns how to remember at inference time.

Architecture:
  Branch 1 — Persistent Memory  : learned bias tokens, never changes (task knowledge)
  Branch 2 — Core Attention      : short-term attention over current window
  Branch 3 — Neural LMM          : long-term, updates weights via surprise-driven SGD

Surprise signal: S(t) = ||∇_θ L(x_t; θ)||²
  High surprise → large gradient step → more memorization

Memory retrieval: y = LMM.forward(q) using current weights θ_t
Memory update:   θ_{t+1} = θ_t - η * ∇_θ L(x_t; θ_t)  [in-place, no backprop to outer graph]

Forgetting gate:  θ_{t+1} = (1 - λ) * θ_{t+1} + λ * θ_0  (weight decay toward init)
"""
from __future__ import annotations

import json
import logging
import math
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.titans")


# ── Minimal linear layer for the LMM ─────────────────────────────────────────

class _Linear:
    def __init__(self, in_d: int, out_d: int, rng: np.random.Generator) -> None:
        bound = math.sqrt(6.0 / (in_d + out_d))
        self.W: np.ndarray = rng.uniform(-bound, bound, (out_d, in_d)).astype(np.float32)
        self.b: np.ndarray = np.zeros(out_d, dtype=np.float32)
        self.W0: np.ndarray = self.W.copy()   # anchor for forgetting gate
        self.b0: np.ndarray = self.b.copy()

    def forward(self, x: np.ndarray) -> np.ndarray:
        return np.tanh(self.W @ x + self.b)   # tanh for bounded output

    def grad_update(self, x: np.ndarray, target: np.ndarray, lr: float) -> float:
        """
        One SGD step minimising MSE(forward(x), target).
        Returns the surprise score (gradient norm²).
        """
        pred   = self.forward(x)
        delta  = pred - target                  # (out_d,)
        d_tanh = 1.0 - pred ** 2               # tanh derivative
        g      = delta * d_tanh                 # (out_d,)
        grad_W = np.outer(g, x)                 # (out_d, in_d)
        grad_b = g                              # (out_d,)
        surprise = float(np.sum(grad_W ** 2) + np.sum(grad_b ** 2))
        self.W -= lr * grad_W
        self.b -= lr * grad_b
        return surprise

    def forget(self, decay: float) -> None:
        """Pull weights back toward initial values (weight decay = forgetting gate)."""
        self.W = (1.0 - decay) * self.W + decay * self.W0
        self.b = (1.0 - decay) * self.b + decay * self.b0

    def to_dict(self) -> Dict[str, Any]:
        return {"W": self.W.tolist(), "b": self.b.tolist(),
                "W0": self.W0.tolist(), "b0": self.b0.tolist()}

    @classmethod
    def from_dict(cls, d: Dict[str, Any]) -> "_Linear":
        obj = object.__new__(cls)
        obj.W  = np.array(d["W"],  dtype=np.float32)
        obj.b  = np.array(d["b"],  dtype=np.float32)
        obj.W0 = np.array(d["W0"], dtype=np.float32)
        obj.b0 = np.array(d["b0"], dtype=np.float32)
        return obj


# ── TF-IDF token vectorizer (air-gapped, no external model) ──────────────────

def _tokenize(text: str) -> List[str]:
    import re
    return re.findall(r"[a-z]{2,}", text.lower())

def _tfidf_vec(tokens: List[str], vocab: Dict[str, int], idf: np.ndarray,
               dim: int = 128) -> np.ndarray:
    vec = np.zeros(dim, dtype=np.float32)
    tf: Dict[str, float] = {}
    for t in tokens:
        tf[t] = tf.get(t, 0.0) + 1.0
    n = max(len(tokens), 1)
    for t, count in tf.items():
        if t in vocab:
            idx = vocab[t] % dim
            vec[idx] += (count / n) * idf[vocab[t] % len(idf)]
    norm = np.linalg.norm(vec) or 1.0
    return vec / norm


# ── Neural Long-Term Memory Module (LMM) ─────────────────────────────────────

@dataclass
class TitansEntry:
    id:        str
    text:      str
    vec:       np.ndarray
    timestamp: float  = field(default_factory=time.time)
    surprise:  float  = 0.0


class NeuralLTM:
    """
    The core Titans LMM: a small MLP whose weights ARE the memory.
    At test time it performs a gradient step on each new input, memorising
    surprising content and gently forgetting stale content.

    retrieve(q_vec)  → recalled text + confidence
    memorise(x_vec, text) → updates weights, returns surprise score
    """

    def __init__(
        self,
        dim:         int   = 128,
        hidden:      int   = 256,
        lr:          float = 0.01,
        decay:       float = 0.001,   # forgetting rate
        surprise_thr: float = 0.05,   # only memorise if sufficiently surprising
        capacity:    int   = 2_000,
        persist_path: Optional[str] = None,
        seed:        int   = 42,
    ) -> None:
        self._dim        = dim
        self._hidden     = hidden
        self._lr         = lr
        self._decay      = decay
        self._surprise_thr = surprise_thr
        self._capacity   = capacity
        self._path       = Path(persist_path) if persist_path else None
        self._rng        = np.random.default_rng(seed)

        # Two-layer MLP: key → value mapping (the actual "memory weights")
        self._layer1 = _Linear(dim, hidden, self._rng)
        self._layer2 = _Linear(hidden, dim, self._rng)

        # Persistent memory: bias tokens (never updated — encodes static task knowledge)
        self._persistent: np.ndarray = self._rng.standard_normal((8, dim)).astype(np.float32)
        self._persistent /= np.linalg.norm(self._persistent, axis=1, keepdims=True) + 1e-8

        # Episode log: what was memorised
        self._episodes: List[TitansEntry] = []
        self._vocab:    Dict[str, int]    = {}
        self._idf:      np.ndarray        = np.ones(dim, dtype=np.float32)

        self._load()

    # ── Encoding ──────────────────────────────────────────────────────────────

    def _encode(self, text: str) -> np.ndarray:
        toks = _tokenize(text)
        if not toks:
            return np.zeros(self._dim, dtype=np.float32)
        # Update vocab lazily
        for t in toks:
            if t not in self._vocab:
                self._vocab[t] = len(self._vocab)
        return _tfidf_vec(toks, self._vocab, self._idf, self._dim)

    def _rebuild_idf(self) -> None:
        if not self._episodes:
            return
        df = np.zeros(self._dim, dtype=np.float32)
        for ep in self._episodes:
            toks = set(_tokenize(ep.text))
            for t in toks:
                if t in self._vocab:
                    idx = self._vocab[t] % self._dim
                    df[idx] += 1.0
        n = len(self._episodes)
        self._idf = np.log((n + 1.0) / (df + 1.0)).astype(np.float32)

    # ── Core LMM operations ───────────────────────────────────────────────────

    def retrieve(self, query: str, top_k: int = 5) -> List[Tuple[str, float]]:
        """
        Retrieve relevant memories by passing query through the LMM weights.
        The LMM output is compared against all stored episode vectors via cosine.
        Also blends in persistent memory slots.
        """
        if not self._episodes:
            return []

        q_vec = self._encode(query)
        # Forward pass through current LMM weights
        h     = self._layer1.forward(q_vec)
        lmm_q = self._layer2.forward(h)  # transformed query in value space

        # Blend with persistent memory
        p_blend = np.mean(self._persistent, axis=0)
        q_blend = 0.8 * lmm_q + 0.2 * p_blend

        # Score all episodes
        scores: List[Tuple[float, TitansEntry]] = []
        for ep in self._episodes:
            sim = float(np.dot(q_blend, ep.vec) /
                        (np.linalg.norm(q_blend) * np.linalg.norm(ep.vec) + 1e-8))
            # Boost by surprise (memorable = important)
            weighted = sim * (0.7 + 0.3 * min(ep.surprise, 1.0))
            scores.append((weighted, ep))

        scores.sort(key=lambda x: x[0], reverse=True)
        return [(ep.text, round(score, 4)) for score, ep in scores[:top_k]]

    def memorise(self, text: str) -> float:
        """
        Memorise text by updating LMM weights via gradient descent.
        Returns the surprise score.
        """
        x_vec = self._encode(text)
        if np.linalg.norm(x_vec) < 1e-8:
            return 0.0

        # Target: the input itself (autoencoder objective — reconstruct what you see)
        h1      = self._layer1.forward(x_vec)
        # Layer 2 gradient: reconstruct x_vec from h1
        s2      = self._layer2.grad_update(h1, x_vec, self._lr)
        # Layer 1 gradient: reconstruct the intermediate h1 target
        h1_tgt  = self._layer2.W.T @ (x_vec - self._layer2.forward(h1))
        s1      = self._layer1.grad_update(x_vec, np.tanh(h1_tgt), self._lr * 0.5)

        surprise = s1 + s2

        # Apply forgetting gate
        self._layer1.forget(self._decay)
        self._layer2.forget(self._decay)

        # Record episode if sufficiently surprising
        if surprise >= self._surprise_thr:
            entry = TitansEntry(
                id=f"titan-{int(time.time()*1000)}",
                text=text[:400],
                vec=x_vec,
                surprise=min(surprise / 10.0, 2.0),
            )
            self._episodes.append(entry)
            if len(self._episodes) > self._capacity:
                # Evict least surprising
                self._episodes.sort(key=lambda e: e.surprise)
                self._episodes = self._episodes[len(self._episodes)//10:]
            self._rebuild_idf()
            logger.debug("Titans: memorised (surprise=%.3f)", surprise)

        return surprise

    # ── Surprise detection ────────────────────────────────────────────────────

    def surprise_score(self, text: str) -> float:
        """Non-destructive: compute how surprising text is WITHOUT updating weights."""
        x_vec = self._encode(text)
        if np.linalg.norm(x_vec) < 1e-8:
            return 0.0
        h     = self._layer1.forward(x_vec)
        recon = self._layer2.forward(h)
        return float(np.mean((recon - x_vec) ** 2))

    # ── Serialisation ──────────────────────────────────────────────────────────

    def save(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "layer1": self._layer1.to_dict(),
                "layer2": self._layer2.to_dict(),
                "persistent": self._persistent.tolist(),
                "vocab": self._vocab,
                "idf": self._idf.tolist(),
                "episodes": [
                    {"id": e.id, "text": e.text, "vec": e.vec.tolist(),
                     "timestamp": e.timestamp, "surprise": e.surprise}
                    for e in self._episodes
                ],
            }
            self._path.write_text(json.dumps(data))
        except Exception as exc:
            logger.warning("Titans save failed: %s", exc)

    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            data = json.loads(self._path.read_text())
            self._layer1 = _Linear.from_dict(data["layer1"])
            self._layer2 = _Linear.from_dict(data["layer2"])
            self._persistent = np.array(data["persistent"], dtype=np.float32)
            self._vocab = data.get("vocab", {})
            self._idf   = np.array(data.get("idf", [1.0] * self._dim), dtype=np.float32)
            self._episodes = [
                TitansEntry(
                    id=e["id"], text=e["text"],
                    vec=np.array(e["vec"], dtype=np.float32),
                    timestamp=e["timestamp"], surprise=e["surprise"],
                )
                for e in data.get("episodes", [])
            ]
            logger.info("Titans LTM loaded: %d episodes", len(self._episodes))
        except Exception as exc:
            logger.warning("Titans load failed: %s", exc)

    def stats(self) -> Dict[str, Any]:
        return {
            "episodes": len(self._episodes),
            "dim": self._dim,
            "hidden": self._hidden,
            "lr": self._lr,
            "decay": self._decay,
            "vocab_size": len(self._vocab),
            "capacity": self._capacity,
        }
