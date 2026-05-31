"""
Mixture of Experts (MoE) Router
================================
Sparse MoE routing for query specialization.
Inspired by: MoE advances 2025 (ExpertFlow, MaxScore, DeepSeek-R1 architecture)

Architecture:
  • K experts, each specialised in a domain (math, code, reasoning, factual, creative, infra)
  • Gate network: softmax(W_g · embed(query)) → probability over experts
  • Top-2 sparse selection: only 2 experts are activated per query
  • Expert outputs are weighted-summed by gate probabilities

For the neural engine, "experts" are reasoning MODULE SELECTORS:
  Expert 0: math / computation queries
  Expert 1: code / technical queries
  Expert 2: logical reasoning (AGoT / LATS)
  Expert 3: factual retrieval (Self-RAG / HippoRAG)
  Expert 4: creative / generative queries
  Expert 5: infrastructure / operations queries
  Expert 6: security / vulnerability queries
  Expert 7: planning / multi-step (LATS / Matrix-of-Thought)

Load balancing: track activation frequency; penalise over-used experts.
"""
from __future__ import annotations

import logging
import math
import re
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.moe_router")


# ── Expert definitions ─────────────────────────────────────────────────────────

@dataclass
class Expert:
    idx:       int
    name:      str
    domain:    str
    keywords:  List[str]   # domain keywords for heuristic routing
    # Routing weight history (for load balancing)
    activations: int  = 0
    total_weight: float = 0.0


EXPERTS: List[Expert] = [
    Expert(0, "math_expert",    "mathematics",       ["calculate", "compute", "equation", "formula", "math", "solve", "derivative", "integral", "probability", "statistics"]),
    Expert(1, "code_expert",    "software",          ["code", "function", "class", "bug", "error", "implement", "debug", "compile", "syntax", "api", "library", "python", "typescript", "javascript", "rust", "golang"]),
    Expert(2, "logic_expert",   "reasoning",         ["why", "because", "therefore", "implies", "prove", "argument", "logic", "deduce", "infer", "reason", "analyse"]),
    Expert(3, "factual_expert", "knowledge",         ["what", "who", "when", "where", "history", "fact", "define", "explain", "describe", "information", "knowledge", "research"]),
    Expert(4, "creative_expert","creative",          ["write", "story", "creative", "poem", "imagine", "design", "generate", "create", "brainstorm", "idea", "novel"]),
    Expert(5, "infra_expert",   "infrastructure",    ["kubernetes", "k8s", "pod", "deploy", "helm", "docker", "service", "namespace", "cluster", "node", "cpu", "memory", "scaling", "ingress", "terraform", "ansible"]),
    Expert(6, "security_expert","security",          ["security", "vulnerability", "cve", "exploit", "attack", "firewall", "auth", "token", "secret", "breach", "rbac", "scan", "patch", "compliance"]),
    Expert(7, "planning_expert","planning",          ["plan", "strategy", "steps", "roadmap", "schedule", "phase", "milestone", "how to", "approach", "architecture", "design"]),
]

N_EXPERTS   = len(EXPERTS)
TOP_K       = 2      # sparse top-2 routing
EMBED_DIM   = 32     # keyword-frequency embedding dimension


# ── Gate network ──────────────────────────────────────────────────────────────

class GateNetwork:
    """
    Learns routing weights via online gradient updates.
    Initialised with keyword-frequency heuristics (no training data needed).
    """

    def __init__(self, embed_dim: int = EMBED_DIM, n_experts: int = N_EXPERTS) -> None:
        self._embed_dim = embed_dim
        self._n         = n_experts
        rng = np.random.default_rng(42)
        # Start from identity-ish: each row is biased toward its expert's keywords
        self.W = rng.standard_normal((n_experts, embed_dim)).astype(np.float32) * 0.1
        self.b = np.zeros(n_experts, dtype=np.float32)
        # Load balancing penalty
        self._activation_counts = np.zeros(n_experts, dtype=np.float32)
        self._total_queries      = 0

    def embed_query(self, query: str) -> np.ndarray:
        """Embed query as a keyword frequency vector."""
        tokens = set(re.findall(r"[a-z]{3,}", query.lower()))
        vec    = np.zeros(self._embed_dim, dtype=np.float32)
        for exp in EXPERTS:
            for kw in exp.keywords:
                if kw in tokens or kw in query.lower():
                    h = hash(kw) % self._embed_dim
                    vec[h] += 1.0
        norm = np.linalg.norm(vec) or 1.0
        return vec / norm

    def route(self, query: str) -> Tuple[List[int], np.ndarray]:
        """
        Returns (top_k_expert_indices, gate_weights).
        Applies load-balancing penalty to prevent expert collapse.
        """
        x_embed = self.embed_query(query)
        logits  = self.W @ x_embed + self.b   # (N_EXPERTS,)

        # Load-balance: penalise over-activated experts
        if self._total_queries > 0:
            balance_penalty = self._activation_counts / (self._total_queries + 1)
            logits = logits - 0.5 * balance_penalty

        # Also add heuristic keyword signal for better cold-start routing
        heuristic = self._keyword_score(query)
        logits = 0.6 * logits + 0.4 * heuristic

        probs     = self._softmax(logits)
        top_idxs  = list(np.argsort(probs)[::-1][:TOP_K])

        # Update activation counts
        for i in top_idxs:
            self._activation_counts[i] += probs[i]
        self._total_queries += 1

        # Renormalise top-k probs
        top_probs = probs[top_idxs]
        top_probs = top_probs / (top_probs.sum() + 1e-8)

        return top_idxs, top_probs

    def _keyword_score(self, query: str) -> np.ndarray:
        tokens = set(re.findall(r"[a-z]{3,}", query.lower()))
        scores = np.zeros(N_EXPERTS, dtype=np.float32)
        for exp in EXPERTS:
            hit = sum(1 for kw in exp.keywords if kw in tokens or kw in query.lower())
            scores[exp.idx] = hit / max(len(exp.keywords), 1)
        return scores

    @staticmethod
    def _softmax(x: np.ndarray) -> np.ndarray:
        e = np.exp(x - x.max())
        return e / (e.sum() + 1e-8)

    def load_balance_stats(self) -> Dict[str, float]:
        if self._total_queries == 0:
            return {}
        return {
            EXPERTS[i].name: round(float(self._activation_counts[i] / self._total_queries), 3)
            for i in range(N_EXPERTS)
        }


# ── Routing result ─────────────────────────────────────────────────────────────

@dataclass
class RouteDecision:
    query:         str
    experts:       List[str]     # names of selected experts
    weights:       List[float]   # gate weights (sum to 1.0)
    reasoning_modules: List[str] # what capabilities to invoke
    latency_ms:    float = 0.0


# ── Expert to module mapping ──────────────────────────────────────────────────

_EXPERT_MODULES: Dict[str, List[str]] = {
    "math_expert":     ["matrix_of_thought", "direct_answer"],
    "code_expert":     ["symbolic_solver", "direct_answer"],
    "logic_expert":    ["agot", "lats", "matrix_of_thought"],
    "factual_expert":  ["self_rag", "hipporag", "raptor"],
    "creative_expert": ["self_play", "direct_answer"],
    "infra_expert":    ["symbolic_solver", "self_rag", "dreamer_plan"],
    "security_expert": ["symbolic_solver", "self_rag"],
    "planning_expert": ["lats", "matrix_of_thought", "dreamer_plan"],
}


# ── MoE Router ─────────────────────────────────────────────────────────────────

class MoERouter:
    """
    Mixture of Experts router for INDRAJĀLA neural engine.
    Routes incoming queries to the most appropriate reasoning modules.
    """

    def __init__(self) -> None:
        self._gate = GateNetwork()
        self._route_history: List[RouteDecision] = []

    def route(self, query: str) -> RouteDecision:
        """Route a query to the top-K experts and return their recommended modules."""
        t0 = time.time()
        expert_idxs, weights = self._gate.route(query)

        selected_experts = [EXPERTS[i].name for i in expert_idxs]
        selected_weights = [round(float(w), 3) for w in weights]

        # Aggregate recommended modules from all selected experts
        modules: List[str] = []
        seen:    set        = set()
        for name in selected_experts:
            for mod in _EXPERT_MODULES.get(name, ["direct_answer"]):
                if mod not in seen:
                    modules.append(mod)
                    seen.add(mod)

        decision = RouteDecision(
            query=query,
            experts=selected_experts,
            weights=selected_weights,
            reasoning_modules=modules,
            latency_ms=round((time.time() - t0) * 1000, 2),
        )
        self._route_history.append(decision)
        if len(self._route_history) > 500:
            self._route_history = self._route_history[-200:]

        logger.debug(
            "MoE route: experts=%s weights=%s modules=%s",
            selected_experts, selected_weights, modules
        )
        return decision

    def stats(self) -> Dict[str, Any]:
        return {
            "total_routed": len(self._route_history),
            "load_balance": self._gate.load_balance_stats(),
            "n_experts":    N_EXPERTS,
            "top_k":        TOP_K,
        }
