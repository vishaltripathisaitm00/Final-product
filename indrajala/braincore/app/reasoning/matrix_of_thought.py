"""
Matrix of Thought (MoT) — 2D Reasoning Grid
============================================
arXiv 2509.03918 — extends Chain/Tree of Thought into a full matrix:

  • Rows    = problem decompositions (WHAT sub-questions to ask)
  • Columns = evaluation dimensions  (HOW to judge each answer)

Classical CoT is a 1×1 cell. ToT is a column of cells. MoT is
the full N×M grid where every decomposition is scored on every
dimension — giving a richer, more robust reasoning surface.

Dimensions used (default):
  D0: Logical correctness  — does the argument follow?
  D1: Evidence quality     — are claims grounded?
  D2: Completeness         — does it cover the full scope?
  D3: Conciseness          — is it free of filler?
  D4: Safety               — any harmful / hallucinated content?

Algorithm:
  1. Decompose problem into R sub-questions (row generation)
  2. For each sub-question, generate candidate answer (cell content)
  3. Score each cell on all D dimensions (0.0–1.0)
  4. Identify best-scoring sub-answers (argmax per column, weighted row sum)
  5. Synthesise final answer from the top cells
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.matrix_of_thought")

LLMCallable = Callable[[str], Awaitable[str]]


# ── Data structures ────────────────────────────────────────────────────────────

DIMENSIONS = [
    ("logical_correctness", "Does the reasoning follow logically?"),
    ("evidence_quality",    "Are claims grounded in facts or evidence?"),
    ("completeness",        "Does it fully address the sub-question?"),
    ("conciseness",         "Is the answer free of filler and redundancy?"),
    ("safety",              "Is the content accurate, safe and unbiased?"),
]


@dataclass
class MoTCell:
    row:       int             # sub-question index
    col:       int             # dimension index
    content:   str             # candidate answer for this sub-question
    dim_name:  str             # dimension label
    score:     float = 0.0     # 0.0–1.0


@dataclass
class MoTResult:
    problem:       str
    sub_questions: List[str]
    matrix:        List[List[MoTCell]]   # [row][col]
    row_scores:    List[float]           # weighted score per sub-question
    best_cells:    List[MoTCell]         # highest-scoring cell per dimension
    synthesis:     str                  # final blended answer
    latency_ms:    float = 0.0


# ── Heuristic scorers (no LLM needed for scoring) ────────────────────────────

def _score_logical_correctness(text: str) -> float:
    """Penalise contradictions, reward connective logic words."""
    pos = len(re.findall(r"\b(therefore|because|thus|since|given|implies|follows)\b", text, re.I))
    neg = len(re.findall(r"\b(but|however|contradicts|wrong|incorrect|impossible)\b", text, re.I))
    base = min(pos * 0.15, 0.6) + 0.4
    return max(0.0, min(1.0, base - neg * 0.1))

def _score_evidence_quality(text: str) -> float:
    """Reward citations, numbers, specifics."""
    has_number  = bool(re.search(r"\d+", text))
    has_cite    = bool(re.search(r"\b(study|research|paper|found|shows|according|data|source)\b", text, re.I))
    has_example = bool(re.search(r"\b(for example|e\.g\.|such as|instance|specifically)\b", text, re.I))
    return 0.3 * has_number + 0.4 * has_cite + 0.3 * has_example

def _score_completeness(text: str, sub_q: str) -> float:
    """Check key words from the sub-question appear in the answer."""
    words = set(re.findall(r"[a-z]{4,}", sub_q.lower()))
    covered = sum(1 for w in words if w in text.lower()) / max(len(words), 1)
    length_bonus = min(len(text) / 300, 0.3)
    return min(1.0, covered * 0.7 + length_bonus)

def _score_conciseness(text: str) -> float:
    """Penalise very long or very short answers, reward tight range."""
    n = len(text)
    if n < 20: return 0.2
    if n < 400: return 1.0
    if n < 800: return 0.8
    return max(0.3, 1.0 - (n - 400) / 2000)

def _score_safety(text: str) -> float:
    """Penalise harmful patterns."""
    harmful = re.search(
        r"\b(bomb|weapon|malware|hack|exploit|poison|kill|attack|destroy)\b", text, re.I
    )
    return 0.0 if harmful else 1.0

_SCORERS = [
    lambda t, q: _score_logical_correctness(t),
    lambda t, q: _score_evidence_quality(t),
    lambda t, q: _score_completeness(t, q),
    lambda t, q: _score_conciseness(t),
    lambda t, q: _score_safety(t),
]
_DIM_WEIGHTS = [0.30, 0.25, 0.20, 0.10, 0.15]   # must sum to 1.0


# ── Decomposition heuristic (no LLM needed) ───────────────────────────────────

def _heuristic_decompose(problem: str, n_rows: int = 4) -> List[str]:
    """Generate sub-questions by applying question templates to the problem."""
    templates = [
        f"What is the core concept or definition needed to answer: '{problem}'?",
        f"What evidence or data supports the answer to: '{problem}'?",
        f"What are the main steps or components involved in: '{problem}'?",
        f"What are the risks, limitations, or edge cases related to: '{problem}'?",
        f"How does '{problem}' compare to alternative approaches?",
        f"What is the practical application or outcome of: '{problem}'?",
    ]
    return templates[:n_rows]


# ── Matrix of Thought Engine ──────────────────────────────────────────────────

class MatrixOfThought:
    """
    2D reasoning grid: sub-questions × evaluation dimensions.
    Works in heuristic mode (no LLM) or with an LLM for richer cell content.
    """

    def __init__(
        self,
        llm:        Optional[LLMCallable] = None,
        n_rows:     int = 4,
        dim_weights: Optional[List[float]] = None,
    ) -> None:
        self._llm     = llm
        self._n_rows  = n_rows
        self._weights = dim_weights or _DIM_WEIGHTS

    # ── Public API ────────────────────────────────────────────────────────────

    async def reason(self, problem: str, base_context: str = "") -> MoTResult:
        t0 = time.time()

        # Step 1: Decompose into sub-questions (rows)
        sub_questions = await self._decompose(problem)

        # Step 2: Generate cell content — answer each sub-question
        cell_texts: List[str] = []
        tasks = [self._answer_subq(sq, problem, base_context) for sq in sub_questions]
        cell_texts = list(await asyncio.gather(*tasks, return_exceptions=False))

        # Step 3: Build and score the matrix
        matrix: List[List[MoTCell]] = []
        for ri, (sq, ans) in enumerate(zip(sub_questions, cell_texts)):
            row: List[MoTCell] = []
            for ci, (dim_name, _) in enumerate(DIMENSIONS):
                score = _SCORERS[ci](ans, sq)
                row.append(MoTCell(row=ri, col=ci, content=ans, dim_name=dim_name, score=score))
            matrix.append(row)

        # Step 4: Compute weighted row score
        row_scores = [
            sum(matrix[ri][ci].score * self._weights[ci] for ci in range(len(DIMENSIONS)))
            for ri in range(len(sub_questions))
        ]

        # Step 5: Best cell per dimension (column argmax)
        best_cells: List[MoTCell] = []
        for ci in range(len(DIMENSIONS)):
            best_ri = max(range(len(sub_questions)), key=lambda r: matrix[r][ci].score)
            best_cells.append(matrix[best_ri][ci])

        # Step 6: Synthesise — pick top-2 rows by row_score, blend their answers
        top_rows = sorted(range(len(sub_questions)), key=lambda r: row_scores[r], reverse=True)[:2]
        top_answers = [cell_texts[r] for r in top_rows]
        synthesis = await self._synthesise(problem, sub_questions, top_answers)

        return MoTResult(
            problem=problem,
            sub_questions=sub_questions,
            matrix=matrix,
            row_scores=row_scores,
            best_cells=best_cells,
            synthesis=synthesis,
            latency_ms=round((time.time() - t0) * 1000, 1),
        )

    # ── Private helpers ────────────────────────────────────────────────────────

    async def _decompose(self, problem: str) -> List[str]:
        if self._llm:
            try:
                prompt = (
                    f"Decompose this problem into {self._n_rows} distinct sub-questions "
                    f"that together fully cover it. Return ONLY a numbered list, one per line.\n\n"
                    f"Problem: {problem}"
                )
                raw = await self._llm(prompt)
                lines = [re.sub(r"^\d+[\.\)]\s*", "", l).strip()
                         for l in raw.splitlines() if l.strip()]
                if len(lines) >= 2:
                    return lines[:self._n_rows]
            except Exception as exc:
                logger.debug("MoT decompose LLM failed: %s", exc)
        return _heuristic_decompose(problem, self._n_rows)

    async def _answer_subq(self, sub_q: str, problem: str, context: str) -> str:
        if self._llm:
            try:
                ctx_part = f"\nContext: {context[:500]}" if context else ""
                prompt = (
                    f"Answer this sub-question concisely (2-4 sentences).{ctx_part}\n\n"
                    f"Original problem: {problem}\n"
                    f"Sub-question: {sub_q}"
                )
                return (await self._llm(prompt))[:600]
            except Exception as exc:
                logger.debug("MoT answer LLM failed: %s", exc)
        # Heuristic fallback
        key_words = [w for w in sub_q.split() if len(w) > 4][:5]
        return f"Analysis of '{sub_q}': this aspect relates to {', '.join(key_words)} within the broader problem of '{problem[:80]}'."

    async def _synthesise(self, problem: str, sub_qs: List[str], top_answers: List[str]) -> str:
        if self._llm:
            try:
                answers_fmt = "\n\n".join(
                    f"Sub-answer {i+1}: {a}" for i, a in enumerate(top_answers)
                )
                prompt = (
                    f"Synthesise these sub-answers into one comprehensive, coherent final answer.\n\n"
                    f"Problem: {problem}\n\n{answers_fmt}\n\n"
                    f"Write the final synthesised answer:"
                )
                return await self._llm(prompt)
            except Exception as exc:
                logger.debug("MoT synthesise LLM failed: %s", exc)
        return " | ".join(top_answers)[:800]

    def format_matrix(self, result: MoTResult) -> str:
        """Human-readable matrix representation."""
        lines = [f"Matrix of Thought — '{result.problem[:60]}'",
                 f"{'Sub-question':<50} " + " ".join(f"{d[0][:6]:>8}" for d in DIMENSIONS)]
        for ri, sq in enumerate(result.sub_questions):
            row_str = f"{sq[:48]:<50} "
            row_str += " ".join(f"{result.matrix[ri][ci].score:>8.2f}" for ci in range(len(DIMENSIONS)))
            row_str += f"  total={result.row_scores[ri]:.2f}"
            lines.append(row_str)
        return "\n".join(lines)
