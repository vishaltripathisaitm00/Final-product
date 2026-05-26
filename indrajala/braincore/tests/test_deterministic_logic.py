import asyncio
import base64
import gzip
import json
from pathlib import Path

from braincore.app import main as bc
from braincore.app import rag
from braincore.app import updater
from braincore.dspy_pipeline import compile_prompts, deterministic_prompt
from braincore.federated_client import IndrajalaFLClient, account_privacy
from braincore.tfhe_verifier import tfhe_add, tfhe_roundtrip


def test_memory_graph_training_and_prompt_helpers(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    monkeypatch.setattr(bc, "TRAINING_PATH", str(tmp_path / "training"))

    episode = bc.MemoryEpisodeRequest(
        episode_id="ep-1",
        session_id="s-1",
        user_query="fix pod my-app",
        namespace="web",
        final_answer="increase memory after approval",
        outcome="success",
        state="completed",
        tool_calls=[{"name": "describe_pod", "arguments": {"pod": "my-app", "namespace": "web"}}],
        tags=["oom", "success"],
        timestamp="2026-05-19T00:00:00Z",
        metadata={"confidence": 91},
    )

    text = bc.memory_episode_text(episode)
    assert "fix pod" in text
    assert bc.parse_tags('["oom","success"]') == ["oom", "success"]
    graph = bc.append_episode_graph(episode)
    assert any(node["type"] == "tool" for node in graph["nodes"])
    assert bc.read_memory_graph()[0]["episode_id"] == "ep-1"

    meta = {
        "episode_id": "ep-1",
        "user_query": "fix pod",
        "namespace": "web",
        "final_answer": "done",
        "outcome": "success",
        "tags": '["oom"]',
        "metadata": {"confidence": 90},
    }
    example = bc.training_example_from_meta(meta)
    assert example is not None
    assert example.score > 80
    dataset = bc.write_training_dataset([example])
    assert dataset and Path(dataset).exists()

    prompt = bc.optimized_prompt_from_examples(
        bc.PromptOptimizationRequest(
            prompt_name="react",
            baseline_prompt="Inspect evidence first before making a change.",
            max_examples=1,
        ),
        [example],
    )
    assert "Optimized INDRAJALA guidance" in prompt


def test_research_report_and_agentic_helpers(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    html = """
    <html><head><title>CrashLoop Runbook</title></head>
    <body><nav>skip</nav><p>CrashLoopBackOff usually needs logs and rollout history.</p>
    <a href="/repo">repo</a></body></html>
    """
    extracted = bc.extract_research_text(html, "https://example.test/docs")
    assert "CrashLoopBackOff" in extracted["text"]
    assert extracted["links"] == ["https://example.test/repo"]
    assert bc.classify_research_source("https://nvd.nist.gov/vuln/detail/CVE-1") == "cve_database"
    assert bc.sanitize_research_text("hello\x00   world") == "hello world"

    summary = bc.ResearchSourceSummary(
        source="https://github.com/example/runbook",
        kind="direct_url",
        title="Runbook",
        excerpt="CrashLoopBackOff requires logs, events, and rollout history for diagnosis.",
        links=["https://github.com/example/runbook"],
    )
    claims = bc.heuristic_research_claims("CrashLoopBackOff diagnosis logs", [summary])
    assert claims and claims[0].reproducible
    req = bc.ResearchRunRequest(query="CrashLoopBackOff diagnosis", experimental_sandbox=True)
    assert bc.sandbox_reports_for(req, claims)[0].requires_approval is True
    assert bc.research_graph_records(req, [summary], claims)

    findings = bc.report_findings("pod is CrashLoopBackOff\nprivileged: true\ncluster-admin")
    assert findings[0]["severity"] in {"critical", "high"}
    best = bc.best_practice_findings("apiVersion: v1", "production")
    assert best
    prediction = bc.prediction_from_findings(findings + best)
    assert prediction["risk_level"] in {"medium", "high", "critical"}
    plan = bc.remediation_plan(findings, "production")
    assert plan["approval_required"] is True

    workflow = bc.deterministic_agentic_plan(
        bc.AgenticWorkflowRequest(
            objective="deploy nginx safely",
            artifact_type="kubernetes_manifest",
            context="web namespace",
            max_steps=7,
        )
    )
    assert workflow["steps"]
    report = bc.critic_report(workflow, bc.AgenticWorkflowRequest(objective="deploy nginx safely"))
    assert report["approval_required"] is True


def test_formal_chat_decoding_and_catalog_helpers(tmp_path, monkeypatch):
    monkeypatch.setattr(bc, "LOG_PATH", str(tmp_path / "logs"))
    req = bc.ChatSidecarRequest(
        messages=[bc.ChatMessageRequest(role="user", content="delete production namespace?")],
        provider="auto",
    )
    chat = bc.deterministic_chat(req, ["provider unavailable"])
    assert chat.provider == "deterministic"
    assert "approval" in chat.content.lower()

    rejected = bc.deterministic_verify(
        bc.FormalVerifyRequest(theorem="theorem unsafe : False := by exact nope", proof="fake-proof")
    )
    assert rejected.verified is False
    assert rejected.errors
    assert bc.current_prompt().version_hash
    assert bc.model_catalog()["fallback_order"]

    raw = gzip.compress(b"CrashLoopBackOff evidence")
    decoded = bc.decode_report_bytes("evidence.gz", raw)
    assert "CrashLoopBackOff" in decoded
    assert bc.looks_like_text(b"hello\nworld")
    assert "strings" in bc.printable_strings(b"\x00strings-here\x00")
    assert bc.archive_like_name("bundle.tar.gz")


def test_rag_predictor_optional_bridges_and_update_skip(tmp_path):
    chunks = rag.chunk_text("one two three four five", size=2, overlap=1)
    assert chunks[0] == "one two"
    embedding = rag.stable_fallback_embedding("pod crashloop", dimension=32)
    assert len(embedding) == 32

    class Collection:
        def count(self):
            return 1

        def query(self, **kwargs):
            return {
                "documents": [["doc"]],
                "metadatas": [[{"source_name": "src", "source_id": "id"}]],
                "distances": [[0.1]],
            }

        def upsert(self, **kwargs):
            self.last = kwargs

    contexts = rag.retrieve_context(Collection(), "query", lambda _: embedding, 3)
    assert contexts[0]["relevance"] == 0.9
    stored = rag.store_chunks(Collection(), "id", "src", "text", "one two", ["one two"], lambda _: embedding)
    assert stored["chunks_ingested"] == 1

    privacy = account_privacy(rounds=4, noise_multiplier=1.5)
    assert privacy.within_budget
    params, count, metrics = IndrajalaFLClient([1.0]).fit([1.0], {"round": 2})
    assert params == [1.01] and count == 1 and metrics["epsilon"] > 0
    assert tfhe_roundtrip(7)
    assert tfhe_add(7, 5) == 12

    artifact = deterministic_prompt("gpt-oss-120b")
    assert artifact.score >= 0.95
    paths = compile_prompts(["unit-model"], tmp_path / "prompts")
    assert paths and json.loads(paths[0].read_text())["model"] == "unit-model"

    skipped = asyncio.run(updater.check_model_update("", str(tmp_path), str(tmp_path / "model.gguf")))
    assert skipped["status"] == "skipped"


def test_voice_shape_helpers_are_deterministic():
    from braincore.app import tts

    assert tts.resolve_profile_id("en-IN-Neural2-A") == "ananya-in-en"
    assert tts.auto_route_profile("ananya-in-en", "namaste dost kaise ho") == "swara-in-hi"
    shaped = tts.shape_text_for_speech("# Title\n- call the API")
    assert "A P I" in shaped
    request = tts.TTSRequest(text="hello")
    assert request.audio_encoding == tts.AudioEncoding.MP3
