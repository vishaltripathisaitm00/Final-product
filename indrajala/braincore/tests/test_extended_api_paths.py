from __future__ import annotations

import asyncio
import base64
import hashlib
import io
import json
import zipfile
from typing import Any, Dict, List

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from braincore.app import main as bc


client = TestClient(bc.app)


class FakeCollection:
    def __init__(self) -> None:
        self.items: Dict[str, Dict[str, Any]] = {}

    def count(self) -> int:
        return len(self.items)

    def upsert(self, ids, embeddings=None, documents=None, metadatas=None) -> None:
        embeddings = embeddings or [[0.0]] * len(ids)
        documents = documents or [""] * len(ids)
        metadatas = metadatas or [{}] * len(ids)
        for item_id, embedding, document, metadata in zip(ids, embeddings, documents, metadatas):
            self.items[str(item_id)] = {"embedding": embedding, "document": document, "metadata": metadata}

    def query(self, query_embeddings=None, n_results=3, include=None):
        records = list(self.items.values())[:n_results]
        return {
            "documents": [[item["document"] for item in records]],
            "metadatas": [[item["metadata"] for item in records]],
            "distances": [[0.05 for _ in records]],
        }

    def get(self, ids=None, where=None, include=None, limit=None):
        records = list(self.items.items())
        if where:
            records = [
                (item_id, item)
                for item_id, item in records
                if all(item["metadata"].get(key) == value for key, value in where.items())
            ]
        if ids:
            wanted = {str(item) for item in ids}
            records = [(item_id, item) for item_id, item in records if item_id in wanted]
        if limit is not None:
            records = records[:limit]
        return {
            "ids": [item_id for item_id, _ in records],
            "documents": [item["document"] for _, item in records],
            "metadatas": [item["metadata"] for _, item in records],
        }

    def delete(self, ids=None) -> None:
        for item_id in ids or []:
            self.items.pop(str(item_id), None)


class FakeLLM:
    def __init__(self, content: str = "model answer", fail: bool = False) -> None:
        self.content = content
        self.fail = fail

    def create_embedding(self, text: str):
        if self.fail:
            raise RuntimeError("embedding boom")
        return {"data": [{"embedding": [0.2, 0.4, 0.6]}]}

    def create_chat_completion(self, messages, **kwargs):
        if self.fail:
            raise RuntimeError("model boom")
        return {"choices": [{"message": {"content": self.content}}], "usage": {"total_tokens": 9}}


def run(coro):
    return asyncio.run(coro)


def setup_runtime(monkeypatch, tmp_path):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    monkeypatch.setattr(bc, "TRAINING_PATH", str(tmp_path / "training"))
    monkeypatch.setattr(bc, "PREDICTOR_PATH", str(tmp_path / "predictor.pt"))
    monkeypatch.setattr(bc, "get_embedding", lambda text: [0.2, 0.4, 0.6])
    monkeypatch.setattr(bc, "get_memory_embedding", lambda text: [0.2, 0.4, 0.6])


def test_model_bootstrap_file_helpers_and_fallback_embedding(tmp_path, monkeypatch):
    primary = tmp_path / "primary.gguf"
    fallback = tmp_path / "fallback.gguf"
    primary.write_bytes(b"GGUF-primary")
    fallback.write_bytes(b"GGUF-fallback")
    monkeypatch.setattr(bc, "MODEL_PATH", str(primary))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(fallback))
    monkeypatch.delenv("BRAINCORE_MODEL_PATH", raising=False)
    assert bc.select_model_path() == str(primary)
    assert bc.is_valid_gguf(str(primary)) is True
    assert bc.is_valid_gguf(str(tmp_path / "missing.gguf")) is False
    assert bc.file_sha256(str(primary)) == hashlib.sha256(b"GGUF-primary").hexdigest()
    monkeypatch.setenv("BRAINCORE_MODEL_PATH", str(fallback))
    assert bc.select_model_path() == str(fallback)

    monkeypatch.setattr(bc, "embed_llm", FakeLLM())
    assert bc.get_embedding("hello") == [0.2, 0.4, 0.6]
    monkeypatch.setattr(bc, "embed_llm", FakeLLM(fail=True))
    assert len(bc.get_embedding("fallback")) == 768
    assert len(bc.get_memory_embedding("fallback")) == 768


def test_download_and_ensure_model_available_paths(tmp_path, monkeypatch):
    payload = b"GGUFdownload"
    sha = hashlib.sha256(payload).hexdigest()

    class FakeResponse:
        def raise_for_status(self):
            return None

        async def aiter_bytes(self, *_args):
            yield payload

    class FakeStream:
        async def __aenter__(self):
            return FakeResponse()

        async def __aexit__(self, exc_type, exc, tb):
            return False

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        def stream(self, method, url):
            return FakeStream()

    monkeypatch.setattr(bc.httpx, "AsyncClient", FakeClient)
    monkeypatch.setattr(bc, "MODEL_DOWNLOAD_RETRIES", 1)
    target = tmp_path / "downloaded.gguf"
    result = run(bc.download_model_file("https://model.test/file.gguf", str(target), sha))
    assert result["status"] == "downloaded"
    assert target.read_bytes() == payload
    with pytest.raises(ValueError):
        run(bc.download_model_file("", str(tmp_path / "empty.gguf")))

    existing = tmp_path / "existing.gguf"
    existing.write_bytes(b"GGUFexisting")
    monkeypatch.setattr(bc, "MODEL_PATH", str(existing))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(tmp_path / "fallback.gguf"))
    assert run(bc.ensure_model_available()) == str(existing)
    assert bc.model_bootstrap_status["status"] == "ready"


def test_generation_oracle_and_agentic_model_paths(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    knowledge = FakeCollection()
    knowledge.upsert(
        ids=["source_0"],
        embeddings=[[0.1]],
        documents=["CrashLoopBackOff runbook says inspect logs."],
        metadatas=[{"source_id": "source", "source_name": "runbook"}],
    )
    monkeypatch.setattr(bc, "chroma_collection", knowledge)
    monkeypatch.setattr(bc, "llm", FakeLLM('{"schema_version":"x","steps":[],"generated_artifacts":[],"validation_commands":[],"rollback":{}}'))
    monkeypatch.setattr(bc, "active_model_path", str(tmp_path / "model.gguf"))

    generated = client.post("/api/v1/generate", json={"prompt": "diagnose", "use_rag": True})
    assert generated.status_code == 200
    assert generated.json()["tokens_used"] == 9

    class FakeTTSManager:
        class Primary:
            client = object()

        primary_engine = Primary()

        async def synthesize(self, req, use_fallback=True):
            return bc.TTSResponse(
                audio_content=base64.b64encode(b"audio").decode("ascii"),
                audio_encoding="MP3",
                sample_rate_hz=24000,
                duration_seconds=0.1,
                voice_used=req.voice_preset.value,
            )

    monkeypatch.setattr(bc, "tts_manager", FakeTTSManager())
    oracle = client.post("/api/v1/voice/oracle-response", json={"prompt": "say status", "use_rag": False})
    assert oracle.status_code == 200
    assert oracle.json()["audio_content"]

    plan = bc.maybe_llm_agentic_plan(bc.AgenticWorkflowRequest(objective="make terraform module", artifact_type="terraform"))
    assert plan["planner_source"] == "llm"
    monkeypatch.setattr(bc, "llm", FakeLLM("not-json"))
    assert bc.maybe_llm_agentic_plan(bc.AgenticWorkflowRequest(objective="deploy yaml"))["planner_source"].endswith("parse_failure")
    monkeypatch.setattr(bc, "llm", FakeLLM(fail=True))
    assert "model summary failed" in bc.maybe_model_summary(
        bc.ReportAnalysisRequest(source_name="r", content="x"),
        "x",
        [],
    )["summary"].lower()


def test_decode_archives_refresh_kcs_and_scrape_paths(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    knowledge = FakeCollection()
    monkeypatch.setattr(bc, "chroma_collection", knowledge)

    archive_buffer = io.BytesIO()
    with zipfile.ZipFile(archive_buffer, "w") as archive:
        archive.writestr("report.txt", "NodeNotReady\nbackup restore")
    encoded = base64.b64encode(archive_buffer.getvalue()).decode("ascii")
    decoded = bc.decode_archive_report(encoded)
    assert "NodeNotReady" in decoded
    assert "report.txt" in decoded
    report = client.post(
        "/api/v1/analyze/report",
        json={"source_name": "bundle.zip", "source_type": "zip", "content": encoded, "content_base64": True},
    )
    assert report.status_code == 200
    assert report.json()["finding_count"] > 0

    source_id = "refreshable"
    bc.remember_source(source_id, {"kind": "document", "source_name": "doc", "source_type": "text", "content": "limits backup restore"})
    knowledge.upsert(
        ids=[f"{source_id}_0"],
        documents=["old"],
        metadatas=[{"source_id": source_id, "source_name": "doc", "source_type": "text"}],
    )
    refreshed = client.post(f"/api/v1/knowledge/refresh/{source_id}")
    assert refreshed.status_code == 200
    assert refreshed.json()["refreshed"] is True

    async def fake_scrape(req):
        if "bad" in req.url:
            raise HTTPException(503, "bad url")
        return f"[Source: {req.url}] safe runbook text"

    monkeypatch.setattr(bc, "scrape_url", fake_scrape)
    kcs = client.post("/api/v1/ingest/kcs", json={"urls": ["https://good.test", "https://bad.test"], "depth": 1, "max_pages_per_url": 3})
    assert kcs.status_code == 200
    assert kcs.json()["status"] == "completed_with_errors"


def test_openai_chat_and_endpoint_error_paths(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    monkeypatch.setattr(bc, "llm", None)
    monkeypatch.setattr(bc, "memory_collection", None)
    monkeypatch.setattr(bc, "chroma_collection", None)
    monkeypatch.setattr(bc, "predictor_model", None)
    assert client.get("/api/v1/ready").status_code == 503
    assert client.post("/api/v1/memory/search", json={"query": "x"}).status_code == 503
    assert client.post("/api/v1/predict", json={"cluster_id": "c", "metrics": []}).status_code == 503
    assert client.post("/api/v1/generate", json={"prompt": "x"}).status_code == 503
    assert client.post("/api/v1/voice/batch-synthesize", json=[]).status_code in {400, 503}

    class FakeResponse:
        status_code = 200

        def json(self):
            return {"choices": [{"message": {"content": "remote answer"}}], "usage": {"total_tokens": 4}}

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url, headers=None, json=None):
            self.last = (url, headers, json)
            return FakeResponse()

    monkeypatch.setattr(bc.httpx, "AsyncClient", FakeClient)
    req = bc.ChatSidecarRequest(messages=[bc.ChatMessageRequest(role="tool", content="pods ok")], provider="openai", model="unit-model")
    result = run(bc.openai_compatible_chat("openai", req, {"base_url": "https://api.test/v1", "api_key": "key", "model": "fallback"}))
    assert result is not None
    assert result.provider == "openai"
    assert bc.chat_completion_url("https://api.test/v1") == "https://api.test/v1/chat/completions"
    assert bc.chat_messages_payload(req)[0]["role"] == "user"


def test_graph_query_reads_research_jsonl_and_current_prompt_file(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    log_dir = tmp_path / "logs"
    log_dir.mkdir()
    (log_dir / "research_graph.jsonl").write_text('{"type":"research_claim","claim":"CrashLoop evidence"}\nnot-json\n', encoding="utf-8")
    prompt_dir = tmp_path / "training"
    prompt_dir.mkdir()
    (prompt_dir / "optimized_prompt_react.json").write_text(json.dumps({"optimized_prompt": "custom optimized prompt"}), encoding="utf-8")
    assert bc.graph_query(bc.GraphQueryRequest(query="CrashLoop")).count == 1
    assert bc.current_prompt().prompt == "custom optimized prompt"
