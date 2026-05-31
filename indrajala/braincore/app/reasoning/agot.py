"""
Adaptive Graph of Thoughts (AGoT) — arxiv 2502.05078 (2025)
============================================================
Dynamically selects the optimal reasoning structure (CoT / ToT / GoT)
per sub-problem at inference time. No retraining, no hyperparameter tuning.

Key insight: not all sub-problems need the same reasoning depth.
  • LOW  complexity  →  Chain of Thought (linear, fast)
  • MED  complexity  →  Tree of Thoughts (branching, beam search)
  • HIGH complexity  →  Graph of Thoughts (arbitrary DAG, allows merging)

The LLM is queried to assess complexity and to produce thoughts.
In air-gapped mode, a heuristic complexity estimator is used.
"""
from __future__ import annotations

import asyncio
import json
import logging
import math
import re
import time
from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.agot")


class StructureType(str, Enum):
    COT = "chain"     # linear — O(depth) calls
    TOT = "tree"      # branching — O(beam^depth) calls
    GOT = "graph"     # DAG — allows thought aggregation


@dataclass
class ThoughtNode:
    id:        str
    content:   str
    depth:     int
    structure: StructureType
    score:     float             = 0.0
    terminal:  bool              = False
    parents:   List[str]         = field(default_factory=list)
    children:  List[str]         = field(default_factory=list)
    metadata:  Dict[str, Any]    = field(default_factory=dict)


class ThoughtGraph:
    """DAG of ThoughtNodes — supports arbitrary merging (GoT property)."""

    def __init__(self) -> None:
        self._nodes: Dict[str, ThoughtNode] = {}
        self._counter = 0

    def add(self, content: str, depth: int, structure: StructureType,
            parents: Optional[List[str]] = None, score: float = 0.0,
            terminal: bool = False) -> ThoughtNode:
        nid = f"t_{self._counter}_{int(time.time()*1000)%100000}"
        self._counter += 1
        node = ThoughtNode(id=nid, content=content, depth=depth,
                           structure=structure, score=score,
                           terminal=terminal, parents=parents or [])
        for pid in node.parents:
            if pid in self._nodes:
                self._nodes[pid].children.append(nid)
        self._nodes[nid] = node
        return node

    def best_terminal(self) -> Optional[ThoughtNode]:
        terminals = [n for n in self._nodes.values() if n.terminal]
        return max(terminals, key=lambda n: n.score) if terminals else None

    def path_to(self, node_id: str) -> List[ThoughtNode]:
        path: List[ThoughtNode] = []
        visited: set = set()
        def walk(nid: str) -> None:
            if nid in visited or nid not in self._nodes:
                return
            visited.add(nid)
            n = self._nodes[nid]
            for pid in n.parents:
                walk(pid)
            path.append(n)
        walk(node_id)
        return path

    def all_thoughts(self) -> List[ThoughtNode]:
        return list(self._nodes.values())


# ── Complexity heuristic (fallback when no LLM is available) ─────────────────

def _estimate_complexity(problem: str) -> str:
    """
    Heuristic: length + sub-question markers → LOW / MEDIUM / HIGH
    Used when running without an LLM (pure deterministic mode).
    """
    words  = len(problem.split())
    subs   = len(re.findall(r"\b(why|how|what|explain|compare|analyse|analyze|evaluate|design|implement)\b", problem, re.I))
    conjunctions = len(re.findall(r"\b(and|while|whereas|but|also|additionally|furthermore)\b", problem, re.I))
    score  = words / 20 + subs * 1.5 + conjunctions * 0.8

    if score < 3:
        return "LOW"
    elif score < 8:
        return "MEDIUM"
    return "HIGH"


def _structure_for(complexity: str) -> StructureType:
    return {"LOW": StructureType.COT,
            "MEDIUM": StructureType.TOT,
            "HIGH": StructureType.GOT}.get(complexity, StructureType.TOT)


# ── AGoT engine ───────────────────────────────────────────────────────────────

LLMCallable = Callable[[str], Awaitable[str]]


class AdaptiveGoT:
    """
    Adaptive Graph of Thoughts reasoning engine.

    llm: async callable (prompt: str) → str
      Your LLM or mock.  Can be None for pure heuristic mode.

    max_depth:   max reasoning hops
    beam_width:  branches per ToT / GoT node
    merge_threshold: cosine-like word-overlap above which two GoT branches are merged
    """

    def __init__(
        self,
        llm:              Optional[LLMCallable] = None,
        max_depth:        int   = 5,
        beam_width:       int   = 3,
        merge_threshold:  float = 0.7,
    ) -> None:
        self._llm              = llm
        self._max_depth        = max_depth
        self._beam_width       = beam_width
        self._merge_threshold  = merge_threshold

    async def reason(self, problem: str) -> Tuple[str, ThoughtGraph]:
        """
        Main entry point.  Returns (final_answer, thought_graph).
        """
        graph   = ThoughtGraph()
        root    = graph.add(content=problem, depth=0, structure=StructureType.COT)
        answer  = await self._expand(problem, root, graph)
        return answer, graph

    async def _expand(self, problem: str, node: ThoughtNode, graph: ThoughtGraph) -> str:
        if node.depth >= self._max_depth:
            return node.content

        # Step 1: assess complexity of THIS node's sub-problem
        complexity = await self._assess_complexity(node.content)
        structure  = _structure_for(complexity)
        node.structure = structure
        logger.debug("AGoT node=%s depth=%d complexity=%s struct=%s",
                     node.id, node.depth, complexity, structure.value)

        # Step 2: expand according to chosen structure
        if structure == StructureType.COT:
            return await self._cot_step(problem, node, graph)
        elif structure == StructureType.TOT:
            return await self._tot_step(problem, node, graph)
        else:
            return await self._got_step(problem, node, graph)

    # ── Chain of Thought ──────────────────────────────────────────────────────

    async def _cot_step(self, problem: str, node: ThoughtNode, graph: ThoughtGraph) -> str:
        prompt = (
            f"Problem: {problem}\n"
            f"Current thought: {node.content}\n"
            "Continue reasoning step-by-step. Give a single next reasoning step, "
            "then state the answer if you're confident."
        )
        response = await self._llm_call(prompt)

        # Check if this looks like a terminal answer
        terminal = any(marker in response.lower()
                       for marker in ["therefore,", "conclusion:", "answer:", "result:"])
        child = graph.add(content=response, depth=node.depth + 1,
                          structure=StructureType.COT,
                          parents=[node.id], terminal=terminal, score=0.8)

        if terminal or node.depth + 1 >= self._max_depth:
            return response
        return await self._expand(problem, child, graph)

    # ── Tree of Thoughts ──────────────────────────────────────────────────────

    async def _tot_step(self, problem: str, node: ThoughtNode, graph: ThoughtGraph) -> str:
        # Generate beam_width candidate continuations
        prompt = (
            f"Problem: {problem}\n"
            f"Current thought: {node.content}\n"
            f"Generate {self._beam_width} distinct reasoning continuations, "
            f"one per line, numbered 1–{self._beam_width}."
        )
        raw   = await self._llm_call(prompt)
        branches = self._parse_numbered(raw, self._beam_width)

        # Score each branch
        scored: List[Tuple[float, str]] = []
        for b in branches:
            score = await self._score_thought(problem, b)
            scored.append((score, b))
        scored.sort(reverse=True)

        # Recurse on best branch (beam_width=1 for simplicity; extend to beam search if needed)
        best_score, best = scored[0]
        child = graph.add(content=best, depth=node.depth + 1,
                          structure=StructureType.TOT,
                          parents=[node.id], score=best_score)
        # Add rejected branches as dead ends (for explainability)
        for s, b in scored[1:]:
            graph.add(content=b, depth=node.depth + 1, structure=StructureType.TOT,
                      parents=[node.id], score=s, terminal=True)

        return await self._expand(problem, child, graph)

    # ── Graph of Thoughts ─────────────────────────────────────────────────────

    async def _got_step(self, problem: str, node: ThoughtNode, graph: ThoughtGraph) -> str:
        # Decompose into sub-problems
        prompt = (
            f"Problem: {problem}\n"
            f"Current state: {node.content}\n"
            "Decompose this into up to 3 independent sub-problems (numbered list)."
        )
        raw_decomp = await self._llm_call(prompt)
        sub_problems = self._parse_numbered(raw_decomp, self._beam_width)

        # Solve each sub-problem independently
        sub_answers: List[str] = []
        child_ids:   List[str] = []
        tasks = [self._solve_sub(problem, sp, graph, node.id, node.depth + 1) for sp in sub_problems]
        results = await asyncio.gather(*tasks, return_exceptions=True)
        for res in results:
            if isinstance(res, tuple):
                ans, cid = res
                sub_answers.append(ans)
                child_ids.append(cid)

        # Merge/aggregate sub-answers (GoT aggregation step)
        merged = await self._merge_thoughts(problem, sub_answers)
        agg_node = graph.add(content=merged, depth=node.depth + 2,
                             structure=StructureType.GOT,
                             parents=child_ids, terminal=True, score=0.95)
        return merged

    async def _solve_sub(self, problem: str, sub_problem: str,
                         graph: ThoughtGraph, parent_id: str, depth: int) -> Tuple[str, str]:
        node = graph.add(content=sub_problem, depth=depth,
                         structure=StructureType.GOT, parents=[parent_id])
        answer = await self._expand(problem, node, graph)
        return answer, node.id

    async def _merge_thoughts(self, problem: str, thoughts: List[str]) -> str:
        if not thoughts:
            return "No sub-solutions found."
        if len(thoughts) == 1:
            return thoughts[0]
        joined = "\n".join(f"[{i+1}] {t}" for i, t in enumerate(thoughts))
        prompt = (
            f"Original problem: {problem}\n\n"
            f"Sub-solutions:\n{joined}\n\n"
            "Synthesise these into a single coherent answer."
        )
        return await self._llm_call(prompt)

    # ── Helpers ───────────────────────────────────────────────────────────────

    async def _assess_complexity(self, text: str) -> str:
        if not self._llm:
            return _estimate_complexity(text)
        prompt = (
            f"Assess the reasoning complexity of this sub-problem:\n{text}\n\n"
            "Reply with exactly one word: LOW, MEDIUM, or HIGH."
        )
        raw = await self._llm_call(prompt)
        raw = raw.strip().upper()
        for kw in ("LOW", "MEDIUM", "HIGH"):
            if kw in raw:
                return kw
        return _estimate_complexity(text)

    async def _score_thought(self, problem: str, thought: str) -> float:
        if not self._llm:
            # heuristic: longer, more specific thoughts score higher (up to a point)
            return min(1.0, len(thought.split()) / 40.0)
        prompt = (
            f"Problem: {problem}\nCandidate reasoning step: {thought}\n"
            "Score the quality of this step from 0.0 to 1.0. Reply with a number only."
        )
        raw = await self._llm_call(prompt)
        try:
            return max(0.0, min(1.0, float(re.search(r"[\d.]+", raw).group())))  # type: ignore[union-attr]
        except Exception:
            return 0.5

    async def _llm_call(self, prompt: str) -> str:
        if self._llm:
            try:
                return await self._llm(prompt)
            except Exception as e:
                logger.warning("AGoT LLM call failed: %s", e)
        # Fallback: simple extractive heuristic
        sentences = re.split(r"(?<=[.!?])\s+", prompt.strip())
        return sentences[-1] if sentences else "Reasoning step."

    @staticmethod
    def _parse_numbered(text: str, n: int) -> List[str]:
        """Extract up to n numbered items from LLM output."""
        items = re.findall(r"\d+[.)]\s*(.+?)(?=\n\d+[.)]|$)", text, re.DOTALL)
        items = [i.strip() for i in items if i.strip()]
        return items[:n] if items else [text.strip()]
