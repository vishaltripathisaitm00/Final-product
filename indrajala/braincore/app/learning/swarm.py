"""
Swarm Intelligence — Density-Driven Multi-Agent Answer Optimizer
================================================================
arXiv 2505.17115: "Swarm Intelligence Enhanced Reasoning: A Density-Driven
Framework for LLM-Based Multi-Agent Optimization"

Core algorithm: Particle Swarm Optimization (PSO) applied to the space of
candidate answers.

  • Each "particle" = a candidate answer (encoded as TF-IDF feature vector)
  • Position = feature vector of the answer text
  • Velocity = direction toward improvement (blend of personal best + global best)
  • Fitness   = heuristic quality score (length × specificity × logic × coverage)

After N iterations, the particle at the global best position is decoded
back to its answer text — this is the swarm's consensus answer.

Density component (from 2505.17115): before PSO, cluster all initial
candidates via k-means; initialise one particle per cluster centroid.
This prevents all particles from collapsing to the same local optimum.

Works purely in heuristic mode (no LLM). Can optionally use LLM to
generate the initial population of candidate answers.
"""
from __future__ import annotations

import asyncio
import logging
import math
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

import numpy as np

logger = logging.getLogger("indrajala.swarm")

LLMCallable = Callable[[str], Awaitable[str]]


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class Particle:
    idx:          int
    answer:       str
    position:     np.ndarray    # feature vector of answer
    velocity:     np.ndarray    # direction vector
    fitness:      float
    best_pos:     np.ndarray    # personal best position
    best_fitness: float
    best_answer:  str


@dataclass
class SwarmResult:
    query:       str
    best_answer: str
    best_fitness: float
    population:  int
    iterations:  int
    convergence: float      # final fitness improvement rate
    latency_ms:  float = 0.0


# ── Feature encoding ──────────────────────────────────────────────────────────

_STOP = {"the", "a", "an", "is", "are", "was", "were", "in", "on", "at", "to", "of", "and", "or"}

def _encode_answer(text: str, dim: int = 64) -> np.ndarray:
    """Encode an answer as a TF-IDF-inspired feature vector."""
    tokens = [w for w in re.findall(r"[a-z]{3,}", text.lower()) if w not in _STOP]
    vec    = np.zeros(dim, dtype=np.float32)
    n      = max(len(tokens), 1)
    seen: Dict[str, int] = {}
    for tok in tokens:
        seen[tok] = seen.get(tok, 0) + 1
    for tok, cnt in seen.items():
        h = hash(tok) % dim
        vec[h] += cnt / n
    norm = np.linalg.norm(vec) or 1.0
    return vec / norm


# ── Fitness function ──────────────────────────────────────────────────────────

def _fitness(answer: str, query: str) -> float:
    """Multi-dimensional heuristic fitness score."""
    if not answer.strip():
        return 0.0

    # Query coverage
    q_words = set(re.findall(r"[a-z]{4,}", query.lower()))
    a_words = set(re.findall(r"[a-z]{4,}", answer.lower()))
    coverage = len(q_words & a_words) / max(len(q_words), 1)

    # Length score (ideal: 80-500 chars)
    n = len(answer)
    length = 1.0 if 80 <= n <= 500 else (n / 80 if n < 80 else max(0.3, 1.0 - (n-500)/2000))

    # Specificity: numbers, named entities
    specifics = min(len(re.findall(r"\b(\d+\.?\d*%?|[A-Z][a-z]+)\b", answer)) * 0.1, 0.5)

    # Logic density
    logic = min(len(re.findall(r"\b(because|therefore|thus|since|given|result|cause|effect)\b",
                               answer, re.I)) * 0.15, 0.4)

    return 0.35 * coverage + 0.25 * length + 0.20 * specifics + 0.20 * logic


# ── k-means clustering for initial population diversity ──────────────────────

def _kmeans_centers(vecs: np.ndarray, k: int, n_iter: int = 10) -> np.ndarray:
    """Simple k-means to find cluster centers."""
    rng = np.random.default_rng(42)
    idx = rng.choice(len(vecs), size=min(k, len(vecs)), replace=False)
    centers = vecs[idx].copy()
    for _ in range(n_iter):
        # Assign
        dists = np.linalg.norm(vecs[:, None, :] - centers[None, :, :], axis=2)
        labels = np.argmin(dists, axis=1)
        # Update
        new_c = np.array([
            vecs[labels == ci].mean(axis=0) if (labels == ci).any() else centers[ci]
            for ci in range(len(centers))
        ])
        if np.allclose(new_c, centers, atol=1e-5):
            break
        centers = new_c
    return centers


# ── Swarm Intelligence Engine ─────────────────────────────────────────────────

class SwarmOptimizer:
    """
    PSO-based multi-agent answer optimizer with density-based initialization.
    Finds the best answer in a population of candidates by iterative swarming.
    """

    def __init__(
        self,
        llm:           Optional[LLMCallable] = None,
        n_particles:   int   = 8,
        n_iterations:  int   = 5,
        w:             float = 0.5,    # inertia weight
        c1:            float = 1.5,    # cognitive (personal best) coefficient
        c2:            float = 1.5,    # social (global best) coefficient
        dim:           int   = 64,     # feature vector dimension
    ) -> None:
        self._llm       = llm
        self._n         = n_particles
        self._iters     = n_iterations
        self._w         = w
        self._c1        = c1
        self._c2        = c2
        self._dim       = dim
        self._rng       = np.random.default_rng(0)

    # ── Public API ────────────────────────────────────────────────────────────

    async def optimize(
        self, query: str, seed_answers: Optional[List[str]] = None
    ) -> SwarmResult:
        t0 = time.time()

        # Step 1: Generate initial population
        candidates = list(seed_answers or [])
        if len(candidates) < self._n:
            extras = await self._generate_candidates(query, self._n - len(candidates))
            candidates.extend(extras)
        candidates = candidates[:self._n * 2]

        if not candidates:
            return SwarmResult(
                query=query, best_answer="", best_fitness=0.0,
                population=0, iterations=0, convergence=0.0,
                latency_ms=round((time.time() - t0) * 1000, 1),
            )

        # Step 2: Encode all candidates
        vecs = np.array([_encode_answer(c, self._dim) for c in candidates])

        # Step 3: Density-based initialization — cluster and pick one per cluster
        n_clusters = min(self._n, len(candidates))
        if n_clusters < len(candidates):
            centers = _kmeans_centers(vecs, n_clusters)
            # Find nearest candidate to each center
            selected_idx: List[int] = []
            for center in centers:
                dists = np.linalg.norm(vecs - center, axis=1)
                best  = int(np.argmin(dists))
                if best not in selected_idx:
                    selected_idx.append(best)
            while len(selected_idx) < n_clusters and len(selected_idx) < len(candidates):
                for i in range(len(candidates)):
                    if i not in selected_idx:
                        selected_idx.append(i)
                        break
        else:
            selected_idx = list(range(len(candidates)))

        # Step 4: Initialise particles
        particles: List[Particle] = []
        for i, idx in enumerate(selected_idx[:self._n]):
            ans  = candidates[idx]
            pos  = vecs[idx].copy()
            vel  = self._rng.standard_normal(self._dim).astype(np.float32) * 0.01
            fit  = _fitness(ans, query)
            particles.append(Particle(
                idx=i, answer=ans, position=pos, velocity=vel,
                fitness=fit, best_pos=pos.copy(), best_fitness=fit, best_answer=ans,
            ))

        # Step 5: PSO main loop
        g_best_fit = max(p.fitness for p in particles)
        g_best_pos = particles[max(range(len(particles)), key=lambda i: particles[i].fitness)].position.copy()
        g_best_ans = particles[max(range(len(particles)), key=lambda i: particles[i].fitness)].answer

        prev_g_best = g_best_fit

        for iteration in range(self._iters):
            for p in particles:
                r1 = self._rng.random(self._dim).astype(np.float32)
                r2 = self._rng.random(self._dim).astype(np.float32)
                p.velocity = (
                    self._w * p.velocity
                    + self._c1 * r1 * (p.best_pos - p.position)
                    + self._c2 * r2 * (g_best_pos - p.position)
                )
                p.position = p.position + p.velocity

                # Decode: find nearest candidate in feature space
                updated_ans = self._decode(p.position, candidates, vecs)
                updated_fit = _fitness(updated_ans, query)
                p.answer  = updated_ans
                p.fitness = updated_fit

                if updated_fit > p.best_fitness:
                    p.best_pos    = p.position.copy()
                    p.best_fitness = updated_fit
                    p.best_answer = updated_ans

                if updated_fit > g_best_fit:
                    g_best_fit = updated_fit
                    g_best_pos = p.position.copy()
                    g_best_ans = updated_ans

        convergence = g_best_fit - prev_g_best

        return SwarmResult(
            query=query,
            best_answer=g_best_ans,
            best_fitness=round(g_best_fit, 4),
            population=len(particles),
            iterations=self._iters,
            convergence=round(convergence, 4),
            latency_ms=round((time.time() - t0) * 1000, 1),
        )

    # ── Helpers ────────────────────────────────────────────────────────────────

    def _decode(self, position: np.ndarray, candidates: List[str], vecs: np.ndarray) -> str:
        """Find the candidate whose feature vector is nearest to position."""
        dists = np.linalg.norm(vecs - position, axis=1)
        return candidates[int(np.argmin(dists))]

    async def _generate_candidates(self, query: str, n: int) -> List[str]:
        """Generate diverse candidate answers."""
        templates = [
            f"Answer directly: {query}",
            f"Step-by-step analysis of: {query}",
            f"Concise technical explanation of: {query}",
            f"Practical perspective on: {query}",
            f"Evidence-based answer to: {query}",
            f"Contrarian view on: {query}",
            f"Expert opinion on: {query}",
            f"Simplified explanation of: {query}",
        ]
        if self._llm:
            tasks = [self._ask(t) for t in templates[:n]]
            results = await asyncio.gather(*tasks, return_exceptions=True)
            return [r for r in results if isinstance(r, str)][:n]
        # Heuristic fallback
        return [
            f"Analysis from angle {i+1}: {query[:100]} — perspective {i+1}"
            for i in range(n)
        ]

    async def _ask(self, prompt: str) -> str:
        try:
            result = await self._llm(prompt)   # type: ignore
            return result[:600]
        except Exception:
            return ""
