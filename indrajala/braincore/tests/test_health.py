import pytest

fastapi = pytest.importorskip("fastapi")
pytest.importorskip("pydantic")

from fastapi.testclient import TestClient

from braincore.app.main import app


client = TestClient(app)


def test_health_endpoint_returns_200():
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] in {"ok", "ready", "healthy"}


def test_models_endpoint_lists_providers():
    response = client.get("/api/v1/models")
    assert response.status_code == 200
    body = response.json()
    assert "models" in body
    assert body["models"]


def test_prompt_current_has_hash():
    response = client.get("/api/v1/prompt/current")
    assert response.status_code == 200
    body = response.json()
    assert body["prompt_name"]
    assert len(body["version_hash"]) >= 16

