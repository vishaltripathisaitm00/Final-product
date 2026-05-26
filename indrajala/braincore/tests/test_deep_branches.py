from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import sys
import types

import pytest
from fastapi.testclient import TestClient

from braincore.app import main as bc
from braincore.app import tts


client = TestClient(bc.app)


def run(coro):
    return asyncio.run(coro)


def chat_req(text: str) -> bc.ChatSidecarRequest:
    return bc.ChatSidecarRequest(messages=[bc.ChatMessageRequest(role="user", content=text)])


def test_deterministic_chat_templates_and_provider_helpers(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    prompts = [
        "Task_class with allowed strategy. Operator request: delete secret",
        "branches[{thought. Operator request: fix CrashLoopBackOff",
        "actions[{thought. Operator request: patch yaml",
        "return json only: score. Operator request: inspect pods",
        "planner_argument critic_argument. Operator request: deploy app",
        "return json fields: summary, confidence. Operator request: research CVE",
        "critique flaws[]. Operator request: review plan",
        "plan[]. Operator request: code config",
        "answer, confidence. Operator request: inspect logs",
        "plain request line",
    ]
    for prompt in prompts:
        parsed = json.loads(bc.deterministic_chat_content(chat_req(prompt)))
        assert isinstance(parsed, dict)

    assert bc.sidecar_operator_request("Request: inspect pods\nextra") == "inspect pods"
    assert bc.sidecar_operator_request("") == "the supplied request"
    assert bc.chat_provider_candidates("groq")[0] == "groq"
    assert bc.chat_provider_config("openai")["model"]
    assert bc.provider_model("openai", bc.ChatSidecarRequest(messages=[bc.ChatMessageRequest(role="user", content="x")], model="m", provider="auto"), {"model": "fallback"}) == "m"
    assert bc.provider_model("sambanova", chat_req("x"), {"model": "configured"}) == "configured"
    assert bc.chat_completion_url("https://api.test/chat/completions") == "https://api.test/chat/completions"
    assert bc.chat_completion_url("https://api.test") == "https://api.test/v1/chat/completions"


def test_builtin_verifier_certificates_and_failures():
    theorem = "theorem safe : True"
    assert bc.theorem_is_tautology(theorem)
    assert bc.theorem_is_reflexive("theorem same : x = x")
    assert bc.claim_matches_theorem("theorem same : x = x", "x = x")
    assert bc.property_holds_builtin("kind: ConfigMap", "no_secrets")
    assert not bc.property_holds_builtin("password: secret", "no_secrets")
    assert not bc.property_holds_builtin("kubectl delete namespace: prod", "does_not_delete_production")

    json_proof = json.dumps({"steps": [{"rule": "tautology", "claim": "true"}]})
    verified = bc.deterministic_verify(bc.FormalVerifyRequest(theorem=theorem, proof=json_proof))
    assert verified.verified is True

    prefix = hashlib.blake2b("x = x".encode("utf-8"), digest_size=32).hexdigest()[:18]
    assert bc.proof_step_certifies("x = x", {"rule": "hash_certificate", "claim": "x = x", "theorem_hash": prefix}, None, None)
    assert bc.proof_certifies_theorem("x = x", "rule: reflexivity", None, None)
    assert bc.proof_certifies_theorem("theorem p : no secret", "rule: policy", "kind: Pod", "no_secrets")
    assert bc.proof_certifies_theorem("theorem a : b", "rule: assumption claim: theorem a : b", None, None)
    assert not bc.json_proof_certifies("x = x", ["bad"], None, None)
    assert not bc.proof_step_certifies("x = x", {"rule": "unknown", "claim": "x = x"}, None, None)

    rejected = bc.deterministic_verify(bc.FormalVerifyRequest(theorem="", proof="sorry", artifact="api_key: x", property="no_secrets"))
    assert rejected.verified is False
    assert len(rejected.errors) >= 3


def test_agentic_branches_external_runtime_and_endpoint(tmp_path, monkeypatch):
    import sys
    from unittest.mock import MagicMock
    mock_langgraph = MagicMock()
    mock_langgraph_graph = MagicMock()
    mock_langgraph_graph.START = "START"
    mock_langgraph_graph.END = "END"
    
    class FakeStateGraph:
        def __init__(self, *args, **kwargs):
            pass
        def add_node(self, *args):
            pass
        def add_edge(self, *args):
            pass
        def compile(self):
            m = MagicMock()
            m.invoke.return_value = {"plan": {"planner_source": "native"}, "report": {"approval_required": True}}
            return m
            
    mock_langgraph_graph.StateGraph = FakeStateGraph
    sys.modules["langgraph"] = mock_langgraph
    sys.modules["langgraph.graph"] = mock_langgraph_graph
    
    mock_autogen = MagicMock()
    sys.modules["autogen_agentchat"] = mock_autogen

    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    reqs = [
        bc.AgenticWorkflowRequest(objective="write terraform module"),
        bc.AgenticWorkflowRequest(objective="ansible cis baseline"),
        bc.AgenticWorkflowRequest(objective="kubectl deployment yaml"),
        bc.AgenticWorkflowRequest(objective="make evidence report"),
        bc.AgenticWorkflowRequest(objective="inspect pods"),
    ]
    expected = ["terraform", "ansible", "kubernetes_yaml", "report", "shell"]
    for req, artifact in zip(reqs, expected):
        assert bc.infer_artifact_type(req) == artifact
        assert bc.agentic_artifacts(artifact, req)
        assert bc.validation_commands(artifact)

    unsafe_plan = {"artifact_type": "shell", "steps": [{"command": "kubectl delete pod x"}], "generated_artifacts": []}
    critic = bc.critic_report(unsafe_plan, bc.AgenticWorkflowRequest(objective="delete", environment="production"))
    assert critic["approval_required"] is True
    assert critic["destructive_patterns"]
    envelope = bc.agentic_envelope(bc.AgenticWorkflowRequest(objective="inspect", allow_live_execution=True), bc.deterministic_agentic_plan(reqs[-1]))
    assert envelope["workflow_id"]

    class FakeResponse:
        def __init__(self, payload):
            self.payload = payload

        def raise_for_status(self):
            return None

        def json(self):
            return self.payload

    class FakeClient:
        payload = {"artifact_type": "shell", "steps": [], "generated_artifacts": [], "validation_commands": [], "rollback": {}}

        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, exc_type, exc, tb):
            return False

        def post(self, url, json=None):
            return FakeResponse(self.payload)

    monkeypatch.setattr(bc, "AGENTIC_RUNTIME_URL", "https://runtime.test")
    monkeypatch.setattr(bc.httpx, "Client", FakeClient)
    external = bc.external_agentic_runtime(reqs[-1], "langgraph")
    assert external["planner_output"]["planner_source"] == "langgraph_external"

    FakeClient.payload = {"planner_output": {"artifact_type": "shell"}, "critic_report": {"approval_required": False}}
    direct = bc.external_agentic_runtime(reqs[-1], "autogen")
    assert direct["model_profile"]["agentic_runtime"]["backend"] == "autogen"

    monkeypatch.setattr(bc, "AGENTIC_RUNTIME_URL", "")
    inbuilt_graph = bc.langgraph_agentic_workflow(reqs[-1])
    assert inbuilt_graph["model_profile"]["agentic_runtime"]["backend"] == "inbuilt_graph"
    inbuilt_team = bc.autogen_agentic_workflow(reqs[-1])
    assert inbuilt_team["model_profile"]["agentic_runtime"]["backend"] == "inbuilt_autogen"
    monkeypatch.setattr(bc, "AGENTIC_RUNTIME_BACKEND", "external-langgraph")
    planned = client.post("/api/v1/agentic/plan", json={"objective": "inspect pods", "allow_live_execution": True})
    assert planned.status_code == 200


def test_scrape_ingest_refresh_import_and_delete_paths(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    monkeypatch.setattr(bc, "TRAINING_PATH", str(tmp_path / "training"))
    monkeypatch.setattr(bc, "get_embedding", lambda text: [0.1])
    class Collection:
        def __init__(self):
            self.items = {}

        def count(self):
            return len(self.items)

        def upsert(self, ids, embeddings=None, documents=None, metadatas=None):
            for item_id, document, metadata in zip(ids, documents or ["" for _ in ids], metadatas or [{} for _ in ids]):
                self.items[str(item_id)] = {"document": document, "metadata": metadata}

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
            return {
                "ids": [item_id for item_id, _ in records],
                "documents": [item["document"] for _, item in records],
                "metadatas": [item["metadata"] for _, item in records],
            }

        def delete(self, ids=None):
            for item_id in ids or []:
                self.items.pop(str(item_id), None)

    collection = Collection()
    monkeypatch.setattr(bc, "chroma_collection", collection)

    class FakeResponse:
        def __init__(self, text):
            self.text = text

        def raise_for_status(self):
            return None

    class FakeAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url):
            if url.endswith("/one"):
                return FakeResponse('<html><body><p>First page</p><a href="/two">two</a></body></html>')
            return FakeResponse("<html><body><p>Second page runbook</p></body></html>")

    monkeypatch.setattr(bc.httpx, "AsyncClient", FakeAsyncClient)
    scraped = run(bc.scrape_url(bc.IngestURLRequest(url="https://docs.test/one", depth=1, max_pages=4)))
    assert "Second page" in scraped
    assert client.post("/api/v1/ingest/url", json={"url": "https://docs.test/one", "depth": 0}).status_code == 200

    source_id = "url-refresh"
    bc.remember_source(source_id, {"kind": "url", "source_name": "https://docs.test/one", "source_type": "web", "url": "https://docs.test/one", "depth": 0, "max_pages": 2})
    collection.upsert(ids=[f"{source_id}_0"], documents=["old"], metadatas=[{"source_id": source_id, "source_name": "old", "source_type": "web"}])
    refreshed = client.post(f"/api/v1/knowledge/refresh/{source_id}")
    assert refreshed.status_code == 200
    assert client.delete("/api/v1/knowledge/missing").status_code == 404

    monkeypatch.setattr(bc, "import_ollama_model", lambda config: asyncio.sleep(0, result={"status": "imported", "path": str(tmp_path / "model.gguf")}))
    monkeypatch.setattr(bc, "load_language_model", lambda path: 0.01)
    assert client.post("/api/v1/model/import/ollama", json={"model": "gemma2:2b"}).status_code == 200


def test_tts_primary_fallback_success_and_failure(monkeypatch):
    assert tts._has_hindi_content("namaste dost")
    assert tts._insert_breath_comma(" ".join(["word"] * 25)).count(",") == 1
    assert tts.shape_text_for_speech("") == ""
    assert "xml:lang" in tts._wrap_ssml("Hello API. Next?", 0.94, 0.0, "en-IN")

    class FakeAudioEncoding:
        def __getitem__(self, key):
            return types.SimpleNamespace(name=key)

    class FakeTextToSpeech:
        AudioEncoding = FakeAudioEncoding()
        SsmlVoiceGender = types.SimpleNamespace(FEMALE="FEMALE", MALE="MALE")

        class TextToSpeechClient:
            def synthesize_speech(self, input=None, voice=None, audio_config=None):
                return types.SimpleNamespace(audio_content=b"primary-audio")

        @staticmethod
        def VoiceSelectionParams(**kwargs):
            return kwargs

        @staticmethod
        def AudioConfig(**kwargs):
            return types.SimpleNamespace(**kwargs)

        @staticmethod
        def SynthesisInput(**kwargs):
            return kwargs

    monkeypatch.setattr(tts, "GOOGLE_TTS_AVAILABLE", True)
    monkeypatch.setattr(tts, "texttospeech", FakeTextToSpeech, raising=False)
    primary = tts.GoogleTTSEngine()
    response = run(primary.synthesize(tts.TTSRequest(text="hello world", voice_preset=tts.VoicePreset.AARAV_IN_EN)))
    assert base64.b64decode(response.audio_content) == b"primary-audio"

    class FakeCommunicate:
        def __init__(self, *args, **kwargs):
            pass

        async def stream(self):
            yield {"type": "audio", "data": b"edge-audio"}

    monkeypatch.setattr(tts.edge_tts, "Communicate", FakeCommunicate)
    fallback = run(tts.SimpleTTSFallback().synthesize(tts.TTSRequest(text="hello")))
    assert base64.b64decode(fallback.audio_content) == b"edge-audio"

    class FailingPrimary:
        client = object()

        async def synthesize(self, request):
            raise RuntimeError("primary failed")

    class FallbackEngine:
        async def synthesize(self, request):
            return tts.TTSResponse(audio_content="YQ==", audio_encoding="MP3", sample_rate_hz=24000, duration_seconds=0.1, voice_used="fallback")

    manager = tts.TTSManager()
    manager.primary_engine = FailingPrimary()
    manager.fallback_engine = FallbackEngine()
    assert run(manager.synthesize(tts.TTSRequest(text="hello"))).voice_used == "fallback"
    with pytest.raises(RuntimeError):
        run(manager.synthesize(tts.TTSRequest(text="hello"), use_fallback=False))

    monkeypatch.setitem(sys.modules, "google.cloud.texttospeech", None)
    assert tts.get_tts_manager() is not None
