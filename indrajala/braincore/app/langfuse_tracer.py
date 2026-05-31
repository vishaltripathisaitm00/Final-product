"""Langfuse LLM observability integration for BrainCore.

Reads LANGFUSE_PUBLIC_KEY, LANGFUSE_SECRET_KEY, and LANGFUSE_HOST from the
environment.  When those vars are absent the tracer operates in *no-op mode*
so local dev works without a Langfuse server.

Usage::

    from app.langfuse_tracer import tracer

    async with tracer.trace("my-generation", model="llama3") as span:
        span.set_input(prompt)
        result = await llm_call(prompt)
        span.set_output(result)
        span.set_usage(prompt_tokens=100, completion_tokens=50)
"""

from __future__ import annotations

import asyncio
import logging
import os
import time
import uuid
from contextlib import asynccontextmanager
from dataclasses import dataclass, field
from typing import AsyncIterator, Optional

import httpx

logger = logging.getLogger(__name__)


@dataclass
class GenerationSpan:
    trace_id: str
    generation_id: str
    name: str
    model: str
    start_time: float = field(default_factory=time.time)
    _input: Optional[str] = field(default=None, repr=False)
    _output: Optional[str] = field(default=None, repr=False)
    _usage: dict = field(default_factory=dict, repr=False)
    _client: Optional["LangfuseClient"] = field(default=None, repr=False)

    def set_input(self, text: str) -> None:
        self._input = text

    def set_output(self, text: str) -> None:
        self._output = text

    def set_usage(
        self,
        prompt_tokens: int = 0,
        completion_tokens: int = 0,
        total_tokens: int = 0,
    ) -> None:
        self._usage = {
            "promptTokens": prompt_tokens,
            "completionTokens": completion_tokens,
            "totalTokens": total_tokens or (prompt_tokens + completion_tokens),
        }

    async def _flush(self) -> None:
        if self._client is None:
            return
        latency_ms = int((time.time() - self.start_time) * 1000)
        await self._client._send_generation(
            trace_id=self.trace_id,
            generation_id=self.generation_id,
            name=self.name,
            model=self.model,
            input_text=self._input,
            output_text=self._output,
            usage=self._usage,
            latency_ms=latency_ms,
        )


class LangfuseClient:
    """Thin async Langfuse HTTP client (no SDK dependency)."""

    def __init__(self) -> None:
        self._public_key = os.getenv("LANGFUSE_PUBLIC_KEY", "")
        self._secret_key = os.getenv("LANGFUSE_SECRET_KEY", "")
        self._host = os.getenv("LANGFUSE_HOST", "https://cloud.langfuse.com").rstrip("/")
        self._enabled = bool(self._public_key and self._secret_key)
        if not self._enabled:
            logger.info("Langfuse tracer: no-op mode (LANGFUSE_PUBLIC_KEY/SECRET_KEY unset)")
        else:
            logger.info("Langfuse tracer: live mode → %s", self._host)

    @property
    def enabled(self) -> bool:
        return self._enabled

    @asynccontextmanager
    async def trace(
        self, name: str, *, model: str = "unknown"
    ) -> AsyncIterator[GenerationSpan]:
        trace_id = str(uuid.uuid4())
        generation_id = str(uuid.uuid4())
        if self._enabled:
            await self._send_trace(trace_id=trace_id, name=name)
        span = GenerationSpan(
            trace_id=trace_id,
            generation_id=generation_id,
            name=name,
            model=model,
            _client=self if self._enabled else None,
        )
        try:
            yield span
        finally:
            if self._enabled:
                await span._flush()

    async def _send_trace(self, trace_id: str, name: str) -> None:
        payload = {
            "batch": [
                {
                    "id": str(uuid.uuid4()),
                    "type": "trace-create",
                    "timestamp": _iso_now(),
                    "body": {"id": trace_id, "name": name},
                }
            ]
        }
        await self._post("/api/public/ingestion", payload)

    async def _send_generation(
        self,
        *,
        trace_id: str,
        generation_id: str,
        name: str,
        model: str,
        input_text: Optional[str],
        output_text: Optional[str],
        usage: dict,
        latency_ms: int,
    ) -> None:
        payload = {
            "batch": [
                {
                    "id": str(uuid.uuid4()),
                    "type": "generation-create",
                    "timestamp": _iso_now(),
                    "body": {
                        "id": generation_id,
                        "traceId": trace_id,
                        "name": name,
                        "model": model,
                        "input": input_text,
                        "output": output_text,
                        "usage": usage,
                        "metadata": {"latency_ms": latency_ms},
                    },
                }
            ]
        }
        await self._post("/api/public/ingestion", payload)

    async def _post(self, path: str, payload: dict) -> None:
        url = f"{self._host}{path}"
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                resp = await client.post(
                    url,
                    json=payload,
                    auth=(self._public_key, self._secret_key),
                )
                if not resp.is_success:
                    logger.warning("Langfuse ingestion returned %s", resp.status_code)
        except Exception as exc:
            logger.warning("Langfuse ingestion failed: %s", exc)


def _iso_now() -> str:
    from datetime import datetime, timezone
    return datetime.now(timezone.utc).isoformat()


# Module-level singleton — import and use directly.
tracer = LangfuseClient()
