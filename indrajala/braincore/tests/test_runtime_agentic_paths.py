from __future__ import annotations

import asyncio
import base64
import gzip
import json
import os
import types

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from braincore.app import main as bc


client = TestClient(bc.app)


def run(coro):
    return asyncio.run(coro)


def test_text_runtime_accelerator_and_model_loading(tmp_path, monkeypatch):
    html = """
    <html><head><style>.hidden{}</style><script>secret()</script></head>
    <body><nav>menu</nav><h1>Visible Runbook</h1>
    <p>CrashLoopBackOff diagnostics and rollback steps.</p>
    <a href="/next">next</a><a href="mailto:ops@example.test">mail</a></body></html>
    """
    extracted = bc.extract_research_text(html, "https://docs.test/root/")
    assert "Visible Runbook" in extracted["text"]
    assert "secret" not in extracted["text"]
    assert extracted["links"] == ["https://docs.test/next"]
    assert bc.sanitize_research_text("a\x00\n\t b", limit=3) == "a b"

    monkeypatch.setenv("UNIT_PATH_OVERRIDE", "/tmp/override-model")
    assert bc.runtime_path("UNIT_PATH_OVERRIDE", "/models/x.gguf", "models/x.gguf") == "/tmp/override-model"
    monkeypatch.delenv("UNIT_PATH_OVERRIDE")
    writable_parent = tmp_path / "models"
    writable_parent.mkdir()
    assert bc.runtime_path("UNIT_PATH_OVERRIDE", str(writable_parent / "x.gguf"), "models/x.gguf") == str(
        writable_parent / "x.gguf"
    )
    monkeypatch.chdir(tmp_path)
    fallback_path = bc.runtime_path("UNIT_PATH_OVERRIDE", "/definitely-missing-braincore/x.gguf", "models/x.gguf")
    assert fallback_path == str(tmp_path / ".braincore" / "models/x.gguf")

    monkeypatch.setenv("BOOL_FLAG", "yes")
    assert bc.env_bool("BOOL_FLAG") is True
    monkeypatch.setenv("BOOL_FLAG", "no")
    assert bc.env_bool("BOOL_FLAG", True) is False

    class FakeCuda:
        def __init__(self, available: bool) -> None:
            self.available = available

        def is_available(self) -> bool:
            return self.available

    fake_torch = types.SimpleNamespace(cuda=FakeCuda(True))
    monkeypatch.setattr(bc, "torch", fake_torch)
    monkeypatch.setattr(bc, "BRAINCORE_ACCELERATOR", "auto")
    monkeypatch.setattr(bc, "N_GPU_LAYERS", 17)
    assert bc.effective_gpu_layers() == 17
    assert bc.active_accelerator() == "cuda"
    assert bc.predictor_device_name() == "cuda"
    monkeypatch.setattr(bc, "BRAINCORE_ACCELERATOR", "cpu")
    assert bc.effective_gpu_layers() == 0
    assert bc.active_accelerator() == "cpu"

    model_path = tmp_path / "model.gguf"
    embed_path = tmp_path / "embed.gguf"
    model_path.write_bytes(b"GGUFmodel")
    embed_path.write_bytes(b"GGUFembed")
    created: list[dict[str, object]] = []

    class FakeLlama:
        def __init__(self, **kwargs) -> None:
            created.append(kwargs)
            self.kwargs = kwargs

        def create_embedding(self, text: str):
            return {"data": [{"embedding": [len(text), 1.0]}]}

    monkeypatch.setattr(bc, "Llama", FakeLlama)
    monkeypatch.setattr(bc, "EMBED_MODEL_PATH", str(embed_path))
    monkeypatch.setattr(bc, "BRAINCORE_ACCELERATOR", "auto")
    elapsed = bc.load_language_model(str(model_path))
    assert elapsed >= 0.0
    assert len(created) == 2
    assert created[0]["model_path"] == str(model_path)
    assert created[1]["model_path"] == str(embed_path)
    assert bc.get_embedding("abc") == [3, 1.0]
    monkeypatch.setattr(bc, "embed_llm", None)
    with pytest.raises(HTTPException):
        bc.get_embedding("abc")


def test_model_bootstrap_ollama_download_and_failure_paths(tmp_path, monkeypatch):
    imported = tmp_path / "ollama.gguf"
    imported.write_bytes(b"GGUFollama")
    monkeypatch.setattr(bc, "MODEL_PATH", str(tmp_path / "missing-primary.gguf"))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(tmp_path / "missing-fallback.gguf"))
    monkeypatch.setenv("OLLAMA_IMPORT_ENABLED", "true")

    async def fake_import_success():
        return str(imported)

    monkeypatch.setattr(bc, "import_ollama_model_if_enabled", fake_import_success)
    assert run(bc.ensure_model_available()) == str(imported)
    assert bc.model_bootstrap_status["source"] == "ollama_import"

    fallback = tmp_path / "fallback-existing.gguf"
    fallback.write_bytes(b"GGUFfallback")
    monkeypatch.setenv("OLLAMA_IMPORT_ENABLED", "false")
    monkeypatch.setenv("BRAINCORE_MODEL_PATH", str(tmp_path / "operator-missing.gguf"))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(fallback))
    monkeypatch.setattr(bc, "MODEL_DOWNLOAD_ENABLED", False)
    assert run(bc.ensure_model_available()) == str(fallback)
    assert bc.model_bootstrap_status["source"] == "fallback_existing_file"
    monkeypatch.delenv("BRAINCORE_MODEL_PATH", raising=False)

    async def fake_import_failure():
        raise RuntimeError("ollama unavailable")

    async def fake_download(url: str, target: str, checksum: str = ""):
        if "primary" in url:
            raise RuntimeError("primary failed")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "wb") as handle:
            handle.write(b"GGUFdownloaded")
        return {"status": "downloaded", "url": url}

    monkeypatch.setenv("OLLAMA_IMPORT_ENABLED", "true")
    monkeypatch.setattr(bc, "import_ollama_model_if_enabled", fake_import_failure)
    monkeypatch.setattr(bc, "MODEL_DOWNLOAD_ENABLED", True)
    monkeypatch.setattr(bc, "MODEL_DOWNLOAD_URL", "https://models.test/primary.gguf")
    monkeypatch.setattr(bc, "FALLBACK_MODEL_DOWNLOAD_URL", "https://models.test/fallback.gguf")
    monkeypatch.setattr(bc, "MODEL_PATH", str(tmp_path / "download-primary.gguf"))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(tmp_path / "download-fallback.gguf"))
    monkeypatch.setattr(bc, "download_model_file", fake_download)
    assert run(bc.ensure_model_available()).endswith("download-fallback.gguf")
    assert bc.model_bootstrap_status["source"] == "fallback_download"

    async def always_fails(url: str, target: str, checksum: str = ""):
        raise RuntimeError("offline")

    monkeypatch.setattr(bc, "download_model_file", always_fails)
    monkeypatch.setattr(bc, "MODEL_PATH", str(tmp_path / "never-primary.gguf"))
    monkeypatch.setattr(bc, "FALLBACK_MODEL_PATH", str(tmp_path / "never-fallback.gguf"))
    selected = run(bc.ensure_model_available())
    assert selected.endswith("never-primary.gguf")
    assert bc.model_bootstrap_status["status"] == "failed"


def test_research_fetch_claims_training_and_document_helpers(tmp_path, monkeypatch):
    class FakeResponse:
        def __init__(self, status_code: int = 200, text: str = "") -> None:
            self.status_code = status_code
            self.text = text

    class FakeAsyncClient:
        status_code = 200

        def __init__(self, *args, **kwargs) -> None:
            self.kwargs = kwargs

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def get(self, url: str):
            if "bad" in url:
                return FakeResponse(503, "unavailable")
            return FakeResponse(
                self.status_code,
                "<title>Runbook</title><p>Kubernetes CrashLoopBackOff needs logs and rollback validation.</p>"
                '<a href="https://github.com/acme/repro">code</a>',
            )

    monkeypatch.setattr(bc.httpx, "AsyncClient", FakeAsyncClient)
    req = bc.ResearchRunRequest(query="Kubernetes CrashLoopBackOff rollback", sources=[], experimental_sandbox=True)
    summary, error = run(bc.fetch_research_source("https://docs.test/runbook", req))
    assert error is None
    assert summary is not None
    assert summary.links == ["https://github.com/acme/repro"]
    blocked, blocked_error = run(
        bc.fetch_research_source(
            "http://hidden.onion/page",
            bc.ResearchRunRequest(query="tor", sources=[], allow_tor=False, isolated_tor_proxy=False),
        )
    )
    assert blocked is None
    assert "Tor sources require" in blocked_error
    indirect, indirect_error = run(bc.fetch_research_source("arxiv:2401.00001", req))
    assert indirect_error is None
    assert indirect is not None
    assert indirect.kind == "arxiv"
    failed, failed_error = run(bc.fetch_research_source("https://bad.test/runbook", req))
    assert failed is None
    assert "HTTP 503" in failed_error

    claims = bc.heuristic_research_claims(req.query, [summary])
    assert claims and claims[0].reproducible is True
    assert bc.research_graph_records(req, [summary], claims)[-1]["type"] == "research_claim"
    assert bc.sandbox_reports_for(req, claims)[0].requires_approval is True
    assert bc.training_quality_score("success", 100, 0) == 100.0
    assert bc.training_quality_score("failed", 100, 8) == pytest.approx(23.0)

    class BrokenMemory:
        def get(self, *args, **kwargs):
            raise RuntimeError("collection closed")

    log_dir = tmp_path / "logs"
    log_dir.mkdir()
    monkeypatch.setattr(bc, "LOG_PATH", str(log_dir))
    monkeypatch.setattr(bc, "memory_collection", BrokenMemory())
    memory_line = {
        "episode_id": "ep-train",
        "user_query": "fix pod",
        "namespace": "prod",
        "final_answer": "Inspect logs and request approval.",
        "outcome": "success",
        "tags": '["k8s","incident"]',
        "metadata": {"confidence": 91},
    }
    (log_dir / "memory_episodes.jsonl").write_text("not-json\n" + json.dumps(memory_line) + "\n", encoding="utf-8")
    records = bc.memory_metadata_records(5)
    assert records == [memory_line]
    example = bc.training_example_from_meta(memory_line)
    assert example is not None
    assert example.score > 90
    assert bc.training_example_from_meta({"episode_id": "missing-answer"}) is None
    monkeypatch.setattr(bc, "TRAINING_PATH", str(tmp_path / "training"))
    dataset = bc.write_training_dataset([example])
    assert dataset is not None and os.path.exists(dataset)
    optimized = bc.optimized_prompt_from_examples(
        bc.PromptOptimizationRequest(prompt_name="react", baseline_prompt="Base prompt with enough length."),
        [example],
    )
    assert "k8s" in optimized

    assert bc.decode_document(bc.IngestDocumentRequest(source_name="plain", source_type="text", content="hello")) == "hello"
    assert bc.looks_like_text(b"abc\n") is True
    assert bc.looks_like_text(bytes(range(0, 64))) is False
    assert "abcde" in bc.printable_strings(b"\x00abcde\x00fghi")
    compressed = gzip.compress(b"gzip report text")
    assert "gzip report text" in bc.decode_archive_bytes(compressed)
    encoded = base64.b64encode(b"plain bytes").decode("ascii")
    assert bc.decode_report(
        bc.ReportAnalysisRequest(source_name="plain.txt", source_type="text", content=encoded, content_base64=True)
    ) == "plain bytes"


def test_agent_tools_fetch_search_sandbox_and_platform(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    class FakeFetchResponse:
        def __init__(self, status_code: int, text: str = "", payload=None) -> None:
            self.status_code = status_code
            self.text = text
            self._payload = payload or {}

        def json(self):
            return self._payload

    class FakeSearchClient:
        mode = "duck"

        def __init__(self, *args, **kwargs) -> None:
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, exc_type, exc, tb):
            return False

        async def post(self, url: str, json=None):
            return FakeFetchResponse(
                200,
                payload={"results": [{"title": "Runbook", "url": "https://docs.test", "content": "Inspect pods"}]},
            )

        async def get(self, url: str):
            if self.mode == "error":
                raise RuntimeError("network down")
            if "missing" in url:
                return FakeFetchResponse(404, "missing")
            if "duckduckgo" in url:
                return FakeFetchResponse(200, '<a class="result__snippet">Use <b>kubectl get pods</b></a>')
            return FakeFetchResponse(200, "<html><script>x()</script><style>p{}</style><p>Cluster report</p></html>")

    monkeypatch.setattr(bc.httpx, "AsyncClient", FakeSearchClient)
    monkeypatch.setenv("TAVILY_API_KEY", "key")
    assert "Runbook" in run(bc.tool_web_search("pods"))
    monkeypatch.delenv("TAVILY_API_KEY", raising=False)
    assert "kubectl get pods" in run(bc.tool_web_search("pods"))
    FakeSearchClient.mode = "error"
    assert "Mock search results" in run(bc.tool_web_search("offline"))
    FakeSearchClient.mode = "duck"
    assert run(bc.tool_fetch_url("https://docs.test/page")) == "Cluster report"
    assert run(bc.tool_fetch_url("https://docs.test/missing")) == "Error: HTTP 404"
    FakeSearchClient.mode = "error"
    assert "Failed to fetch" in run(bc.tool_fetch_url("https://docs.test/error"))

    assert "--- STDOUT ---" in bc.tool_sandbox_execute("print('sandbox-ok')", "python")
    assert "sandbox-ok" in bc.tool_sandbox_execute("print('sandbox-ok')", "python")
    assert "Syntax Error" in bc.tool_sandbox_execute("if True print('bad')", "python")
    assert "bash-ok" in bc.tool_sandbox_execute("echo bash-ok", "bash")
    assert "Unsupported language" in bc.tool_sandbox_execute("", "ruby")

    calls: list[list[str]] = []

    def fake_run(cmd, stdout=None, stderr=None, text=None, timeout=None, cwd=None):
        calls.append(cmd)
        if "timeout" in cmd:
            raise bc.subprocess.TimeoutExpired(cmd, timeout)
        if "boom" in cmd:
            raise RuntimeError("kubectl missing")
        return types.SimpleNamespace(stdout="pod/a Running", stderr="")

    monkeypatch.setattr(bc.subprocess, "run", fake_run)
    assert "Security Violation" in run(bc.tool_platform_query("oc get pods"))
    assert "Security Policy" in run(bc.tool_platform_query("kubectl delete pod a"))
    assert "pod/a Running" in run(bc.tool_platform_query("kubectl get pods"))
    assert "Timeout expired" in run(bc.tool_platform_query("kubectl get timeout"))
    assert "Failed to execute" in run(bc.tool_platform_query("kubectl get boom"))
    assert calls[0] == ["kubectl", "get", "pods"]


def test_agentic_loop_hitl_sse_and_session_endpoints(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))

    async def fake_llm(session: bc.AgentSession, prompt: str, system_prompt: str = None) -> str:
        # Planning
        if "Plan 2 to 6 steps" in prompt or "Output EXACTLY a JSON object with keys" in prompt:
            return json.dumps({"steps": ["Search platform state", "Ask operator"], "thoughts": "small safe plan"})
        
        # Reflection / Success Evaluation
        if "Evaluate if this step succeeded" in prompt or "Evaluate whether the step goal was met" in prompt:
            return json.dumps({"thoughts": "enough evidence", "success": True, "quality_score": 91, "remediation_required": False, "retry_required": False})
        
        # Final Report
        if "final report" in prompt.lower() or "Formulate a complete" in prompt:
            return "# Final Report\n\nAll read-only checks completed."
        
        # Step execution
        if "Decide the next action" in prompt or "Step:" in prompt:
            if "Ask operator" in prompt:
                if '"tool": "ask_user"' in prompt:
                    return json.dumps({"tool_name": "none", "arguments": {}, "thoughts": "operator approval recorded", "step_complete": True})
                else:
                    return json.dumps({"tool_name": "ask_user", "arguments": {"question": "Should I proceed?"}, "thoughts": "need operator approval", "step_complete": False})
            elif "Search platform state" in prompt:
                if "tool_result" in prompt:
                    return json.dumps({"tool_name": "none", "arguments": {}, "thoughts": "step satisfied", "step_complete": True})
                else:
                    return json.dumps({"tool_name": "web_search", "arguments": {"query": "pods"}, "thoughts": "collect context", "step_complete": False})
        
        return "{}"

    monkeypatch.setattr(bc, "agent_llm_call", fake_llm)
    monkeypatch.setattr(bc, "tool_web_search", lambda query: asyncio.sleep(0, result=f"searched {query}"))
    audit_entries: list[tuple[str, dict[str, object]]] = []
    monkeypatch.setattr(bc, "audit_log", lambda filename, entry: audit_entries.append((filename, entry)))

    async def exercise_loop():
        session = bc.AgentSession("agent-loop", bc.AgentRunRequest(objective="diagnose cluster"))
        task = asyncio.create_task(bc.run_agentic_loop(session))
        for _ in range(100):
            if session.status == "paused_for_hitl":
                session.hitl_response = "approved for read-only report"
                session.hitl_event.set()
                break
            await asyncio.sleep(0.01)
        await asyncio.wait_for(task, timeout=3)
        return session

    session = run(exercise_loop())
    assert session.status == "completed"
    assert session.final_report and "Final Report" in session.final_report
    assert any(event["type"] == "ask_user" for event in session.events)
    assert audit_entries and audit_entries[0][0] == "agent_jobs.jsonl"

    bc.AGENT_SESSIONS["agent-loop"] = session
    assert client.get("/api/v1/agent/sessions").status_code == 200
    detail = client.get("/api/v1/agent/session/agent-loop")
    assert detail.status_code == 200
    assert detail.json()["has_report"] if "has_report" in detail.json() else detail.json()["final_report"]
    assert client.post("/api/v1/agent/respond/missing", json={"response": "ok"}).status_code == 404
    assert client.post("/api/v1/agent/respond/agent-loop", json={"response": "ok"}).status_code == 400

    paused = bc.AgentSession("paused-agent", bc.AgentRunRequest(objective="needs input"))
    paused.status = "paused_for_hitl"
    bc.AGENT_SESSIONS["paused-agent"] = paused
    assert client.post("/api/v1/agent/respond/paused-agent", json={"response": "continue"}).status_code == 200
    assert paused.hitl_response == "continue"

    async def consume_sse():
        session.log("done", "stream complete")
        chunks = []
        async for chunk in bc.sse_event_generator("agent-loop"):
            chunks.append(chunk)
            if '"type": "done"' in chunk:
                break
        missing = []
        async for chunk in bc.sse_event_generator("missing-agent"):
            missing.append(chunk)
        return chunks, missing

    chunks, missing = run(consume_sse())
    assert any('"type": "done"' in chunk for chunk in chunks)
    assert "Session not found" in missing[0]
