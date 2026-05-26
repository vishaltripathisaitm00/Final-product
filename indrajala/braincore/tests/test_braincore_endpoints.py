import pytest

pytest.importorskip("fastapi")
pytest.importorskip("pydantic")

from fastapi.testclient import TestClient

from braincore.app.main import app


client = TestClient(app)


def test_chat_falls_back_to_deterministic_engine():
    response = client.post(
        "/api/v1/chat",
        json={
            "messages": [{"role": "user", "content": "diagnose CrashLoopBackOff safely"}],
            "provider": "auto",
            "max_tokens": 256,
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["content"]
    assert body["provider"]


def test_verify_rejects_fake_proof():
    response = client.post(
        "/api/v1/verify",
        json={"theorem": "theorem unsafe : False := by exact nope", "proof": "fake-proof"},
    )
    assert response.status_code == 200
    assert response.json()["verified"] is False


def test_optimize_prompt_returns_artifact_shape():
    response = client.post(
        "/api/v1/optimize",
        json={
            "prompt_name": "react",
            "baseline_prompt": "Inspect evidence first and require approval for unsafe actions.",
            "metric": "task_completion",
            "max_examples": 4,
        },
    )
    assert response.status_code == 200
    body = response.json()
    assert body["prompt_name"] == "react"
    assert "Optimized INDRAJALA guidance" in body["optimized_prompt"]

