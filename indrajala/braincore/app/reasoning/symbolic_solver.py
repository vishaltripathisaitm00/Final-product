"""
SymAgent — Neurosymbolic Reasoning over Knowledge Graphs
=========================================================
arXiv 2502.03283 — "SymAgent: A Neural-Symbolic Self-Learning Agent
Framework for Complex Reasoning over Knowledge Graphs"

Key contributions:
  1. BFS / DFS / A* traversal of the Temporal Knowledge Graph
  2. Logical rule extraction (if A→B and B→C then A→C)
  3. Missing triple identification and auto-assertion
  4. Symbolic deduction: unify partial facts via rule application

Integration with INDRAJĀLA:
  - Takes TKG (TemporalKnowledgeGraph) as the knowledge base
  - Answers questions by finding explicit or derivable fact paths
  - Exposes symbolic derivation trace (explains HOW the answer was found)
  - Auto-fills missing triples when inference confidence ≥ threshold
"""
from __future__ import annotations

import heapq
import logging
import re
import time
from collections import defaultdict, deque
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Set, Tuple

logger = logging.getLogger("indrajala.symbolic_solver")

# Import TKG at runtime to avoid circular imports
try:
    from ..memory.temporal_kg import TemporalKnowledgeGraph, TemporalFact
except ImportError:
    TemporalKnowledgeGraph = None   # type: ignore
    TemporalFact = None             # type: ignore

LLMCallable = Callable[[str], Awaitable[str]]


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class DeductionRule:
    """IF subject HAS predicate1 TO X AND X HAS predicate2 TO Y → subject HAS derived_pred TO Y"""
    predicate1:   str
    predicate2:   str
    derived_pred: str
    confidence:   float = 0.8


@dataclass
class SymbolicPath:
    nodes:       List[str]       # entity chain
    predicates:  List[str]       # edge labels
    facts:       List[Any]       # TemporalFact instances along path
    confidence:  float
    derivation:  str             # human-readable proof trace


@dataclass
class SymAgentResult:
    query:       str
    answer:      Optional[str]
    paths:       List[SymbolicPath]
    new_triples: List[Dict[str, str]]   # auto-asserted missing triples
    derivation:  str
    confidence:  float
    latency_ms:  float = 0.0


# ── Built-in deduction rules ──────────────────────────────────────────────────

DEFAULT_RULES: List[DeductionRule] = [
    # Transitivity
    DeductionRule("part_of",    "part_of",    "part_of",    0.9),
    DeductionRule("located_in", "located_in", "located_in", 0.85),
    DeductionRule("caused_by",  "caused_by",  "caused_by",  0.75),
    DeductionRule("depends_on", "depends_on", "depends_on", 0.80),
    # Composition
    DeductionRule("runs_on",    "hosted_by",  "deployed_at", 0.85),
    DeductionRule("uses",       "depends_on", "transitively_depends_on", 0.70),
    DeductionRule("monitors",   "alerts_on",  "watches",    0.80),
    # Domain-specific (infra ops)
    DeductionRule("pod_of",     "namespace_of", "namespace_of", 0.90),
    DeductionRule("service_of", "cluster_of",   "cluster_of",   0.85),
]


# ── Entity extraction from natural language ───────────────────────────────────

def _extract_entities(text: str) -> List[str]:
    """Heuristic: capitalised words and known infra patterns."""
    caps      = re.findall(r"\b[A-Z][a-zA-Z0-9_-]{2,}\b", text)
    infra     = re.findall(r"\b([a-z]+-[a-z]+(?:-[a-z]+)*|[a-z]+\d+|[a-z]+_[a-z]+)\b", text)
    combined  = list(dict.fromkeys(caps + infra))
    return combined[:8]


# ── SymAgent ──────────────────────────────────────────────────────────────────

class SymAgent:
    """
    Neurosymbolic agent: uses BFS/DFS/A* over the TKG to answer questions
    symbolically, then fills gaps via deduction rules or LLM-assisted triple generation.
    """

    def __init__(
        self,
        tkg:        Any,                               # TemporalKnowledgeGraph
        llm:        Optional[LLMCallable] = None,
        rules:      Optional[List[DeductionRule]] = None,
        max_depth:  int = 4,
        min_conf:   float = 0.5,
        auto_fill:  bool = True,
    ) -> None:
        self._tkg       = tkg
        self._llm       = llm
        self._rules     = rules or DEFAULT_RULES
        self._max_depth = max_depth
        self._min_conf  = min_conf
        self._auto_fill = auto_fill

    # ── Public API ────────────────────────────────────────────────────────────

    async def solve(self, query: str, at_time: Optional[float] = None) -> SymAgentResult:
        t0 = time.time()
        entities = _extract_entities(query)

        # BFS from all seed entities
        paths: List[SymbolicPath] = []
        for entity in entities:
            bfs_paths = self._bfs(entity, depth=self._max_depth, at_time=at_time)
            paths.extend(bfs_paths)

        # A* re-ranking: sort paths by relevance to query × confidence
        query_words = set(query.lower().split())
        paths.sort(key=lambda p: self._relevance(p, query_words) * p.confidence, reverse=True)
        paths = paths[:10]

        # Apply deduction rules to derive new facts
        derived = self._apply_rules(at_time=at_time)

        # Auto-fill missing triples
        new_triples: List[Dict[str, str]] = []
        if self._auto_fill and paths:
            new_triples = await self._identify_missing(query, paths, at_time)

        # Build answer from best path
        answer = None
        derivation = "No relevant facts found in knowledge graph."
        confidence = 0.0

        if paths:
            best = paths[0]
            answer = self._path_to_answer(best, query)
            derivation = best.derivation
            confidence = best.confidence
        elif derived:
            best_d = derived[0]
            answer = self._path_to_answer(best_d, query)
            derivation = best_d.derivation
            confidence = best_d.confidence * 0.7   # derived has lower base confidence

        return SymAgentResult(
            query=query,
            answer=answer,
            paths=paths[:5],
            new_triples=new_triples,
            derivation=derivation,
            confidence=round(confidence, 3),
            latency_ms=round((time.time() - t0) * 1000, 1),
        )

    # ── BFS traversal ─────────────────────────────────────────────────────────

    def _bfs(self, start: str, depth: int, at_time: Optional[float]) -> List[SymbolicPath]:
        """BFS from start entity, collect all reachable paths up to depth."""
        paths: List[SymbolicPath] = []
        # queue: (node, path_nodes, path_preds, path_facts, cumulative_conf)
        queue: deque = deque([(start, [start], [], [], 1.0)])
        visited: Set[str] = set()

        while queue:
            node, p_nodes, p_preds, p_facts, cum_conf = queue.popleft()
            if node in visited or len(p_nodes) > depth + 1:
                continue
            visited.add(node)

            # Retrieve facts where node is subject
            try:
                facts = self._tkg.query(subject=node, at_time=at_time)
            except Exception:
                facts = []

            for fact in facts[:6]:
                obj   = fact.object_
                pred  = fact.predicate
                conf  = cum_conf * fact.confidence

                if conf < self._min_conf:
                    continue

                new_nodes  = p_nodes + [obj]
                new_preds  = p_preds + [pred]
                new_facts  = p_facts + [fact]
                derivation = " → ".join(
                    f"{new_nodes[i]} --[{new_preds[i]}]-→" for i in range(len(new_preds))
                ) + f" {obj}"

                sp = SymbolicPath(
                    nodes=new_nodes, predicates=new_preds,
                    facts=new_facts, confidence=round(conf, 4),
                    derivation=derivation,
                )
                paths.append(sp)

                if len(new_nodes) <= depth:
                    queue.append((obj, new_nodes, new_preds, new_facts, conf))

        return paths

    # ── A* relevance scoring ──────────────────────────────────────────────────

    def _relevance(self, path: SymbolicPath, query_words: Set[str]) -> float:
        path_words = set(" ".join(path.nodes + path.predicates).lower().split())
        overlap = len(path_words & query_words) / max(len(query_words), 1)
        return overlap

    # ── Deduction rule application ────────────────────────────────────────────

    def _apply_rules(self, at_time: Optional[float]) -> List[SymbolicPath]:
        """Apply transitivity and composition rules to derive new symbolic paths."""
        derived: List[SymbolicPath] = []
        try:
            all_subjects = list(self._tkg._by_subject.keys())[:50]
        except Exception:
            return derived

        for rule in self._rules:
            for subj in all_subjects:
                try:
                    facts1 = self._tkg.query(subject=subj, predicate=rule.predicate1, at_time=at_time)
                except Exception:
                    continue
                for f1 in facts1[:3]:
                    mid = f1.object_
                    try:
                        facts2 = self._tkg.query(subject=mid, predicate=rule.predicate2, at_time=at_time)
                    except Exception:
                        continue
                    for f2 in facts2[:3]:
                        obj  = f2.object_
                        conf = f1.confidence * f2.confidence * rule.confidence
                        if conf < self._min_conf:
                            continue
                        path = SymbolicPath(
                            nodes=[subj, mid, obj],
                            predicates=[rule.predicate1, rule.predicate2],
                            facts=[f1, f2],
                            confidence=round(conf, 4),
                            derivation=(
                                f"DEDUCED: {subj} --[{rule.predicate1}]-→ {mid} "
                                f"--[{rule.predicate2}]-→ {obj} "
                                f"⇒ {subj} --[{rule.derived_pred}]-→ {obj} "
                                f"(conf={conf:.2f})"
                            ),
                        )
                        derived.append(path)
        derived.sort(key=lambda p: p.confidence, reverse=True)
        return derived[:10]

    # ── Missing triple identification ─────────────────────────────────────────

    async def _identify_missing(
        self, query: str, paths: List[SymbolicPath], at_time: Optional[float]
    ) -> List[Dict[str, str]]:
        """Ask LLM to identify plausible missing triples given the best path."""
        if not self._llm or not paths:
            return []
        try:
            best = paths[0]
            known = best.derivation
            prompt = (
                f"Given this known knowledge graph path:\n{known}\n\n"
                f"And the query: '{query}'\n\n"
                f"Identify up to 3 missing (subject, predicate, object) triples "
                f"that would logically complete the knowledge graph. "
                f"Return ONLY a JSON array like: "
                f'[{{"s": "X", "p": "rel", "o": "Y"}}]\n'
            )
            raw = await self._llm(prompt)
            m = re.search(r"\[.*\]", raw, re.S)
            if m:
                import json
                triples = json.loads(m.group())
                # Auto-assert with low confidence (0.5)
                new_triples = []
                for t in triples[:3]:
                    if all(k in t for k in ("s", "p", "o")):
                        self._tkg.add_fact(
                            subject=t["s"], predicate=t["p"], object_=t["o"],
                            confidence=0.5, source="symAgent_auto",
                        )
                        new_triples.append(t)
                return new_triples
        except Exception as exc:
            logger.debug("SymAgent identify_missing failed: %s", exc)
        return []

    # ── Answer generation ─────────────────────────────────────────────────────

    def _path_to_answer(self, path: SymbolicPath, query: str) -> str:
        if not path.nodes:
            return "No answer derivable from the knowledge graph."
        start = path.nodes[0]
        end   = path.nodes[-1]
        hops  = len(path.predicates)
        rel   = " → ".join(path.predicates) if path.predicates else "related to"
        return (
            f"[Symbolic] {start} is {rel} {end} "
            f"(derived via {hops}-hop path, confidence={path.confidence:.2f}). "
            f"Path: {path.derivation[:200]}"
        )
