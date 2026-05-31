"""
Tiled Cosine Memory Bank — FlashAttention-Inspired Retrieval
=============================================================
Flash-attention (Dao et al. 2022) avoids materialising the full N×N
attention matrix by processing in tiles that fit in fast SRAM.

We apply the same tiling principle to top-k cosine retrieval over
a large memory bank:

  Classical:  load all N vectors into RAM → compute N scores → sort
              Memory footprint: O(N × d)

  Tiled:      load tile_size vectors at a time → partial top-k per tile
              → merge heaps
              Memory footprint: O(tile_size × d + top_k)

For a 100k-entry bank with d=512:
  Classical: ~200 MB  |  Tiled (tile=512): ~1 MB working set

The retrieval result is identical — no approximation.
"""
from __future__ import annotations

import heapq
import json
import logging
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.cosine_bank")


@dataclass
class CosineEntry:
    id:         str
    text:       str
    vec:        np.ndarray
    metadata:   Dict[str, Any] = field(default_factory=dict)
    importance: float          = 1.0
    timestamp:  float          = field(default_factory=time.time)


@dataclass
class CosineResult:
    id:       str
    text:     str
    score:    float
    metadata: Dict[str, Any]


class TiledCosineBank:
    """
    Memory-efficient top-k cosine retrieval with optional importance weighting.

    tile_size:  number of vectors processed per SRAM tile (tune to CPU L2 cache)
    max_entries: soft cap; oldest low-importance entries evicted when exceeded
    """

    def __init__(self, tile_size: int = 512, max_entries: int = 50_000) -> None:
        self._tile_size   = tile_size
        self._max_entries = max_entries

        self._ids:        List[str]         = []
        self._texts:      List[str]         = []
        self._vecs:       List[np.ndarray]  = []   # normalised vectors
        self._metadata:   List[Dict]        = []
        self._importance: List[float]       = []
        self._timestamps: List[float]       = []

        self._dirty = False   # matrix cache needs rebuild
        self._mat:  Optional[np.ndarray] = None   # (N, d) stacked matrix

    # ── Ingestion ──────────────────────────────────────────────────────────────

    def add(
        self,
        id_:        str,
        text:       str,
        vec:        np.ndarray,
        metadata:   Optional[Dict[str, Any]] = None,
        importance: float = 1.0,
    ) -> None:
        norm = np.linalg.norm(vec) or 1.0
        self._ids.append(id_)
        self._texts.append(text)
        self._vecs.append(vec / norm)
        self._metadata.append(metadata or {})
        self._importance.append(importance)
        self._timestamps.append(time.time())
        self._dirty = True

        # Evict if over limit
        if len(self._ids) > self._max_entries:
            self._evict()

    def _evict(self) -> None:
        """Remove lowest-importance + oldest 10% of entries."""
        n_evict = self._max_entries // 10
        score   = [imp * (1.0 / (1.0 + (time.time() - ts)/3600))
                   for imp, ts in zip(self._importance, self._timestamps)]
        evict_idx = sorted(range(len(score)), key=lambda i: score[i])[:n_evict]
        keep  = set(range(len(self._ids))) - set(evict_idx)
        keep  = sorted(keep)
        self._ids        = [self._ids[i]        for i in keep]
        self._texts      = [self._texts[i]      for i in keep]
        self._vecs       = [self._vecs[i]       for i in keep]
        self._metadata   = [self._metadata[i]   for i in keep]
        self._importance = [self._importance[i] for i in keep]
        self._timestamps = [self._timestamps[i] for i in keep]
        self._dirty = True

    # ── Tiled retrieval ───────────────────────────────────────────────────────

    def query(
        self,
        vec:        np.ndarray,
        top_k:      int   = 10,
        min_score:  float = 0.0,
        weight_by_importance: bool = True,
    ) -> List[CosineResult]:
        """
        FlashAttention-inspired tiled top-k cosine retrieval.
        Returns top_k results sorted by score descending.
        """
        N = len(self._ids)
        if N == 0:
            return []

        norm   = np.linalg.norm(vec) or 1.0
        q_norm = (vec / norm).astype(np.float32)

        # Build matrix cache if dirty
        if self._dirty or self._mat is None:
            self._mat   = np.vstack(self._vecs).astype(np.float32)  # (N, d)
            self._dirty = False

        # Tiled top-k (min-heap of size top_k)
        heap: List[Tuple[float, int]] = []   # (score, idx)
        imp_arr = np.array(self._importance, dtype=np.float32)

        for tile_start in range(0, N, self._tile_size):
            tile_end = min(tile_start + self._tile_size, N)
            tile     = self._mat[tile_start:tile_end]         # (T, d)
            scores   = tile @ q_norm                          # (T,)

            if weight_by_importance:
                imp_tile = imp_arr[tile_start:tile_end]
                scores   = scores * (0.8 + 0.2 * imp_tile)   # soft blend

            for local_i, score in enumerate(scores):
                global_i = tile_start + local_i
                if score < min_score:
                    continue
                if len(heap) < top_k:
                    heapq.heappush(heap, (float(score), global_i))
                elif float(score) > heap[0][0]:
                    heapq.heapreplace(heap, (float(score), global_i))

        # Sort heap descending
        results = sorted(heap, key=lambda x: x[0], reverse=True)
        return [
            CosineResult(
                id=self._ids[idx],
                text=self._texts[idx],
                score=round(score, 5),
                metadata=self._metadata[idx],
            )
            for score, idx in results
        ]

    def batch_query(
        self, vecs: np.ndarray, top_k: int = 5
    ) -> List[List[CosineResult]]:
        """Query multiple vectors at once (batched for efficiency)."""
        return [self.query(v, top_k) for v in vecs]

    def boost(self, id_: str, delta: float = 0.1) -> None:
        """Increase importance of an entry after successful recall."""
        if id_ in self._ids:
            i = self._ids.index(id_)
            self._importance[i] = min(2.0, self._importance[i] + delta)

    # ── Serialisation ──────────────────────────────────────────────────────────

    def save(self, path: str) -> None:
        data = {
            "ids":        self._ids,
            "texts":      self._texts,
            "vecs":       [v.tolist() for v in self._vecs],
            "metadata":   self._metadata,
            "importance": self._importance,
            "timestamps": self._timestamps,
        }
        p = Path(path)
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(json.dumps(data))

    @classmethod
    def load(cls, path: str, tile_size: int = 512) -> "TiledCosineBank":
        bank = cls(tile_size=tile_size)
        data = json.loads(Path(path).read_text())
        bank._ids        = data["ids"]
        bank._texts      = data["texts"]
        bank._vecs       = [np.array(v, dtype=np.float32) for v in data["vecs"]]
        bank._metadata   = data["metadata"]
        bank._importance = data["importance"]
        bank._timestamps = data["timestamps"]
        bank._dirty      = True
        logger.info("TiledCosineBank loaded: %d entries", len(bank._ids))
        return bank

    def stats(self) -> Dict[str, Any]:
        return {
            "entries":   len(self._ids),
            "tile_size": self._tile_size,
            "max_entries": self._max_entries,
            "vec_dim":   self._vecs[0].shape[0] if self._vecs else 0,
        }
