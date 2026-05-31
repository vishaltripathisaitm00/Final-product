"""
Self-RAG + Corrective RAG
=========================
Self-RAG (Asai et al. 2023): Adaptive retrieval with reflection tokens
  ISREL  — Is this retrieved passage Relevant?     (yes/no)
  ISSUP  — Does the passage Support the claim?     (fully/partially/no)
  ISUSE  — Is the overall response Useful?         (1-5)

Corrective RAG (Shi et al. 2024): When retrieval quality is poor,
  fall back to alternative sources rather than using bad context.

Combined pipeline:
  1. Retrieve top-k passages from MemCube / cosine bank
  2. Grade each passage: ISREL score
  3. If any ISREL > threshold → proceed with those passages
     Else (Corrective RAG) → web-search fallback or use HippoRAG2 graph
  4. Generate answer grounded in only the relevant passages
  5. ISSUP: verify the answer is actually supported by the passages
  6. ISUSE: score final utility (1-5)
  7. If ISSUP fails → Reflexion loop: revise answer
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.self_rag")

LLMCallable     = Callable[[str], Awaitable[str]]
SearchCallable  = Callable[[str], Awaitable[List[Dict[str, str]]]]  # query → [{title,text}]


# ── Reflection token values ────────────────────────────────────────────────────

ISREL_YES     = "yes"
ISREL_NO      = "no"
ISSUP_FULL    = "fully"
ISSUP_PARTIAL = "partially"
ISSUP_NO      = "no"


# ── Data structures ────────────────────────────────────────────────────────────

@dataclass
class RetrievedPassage:
    id:       str
    text:     str
    source:   str
    isrel:    str     = "unknown"    # yes | no | unknown
    rel_score: float  = 0.0          # 0-1 numeric


@dataclass
class SelfRAGResult:
    query:      str
    passages:   List[RetrievedPassage]
    answer:     str
    issup:      str                  # fully | partially | no
    isuse:      int                  # 1-5
    corrective: bool = False         # True if Corrective RAG fallback was used
    latency_ms: float = 0.0


# ── Heuristic scorers (no LLM needed) ────────────────────────────────────────

def _heuristic_isrel(query: str, passage: str) -> Tuple[str, float]:
    """Score relevance of a passage to a query using TF-IDF-like overlap."""
    q_words = set(re.findall(r"[a-z]{3,}", query.lower()))
    p_words = set(re.findall(r"[a-z]{3,}", passage.lower()))
    if not q_words:
        return ISREL_NO, 0.0
    overlap = len(q_words & p_words) / len(q_words)
    label   = ISREL_YES if overlap >= 0.25 else ISREL_NO
    return label, round(overlap, 3)


def _heuristic_issup(answer: str, passages: List[RetrievedPassage]) -> str:
    """Check if key answer words appear in supporting passages."""
    a_words = set(re.findall(r"[a-z]{4,}", answer.lower()))
    if not a_words:
        return ISSUP_NO
    combined_p = " ".join(p.text.lower() for p in passages if p.isrel == ISREL_YES)
    if not combined_p:
        return ISSUP_NO
    p_words = set(re.findall(r"[a-z]{4,}", combined_p))
    coverage = len(a_words & p_words) / len(a_words)
    if coverage >= 0.5:
        return ISSUP_FULL
    if coverage >= 0.2:
        return ISSUP_PARTIAL
    return ISSUP_NO


def _heuristic_isuse(answer: str, query: str) -> int:
    """Score utility 1-5 based on length, specifics, and query coverage."""
    q_words = set(re.findall(r"[a-z]{4,}", query.lower()))
    a_words = set(re.findall(r"[a-z]{4,}", answer.lower()))
    coverage = len(q_words & a_words) / max(len(q_words), 1)
    length_ok = 50 <= len(answer) <= 800
    has_data  = bool(re.search(r"\d", answer))
    score = round(1 + coverage * 2 + length_ok * 1 + has_data * 1)
    return max(1, min(5, score))


# ── Self-RAG Engine ────────────────────────────────────────────────────────────

class SelfRAG:
    """
    Adaptive retrieval-augmented generation with built-in quality grading.
    Works air-gapped (heuristic mode) or with LLM for richer grading.
    """

    def __init__(
        self,
        llm:                Optional[LLMCallable]    = None,
        web_search:         Optional[SearchCallable]  = None,
        rel_threshold:      float = 0.25,
        corrective_min_rel: float = 0.15,    # even lower bar for corrective fallback docs
        max_revision_rounds: int  = 2,
    ) -> None:
        self._llm          = llm
        self._web_search   = web_search
        self._rel_thresh   = rel_threshold
        self._corr_thresh  = corrective_min_rel
        self._max_revise   = max_revision_rounds

    # ── Public API ────────────────────────────────────────────────────────────

    async def generate(
        self,
        query:    str,
        passages: List[Dict[str, str]],  # [{"id","text","source"}]
    ) -> SelfRAGResult:
        t0 = time.time()
        corrective = False

        # Step 1: Grade relevance
        graded = [
            self._grade_passage(query, p) for p in passages
        ]

        # Step 2: Corrective RAG — if no passage is relevant, try alternatives
        relevant = [p for p in graded if p.isrel == ISREL_YES]
        if not relevant and self._web_search:
            logger.info("SelfRAG: corrective — web search fallback for '%s'", query[:60])
            corrective = True
            try:
                web_docs = await self._web_search(query)
                for doc in web_docs[:4]:
                    rp = self._grade_passage(query, doc, lower_bar=True)
                    graded.append(rp)
                relevant = [p for p in graded if p.isrel == ISREL_YES]
            except Exception as exc:
                logger.warning("SelfRAG corrective web search failed: %s", exc)

        # Step 3: Generate answer from relevant passages
        context = "\n\n".join(p.text[:400] for p in (relevant or graded)[:4])
        answer  = await self._generate_answer(query, context)

        # Step 4: ISSUP — is the answer actually supported?
        issup = _heuristic_issup(answer, graded)
        if issup == ISSUP_NO and self._llm:
            # Revision loop
            for _ in range(self._max_revise):
                answer = await self._revise_answer(query, context, answer, issup)
                issup  = _heuristic_issup(answer, graded)
                if issup != ISSUP_NO:
                    break

        # Step 5: ISUSE
        isuse = _heuristic_isuse(answer, query)

        return SelfRAGResult(
            query=query,
            passages=graded,
            answer=answer,
            issup=issup,
            isuse=isuse,
            corrective=corrective,
            latency_ms=round((time.time() - t0) * 1000, 1),
        )

    # ── Private helpers ────────────────────────────────────────────────────────

    def _grade_passage(
        self,
        query:     str,
        passage:   Dict[str, str],
        lower_bar: bool = False,
    ) -> RetrievedPassage:
        text   = passage.get("text", passage.get("snippet", ""))
        label, score = _heuristic_isrel(query, text)
        thr = self._corr_thresh if lower_bar else self._rel_thresh
        if score >= thr:
            label = ISREL_YES
        return RetrievedPassage(
            id=passage.get("id", ""),
            text=text,
            source=passage.get("source", passage.get("url", "")),
            isrel=label,
            rel_score=score,
        )

    async def _generate_answer(self, query: str, context: str) -> str:
        if self._llm and context:
            try:
                prompt = (
                    f"Answer using ONLY the provided context. "
                    f"If the context doesn't contain the answer, say so.\n\n"
                    f"Context:\n{context}\n\n"
                    f"Question: {query}\n\nAnswer:"
                )
                return (await self._llm(prompt))[:800]
            except Exception as exc:
                logger.debug("SelfRAG generate LLM failed: %s", exc)
        # Heuristic: extract most relevant sentence from context
        if not context:
            return f"No relevant context found to answer: {query}"
        sentences = [s.strip() for s in context.split(". ") if len(s) > 20]
        q_words   = set(query.lower().split())
        best      = max(sentences, key=lambda s: len(set(s.lower().split()) & q_words), default=sentences[0] if sentences else "")
        return best[:400] if best else f"Unable to find a grounded answer for: {query}"

    async def _revise_answer(
        self, query: str, context: str, answer: str, issup: str
    ) -> str:
        if self._llm:
            try:
                prompt = (
                    f"Your previous answer was not well-supported by the context.\n\n"
                    f"Context:\n{context}\n\n"
                    f"Question: {query}\n"
                    f"Previous answer: {answer}\n\n"
                    f"Rewrite the answer to be STRICTLY grounded in the context above. "
                    f"If context is insufficient, explicitly state that."
                )
                return (await self._llm(prompt))[:800]
            except Exception as exc:
                logger.debug("SelfRAG revise LLM failed: %s", exc)
        return answer + " [Note: Answer may not be fully supported by retrieved context]"

    # ── Convenience: score a single retrieval set ─────────────────────────────

    def relevance_filter(
        self, query: str, passages: List[Dict[str, str]]
    ) -> List[RetrievedPassage]:
        """Filter passages by ISREL — useful pre-generation step."""
        graded = [self._grade_passage(query, p) for p in passages]
        return [p for p in graded if p.isrel == ISREL_YES]
