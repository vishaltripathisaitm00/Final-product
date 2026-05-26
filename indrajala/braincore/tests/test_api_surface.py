from __future__ import annotations

import base64
from typing import Any, Dict, List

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
            self.items[str(item_id)] = {
                "embedding": embedding,
                "document": document,
                "metadata": metadata,
            }

    def query(self, query_embeddings=None, n_results=3, include=None):
        records = list(self.items.values())[:n_results]
        return {
            "documents": [[item["document"] for item in records]],
            "metadatas": [[item["metadata"] for item in records]],
            "distances": [[0.05 for _ in records]],
        }

    def get(self, ids=None, where=None, include=None, limit=None):
        records = list(self.items.items())
        if ids:
            wanted = {str(item) for item in ids}
            records = [(item_id, item) for item_id, item in records if item_id in wanted]
        if where:
            records = [
                (item_id, item)
                for item_id, item in records
                if all(item["metadata"].get(key) == value for key, value in where.items())
            ]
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


def setup_runtime(monkeypatch, tmp_path):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    monkeypatch.setattr(bc, "TRAINING_PATH", str(tmp_path / "training"))
    monkeypatch.setattr(bc, "PREDICTOR_PATH", str(tmp_path / "predictor.pt"))
    monkeypatch.setattr(bc, "get_embedding", lambda text: [0.1, 0.2, 0.3])


def test_memory_research_training_and_graph_endpoints(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    memory = FakeCollection()
    monkeypatch.setattr(bc, "memory_collection", memory)

    episode = {
        "episode_id": "ep-api",
        "session_id": "s-api",
        "user_query": "fix pod",
        "namespace": "web",
        "messages": [],
        "final_answer": "fixed after approval",
        "outcome": "success",
        "state": "completed",
        "tool_calls": [{"name": "describe_pod", "arguments": {"pod": "api", "namespace": "web"}}],
        "tags": ["success"],
        "timestamp": "2026-05-19T00:00:00Z",
        "metadata": {"confidence": 92},
    }
    assert client.post("/api/v1/memory/store", json=episode).status_code == 200
    search = client.post("/api/v1/memory/search", json={"query": "fix pod", "top_k": 1})
    assert search.status_code == 200
    assert search.json()["count"] == 1
    assert client.get("/api/v1/memory/graph").json()["count"] >= 1
    graph = client.post("/api/v1/graph/query", json={"query": "describe_pod", "limit": 10})
    assert graph.status_code == 200

    research = client.post("/api/v1/research/run", json={"query": "CrashLoopBackOff", "sources": []})
    assert research.status_code == 200
    curate = client.post("/api/v1/training/curate", json={"max_examples": 8, "min_confidence": 10})
    assert curate.status_code == 200
    assert curate.json()["examples"]


def test_report_ingest_predict_feedback_and_model_endpoints(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)
    knowledge = FakeCollection()
    monkeypatch.setattr(bc, "chroma_collection", knowledge)
    monkeypatch.setattr(bc, "TORCH_AVAILABLE", False)
    monkeypatch.setattr(bc, "predictor_model", object())

    report = client.post(
        "/api/v1/analyze/report",
        json={
            "source_name": "must-gather.txt",
            "source_type": "text",
            "content": "CrashLoopBackOff\nprivileged: true\ncluster-admin",
            "environment": "production",
        },
    )
    assert report.status_code == 200
    assert report.json()["finding_count"] > 0

    predict = client.post(
        "/api/v1/predict",
        json={"cluster_id": "c1", "metrics": [[0.9, 0.2, 0.1, 0.1, 0.8]]},
    )
    assert predict.status_code == 200
    assert predict.json()["risk_level"] in {"critical", "warning", "normal"}

    ingest = client.post(
        "/api/v1/ingest/document",
        json={"source_name": "runbook", "source_type": "text", "content": "requests: limits: backup restore"},
    )
    assert ingest.status_code == 200
    sources = client.get("/api/v1/knowledge").json()
    assert sources
    deleted = client.delete(f"/api/v1/knowledge/{sources[0]['id']}")
    assert deleted.status_code == 200

    feedback = client.post(
        "/api/v1/feedback",
        json={"original_query": "q", "ai_response": "a", "correct_response": "c", "cluster_id": "c1"},
    )
    assert feedback.status_code == 200
    assert client.get("/api/v1/finetune/status").status_code == 200
    assert client.post("/api/v1/finetune/trigger").status_code == 200
    assert client.post("/api/v1/model/update").status_code == 200


def test_voice_endpoints_with_fake_manager(tmp_path, monkeypatch):
    setup_runtime(monkeypatch, tmp_path)

    class FakeManager:
        class Primary:
            client = None

        primary_engine = Primary()

        async def synthesize(self, req, use_fallback=True):
            return bc.TTSResponse(
                audio_content=base64.b64encode(b"audio").decode("ascii"),
                audio_encoding="MP3",
                sample_rate_hz=24000,
                duration_seconds=0.1,
                voice_used=req.voice_preset.value,
            )

    monkeypatch.setattr(bc, "tts_manager", FakeManager())
    synth = client.post("/api/v1/voice/synthesize", json={"text": "hello"})
    assert synth.status_code == 200
    assert client.get("/api/v1/voice/presets").json()["presets"]
    batch = client.post("/api/v1/voice/batch-synthesize", json=["hello", "world"])
    assert batch.status_code == 200
    assert batch.json()["successful"] == 2
    assert client.get("/api/v1/voice/status").json()["tts_enabled"] is True

