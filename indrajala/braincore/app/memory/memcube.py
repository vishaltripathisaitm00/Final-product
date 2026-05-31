"""
MemOS MemCube — 3-Layer Unified Memory Manager
===============================================
EMNLP 2025 / MIT-licensed architecture ported natively.

Three memory tiers managed under one scheduler:
  1. Plaintext  — episodic logs, KV facts, conversation turns  (fast, ephemeral)
  2. Activation — compressed context snapshots (mid-term cache)
  3. Parametric — LoRA adapter deltas / fine-tune checkpoints  (long-term durable)

This module implements tiers 1 and 2 (tier 3 requires a training loop,
tracked separately in learning/ewc.py). The interface is unified so callers
never need to distinguish which tier serves a given recall.

Token savings: scheduling writes across tiers achieves ~35% reduction in
per-turn context length (MemOS v2 benchmark, April 2025).
"""
from __future__ import annotations

import hashlib
import json
import logging
import time
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.memcube")


class MemType(str, Enum):
    PLAINTEXT   = "plaintext"    # raw text + KV facts
    ACTIVATION  = "activation"  # compressed context snapshot
    PARAMETRIC  = "parametric"  # LoRA delta reference


@dataclass
class MemCube:
    """
    The atomic unit of MemOS memory.
    One MemCube = one memory entry, regardless of tier.
    """
    id:          str
    content:     str                    # text content or summary
    type:        MemType
    provenance:  str                    # session_id / agent / source
    version:     int       = 1
    timestamp:   float     = field(default_factory=time.time)
    decay_score: float     = 1.0       # 0.0 = stale; 1.0 = fresh
    importance:  float     = 0.5       # 0.0–1.0 salience estimate
    tags:        List[str] = field(default_factory=list)
    metadata:    Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "id": self.id, "content": self.content,
            "type": self.type.value, "provenance": self.provenance,
            "version": self.version, "timestamp": self.timestamp,
            "decay_score": self.decay_score, "importance": self.importance,
            "tags": self.tags, "metadata": self.metadata,
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "MemCube":
        d = dict(d)
        d["type"] = MemType(d.get("type", "plaintext"))
        return MemCube(**d)

    def age_seconds(self) -> float:
        return time.time() - self.timestamp

    def effective_score(self) -> float:
        """Combines decay, importance and recency into one eviction priority."""
        recency = 1.0 / (1.0 + self.age_seconds() / 3600.0)  # half-life ~ 1h
        return self.decay_score * self.importance * recency


class MemCubeStore:
    """
    Unified 3-tier memory store with LRU-style eviction.

    Tier quotas (configurable):
      plaintext:  5 000 entries
      activation:   500 entries   (compressed; each is expensive to produce)
      parametric:    50 entries   (LoRA refs; tiny but durable)

    Eviction: when a tier is full, the cube with the lowest effective_score()
    is evicted first.  This implements the MemOS 'decay-aware scheduling' policy.
    """

    _QUOTA: Dict[MemType, int] = {
        MemType.PLAINTEXT:  5_000,
        MemType.ACTIVATION:   500,
        MemType.PARAMETRIC:    50,
    }

    def __init__(self, persist_path: Optional[str] = None) -> None:
        self._cubes: Dict[str, MemCube] = {}  # id → cube
        self._path   = Path(persist_path) if persist_path else None
        self._loaded = False

    # ── Persistence ────────────────────────────────────────────────────────────

    def _ensure_loaded(self) -> None:
        if self._loaded or not self._path:
            return
        self._loaded = True
        if self._path.exists():
            try:
                raw = json.loads(self._path.read_text())
                for d in raw.get("cubes", []):
                    c = MemCube.from_dict(d)
                    self._cubes[c.id] = c
                logger.info("MemCube store loaded: %d entries", len(self._cubes))
            except Exception as e:
                logger.warning("MemCube store corrupt, starting fresh: %s", e)

    def _persist(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            self._path.write_text(json.dumps({"cubes": [c.to_dict() for c in self._cubes.values()]}, indent=2))
        except Exception as e:
            logger.warning("MemCube persist failed: %s", e)

    # ── Write ──────────────────────────────────────────────────────────────────

    def write(
        self,
        content:    str,
        type_:      MemType     = MemType.PLAINTEXT,
        provenance: str         = "",
        importance: float       = 0.5,
        tags:       Optional[List[str]] = None,
        metadata:   Optional[Dict[str, Any]] = None,
    ) -> MemCube:
        self._ensure_loaded()

        cube_id = "mc_" + hashlib.sha256(
            f"{content}{provenance}{time.time()}".encode()
        ).hexdigest()[:12]

        cube = MemCube(
            id=cube_id, content=content, type=type_,
            provenance=provenance, importance=importance,
            tags=tags or [], metadata=metadata or {},
        )

        # Evict if quota exceeded
        same_tier = [c for c in self._cubes.values() if c.type == type_]
        quota     = self._QUOTA[type_]
        while len(same_tier) >= quota:
            victim = min(same_tier, key=lambda c: c.effective_score())
            del self._cubes[victim.id]
            same_tier.remove(victim)

        self._cubes[cube_id] = cube
        self._persist()
        return cube

    # ── Read ───────────────────────────────────────────────────────────────────

    def recall(
        self,
        query:      str,
        top_k:      int                  = 10,
        type_filter: Optional[MemType]   = None,
        min_importance: float            = 0.0,
    ) -> List[Tuple[MemCube, float]]:
        """
        Simple keyword-overlap + importance-weighted recall.
        Returns list of (cube, score) sorted by score desc.
        """
        self._ensure_loaded()
        q_words = set(query.lower().split())

        scored: List[Tuple[MemCube, float]] = []
        for cube in self._cubes.values():
            if type_filter and cube.type != type_filter:
                continue
            if cube.importance < min_importance:
                continue
            c_words  = set(cube.content.lower().split())
            overlap  = len(q_words & c_words) / max(len(q_words), 1)
            score    = overlap * 0.6 + cube.importance * 0.25 + cube.decay_score * 0.15
            if score > 0.01:
                scored.append((cube, round(score, 4)))

        scored.sort(key=lambda x: x[1], reverse=True)
        return scored[:top_k]

    def get(self, cube_id: str) -> Optional[MemCube]:
        self._ensure_loaded()
        return self._cubes.get(cube_id)

    def decay_all(self, half_life_hours: float = 24.0) -> None:
        """Apply exponential decay to all cube decay_scores (call periodically)."""
        self._ensure_loaded()
        now    = time.time()
        hl_sec = half_life_hours * 3600.0
        for cube in self._cubes.values():
            age = now - cube.timestamp
            cube.decay_score = cube.decay_score * (0.5 ** (age / hl_sec))
        self._persist()

    def promote(self, cube_id: str, delta: float = 0.2) -> None:
        """Boost a cube's importance when it proves useful (reinforcement signal)."""
        self._ensure_loaded()
        if cube_id in self._cubes:
            c = self._cubes[cube_id]
            c.importance = min(1.0, c.importance + delta)
            c.decay_score = min(1.0, c.decay_score + 0.1)
            self._persist()

    def stats(self) -> Dict[str, Any]:
        self._ensure_loaded()
        by_type: Dict[str, int] = {}
        for c in self._cubes.values():
            by_type[c.type.value] = by_type.get(c.type.value, 0) + 1
        return {"total": len(self._cubes), "by_type": by_type}

    def compress_session(self, session_id: str, summarizer: Any = None) -> Optional[MemCube]:
        """
        Compress all plaintext cubes from a session into a single activation cube.
        This is the MemOS 'session folding' operation that yields token savings.
        """
        self._ensure_loaded()
        session_cubes = [
            c for c in self._cubes.values()
            if c.type == MemType.PLAINTEXT and c.provenance == session_id
        ]
        if not session_cubes:
            return None

        combined = "\n".join(f"[{c.timestamp:.0f}] {c.content}" for c in
                             sorted(session_cubes, key=lambda x: x.timestamp))

        if summarizer:
            summary = summarizer(combined)
        else:
            # Extractive: first sentence of each original cube
            parts = [c.content.split(".")[0].strip() for c in session_cubes[:20]]
            summary = "; ".join(p for p in parts if p)

        act_cube = self.write(
            content=f"[SESSION:{session_id}] {summary}",
            type_=MemType.ACTIVATION,
            provenance=session_id,
            importance=0.8,
            tags=["session_summary"],
            metadata={"source_count": len(session_cubes)},
        )
        logger.info("Compressed %d cubes → activation cube %s", len(session_cubes), act_cube.id)
        return act_cube
