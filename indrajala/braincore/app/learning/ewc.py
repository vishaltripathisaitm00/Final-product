"""
EWC — Elastic Weight Consolidation
====================================
Kirkpatrick et al. 2017, updated for full-parameter continual pretraining
of LLMs (arxiv 2505.05946 — Gemma2, May 2025).

Prevents catastrophic forgetting by adding a quadratic penalty to the
loss function that resists changing weights that were important to the
previous task.

L(θ) = L_new(θ) + (λ/2) · Σᵢ Fᵢ · (θᵢ - θ*ᵢ)²

Where:
  Fᵢ  = Fisher Information diagonal (importance of weight i)
  θ*  = optimal weights from previous task
  λ   = consolidation strength (typically 1 – 10_000)

Recent results: 45.7% reduction in catastrophic forgetting for
knowledge-graph tasks on Gemma2 (May 2025).

This module works with PyTorch models when available, and provides
a pure-Python approximation for embedding-level vectors otherwise.
"""
from __future__ import annotations

import json
import logging
import math
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, Iterator, List, Optional, Tuple

logger = logging.getLogger("indrajala.ewc")


# ── Pure-Python Fisher approximation (no PyTorch required) ────────────────────

@dataclass
class NamedParam:
    """Lightweight stand-in for a named model parameter."""
    name:  str
    data:  List[float]       # flattened parameter values
    grad:  Optional[List[float]] = None


class FisherEstimator:
    """
    Diagonal Fisher Information estimator.

    Works in two modes:
      1. PyTorch mode — uses model.named_parameters() + autograd
      2. Embedding mode — approximates Fisher from gradient samples
         represented as float lists (useful for embedding fine-tuning logs)
    """

    @staticmethod
    def estimate_from_gradients(
        params:     List[NamedParam],
        n_samples:  int = 1,
    ) -> Dict[str, List[float]]:
        """
        Approximate diagonal Fisher as E[grad²].
        In practice, gradients should be accumulated over a calibration dataset.
        This returns F_i = avg(grad_i²) per parameter.
        """
        fisher: Dict[str, List[float]] = {}
        for p in params:
            if p.grad is None:
                fisher[p.name] = [0.0] * len(p.data)
            else:
                fisher[p.name] = [g ** 2 / max(n_samples, 1) for g in p.grad]
        return fisher

    @staticmethod
    def estimate_pytorch(model: Any, data_loader: Any, criterion: Any, n_samples: int = 200) -> Dict[str, List[float]]:
        """
        Full PyTorch Fisher estimation (requires torch).
        Accumulates squared gradients over n_samples batches.
        """
        try:
            import torch
            fisher: Dict[str, List[float]] = {
                n: [0.0] * p.numel() for n, p in model.named_parameters()
            }
            model.eval()
            count = 0
            for x, y in data_loader:
                if count >= n_samples:
                    break
                model.zero_grad()
                output = model(x)
                loss   = criterion(output, y)
                loss.backward()
                for name, param in model.named_parameters():
                    if param.grad is not None:
                        g = param.grad.data.cpu().view(-1).tolist()
                        fisher[name] = [f + gi**2 for f, gi in zip(fisher[name], g)]
                count += 1
            n = max(count, 1)
            return {k: [f / n for f in v] for k, v in fisher.items()}
        except ImportError:
            logger.warning("EWC: PyTorch not available; returning zero Fisher")
            return {}


class EWCLoss:
    """
    EWC penalty term.  Add to your training loss.

    penalty(θ) = (λ/2) · Σᵢ Fᵢ · (θᵢ - θ*ᵢ)²
    """

    def __init__(
        self,
        fisher:    Dict[str, List[float]],   # parameter name → [F_i values]
        anchors:   Dict[str, List[float]],   # parameter name → [θ*_i values]
        lambda_:   float = 1000.0,
    ) -> None:
        self.fisher  = fisher
        self.anchors = anchors
        self.lambda_ = lambda_

    def penalty(self, params: Dict[str, List[float]]) -> float:
        """Compute scalar EWC penalty (pure Python)."""
        total = 0.0
        for name, theta in params.items():
            if name not in self.fisher or name not in self.anchors:
                continue
            F     = self.fisher[name]
            theta_star = self.anchors[name]
            total += sum(f * (t - ts) ** 2
                         for f, t, ts in zip(F, theta, theta_star))
        return (self.lambda_ / 2.0) * total

    def penalty_pytorch(self, model: Any) -> Any:
        """Compute differentiable EWC penalty for PyTorch training."""
        try:
            import torch
            loss = torch.tensor(0.0, requires_grad=True)
            for name, param in model.named_parameters():
                if name not in self.fisher or name not in self.anchors:
                    continue
                F     = torch.tensor(self.fisher[name], dtype=torch.float32)
                anchor = torch.tensor(self.anchors[name], dtype=torch.float32)
                p_flat = param.view(-1)
                loss   = loss + (F * (p_flat - anchor) ** 2).sum()
            return (self.lambda_ / 2.0) * loss
        except ImportError:
            return 0.0


class EWC:
    """
    Convenience wrapper: stores task checkpoints and provides EWCLoss.

    Usage:
        ewc = EWC(lambda_=5000)
        ewc.checkpoint("task_1", param_dict, fisher_dict)
        ...
        penalty = ewc.penalty(current_param_dict)
    """

    def __init__(self, lambda_: float = 1000.0, persist_path: Optional[str] = None) -> None:
        self.lambda_     = lambda_
        self._checkpoints: Dict[str, Dict[str, Any]] = {}  # task_id → {params, fisher}
        self._path       = Path(persist_path) if persist_path else None
        self._load()

    def checkpoint(
        self,
        task_id: str,
        params:  Dict[str, List[float]],
        fisher:  Optional[Dict[str, List[float]]] = None,
    ) -> None:
        """Save a task checkpoint."""
        self._checkpoints[task_id] = {
            "params": params,
            "fisher": fisher or {k: [1.0] * len(v) for k, v in params.items()},
        }
        self._persist()
        logger.info("EWC: checkpointed task '%s' (%d params)", task_id, len(params))

    def penalty(self, current_params: Dict[str, List[float]]) -> float:
        """Total EWC penalty across all checkpointed tasks."""
        total = 0.0
        for ck in self._checkpoints.values():
            loss = EWCLoss(ck["fisher"], ck["params"], self.lambda_)
            total += loss.penalty(current_params)
        return total

    def list_tasks(self) -> List[str]:
        return list(self._checkpoints.keys())

    def _load(self) -> None:
        if self._path and self._path.exists():
            try:
                self._checkpoints = json.loads(self._path.read_text())
            except Exception:
                pass

    def _persist(self) -> None:
        if self._path:
            try:
                self._path.parent.mkdir(parents=True, exist_ok=True)
                self._path.write_text(json.dumps(self._checkpoints))
            except Exception:
                pass

    def stats(self) -> Dict[str, Any]:
        return {
            "lambda": self.lambda_,
            "tasks": self.list_tasks(),
            "total_checkpoints": len(self._checkpoints),
        }
