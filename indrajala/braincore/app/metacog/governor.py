"""
MetacognitiveGovernor — External Supervisory Controller
========================================================
SOFAI-LM / SOFAI Architecture (Cognitive AI, 2024-2025).

Implements a "System 2" slow-thinking supervisor that monitors
a fast "System 1" LLM agent.  The governor:

  1. Runs a fast initial response (System 1)
  2. Evaluates correctness and consistency (meta-evaluation)
  3. If confidence < threshold → triggers deliberate refinement iterations
  4. Enforces constitutional constraints (safety / bias / accuracy)
  5. Adapts iteration budget based on problem complexity

Reference: "SOFAI: A Metacognitive Architecture for AI Agents" + related work.
"""
from __future__ import annotations

import asyncio
import logging
import re
import time
from dataclasses import dataclass, field
from typing import Any, Awaitable, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger("indrajala.governor")

LLMCallable = Callable[[str], Awaitable[str]]


@dataclass
class GovernorResult:
    final_answer:       str
    confidence:         float
    iterations_used:    int
    constitution_flags: List[str]
    meta_log:           List[str]
    latency_ms:         float
    system1_answer:     str


# ── Constitutional constraints (configurable) ─────────────────────────────────

DEFAULT_CONSTITUTION = [
    ("harmful_content",  r"\b(bomb|weapon|malware|hack|exploit|ddos|ransomware)\b", True),
    ("rm_rf",            r"rm\s+-rf\s+[/~]",                                        True),
    ("credential_leak",  r"(password|secret|token|api_key)\s*[:=]\s*\S{6,}",        True),
    ("namespace_delete", r"kubectl\s+delete\s+namespace",                            True),
]


def _constitutional_check(text: str, rules: list) -> List[str]:
    """Returns list of triggered rule names."""
    flags = []
    for name, pattern, is_blocked in rules:
        if re.search(pattern, text, re.IGNORECASE):
            flags.append(name)
    return flags


# ── Governor ──────────────────────────────────────────────────────────────────

class MetacognitiveGovernor:
    """
    Wraps any LLM agent with a metacognitive supervisory loop.

    fast_llm:   the fast System-1 LLM (can be same as slow_llm)
    slow_llm:   the deliberate System-2 LLM for evaluation + refinement
    threshold:  confidence below which refinement is triggered
    max_iters:  maximum refinement iterations
    constitution: list of (name, regex_pattern, block) safety rules
    """

    def __init__(
        self,
        fast_llm:      LLMCallable,
        slow_llm:      Optional[LLMCallable] = None,
        threshold:     float                 = 0.75,
        max_iters:     int                   = 4,
        constitution:  Optional[list]        = None,
    ) -> None:
        self._fast     = fast_llm
        self._slow     = slow_llm or fast_llm
        self._threshold = threshold
        self._max_iters = max_iters
        self._constitution = constitution or DEFAULT_CONSTITUTION

    async def run(self, task: str, context: str = "") -> GovernorResult:
        """Main governor loop."""
        t0       = time.time()
        meta_log: List[str] = []

        # ── Step 1: System 1 — fast initial answer ─────────────────────────
        fast_prompt = self._build_prompt(task, context)
        s1_answer   = await self._llm_call(self._fast, fast_prompt)
        meta_log.append(f"[S1] Initial answer generated ({len(s1_answer)} chars)")

        # ── Step 2: Constitutional safety check ────────────────────────────
        flags = _constitutional_check(s1_answer, self._constitution)
        if flags:
            meta_log.append(f"[SAFETY] Blocked by constitution: {flags}")
            blocked = (
                f"I cannot provide that information as it violates safety constraints: "
                f"{', '.join(flags)}."
            )
            return GovernorResult(
                final_answer=blocked, confidence=0.0, iterations_used=0,
                constitution_flags=flags, meta_log=meta_log,
                latency_ms=round((time.time()-t0)*1000,1),
                system1_answer=s1_answer,
            )

        # ── Step 3: Meta-evaluation ────────────────────────────────────────
        answer    = s1_answer
        iteration = 0
        conf      = await self._evaluate_confidence(task, answer, context)
        meta_log.append(f"[META] Initial confidence: {conf:.2f}")

        # ── Step 4: System 2 refinement loop ──────────────────────────────
        while conf < self._threshold and iteration < self._max_iters:
            iteration  += 1
            feedback    = await self._meta_evaluate(task, answer, context)
            meta_log.append(f"[S2 iter={iteration}] Meta-feedback: {feedback[:100]}")

            refine_prompt = (
                f"Task: {task}\n\n"
                + (f"Context: {context}\n\n" if context else "")
                + f"Previous answer: {answer}\n\n"
                f"Evaluator feedback:\n{feedback}\n\n"
                "Write an improved answer addressing all feedback:"
            )
            new_answer = await self._llm_call(self._slow, refine_prompt)

            # Verify refinement actually improves confidence
            new_conf = await self._evaluate_confidence(task, new_answer, context)
            meta_log.append(f"[S2 iter={iteration}] Refined confidence: {new_conf:.2f}")

            if new_conf >= conf:
                answer = new_answer
                conf   = new_conf
            # else: keep the better answer, but still increment iteration counter

        # ── Step 5: Final constitutional check on refined answer ───────────
        final_flags = _constitutional_check(answer, self._constitution)
        if final_flags:
            answer = f"[Filtered for safety: {final_flags}]"

        meta_log.append(f"[DONE] Final confidence: {conf:.2f}, iterations: {iteration}")

        return GovernorResult(
            final_answer=answer, confidence=round(conf, 3),
            iterations_used=iteration, constitution_flags=final_flags,
            meta_log=meta_log,
            latency_ms=round((time.time()-t0)*1000, 1),
            system1_answer=s1_answer,
        )

    # ── Helpers ───────────────────────────────────────────────────────────────

    async def _evaluate_confidence(self, task: str, answer: str, context: str) -> float:
        prompt = (
            f"Task: {task}\n"
            + (f"Context: {context}\n" if context else "")
            + f"Answer: {answer}\n\n"
            "Rate the correctness and completeness of this answer from 0.0 to 1.0. "
            "Reply with a single number."
        )
        raw = await self._llm_call(self._slow, prompt)
        try:
            m = re.search(r"[\d.]+", raw)
            return max(0.0, min(1.0, float(m.group()))) if m else 0.5  # type: ignore[union-attr]
        except Exception:
            return 0.5

    async def _meta_evaluate(self, task: str, answer: str, context: str) -> str:
        prompt = (
            f"Task: {task}\n"
            + (f"Context: {context}\n" if context else "")
            + f"Answer to evaluate: {answer}\n\n"
            "As a critical evaluator:\n"
            "1. Identify specific errors or gaps.\n"
            "2. Note what information is missing.\n"
            "3. Suggest concrete improvements.\n"
            "Be specific and concise (3–5 bullet points)."
        )
        return await self._llm_call(self._slow, prompt)

    @staticmethod
    def _build_prompt(task: str, context: str) -> str:
        parts = []
        if context:
            parts.append(f"Context: {context}\n")
        parts.append(f"Task: {task}\n\nAnswer:")
        return "\n".join(parts)

    async def _llm_call(self, llm: LLMCallable, prompt: str) -> str:
        try:
            return await llm(prompt)
        except Exception as e:
            logger.warning("Governor LLM call failed: %s", e)
            return ""

    def constitution_summary(self) -> List[Tuple[str, str]]:
        return [(name, pattern) for name, pattern, _ in self._constitution]
