"""
Self-Play Adversarial Debate
============================
Inspired by:
  • "Self-Improving AI Agents through Self-Play" (arxiv 2512.02731)
  • "AI Safety via Debate" (Irving et al.)
  • SPIN: Self-Play Iterative Preference Optimisation

Two agents run in opposition:
  PROPOSER  — generates the best answer it can
  CRITIC    — attacks the answer (finds flaws, missing evidence, errors)
  PROPOSER  — defends and revises the answer incorporating the critique

After N rounds, a JUDGE scores each revision for quality improvement.
The final answer is the highest-scoring revision.

Constitutional principles constrain the Critic to remain fair:
  1. Only attack provably incorrect claims
  2. Cite the flaw precisely
  3. Do not introduce new false information

This is safe self-improvement: bounded by the initial knowledge, but
surfacing and fixing latent errors through adversarial pressure.

SPIN component: the model's own previous answers become the negative
in a preference pair (positive = ground truth / constitution-corrected).
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.self_play")

LLMCallable = Callable[[str], Awaitable[str]]

CONSTITUTION = [
    "Be factually accurate. Never assert something you cannot support.",
    "Be specific. Vague claims are not arguments.",
    "Be fair. Acknowledge what the answer gets right before attacking.",
    "Be constructive. Every critique must suggest how to improve.",
    "Be safe. Do not introduce harmful or manipulative content.",
]


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class DebateRound:
    round_no:   int
    proposal:   str
    critique:   str
    revision:   str
    quality:    float = 0.0    # heuristic quality score


@dataclass
class DebateResult:
    problem:       str
    rounds:        List[DebateRound]
    best_revision: str
    quality_delta: float       # improvement from round 0 to best
    latency_ms:    float = 0.0

    @property
    def winner_round(self) -> int:
        return max(range(len(self.rounds)), key=lambda i: self.rounds[i].quality)


# ── Heuristic quality scorer ──────────────────────────────────────────────────

def _heuristic_quality(text: str, problem: str) -> float:
    """Score an answer on 4 dimensions: length, specificity, logic, coverage."""
    # Length: ideal 100-600 chars
    n = len(text)
    length_score = 1.0 if 80 <= n <= 600 else (0.6 if n < 80 else max(0.4, 1.0 - (n-600)/1000))

    # Specificity: numbers, names, dates
    specifics = len(re.findall(r"\b(\d+[\.,]?\d*|[A-Z][a-z]+ [A-Z][a-z]+|\d{4})\b", text))
    spec_score = min(specifics * 0.2, 1.0)

    # Logic connectives
    logic_words = len(re.findall(r"\b(because|therefore|thus|since|given|implies|result|causes)\b", text, re.I))
    logic_score = min(logic_words * 0.25, 1.0)

    # Coverage: key problem words appear in answer
    key = set(w for w in problem.lower().split() if len(w) > 4)
    covered = sum(1 for w in key if w in text.lower()) / max(len(key), 1)

    return 0.25 * length_score + 0.25 * spec_score + 0.25 * logic_score + 0.25 * covered


# ── Self-Play Engine ──────────────────────────────────────────────────────────

class SelfPlayDebate:
    """
    Runs N rounds of Proposer ↔ Critic debate, returning the best revision.
    Works in heuristic mode (no LLM) by applying template-based critique.
    """

    def __init__(
        self,
        llm:         Optional[LLMCallable] = None,
        n_rounds:    int = 2,
        constitution: Optional[List[str]] = None,
    ) -> None:
        self._llm         = llm
        self._n_rounds    = n_rounds
        self._constitution = constitution or CONSTITUTION

    # ── Public API ────────────────────────────────────────────────────────────

    async def debate(self, problem: str, initial_answer: str = "") -> DebateResult:
        t0 = time.time()
        rounds: List[DebateRound] = []

        proposal = initial_answer or await self._propose(problem, "")

        for rno in range(self._n_rounds):
            critique = await self._critique(problem, proposal)
            revision = await self._revise(problem, proposal, critique)
            quality  = _heuristic_quality(revision, problem)
            rounds.append(DebateRound(
                round_no=rno, proposal=proposal,
                critique=critique, revision=revision, quality=quality,
            ))
            proposal = revision   # next round starts from revised answer

        if not rounds:
            best_rev = initial_answer
            q_delta  = 0.0
        else:
            best_idx  = max(range(len(rounds)), key=lambda i: rounds[i].quality)
            best_rev  = rounds[best_idx].revision
            q_delta   = rounds[best_idx].quality - _heuristic_quality(initial_answer, problem)

        return DebateResult(
            problem=problem,
            rounds=rounds,
            best_revision=best_rev,
            quality_delta=round(q_delta, 3),
            latency_ms=round((time.time() - t0) * 1000, 1),
        )

    # ── Agent implementations ─────────────────────────────────────────────────

    async def _propose(self, problem: str, context: str) -> str:
        if self._llm:
            try:
                ctx = f"\nContext: {context[:400]}" if context else ""
                prompt = f"Answer the following problem clearly and accurately.{ctx}\n\nProblem: {problem}\n\nAnswer:"
                return (await self._llm(prompt))[:800]
            except Exception as exc:
                logger.debug("SelfPlay propose LLM failed: %s", exc)
        return f"Initial analysis of '{problem[:80]}': This requires examining the core components and applying domain knowledge."

    async def _critique(self, problem: str, proposal: str) -> str:
        principles_str = "\n".join(f"  {i+1}. {p}" for i, p in enumerate(self._constitution))
        if self._llm:
            try:
                prompt = (
                    f"You are a rigorous fact-checker. Critique the answer below following these principles:\n"
                    f"{principles_str}\n\n"
                    f"Problem: {problem}\n"
                    f"Answer to critique:\n{proposal}\n\n"
                    f"Critique (identify specific flaws and suggest improvements):"
                )
                return (await self._llm(prompt))[:600]
            except Exception as exc:
                logger.debug("SelfPlay critique LLM failed: %s", exc)
        # Heuristic critique
        flaws: List[str] = []
        if len(proposal) < 100:
            flaws.append("The answer is too brief — it lacks depth and supporting evidence.")
        if not re.search(r"\b(because|since|therefore|thus)\b", proposal, re.I):
            flaws.append("The answer makes assertions without logical justification.")
        if not re.search(r"\d", proposal):
            flaws.append("The answer lacks specific numbers, dates, or quantitative evidence.")
        if not flaws:
            flaws.append("The answer could be more concise and better structured with clear sections.")
        return " ".join(flaws) + " Recommend adding specific evidence and clearer logical connections."

    async def _revise(self, problem: str, proposal: str, critique: str) -> str:
        if self._llm:
            try:
                prompt = (
                    f"You are revising your answer based on a critique. Incorporate the critique's "
                    f"suggestions and produce an improved answer.\n\n"
                    f"Problem: {problem}\n"
                    f"Original answer: {proposal}\n"
                    f"Critique: {critique}\n\n"
                    f"Improved answer:"
                )
                return (await self._llm(prompt))[:800]
            except Exception as exc:
                logger.debug("SelfPlay revise LLM failed: %s", exc)
        # Heuristic revision: append critique notes to proposal
        return (
            f"{proposal}\n\n"
            f"[Revision note: {critique[:200]}]"
        )[:800]

    # ── SPIN preference pair generation ──────────────────────────────────────

    def spin_pair(self, problem: str, result: DebateResult) -> Dict[str, str]:
        """
        Generate a SPIN preference pair:
          positive = best revision (constitutional-corrected)
          negative = initial proposal (uncorrected)
        Can be used for offline preference learning.
        """
        initial = result.rounds[0].proposal if result.rounds else ""
        return {
            "prompt":   problem,
            "positive": result.best_revision,
            "negative": initial,
            "delta":    str(result.quality_delta),
        }
