"""
Progressive Neural Networks — Immune to Catastrophic Forgetting
================================================================
Rusu et al. 2016 (DeepMind) — architecture-based continual learning.

Key property: previous columns are FROZEN after training.
New tasks get fresh columns with lateral connections from all previous ones.
Forgetting is impossible by design — frozen weights cannot change.

This module implements progressive columns as embedding-level abstractions
suitable for BrainCore's semantic skill expansion (adding new domains
without losing existing knowledge).

Each 'column' represents one skill / domain:
  • Column 0: infrastructure operations (base)
  • Column 1: security analysis (lateral from Col 0)
  • Column 2: cost optimization (lateral from Col 0 + 1)
  • etc.

When a new question arrives, all active columns process it and
their outputs are blended by a learned gate.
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

logger = logging.getLogger("indrajala.progressive")


# ── Single layer with lateral connections ─────────────────────────────────────

class LinearLayer:
    """Minimal feedforward layer (W · x + b) with random init."""

    def __init__(self, in_dim: int, out_dim: int, rng: np.random.Generator) -> None:
        # Xavier init
        bound = math.sqrt(6.0 / (in_dim + out_dim))
        self.W = rng.uniform(-bound, bound, (out_dim, in_dim)).astype(np.float32)
        self.b = np.zeros(out_dim, dtype=np.float32)

    def forward(self, x: np.ndarray) -> np.ndarray:
        return np.maximum(0, self.W @ x + self.b)  # ReLU activation

    def to_dict(self) -> Dict[str, Any]:
        return {"W": self.W.tolist(), "b": self.b.tolist()}

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "LinearLayer":
        layer = object.__new__(LinearLayer)
        layer.W = np.array(d["W"], dtype=np.float32)
        layer.b = np.array(d["b"], dtype=np.float32)
        return layer


class LateralAdapter:
    """Maps a previous column's hidden state into the current column's hidden space."""

    def __init__(self, prev_dim: int, curr_dim: int, rng: np.random.Generator) -> None:
        bound   = math.sqrt(6.0 / (prev_dim + curr_dim))
        self.W  = (rng.uniform(-bound, bound, (curr_dim, prev_dim)) * 0.01).astype(np.float32)

    def forward(self, h_prev: np.ndarray) -> np.ndarray:
        return np.maximum(0, self.W @ h_prev)

    def to_dict(self) -> Dict[str, Any]:
        return {"W": self.W.tolist()}

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "LateralAdapter":
        a = object.__new__(LateralAdapter)
        a.W = np.array(d["W"], dtype=np.float32)
        return a


# ── Progressive Column (one per task/domain) ──────────────────────────────────

@dataclass
class ProgressiveColumn:
    """
    One column in the progressive network.

    domain:      human-readable name of this skill
    frozen:      True after training on this task (weights locked)
    layers:      feedforward layers for this column
    laterals:    lateral adapters from each previous column
    """
    domain:   str
    frozen:   bool                       = False
    layers:   List[LinearLayer]          = field(default_factory=list)
    laterals: List[List[LateralAdapter]] = field(default_factory=list)
                                           # laterals[layer_idx][prev_col_idx]

    def forward(self, x: np.ndarray, prev_hiddens: List[List[np.ndarray]]) -> List[np.ndarray]:
        """
        Forward pass through this column.
        prev_hiddens[layer_idx][col_idx] = hidden state of col_idx at layer_idx.
        Returns hidden states at each layer.
        """
        hiddens: List[np.ndarray] = []
        h = x
        for li, layer in enumerate(self.layers):
            h = layer.forward(h)
            # Add lateral signals from all previous columns
            if li < len(self.laterals):
                for ci, adapter in enumerate(self.laterals[li]):
                    if li < len(prev_hiddens) and ci < len(prev_hiddens[li]):
                        h = h + adapter.forward(prev_hiddens[li][ci])
            hiddens.append(h)
        return hiddens

    def to_dict(self) -> Dict[str, Any]:
        return {
            "domain":   self.domain,
            "frozen":   self.frozen,
            "layers":   [l.to_dict() for l in self.layers],
            "laterals": [[a.to_dict() for a in col] for col in self.laterals],
        }

    @staticmethod
    def from_dict(d: Dict[str, Any]) -> "ProgressiveColumn":
        col = ProgressiveColumn(domain=d["domain"], frozen=d.get("frozen", False))
        col.layers   = [LinearLayer.from_dict(l) for l in d.get("layers", [])]
        col.laterals = [[LateralAdapter.from_dict(a) for a in adapters]
                        for adapters in d.get("laterals", [])]
        return col


# ── Progressive Network ───────────────────────────────────────────────────────

class ProgressiveNetwork:
    """
    Full progressive neural network.
    Manages multiple columns, one per learned domain/task.
    Blends outputs with a learned gate vector.

    Architecture (per column, per layer):
      h_l = ReLU( W_l · h_{l-1}  +  Σ_k U^k_l · h^k_{l-1} )

    Where:
      W_l = this column's weights at layer l
      U^k_l = lateral adapter from column k at layer l
    """

    def __init__(
        self,
        input_dim:   int,
        hidden_dims: List[int],
        output_dim:  int,
        persist_path: Optional[str] = None,
        seed:         int = 42,
    ) -> None:
        self._in_dim    = input_dim
        self._h_dims    = hidden_dims
        self._out_dim   = output_dim
        self._columns:  List[ProgressiveColumn] = []
        self._gate:     Optional[np.ndarray]    = None
        self._path      = Path(persist_path) if persist_path else None
        self._rng       = np.random.default_rng(seed)
        self._load()

    # ── Column management ─────────────────────────────────────────────────────

    def add_column(self, domain: str) -> ProgressiveColumn:
        """
        Add a new column for a new domain. All previous columns are frozen.
        """
        # Freeze all existing columns
        for col in self._columns:
            col.frozen = True

        dims   = [self._in_dim] + self._h_dims + [self._out_dim]
        layers = [LinearLayer(dims[i], dims[i+1], self._rng) for i in range(len(dims)-1)]

        # Create lateral adapters from each previous column at each layer
        laterals: List[List[LateralAdapter]] = []
        for li in range(len(layers)):
            layer_laterals = []
            for prev_col in self._columns:
                prev_h_dim = prev_col.layers[li].b.shape[0] if li < len(prev_col.layers) else self._in_dim
                curr_h_dim = layers[li].b.shape[0]
                layer_laterals.append(LateralAdapter(prev_h_dim, curr_h_dim, self._rng))
            laterals.append(layer_laterals)

        col = ProgressiveColumn(domain=domain, layers=layers, laterals=laterals)
        self._columns.append(col)

        # Expand gate
        n = len(self._columns)
        self._gate = np.ones(n, dtype=np.float32) / n

        logger.info("ProgressiveNet: added column '%s' (total=%d)", domain, n)
        self._persist()
        return col

    def forward(self, x: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
        """
        Forward pass across all columns.
        Returns (blended_output, per_column_outputs).
        """
        if not self._columns:
            return np.zeros(self._out_dim, dtype=np.float32), np.array([])

        all_outputs: List[np.ndarray] = []
        all_hiddens: List[List[np.ndarray]] = [[] for _ in range(len(self._columns[0].layers))]

        for ci, col in enumerate(self._columns):
            prev_hiddens: List[List[np.ndarray]] = [
                [all_hiddens[li][pci] for pci in range(ci)]
                for li in range(len(col.layers))
            ]
            hiddens = col.forward(x, prev_hiddens)
            for li, h in enumerate(hiddens):
                all_hiddens[li].append(h)
            all_outputs.append(hiddens[-1] if hiddens else np.zeros(self._out_dim))

        outputs  = np.vstack(all_outputs)           # (n_cols, out_dim)
        gate     = self._gate / (self._gate.sum() + 1e-8)
        blended  = (gate[:, None] * outputs).sum(axis=0)
        return blended, gate

    def embed(self, text_tokens: List[float]) -> np.ndarray:
        """
        Simple interface: encode a feature vector and run through ProgNet.
        Returns the blended output representation.
        """
        x = np.array(text_tokens, dtype=np.float32)
        # Pad / truncate to input_dim
        if len(x) < self._in_dim:
            x = np.pad(x, (0, self._in_dim - len(x)))
        else:
            x = x[:self._in_dim]
        norm  = np.linalg.norm(x) or 1.0
        blended, gate = self.forward(x / norm)
        return blended

    def list_domains(self) -> List[str]:
        return [c.domain for c in self._columns]

    # ── Serialisation ──────────────────────────────────────────────────────────

    def _persist(self) -> None:
        if not self._path:
            return
        try:
            self._path.parent.mkdir(parents=True, exist_ok=True)
            data = {
                "in_dim": self._in_dim, "h_dims": self._h_dims, "out_dim": self._out_dim,
                "columns": [c.to_dict() for c in self._columns],
                "gate": self._gate.tolist() if self._gate is not None else [],
            }
            self._path.write_text(json.dumps(data))
        except Exception as e:
            logger.warning("ProgressiveNet persist failed: %s", e)

    def _load(self) -> None:
        if not self._path or not self._path.exists():
            return
        try:
            data = json.loads(self._path.read_text())
            self._columns = [ProgressiveColumn.from_dict(c) for c in data.get("columns", [])]
            self._gate    = np.array(data.get("gate", []), dtype=np.float32) or None
            logger.info("ProgressiveNet loaded: %d columns", len(self._columns))
        except Exception as e:
            logger.warning("ProgressiveNet load failed: %s", e)

    def stats(self) -> Dict[str, Any]:
        return {
            "columns": len(self._columns),
            "domains": self.list_domains(),
            "frozen":  [c.frozen for c in self._columns],
            "architecture": [self._in_dim] + self._h_dims + [self._out_dim],
        }
